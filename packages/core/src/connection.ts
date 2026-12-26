import {
  Account, Contract, TransactionBuilder, rpc, scValToNative, type SorobanDataBuilder, type xdr,
} from '@stellar/stellar-sdk';
import { Stop } from './errors.js';

/** Any valid address will do for reading: nothing is signed, sent or paid. */
export const READER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

export const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** A connection that says nothing for this long counts as broken. */
export async function inTime<T>(answer: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([answer, new Promise<never>((_, no) => {
      timer = setTimeout(() => no(new Error('no answer in time')), ms);
    })]);
  } finally { clearTimeout(timer); }
}

/** What a connection gave us instead of an answer. Some of them throw a plain object, and that has no message. */
export const whyOf = (e: unknown): string => (e instanceof Error ? e.message : JSON.stringify(e) ?? String(e)).slice(0, 300);
export const notWell = (e: unknown): Stop => new Stop('NO_CONNECTION', 'A connection to Stellar did not answer properly, so we stopped. Nothing moved. Try again in a few seconds.', whyOf(e));
/** A public connection sometimes answers "too busy" for a moment. So we ask again before we give up. A Stop is a real answer and counts at once. */
export async function patient<T>(ask: () => Promise<T>, wait = 1500): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await ask(); } catch (e) {
      if (e instanceof Stop && e.code !== 'NO_CONNECTION') throw e;
      if (i === 4) throw e instanceof Stop ? e : notWell(e);
    }
    await pause(wait * i);
  }
}

/** The first connection that answers. A weak line drops a question now and then, so we ask everyone three times. */
export async function connect(urls: readonly string[]): Promise<rpc.Server> {
  for (let round = 0; round < 3; round++) {
    if (round > 0) await pause(700 * round);
    for (const url of urls) {
      const server = new rpc.Server(url);
      try {
        if ((await inTime(server.getHealth(), 8000)).status === 'healthy') return server;
      } catch { /* try the next one */ }
    }
  }
  throw new Stop('NO_CONNECTION', 'No Stellar connection answered. Check your internet and try again.');
}

export type Clock = Pick<rpc.Server, 'getLatestLedger'>;
const DAY = 24 * 60 * 60;
/** The time on Stellar, in seconds. The clock of a computer can be wrong, and then the contract would refuse the deadline. */
export async function stellarTime(server: Clock, here = Date.now() / 1000): Promise<number> {
  const time = Number((await server.getLatestLedger()).closeTime);
  // A few hours can be a wrong clock. More than a day looks like a connection that wants an approval for later.
  if (!(Math.abs(time - here) < DAY)) throw new Stop('WRONG_CLOCK', 'The time on Stellar and on this computer are more than a day apart. Nothing moved.', `Stellar ${time}, here ${Math.round(here)}`);
  return time;
}

export type Line = Pick<rpc.Server, 'simulateTransaction' | 'getLedgerEntries' | 'getLatestLedger'>;
export type Reader = Pick<Line, 'simulateTransaction'>;

const PATIENCE = 12_000;
const TRIES = 5;

/**
 * Many questions through a few public connections. Each one gets only a few
 * questions at a time, because they answer "queue full" to more. A question
 * that fails goes to the connection with the least trouble so far. The third
 * one and later are spares: they wait until the first two have trouble.
 */
export function readThrough(connections: readonly (string | Line)[], atOnce = 4): Line {
  const lines = connections.map((c, i) => ({
    server: typeof c === 'string' ? new rpc.Server(c) : c, busy: 0, trouble: i < 2 ? 0 : 1,
  }));
  const waiting: (() => void)[] = [];
  const free = async () => {
    for (;;) {
      const least = Math.min(...lines.map((l) => l.trouble));
      const line = lines.filter((l) => l.trouble === least && l.busy < atOnce).sort((a, b) => a.busy - b.busy)[0];
      // Take the place in the same moment, or all the others would see it free too.
      if (line) { line.busy++; return line; }
      await new Promise<void>((ok) => waiting.push(ok));
    }
  };
  const ask = async <T>(question: (server: Line) => Promise<T>): Promise<T> => {
    let last: unknown;
    for (let i = 0; i < TRIES; i++) {
      if (i > 0) await pause(250 * i);
      const line = await free();
      try {
        return await inTime(question(line.server), PATIENCE);
      } catch (e) {
        last = e;
        line.trouble++;
      } finally {
        line.busy--;
        // Everyone looks again, because the least troubled connection may be another one now.
        waiting.splice(0).forEach((go) => go());
      }
    }
    const why = last instanceof Error ? last.message : JSON.stringify(last);
    throw new Stop('NO_CONNECTION', 'Stellar does not answer right now. Check your internet and try again.', why);
  };
  return {
    simulateTransaction: (...a) => ask((s) => s.simulateTransaction(...a)),
    getLedgerEntries: (...a) => ask((s) => s.getLedgerEntries(...a)),
    getLatestLedger: () => ask((s) => s.getLatestLedger()),
  };
}

const question = (networkPassphrase: string, contract: string, method: string, args: readonly xdr.ScVal[]) =>
  new TransactionBuilder(new Account(READER, '0'), { fee: '100', networkPassphrase })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(30)
    .build();

/** Tries a call without sending it. Says if it works, what it gives, what it costs, who would have to approve it and what it uses. */
export async function tryCall(
  server: Reader, networkPassphrase: string, contract: string, method: string, ...args: xdr.ScVal[]
): Promise<{ gives: unknown; cost: bigint; auth: xdr.SorobanAuthorizationEntry[]; uses: SorobanDataBuilder } | { refused: string }> {
  const sim = await server.simulateTransaction(question(networkPassphrase, contract, method, args));
  if (rpc.Api.isSimulationError(sim)) return { refused: sim.error };
  if (!sim.result) return { refused: 'no result' };
  const waking = rpc.Api.isSimulationRestore(sim) ? BigInt(sim.restorePreamble.minResourceFee) : 0n;
  return { gives: scValToNative(sim.result.retval) as unknown, cost: BigInt(sim.minResourceFee) + waking + 100n, auth: sim.result.auth, uses: sim.transactionData };
}

/**
 * Reads from a contract. Returns undefined when the contract itself says no.
 * A broken connection still throws, so it is never mistaken for an answer.
 */
export async function view(
  server: Reader,
  networkPassphrase: string,
  contract: string,
  method: string,
  ...args: xdr.ScVal[]
): Promise<unknown> {
  const sim = await server.simulateTransaction(question(networkPassphrase, contract, method, args));
  if (rpc.Api.isSimulationError(sim) || !sim.result) return undefined;
  return scValToNative(sim.result.retval) as unknown;
}
