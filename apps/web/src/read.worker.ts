// Reads from Stellar in its own thread, so that the page never stops for it, not even on a weak phone.
import { Networks, StrKey } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, Stop, balanceOf, checkWallet, holdings, phoenixAllPools, phoenixDeposits, phoenixParts, phoenixPool, phoenixPools, phoenixRewards, phoenixTotal, phoenixWorth, planPhoenixExit, planPhoenixRewards, readThrough, readToken, stellarTime, tryLeavingApp, tryLeavingPhoenix, walletType,
  type Holding, type Pool,
} from '@outlive/core';
import { MAINNET, NETWORK, SAMPLE, SAMPLE_POOL } from '@outlive/ui/network';
import type { Ask, Claim, Exit, Inside, Leaving, Looked, Part, Reply } from './live';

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
    Promise.all([inside(mainnet, Networks.PUBLIC), phoenixAllPools(mainnet).then(({ pools, emptied, missing }) => { unread += missing; return Promise.all([
      phoenixDeposits(mainnet, pools, address, undefined, () => { unread++; }),
      Promise.all(emptied.map((p) => phoenixRewards(mainnet, Networks.PUBLIC, p, address).catch(() => { unread++; return []; }))),
    ]); })]).then(([found, [deposits, rewards]]) => ({
      ...found, deposits: deposits.map((d) => parts(d.pool, d.worth)),
      rewards: rewards.flat().filter((r) => r.amount > 0n).map((r) => ({ code: codeOf(r.token), amount: r.amount })), unread,
    })),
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
  const all = sample ? phoenixPool(server, network, SAMPLE_POOL.pool).then((p) => ({ pools: [p], emptied: [], missing: 0 })) : phoenixAllPools(server);
  /** Would the person pay more than they get? Only when Phoenix's own pools say a price for everything. */
  const loses = async (gets: { token: string; amount: bigint }[], cost: bigint) => {
    if (sample) return false;
    const worth = phoenixWorth((await all).pools), values = gets.filter((g) => g.amount > 0n).map((g) => worth(g.token, g.amount)), price = worth(xlm, cost);
    return price !== undefined && values.every((w) => w !== undefined) && values.reduce<bigint>((sum, w) => sum + w!, 0n) < price;
  };
  /** What waits in one pool. It is the same for every part of this pool, so we ask once. */
  const claims = new Map<string, Promise<Claim | undefined>>();
  const claimIn = (pool: Pool) => {
    const asked = claims.get(pool.address) ?? planPhoenixRewards(server, network, pool, address).then(async (claim) => claim && {
      cost: claim.cost, waking: claim.waking, ...(claim.refused && { refused: claim.refused }), loses: await loses(claim.rewards, claim.cost),
      owed: await Promise.all(claim.rewards.map(async ({ token, amount }) => {
        const known = await readToken(server, network, token);
        return { code: known?.code ?? codeOf(token), token, amount, decimals: known?.decimals ?? 7, accepted: token !== claim.closed };
      })),
    });
    claims.set(pool.address, asked);
    return asked;
  };
  const [{ deposits, emptied }, balance] = await Promise.all([
    all.then(async ({ pools, emptied: old, missing }) => {
      unread += missing;
      const look = () => { let silent = 0; return phoenixDeposits(server, pools, address, network, () => { silent++; }).then((deposits) => ({ deposits, silent })); };
      let found = await look();
      // In the sample we know that something is there. A connection can be some seconds behind.
      for (let i = 0; sample && i < 5 && !found.deposits.length; i++) { await new Promise((ok) => setTimeout(ok, 1500)); found = await look(); }
      unread += found.silent;
      return { emptied: old, deposits: found.deposits };
    }),
    balanceOf(server, network, xlm, address),
  ]);
  tell({ is: 'news', deposits: deposits.map((d) => parts(d.pool, d.worth)) });
  const nameOf = (pool: Pool) => pool.holds.map((h) => codeOf(h.token)) as [string, string];
  const exits = await Promise.all(deposits.flatMap((d) => phoenixParts(d, address)).map(async (part): Promise<Exit> => {
    const names = nameOf(part.pool);
    try {
      const [plan, claim] = await Promise.all([planPhoenixExit(server, network, part), part.stakedSince === undefined ? undefined : claimIn(part.pool)]);
      const gets = part.pool.holds.map((h, i) => ({ token: h.token, amount: plan.receives[i]! }));
      return { part, names, plan, loses: await loses(gets, plan.cost), ...(claim && { claim }) };
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      return { part, names, stopped: { code: e.code, detail: e.detail ?? e.message } };
    }
  }));
  // Phoenix has emptied a pool, but it still owes rewards there.
  const left = await Promise.all(emptied.map(async (pool): Promise<Exit[]> => {
    try {
      const claim = await claimIn(pool);
      return claim ? [{ part: { pool, owner: address, shares: 0n }, names: nameOf(pool), claim }] : [];
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      unread++;
      return [];
    }
  }));
  exits.push(...left.flat());
  // What pays off comes first. A part that costs more than it brings, or that does not work now, must not stand in the way.
  const rank = (e: Exit) => (e.stopped ? 2 : (e.plan ? e.loses : e.claim?.loses) ? 1 : 0);
  exits.sort((a, b) => rank(a) - rank(b));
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
