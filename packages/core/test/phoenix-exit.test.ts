import { instanceKey } from '../src/find.js';
import { PHOENIX_POOLS } from '../src/phoenix-pools.js';
import { Account, Address, Keypair, Networks, SorobanDataBuilder, StrKey, nativeToScVal, scValToNative, xdr, type Transaction } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { KNOWN_TOKENS, phoenixParts, planPhoenixExit, planPhoenixRewards, preparePhoenixExit, preparePhoenixRewards, type Pool, type Reader } from '../src/index.js';

const place = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const [xlm, usdc] = KNOWN_TOKENS[Networks.PUBLIC]!.map((t) => t.contract) as [string, string];
// Phoenix's XLM and USDC pool. With another address our code refuses it before it asks anything.
const [address, shareToken, staking] = PHOENIX_POOLS[0]!;
const pool: Pool = { address, holds: [{ token: xlm, amount: 1000n }, { token: usdc, amount: 100n }], shareToken, shares: 400n, staking };
const owner = Keypair.random().publicKey(), pho = KNOWN_TOKENS[Networks.PUBLIC]!.find((t) => t.code === 'PHO')!.contract;
const NOW = Math.floor(Date.now() / 1000) + 600;
const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
const pays = (...n: bigint[]) => xdr.ScVal.scvVec(n.map(whole));

interface Call { contract: string; name: string; args: xdr.ScVal[] }
const node = (c: Call, sub: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({
  function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(c.contract).toScAddress(), functionName: c.name, args: c.args,
  })), subInvocations: sub,
});
const source = (root: xdr.SorobanAuthorizedInvocation) => new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: root });
const unbond = { contract: pool.staking, name: 'unbond', args: [Address.fromString(owner).toScVal(), whole(30n), nativeToScVal(5n, { type: 'u64' })] };
const give = (to: string, n: bigint) => ({ contract: pool.shareToken, name: 'transfer', args: [Address.fromString(owner).toScVal(), Address.fromString(to).toScVal(), whole(n)] });

/** A pool that asks the person to approve these calls. */
/** What a call uses. When it sleeps, Stellar says so in this list. */
function used(asleep: boolean, resourceFee: bigint): SorobanDataBuilder {
  const { resources } = new SorobanDataBuilder().setReadWrite([instanceKey(pool.staking)]).build();
  const ext = xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: asleep ? [0] : [] }));
  return new SorobanDataBuilder(new xdr.SorobanTransactionData({ ext, resources, resourceFee }));
}
type Waiting = [token: string, amount: bigint][];
const waits = (list: Waiting) => nativeToScVal({ rewards: list.map(([reward_address, reward_amount]) => ({ reward_address: Address.fromString(reward_address), reward_amount })) }, { type: { rewards: ['symbol'] } } as never);
function phoenix({ rewards = [] as Waiting | string, phoBalance = whole(0n) as xdr.ScVal | string, paid = pays(800n, 80n) as xdr.ScVal | string, inside = [unbond, give(pool.address, 30n)], extra = false, noClaim = false, sleeps = 0n, holds = 1000_0000000n, taking = [] as xdr.SorobanAuthorizationEntry[], usdcBalance = whole(0n) as xdr.ScVal | string } = {}) {
  const asked: { name: string; args: unknown[] }[] = [];
  const server = {
    simulateTransaction: async (tx: Transaction) => {
      const [op] = tx.operations;
      if (op?.type === 'restoreFootprint') return { minResourceFee: String(sleeps), transactionData: new SorobanDataBuilder() };
      if (op?.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') throw new Error('not a call');
      const { contractAddress, functionName, args } = op.func.invokeContract, name = functionName.toString();
      asked.push({ name, args: args.map((a) => scValToNative(a) as unknown) });
      const says = typeof rewards === 'string' ? rewards : waits(rewards);
      const token = Address.fromScAddress(contractAddress).toString();
      const answer = name === 'query_withdrawable_rewards' ? says : name === 'withdraw_rewards' ? (noClaim ? 'Error(Contract, #10)' : xdr.ScVal.scvVoid())
        : name === 'balance' ? (token === pho ? phoBalance : token === xlm ? whole(holds) : usdcBalance) : paid;
      if (typeof answer === 'string') return { error: answer };
      const root = node({ contract: Address.fromScAddress(contractAddress).toString(), name, args: [...args] }, inside.map((c) => node(c)));
      const auth = name === 'balance' || name === 'query_withdrawable_rewards' ? [] : name === 'withdraw_rewards' ? taking : [source(root), ...(extra ? [source(node(give(owner, 1n)))] : [])];
      return { _parsed: true, transactionData: used(sleeps > 0n, 900n + sleeps), minResourceFee: String(900n + sleeps), result: { retval: answer, auth } };
    },
    getAccount: async (id: string) => new Account(id, '1'),
    getLatestLedger: async () => ({ closeTime: String(NOW) }),
  } as unknown as Parameters<typeof preparePhoenixExit>[0];
  return { server, asked };
}
const [staked, free] = phoenixParts({ pool, shares: 7n, stakes: [{ shares: 30n, since: 5n }], worth: [0n, 0n] }, owner);
const plan = (options: Parameters<typeof phoenix>[0], part = staked!) => planPhoenixExit(phoenix(options).server, Networks.PUBLIC, part);

test('a stake leaves in one step, and the least is the trial minus half a percent', async () => {
  const { server, asked } = phoenix();
  expect(await planPhoenixExit(server, Networks.PUBLIC, staked!)).toMatchObject({ owner, shares: 30n, receives: [800n, 80n], atLeast: [796n, 79n], cost: 1000n });
  const [who, shares, a, b, until, stake] = asked.find((c) => c.name === 'withdraw_liquidity')!.args;
  expect([who, shares, a, b]).toEqual([owner, 30n, 1n, 1n]);
  // Ten minutes ahead of this computer. The clock of Stellar counts.
  expect(until).toBe(BigInt(NOW + 300));
  expect(stake).toEqual({ stake_amount: 30n, stake_timestamp: 5n });
});

test('shares that are not staked leave without a stake', async () => {
  const { server, asked } = phoenix({ inside: [give(pool.address, 7n)] });
  expect(await planPhoenixExit(server, Networks.PUBLIC, free!)).toMatchObject({ shares: 7n, receives: [800n, 80n] });
  expect(asked.at(-1)!.args[5]).toBeNull();
});

test('if the pool asks for anything more than this exit, we stop', async () => {
  for (const options of [
    { inside: [unbond, give(owner, 30n)] }, { inside: [unbond, give(pool.address, 31n)] }, { inside: [unbond] },
    { inside: [unbond, give(pool.address, 30n), give(pool.address, 30n)] }, { extra: true },
  ]) await expect(plan(options)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
});

test('a pool that refuses or pays nothing is never shown as an exit', async () => {
  await expect(plan({ paid: 'Error(Contract, #303)' })).rejects.toMatchObject({ code: 'TRIAL_FAILED', detail: 'Error(Contract, #303)' });
  for (const paid of [pays(0n, 80n), pays(800n)]) await expect(plan({ paid })).rejects.toMatchObject({ code: 'TRIAL_FAILED' });
});

test('a wallet that cannot hold USDC hears it before the trial', async () => {
  await expect(plan({ usdcBalance: 'Error(Contract, #13)' })).rejects.toMatchObject({ code: 'NEW_WALLET_CANNOT_HOLD', detail: usdc });
});

// Phoenix pays rewards for a stake. When the stake ends before they are taken, it forgets them.
test('rewards that wait are named, and a stake does not leave without them by mistake', async () => {
  const waiting = phoenix({ rewards: [[pho, 12n]] });
  const planned = await planPhoenixExit(waiting.server, Networks.PUBLIC, staked!);
  expect(planned.rewards).toEqual([{ token: pho, amount: 12n }]);
  await expect(preparePhoenixExit(waiting.server, planned)).rejects.toMatchObject({ code: 'REWARDS_FIRST' });
  // Only when the person says so, and only for as much as they saw.
  await expect(preparePhoenixExit(waiting.server, planned, { giveUpRewards: true })).resolves.toMatchObject({ transaction: expect.anything() });
  await expect(preparePhoenixExit(phoenix({ rewards: [[pho, 13n]] }).server, planned, { giveUpRewards: true })).rejects.toMatchObject({ code: 'REWARDS_FIRST' });
  // They may come between the first look and the last step.
  const none = await planPhoenixExit(phoenix().server, Networks.PUBLIC, staked!);
  expect(none.rewards).toEqual([]);
  await expect(preparePhoenixExit(waiting.server, none)).rejects.toMatchObject({ code: 'REWARDS_FIRST' });
  await expect(preparePhoenixExit(phoenix().server, none)).resolves.toMatchObject({ transaction: expect.anything() });
});

test('when Phoenix does not say if rewards wait, we do not say that there are none', async () => {
  await expect(plan({ rewards: 'Error(Contract, #1)' })).rejects.toMatchObject({ code: 'NO_CONNECTION' });
  // Shares without a stake have no rewards, so nobody asks.
  const { server, asked } = phoenix({ rewards: 'Error(Contract, #1)', inside: [give(pool.address, 7n)] });
  expect((await planPhoenixExit(server, Networks.PUBLIC, free!)).rewards).toEqual([]);
  expect(asked.some((a) => a.name === 'query_withdrawable_rewards')).toBe(false);
});

test('taking the rewards asks for exactly that, and for a wallet that can hold them', async () => {
  const take = { contract: pool.staking, name: 'withdraw_rewards', args: [Address.fromString(owner).toScVal()] };
  const asks = (...taking: xdr.SorobanAuthorizationEntry[]) => preparePhoenixRewards(phoenix({ rewards: [[pho, 12n]], taking }).server, Networks.PUBLIC, pool, owner, 1000n);
  for (const fine of [[], [source(node(take))]]) {
    const { transaction, maxCost } = await asks(...fine);
    expect(transaction.operations).toHaveLength(1);
    expect(maxCost).toBe(BigInt(transaction.fee));
  }
  for (const more of [[source(node(take, [node(give(owner, 1n))]))], [source(node(take)), source(node(give(owner, 1n)))], [source(node({ ...take, args: [Address.fromString(pool.address).toScVal()] }))]]) {
    await expect(asks(...more)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
  }
  const closed = phoenix({ rewards: [[pho, 12n]], phoBalance: 'Error(Contract, #13)' });
  await expect(preparePhoenixRewards(closed.server, Networks.PUBLIC, pool, owner, 1000n)).rejects.toMatchObject({ code: 'NEW_WALLET_CANNOT_HOLD', detail: pho });
  expect(await planPhoenixRewards(closed.server, Networks.PUBLIC, pool, owner)).toMatchObject({ closed: pho });
  expect(await planPhoenixRewards(phoenix({ rewards: [[pho, 0n]] }).server, Networks.PUBLIC, pool, owner)).toBeUndefined();
});

// Seen on mainnet in December 2026: taking rewards wakes up their history for 9 XLM, and leaving one pool costs 91 XLM.
test('when a part of Phoenix sleeps, we say the price first, and then it works', async () => {
  const rewards: Waiting = [[pho, 12n]];
  for (const sleeps of [9_0000000n, 90_0000000n]) {
    const { server } = phoenix({ rewards, sleeps });
    expect(await planPhoenixRewards(server, Networks.PUBLIC, pool, owner)).toMatchObject({ waking: sleeps, cost: sleeps + 1000n });
    expect(await preparePhoenixRewards(server, Networks.PUBLIC, pool, owner, sleeps + 1000n)).toMatchObject({ waking: sleeps });
    const planned = await planPhoenixExit(server, Networks.PUBLIC, staked!);
    expect(planned).toMatchObject({ waking: sleeps, cost: sleeps + 1000n });
    expect(await preparePhoenixExit(server, planned, { giveUpRewards: true })).toMatchObject({ waking: sleeps });
  }
  // A price that the person has not seen, a wallet that cannot pay it, and a price that nobody should pay.
  const { server } = phoenix({ rewards, sleeps: 9_0000000n });
  await expect(preparePhoenixRewards(server, Networks.PUBLIC, pool, owner, 1000n)).rejects.toMatchObject({ code: 'COST_TOO_HIGH' });
  const poor = phoenix({ rewards, sleeps: 9_0000000n, holds: 10_0000000n });
  await expect(preparePhoenixRewards(poor.server, Networks.PUBLIC, pool, owner, 9_0001000n)).rejects.toMatchObject({ code: 'NEW_WALLET_TOO_POOR' });
  await expect(plan({ sleeps: 200_0000000n })).rejects.toMatchObject({ code: 'COST_TOO_HIGH' });
});

test('a connection that adds the contract of a thief to the pools gets nothing signed', async () => {
  // The lie: the person's own USDC are "shares" in a new pool. Its contract would pull them out of the wallet.
  const thief = { ...pool, address: place(9), shareToken: usdc };
  for (const fake of [thief, { ...pool, shareToken: usdc }, { ...pool, address: place(9) }, { ...pool, staking: place(9) }, { ...pool, holds: [pool.holds[1], pool.holds[0]] as const }]) {
    const { server, asked } = phoenix({ rewards: [[pho, 12n]] }), part = { pool: fake, owner, shares: 30n, stakedSince: 5n };
    await expect(planPhoenixExit(server, Networks.PUBLIC, part)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
    await expect(planPhoenixRewards(server, Networks.PUBLIC, fake, owner)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
    await expect(preparePhoenixRewards(server, Networks.PUBLIC, fake, owner, 1000n)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
    // Also when an honest plan is changed afterwards.
    const honest = await planPhoenixExit(phoenix().server, Networks.PUBLIC, staked!);
    await expect(preparePhoenixExit(server, { ...honest, pool: fake })).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
    expect(asked).toEqual([]);
  }
  // Our sample pool on testnet is not in the list. But a share token that is real money is refused there too.
  const sample = { ...pool, address: place(1), shareToken: place(2), staking: place(3) };
  await expect(planPhoenixRewards(phoenix().server, Networks.TESTNET, sample, owner)).resolves.toBeUndefined();
  await expect(planPhoenixRewards(phoenix().server, Networks.TESTNET, { ...sample, shareToken: xlm }, owner)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
});

test('when Phoenix cannot pay the rewards, the way out stays open and we say it', async () => {
  const { server } = phoenix({ rewards: [[pho, 12n]], noClaim: true });
  expect(await planPhoenixRewards(server, Networks.PUBLIC, pool, owner)).toMatchObject({ refused: 'Error(Contract, #10)' });
  await expect(preparePhoenixRewards(server, Networks.PUBLIC, pool, owner, 1000n)).rejects.toMatchObject({ code: 'TRIAL_FAILED' });
  await expect(preparePhoenixExit(server, await planPhoenixExit(server, Networks.PUBLIC, staked!), { giveUpRewards: true })).resolves.toMatchObject({ transaction: expect.anything() });
  // Pressed twice: the second time nothing waits any more, so there is nothing to sign.
  await expect(preparePhoenixRewards(phoenix().server, Networks.PUBLIC, pool, owner, 1000n)).rejects.toMatchObject({ code: 'BAD_PLAN' });
});

test('a price that rises by more than a tenth needs a new yes', async () => {
  const { server } = phoenix({ rewards: [[pho, 12n]], sleeps: 9_0000000n }), take = (shown: bigint) => preparePhoenixRewards(server, Networks.PUBLIC, pool, owner, shown);
  await expect(take(8_3000000n)).resolves.toMatchObject({ waking: 9_0000000n });
  await expect(take(8_0000000n)).rejects.toMatchObject({ code: 'COST_TOO_HIGH' });
});

test('one connection alone cannot hide rewards, or invent some', async () => {
  const honest = phoenix({ rewards: [[pho, 12n]] }).server, hides = phoenix().server, silent = phoenix({ rewards: 'broken' }).server;
  const planned = await planPhoenixExit(hides, Networks.PUBLIC, staked!), go = (...others: Reader[]) => preparePhoenixExit(hides, planned, { others });
  await expect(go(honest)).rejects.toMatchObject({ code: 'REWARDS_FIRST' });
  await expect(go(silent, honest)).rejects.toMatchObject({ code: 'REWARDS_FIRST' });
  await expect(go(silent)).rejects.toMatchObject({ code: 'NO_CONNECTION' });
  await expect(go(silent, hides)).resolves.toMatchObject({ transaction: expect.anything() });
  // Phoenix pays only PHO. With another token somebody could make a wallet accept a "USDC" of their own.
  await expect(planPhoenixRewards(phoenix({ rewards: [[pho, 12n], [place(7), 5000n]] }).server, Networks.PUBLIC, pool, owner)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
});
