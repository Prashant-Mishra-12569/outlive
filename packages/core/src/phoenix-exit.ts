import {
  Asset, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr, type Transaction,
} from '@stellar/stellar-sdk';
import { stellarTime, tryCall, type Clock, type Reader } from './connection.js';
import { Stop } from './errors.js';
import { highestCost } from './sending.js';
import { call, invocation, minimumsFromTrial, newWalletAccount, struct } from './exit.js';
import { phoenixRewards, type Deposit, type Pool, type Reward } from './phoenix.js';
import { balanceOf } from './tokens.js';

/** One exit: the shares a person holds, or one of their stakes. Phoenix pays out each stake by itself. */
export interface PhoenixPart { pool: Pool; owner: string; shares: bigint; stakedSince?: bigint }
export interface PhoenixPlan extends PhoenixPart {
  networkPassphrase: string;
  /** What the trial paid, in the order of the pool's tokens. */
  receives: readonly [bigint, bigint];
  /** The pool must pay at least this, or nothing moves. */
  atLeast: readonly [bigint, bigint];
  cost: bigint;
  seconds: number;
  /** What Phoenix owes this person for the stake. It forgets this when the stake ends, so it comes out first. */
  rewards: Reward[];
}

const VALID_SECONDS = 300;
const failed = (detail: string) => new Stop('TRIAL_FAILED', 'We tried the exit and it did not work, so we stopped. Nothing moved.', detail);
const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
const time = (n: bigint) => nativeToScVal(n, { type: 'u64' });
const place = (a: string) => nativeToScVal(a, { type: 'address' });

export const phoenixParts = ({ pool, shares, stakes }: Deposit, owner: string): PhoenixPart[] => [
  ...stakes.map((s) => ({ pool, owner, shares: s.shares, stakedSince: s.since })),
  ...(shares > 0n ? [{ pool, owner, shares }] : []),
];

/** `now` is the time on Stellar. With the clock of a computer that is some minutes wrong, the pool would say no. */
function withdraw(part: PhoenixPart, [a, b]: readonly [bigint, bigint], now: number): xdr.ScVal[] {
  return [
    place(part.owner), whole(part.shares), whole(a), whole(b), time(BigInt(now + VALID_SECONDS)),
    part.stakedSince === undefined ? xdr.ScVal.scvVoid() : struct({ stake_amount: whole(part.shares), stake_timestamp: time(part.stakedSince) }),
  ];
}

/** All that a person approves: leave this pool, take back this stake, and give the pool these shares. */
function approved(part: PhoenixPart, args: xdr.ScVal[]): string {
  const { pool, owner, shares, stakedSince } = part;
  return invocation(call(pool.address, 'withdraw_liquidity', args), [
    ...(stakedSince === undefined ? [] : [invocation(call(pool.staking, 'unbond', [place(owner), whole(shares), time(stakedSince)]))]),
    invocation(call(pool.shareToken, 'transfer', [place(owner), place(pool.address), whole(shares)])),
  ]).toXdr('base64');
}

function onlyThis(auth: readonly xdr.SorobanAuthorizationEntry[], wanted: string): void {
  if (auth.length !== 1 || auth[0]!.rootInvocation.toXdr('base64') !== wanted) {
    throw new Stop('TRIAL_DIFFERS', 'The trial did something we did not expect, so we stopped. Nothing moved.');
  }
}

function readPaid(value: unknown): readonly [bigint, bigint] {
  if (!Array.isArray(value) || value.length !== 2 || value.some((n) => typeof n !== 'bigint' || n < 1n)) throw failed('the pool paid nothing');
  return value as [bigint, bigint];
}

/** Tries one exit without signing or sending it, and plans the least that must arrive. Works with any address. */
export async function planPhoenixExit(server: Reader & Clock, networkPassphrase: string, part: PhoenixPart): Promise<PhoenixPlan> {
  // A normal account must accept a token before a pool can pay it. Without this the trial would fail with a riddle.
  const native = Asset.native().contractId(networkPassphrase);
  const tokens = part.pool.holds.map((h) => h.token).filter((t) => t !== native);
  const balances = await Promise.all(tokens.map((t) => balanceOf(server, networkPassphrase, t, part.owner)));
  const refused = tokens.find((_, i) => balances[i] === undefined);
  if (refused) throw new Stop('NEW_WALLET_CANNOT_HOLD', 'Your wallet must accept this token first.', refused);

  const start = performance.now(), args = withdraw(part, [1n, 1n], await stellarTime(server));
  const [answer, rewards] = await Promise.all([
    tryCall(server, networkPassphrase, part.pool.address, 'withdraw_liquidity', ...args),
    part.stakedSince === undefined ? [] : phoenixRewards(server, networkPassphrase, part.pool, part.owner),
  ]);
  if ('refused' in answer) throw failed(answer.refused);
  onlyThis(answer.auth, approved(part, args));
  const receives = readPaid(answer.gives);
  const [a, b] = minimumsFromTrial(part.pool.holds.map((h, i) => ({ token: h.token, amount: receives[i]! })));
  return { ...part, networkPassphrase, receives, atLeast: [a!.amount, b!.amount], cost: answer.cost, seconds: (performance.now() - start) / 1000, rewards };
}

/** The most that we offer for a place in the next block, besides the cost of the work itself. */
const FEE = '10000';

type Builder = Reader & Clock & Pick<rpc.Server, 'getAccount'>;

/** Takes the rewards of all stakes in one pool out to the same address. The person signs this before the exit. */
export async function preparePhoenixRewards(
  server: Builder, networkPassphrase: string, { pool, owner }: PhoenixPart,
): Promise<{ transaction: Transaction; maxCost: bigint }> {
  // Phoenix sends every kind of reward in one go, also an amount of zero. So the wallet must accept each of them.
  const rewards = await phoenixRewards(server, networkPassphrase, pool, owner);
  const balances = await Promise.all(rewards.map((r) => balanceOf(server, networkPassphrase, r.token, owner)));
  const refused = rewards.find((_, i) => balances[i] === undefined);
  if (refused) throw new Stop('NEW_WALLET_CANNOT_HOLD', 'Your wallet must accept this token first.', refused.token);
  const take = call(pool.staking, 'withdraw_rewards', [place(owner)]);
  const built = new TransactionBuilder(await newWalletAccount(server, owner), { fee: FEE, networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(take), auth: [] }))
    .setTimebounds(0, await stellarTime(server) + VALID_SECONDS)
    .build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) throw failed(sim.error);
  if (rpc.Api.isSimulationRestore(sim)) throw failed('a part of the pool sleeps and must be woken up first');
  // Phoenix asks for no approval here, because the rewards can only go to their owner. One for exactly this is fine too.
  if (sim.result?.auth.length) onlyThis(sim.result.auth, invocation(take).toXdr('base64'));
  const transaction = rpc.assembleTransaction(built, sim).build();
  return { transaction, maxCost: highestCost(transaction) };
}

/**
 * Builds the exit for the person's own wallet to sign. It is tried once more, now with the least amounts in it.
 * It stops while rewards wait, unless the person has seen them and leaves them behind.
 */
export async function preparePhoenixExit(
  server: Builder, plan: PhoenixPlan, { giveUpRewards = false } = {},
): Promise<{ transaction: Transaction; maxCost: bigint }> {
  if (plan.stakedSince !== undefined) {
    const seen = (token: string) => (giveUpRewards ? plan.rewards.find((r) => r.token === token)?.amount ?? 0n : 0n);
    const waiting = (await phoenixRewards(server, plan.networkPassphrase, plan.pool, plan.owner)).find((r) => r.amount > seen(r.token));
    if (waiting) throw new Stop('REWARDS_FIRST', 'Phoenix still owes you rewards, and forgets them when you leave. Take them first. Nothing moved.', waiting.token);
  }
  const now = await stellarTime(server), args = withdraw(plan, plan.atLeast, now);
  const built = new TransactionBuilder(await newWalletAccount(server, plan.owner), { fee: FEE, networkPassphrase: plan.networkPassphrase })
    .addOperation(Operation.invokeHostFunction({
      func: xdr.HostFunction.hostFunctionTypeInvokeContract(call(plan.pool.address, 'withdraw_liquidity', args)), auth: [],
    }))
    .setTimebounds(0, now + VALID_SECONDS)
    .build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) {
    // Phoenix's own answer when it would pay less than the least amounts.
    if (sim.error.includes('Error(Contract, #303)')) throw new Stop('PRICE_MOVED', 'The price in the pool moved. Look again to get a new offer. Nothing moved.', sim.error);
    throw failed(sim.error);
  }
  if (rpc.Api.isSimulationRestore(sim)) throw failed('a part of the pool sleeps and must be woken up first');
  if (!sim.result) throw failed('no result');
  onlyThis(sim.result.auth, approved(plan, args));
  const paid = readPaid(scValToNative(sim.result.retval));
  if (paid.some((n, i) => n < plan.atLeast[i]!)) throw failed('the pool pays less now');
  const transaction = rpc.assembleTransaction(built, sim).build(), maxCost = highestCost(transaction);
  // The person said yes to the cost of the first trial. Much more than that needs a new yes.
  if (maxCost > plan.cost * 2n + 1_000_000n) throw new Stop('COST_TOO_HIGH', 'The network cost went up, so we stopped. Look again. Nothing moved.', `${maxCost} stroops`);
  return { transaction, maxCost };
}
