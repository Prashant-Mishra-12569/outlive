import {
  Address, Contract, TransactionBuilder, nativeToScVal, rpc, xdr,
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

/** A public connection is sometimes too busy for one question. Before anything is signed, asking again is harmless. A real "no" stops at once. */
async function patient<T>(ask: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await ask(); } catch (e) {
      if (e instanceof Stop) throw e;
      if (i === 4) throw new Stop('NO_CONNECTION', 'Stellar is too busy right now. Nothing moved. Try again in a minute.', e instanceof Error ? e.message : JSON.stringify(e));
      await new Promise((ok) => setTimeout(ok, 800 * i));
    }
  }
}

/** The person's own wallet signs and pays. The call goes to Phoenix's own contract, and ours is not in between. */
export async function leavePhoenix(plan: PhoenixPlan, wallet: NewWallet, giveUpRewards: boolean, say: (doing: string) => void): Promise<Left> {
  if (wallet.address !== plan.owner) throw new Stop('BAD_PLAN', 'This plan is for another address.');
  const { rpc: lines } = net(plan.networkPassphrase), server = await connect(lines);
  // Somebody else must say too that no rewards wait. Our first connection may be one of them, and then two others are left.
  const others = lines.length > 1 ? lines.filter((url) => new URL(url).host !== server.serverURL.host).map((url) => new rpc.Server(url)) : [];
  const read = () => Promise.all(plan.pool.holds.map((h) => balanceOf(server, plan.networkPassphrase, h.token, plan.owner).then((b) => b ?? 0n)));
  const [{ transaction }, before] = await Promise.all([patient(() => preparePhoenixExit(server, plan, { giveUpRewards, others })), patient(read)]);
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
  const { transaction } = await patient(() => preparePhoenixRewards(server, passphrase, pool, owner, cost));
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

/** Our sample pool is small, and everybody shares it. More than this would move its price for the next person. */
const PUT = 10_0000000n;
/**
 * Puts test money into the sample pool, the way a person did it on Phoenix's website: change a part, deposit both, stake.
 * A trial fixes the exact amounts. When somebody else uses the pool in the same second, Stellar refuses them, so each
 * step is tried again with new amounts. After a stop it goes on where it was.
 */
export async function depositSample(wallet: NewWallet, say: (doing: string) => void): Promise<void> {
  const server = await connect(NETWORK.rpc), me = Address.fromString(wallet.address).toScVal(), none = xdr.ScVal.scvVoid();
  const pool = await phoenixPool(server, NETWORK.passphrase, SAMPLE_POOL.pool);
  if ((await phoenixDeposits(server, [pool], wallet.address, NETWORK.passphrase)).length) return;
  const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
  const xlm = KNOWN_TOKENS[NETWORK.passphrase]!.find((t) => t.code === 'XLM')!.contract;
  const again = async <T>(step: () => Promise<T>): Promise<T> => {
    for (let i = 1; ; i++) {
      try { return await step(); } catch (e) {
        if (i === 5) throw new Stop('SEND_FAILED', 'Other people are using the sample pool right now. Your test money is safe. Try again.', e instanceof Stop ? `${e.code}: ${e.detail ?? e.message}` : String(e));
        // Not always the same pause, or two people would meet again and again.
        await new Promise((ok) => setTimeout(ok, 500 + Math.random() * 1500 * i));
      }
    }
  };
  const call = (method: string, args: () => Promise<xdr.ScVal[]> | xdr.ScVal[]) => again(async () => {
    const built = new TransactionBuilder(await server.getAccount(wallet.address), { fee: '10000', networkPassphrase: NETWORK.passphrase })
      .addOperation(new Contract(pool.address).call(method, ...await args())).setTimeout(120).build();
    return send(server, await wallet.sign(await server.prepareTransaction(built)));
  });
  say('1 of 3: your wallet accepts the token SAMPLE…');
  await again(() => accept(SAMPLE_POOL.token, wallet, NETWORK.passphrase));
  const holds = async () => await balanceOf(server, NETWORK.passphrase, SAMPLE_POOL.token, wallet.address) ?? 0n;
  say('2 of 3: it changes 10 test XLM into SAMPLE…');
  if (!await holds()) await call('swap', () => [me, Address.fromString(xlm).toScVal(), whole(PUT), none, none, none, none]);
  say('3 of 3: it deposits both and stakes them…');
  await call('provide_liquidity', async () => {
    const got = await holds(), [a, b] = pool.holds.map((h) => whole(h.token === xlm ? PUT : got));
    return [me, a!, none, b!, none, none, none, xdr.ScVal.scvBool(true)];
  });
}
