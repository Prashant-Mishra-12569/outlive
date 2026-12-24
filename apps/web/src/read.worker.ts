// Reads from Stellar in its own thread, so that the page never stops for it, not even on a weak phone.
import { Networks, StrKey } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, Stop, balanceOf, checkWallet, holdings, phoenixDeposits, phoenixParts, phoenixPool, phoenixPools, phoenixTotal, planPhoenixExit, readThrough, readToken, stellarTime, tryLeavingApp, tryLeavingPhoenix, walletType,
  type Holding, type Pool,
} from '@outlive/core';
import { MAINNET, NETWORK, SAMPLE, SAMPLE_POOL } from '@outlive/ui/network';
import type { Ask, Inside, Leaving, Looked, Owed, Part, Reply } from './live';

/** Everything on the home page is read by the browser itself, from these public connections. The third one is a spare. */
const mainnet = readThrough(MAINNET.rpc);
const testnet = readThrough(NETWORK.rpc);

const codes = new Map(Object.values(KNOWN_TOKENS).flat().map((t) => [t.contract, t.code]));
codes.set(SAMPLE_POOL.token, 'SAMPLE');
const codeOf = (contract: string) => codes.get(contract) ?? 'another token';
/** The two tokens of a pool with these amounts. */
const parts = (pool: Pool, amounts: readonly bigint[]): Part[] => pool.holds.map((h, i) => ({ code: codeOf(h.token), amount: amounts[i]! }));

/** Reads Phoenix's pools, then tries a small exit from each one and tells about every answer at once. */
async function askPhoenix(tell: (news: Reply & { is: 'news' }) => void): Promise<void> {
  const [pools, now] = await Promise.all([phoenixPools(mainnet), stellarTime(mainnet)]);
  tell({ is: 'news', pools: pools.map((p) => parts(p, p.holds.map((h) => h.amount))), dollars: phoenixTotal(pools) / 10_000_000n });
  await Promise.all(pools.map(async (pool, i) => tell({ is: 'news', pool: i, trial: await tryLeavingPhoenix(mainnet, pool, now) })));
}

const isAddress = (text: string) => StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text);

async function lookInside(address: string): Promise<Looked | 'mistake'> {
  if (!isAddress(address)) return 'mistake';
  const inside = async (server: typeof mainnet, network: string): Promise<Inside> => {
    const [type, tokens] = await Promise.all([
      address.startsWith('C') ? walletType(server, address) : 'none' as const,
      holdings(server, network, address, KNOWN_TOKENS[network]!),
    ]);
    return { type, tokens };
  };
  let unread = 0;
  const [real, test] = await Promise.allSettled([
    Promise.all([inside(mainnet, Networks.PUBLIC), phoenixPools(mainnet).then((pools) => phoenixDeposits(mainnet, pools, address, undefined, () => { unread++; }))])
      .then(([found, deposits]) => ({ ...found, deposits: deposits.map((d) => parts(d.pool, d.worth)), unread })),
    inside(testnet, NETWORK.passphrase),
  ]);
  if (real.status === 'rejected' && test.status === 'rejected') throw real.reason;
  return { ...(real.status === 'fulfilled' && { real: real.value }), ...(test.status === 'fulfilled' && { test: test.value }) };
}

/** Looks for one more token, that the person knows by its address. */
async function lookForToken(address: string, contract: string): Promise<{ net: 'real' | 'test'; token: Holding }[]> {
  if (!StrKey.isValidContract(contract)) throw new Error('A token address starts with C and has 56 letters and numbers.');
  const both = await Promise.all(([['real', mainnet, Networks.PUBLIC], ['test', testnet, NETWORK.passphrase]] as const).map(async ([net, server, network]) => {
    const token = await readToken(server, network, contract);
    const amount = token && await balanceOf(server, network, contract, address);
    return token ? [{ net, token: { ...token, amount: amount ?? 0n } }] : [];
  }));
  const found = both.flat();
  if (!found.length) throw new Error('There is no token at this address.');
  return found;
}

/** Tries to leave our sample app, with the test money that is inside. */
const trySample = (tell: (news: Reply & { is: 'news' }) => void) => tryLeavingApp(
  testnet, { networkPassphrase: NETWORK.passphrase, exitContract: NETWORK.exitContract, app: SAMPLE.app, token: SAMPLE.token },
  SAMPLE.saver, (inside) => tell({ is: 'news', inside }),
);

/** What one address has in Phoenix, or in our sample pool, and a trial exit for each part of it. */
async function askLeaving(address: string, sample: boolean, tell: (news: Reply & { is: 'news' }) => void): Promise<Leaving | 'mistake'> {
  if (!isAddress(address)) return 'mistake';
  const [server, network] = sample ? [testnet, NETWORK.passphrase] : [mainnet, MAINNET.passphrase];
  const xlm = KNOWN_TOKENS[network]!.find((t) => t.code === 'XLM')!.contract;
  let unread = 0;
  const [deposits, balance] = await Promise.all([
    (sample ? phoenixPool(server, network, SAMPLE_POOL.pool).then((p) => [p]) : phoenixPools(server)).then((pools) => phoenixDeposits(server, pools, address, network, () => { unread++; })),
    balanceOf(server, network, xlm, address),
  ]);
  tell({ is: 'news', deposits: deposits.map((d) => parts(d.pool, d.worth)) });
  const exits = await Promise.all(deposits.flatMap((d) => phoenixParts(d, address)).map(async (part) => {
    const names = part.pool.holds.map((h) => codeOf(h.token)) as [string, string];
    try {
      const plan = await planPhoenixExit(server, network, part);
      // Phoenix sends every kind of reward in one go, also an amount of zero. So we look at all of them as soon as one waits.
      const owed = !plan.rewards.some((r) => r.amount > 0n) ? [] : await Promise.all(plan.rewards.map(async ({ token, amount }): Promise<Owed> => {
        const [known, held] = await Promise.all([readToken(server, network, token), balanceOf(server, network, token, address)]);
        return { code: known?.code ?? codeOf(token), token, amount, decimals: known?.decimals ?? 7, accepted: held !== undefined };
      }));
      return { part, names, plan, ...(owed.length && { owed }) };
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      return { part, names, stopped: { code: e.code, detail: e.detail ?? e.message } };
    }
  }));
  return { deposits: deposits.map((d) => parts(d.pool, d.worth)), exits, xlm: balance ?? 0n, unread };
}

/** "If you shut down, can your users leave?" Finds out by itself which network the wallet is on. */
const checkOne = (address: string) => checkWallet(address, [
  { name: 'testnet', passphrase: NETWORK.passphrase, server: testnet, rescueContract: NETWORK.rescueContract },
  { name: 'mainnet', passphrase: MAINNET.passphrase, server: mainnet },
]);

const page = self as unknown as { postMessage(answer: { id: number; reply: Reply }): void; onmessage: (e: { data: { id: number; ask: Ask } }) => void };
page.onmessage = ({ data: { id, ask } }) => {
  const say = (reply: Reply) => page.postMessage({ id, reply });
  const work = {
    phoenix: () => askPhoenix(say),
    inside: (a: Ask & { what: 'inside' }) => lookInside(a.address),
    token: (a: Ask & { what: 'token' }) => lookForToken(a.address, a.token),
    sample: () => trySample(say),
    leaving: (a: Ask & { what: 'leaving' }) => askLeaving(a.address, a.sample, say),
    check: (a: Ask & { what: 'check' }) => checkOne(a.address),
  }[ask.what](ask as never) as Promise<unknown>;
  work.then((value) => say({ is: 'done', value }), (e: unknown) => say({
    is: 'failed', message: e instanceof Error ? e.message : 'That did not work. Try again.', ...(e instanceof Stop && e.detail && { detail: e.detail }),
  }));
};
