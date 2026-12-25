import { rpc } from '@stellar/stellar-sdk';
import { inTime, pause } from './connection.js';
import { Stop } from './errors.js';

/**
 * The first `count` connections that answer. For real money that is two, each run by somebody else, so that one
 * wrong or dishonest connection is noticed.
 */
export async function connectTo(urls: readonly string[], count: number): Promise<rpc.Server[]> {
  if (new Set(urls.map((u) => new URL(u).host)).size < count) throw new Error('Not enough different connections in our settings.');
  for (let round = 0; round < 3; round++) {
    if (round > 0) await pause(700 * round);
    const all = await Promise.all(urls.map(async (url) => {
      const server = new rpc.Server(url);
      return inTime(server.getHealth(), 8000).then((h) => (h.status === 'healthy' ? [server] : []), () => []);
    }));
    const there = all.flat();
    if (there.length >= count) return there.slice(0, count);
  }
  throw count > 1 ? new Stop('TOO_FEW_CONNECTIONS', 'We need two connections to Stellar that work, and could not find them. Nothing moved.')
    : new Stop('NO_CONNECTION', 'No Stellar connection answered. Check your internet and try again.');
}

const written = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (
  typeof v === 'bigint' ? `${v}n` : v instanceof Uint8Array ? [...v] : v === undefined ? 'nothing' : v));

/**
 * Asks every connection the same question and gives the answer only when all say the same. One can be a few
 * seconds behind the other, so we ask three times before we stop.
 */
export async function allSay<T>(servers: readonly rpc.Server[], question: (server: rpc.Server) => Promise<T>, wait = 2500): Promise<T> {
  if (!servers.length) throw new Error('No connection to ask.');
  let said: string[] = [];
  for (let i = 0; i < 3; i++) {
    if (i > 0) await pause(wait);
    const answers = await Promise.all(servers.map(question));
    said = answers.map(written);
    if (said.every((s) => s === said[0])) return answers[0]!;
  }
  throw new Stop('NOT_AGREED', 'Two connections to Stellar do not say the same, so we stopped. Nothing moved.', said.join(' / ').slice(0, 300));
}
