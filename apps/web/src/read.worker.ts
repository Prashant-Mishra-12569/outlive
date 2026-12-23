// Reads from Stellar in its own thread, so that the page never stops for it, not even on a weak phone.
import { Networks, StrKey } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, Stop, balanceOf, holdings, phoenixDeposits, phoenixPools, phoenixTotal, readThrough, readToken, tryLeavingApp, tryLeavingPhoenix, walletType,
  type Holding, type Pool,
} from '@outlive/core';
import { NETWORK, SAMPLE } from '@outlive/ui/network';
import type { Ask, Inside, Looked, Part, Reply } from './live';

/** Everything on the home page is read by the browser itself, from these public connections. The third one is a spare. */
const mainnet = readThrough(['https://mainnet.sorobanrpc.com', 'https://rpc.lightsail.network', 'https://soroban-rpc.mainnet.stellar.gateway.fm']);
const testnet = readThrough(NETWORK.rpc);

const codes = new Map(Object.values(KNOWN_TOKENS).flat().map((t) => [t.contract, t.code]));
const codeOf = (contract: string) => codes.get(contract) ?? 'another token';
/** The two tokens of a pool with these amounts. */
const parts = (pool: Pool, amounts: readonly bigint[]): Part[] => pool.holds.map((h, i) => ({ code: codeOf(h.token), amount: amounts[i]! }));

/** Reads Phoenix's pools, then tries a small exit from each one and tells about every answer at once. */
async function askPhoenix(tell: (news: Reply & { is: 'news' }) => void): Promise<void> {
  const pools = await phoenixPools(mainnet);
  tell({ is: 'news', pools: pools.map((p) => parts(p, p.holds.map((h) => h.amount))), dollars: phoenixTotal(pools) / 10_000_000n });
  await Promise.all(pools.map(async (pool, i) => tell({ is: 'news', pool: i, trial: await tryLeavingPhoenix(mainnet, pool) })));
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
  const [real, test] = await Promise.allSettled([
    Promise.all([inside(mainnet, Networks.PUBLIC), phoenixPools(mainnet).then((pools) => phoenixDeposits(mainnet, pools, address))])
      .then(([found, deposits]) => ({ ...found, deposits: deposits.map((d) => parts(d.pool, d.worth)) })),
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

const page = self as unknown as { postMessage(answer: { id: number; reply: Reply }): void; onmessage: (e: { data: { id: number; ask: Ask } }) => void };
page.onmessage = ({ data: { id, ask } }) => {
  const say = (reply: Reply) => page.postMessage({ id, reply });
  const work = {
    phoenix: () => askPhoenix(say),
    inside: (a: Ask & { what: 'inside' }) => lookInside(a.address),
    token: (a: Ask & { what: 'token' }) => lookForToken(a.address, a.token),
    sample: () => trySample(say),
  }[ask.what](ask as never) as Promise<unknown>;
  work.then((value) => say({ is: 'done', value }), (e: unknown) => say({
    is: 'failed', message: e instanceof Error ? e.message : 'That did not work. Try again.', ...(e instanceof Stop && e.detail && { detail: e.detail }),
  }));
};
