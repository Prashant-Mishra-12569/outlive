import {
  Address, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, Stop, acceptToken, balanceOf, connect, outcome, phoenixDeposits, phoenixPool, preparePhoenixExit, preparePhoenixRewards, send, type PhoenixPart, type PhoenixPlan,
} from '@outlive/core';
import { MAINNET, NETWORK, SAMPLE_POOL } from '@outlive/ui';
import type { NewWallet } from './new-wallet';
import { untilSure } from './Unsure';

/** No lines: the exit worked, but the balances could not be read afterwards. */
export interface Left { hash: string; cost: bigint; lines: { before: bigint; after: bigint }[] }

const net = (passphrase: string) => (passphrase === MAINNET.passphrase ? MAINNET : NETWORK);

/** The person's own wallet signs and pays. The call goes to Phoenix's own contract, and ours is not in between. */
export async function leavePhoenix(plan: PhoenixPlan, wallet: NewWallet, giveUpRewards: boolean, say: (doing: string) => void): Promise<Left> {
  if (wallet.address !== plan.owner) throw new Stop('BAD_PLAN', 'This plan is for another address.');
  const { rpc: lines } = net(plan.networkPassphrase), server = await connect(lines);
  // Somebody else must say too that no rewards wait. Our first connection may be one of them, and then two others are left.
  const others = lines.length > 1 ? lines.filter((url) => new URL(url).host !== server.serverURL.host).map((url) => new rpc.Server(url)) : [];
  const read = () => Promise.all(plan.pool.holds.map((h) => balanceOf(server, plan.networkPassphrase, h.token, plan.owner).then((b) => b ?? 0n)));
  const [{ transaction }, before] = await Promise.all([preparePhoenixExit(server, plan, { giveUpRewards, others }), read()]);
  say(`Look at ${wallet.name}. It asks you to approve.`);
  const signed = await wallet.sign(transaction);
  say('Sending it to Stellar and waiting until it is final…');
  return untilSure(() => send(server, signed), () => outcome(server, signed, 10), async ({ hash, cost }) => {
    const after = await read().catch(read).catch(() => undefined);
    return { hash, cost, lines: !after ? [] : before.map((b, i) => ({ before: b, after: after[i]! })) };
  });
}

/** Takes what Phoenix owes for the stakes in this pool. Phoenix forgets it when a stake ends, so this comes before the exit. */
export async function takeRewards({ pool, owner }: PhoenixPart, cost: bigint, passphrase: string, wallet: NewWallet, say: (doing: string) => void): Promise<{ hash: string }> {
  if (wallet.address !== owner) throw new Stop('BAD_PLAN', 'This plan is for another address.');
  const server = await connect(net(passphrase).rpc);
  const { transaction } = await preparePhoenixRewards(server, passphrase, pool, owner, cost);
  say(`Look at ${wallet.name}. It asks you to approve.`);
  const signed = await wallet.sign(transaction);
  say('Sending it to Stellar and waiting until it is final…');
  return untilSure(() => send(server, signed), () => outcome(server, signed, 10), async ({ hash }) => ({ hash }));
}

/** The wallet says yes to a token, so that a pool can pay it. */
export async function accept(token: string, wallet: NewWallet, passphrase: string): Promise<void> {
  const server = await connect(net(passphrase).rpc);
  const { transaction } = await acceptToken(server, passphrase, token, wallet.address);
  await send(server, await wallet.sign(transaction));
}

const PUT = 100_0000000n;
/** Puts test money into the sample pool, the way a person did it on Phoenix's website: change a part, deposit both, stake. */
export async function depositSample(wallet: NewWallet, say: (doing: string) => void): Promise<void> {
  const server = await connect(NETWORK.rpc), me = Address.fromString(wallet.address).toScVal(), none = xdr.ScVal.scvVoid();
  const pool = await phoenixPool(server, NETWORK.passphrase, SAMPLE_POOL.pool);
  if ((await phoenixDeposits(server, [pool], wallet.address, NETWORK.passphrase)).length) return;
  const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
  const xlm = KNOWN_TOKENS[NETWORK.passphrase]!.find((t) => t.code === 'XLM')!.contract;
  const call = async (method: string, ...args: xdr.ScVal[]) => {
    const built = new TransactionBuilder(await server.getAccount(wallet.address), { fee: '10000', networkPassphrase: NETWORK.passphrase })
      .addOperation(new Contract(pool.address).call(method, ...args)).setTimeout(120).build();
    return send(server, await wallet.sign(await server.prepareTransaction(built)));
  };
  say('1 of 3: your wallet accepts the token SAMPLE…');
  await accept(SAMPLE_POOL.token, wallet, NETWORK.passphrase);
  say('2 of 3: it changes 100 test XLM into SAMPLE…');
  const swapped = await call('swap', me, Address.fromString(xlm).toScVal(), whole(PUT), none, none, none, none);
  const got = scValToNative(swapped.value!) as bigint;
  say('3 of 3: it deposits both and stakes them…');
  const [a, b] = pool.holds.map((h) => whole(h.token === xlm ? PUT : got));
  await call('provide_liquidity', me, a!, none, b!, none, none, none, xdr.ScVal.scvBool(true));
}
