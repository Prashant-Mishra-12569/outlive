// Stellar testnet for the demo and the checks. Public connections do fail
// sometimes, so everything here asks again before it gives up.
import { rpc } from '@stellar/stellar-sdk';
import { Plain, again, must } from './start.mjs';

export const RPC = 'https://soroban-testnet.stellar.org';
export const HORIZON = 'https://horizon-testnet.stellar.org';
/** Only to read our few transactions with real money. Nothing here ever sends one. */
export const MAINNET = { HORIZON: 'https://horizon.stellar.org', RPC: 'https://mainnet.sorobanrpc.com' };
export const FRIENDBOT = 'https://friendbot.stellar.org';
/** Asked only when Stellar does not answer, to tell a dead internet line from a busy Stellar. */
const SOMEONE_ELSE = 'https://registry.npmjs.org/-/ping';

export const txLink = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const xlm = (n) => `${n / 10_000_000n}.${String(n % 10_000_000n).padStart(7, '0')}`;

export const NO_INTERNET = 'We cannot reach the internet. Check your connection, then run this again.';
export const NO_STELLAR = 'Your internet works, but Stellar testnet does not answer right now. Wait a few minutes, then run this again.';
export const NO_TEST_MONEY = 'Friendbot does not answer right now. It gives out the free test money, and without it there is nothing to rescue. Wait a few minutes, then run this again.';

/** Is Stellar there? If not, says whose fault it is. */
export async function checkConnection({ get = fetch, tries = 3, pause = 1000 } = {}) {
  const answers = (url, options) => get(url, { ...options, signal: AbortSignal.timeout(10_000) });
  try {
    await again(async () => {
      const res = await answers(RPC, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
      });
      must(res.ok && (await res.json()).result?.status === 'healthy', `answered ${res.status}`);
    }, { tries, pause });
  } catch {
    const online = await Promise.any([HORIZON, SOMEONE_ELSE].map((url) => answers(url))).then(() => true, () => false);
    throw new Plain(online ? NO_STELLAR : NO_INTERNET);
  }
}

/** Free test money from Friendbot for one new account. */
export async function fund(address, { get = fetch, tries = 4, pause = 2000, note } = {}) {
  try {
    await again(async () => {
      const res = await get(`${FRIENDBOT}?addr=${address}`, { signal: AbortSignal.timeout(20_000) });
      // It may have worked the first time, and only the answer got lost.
      if (!res.ok) must(/already/i.test(await res.text()), `answered ${res.status}`);
    }, { tries, pause, note });
  } catch { throw new Plain(NO_TEST_MONEY); }
}

/** A connection that asks again when it breaks. A clear "not found" is an answer, not a break. */
export function patient(server) {
  return new Proxy(server, {
    get(target, name) {
      const value = target[name];
      if (typeof value !== 'function') return value;
      return (...args) => again(async () => value.apply(target, args), { giveUp: (e) => /not found/i.test(e?.message) });
    },
  });
}
export const testnet = () => patient(new rpc.Server(RPC));

/** After Friendbot said yes, it can take a moment until this connection knows the account. */
export const accountReady = (server, address) => again(() => server.getAccount(address), { tries: 10, pause: 500 });
