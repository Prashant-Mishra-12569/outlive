import { TransactionBuilder, rpc, type Transaction, type xdr } from '@stellar/stellar-sdk';
import { inTime, pause } from './connection.js';
import { Stop } from './errors.js';
import { hex } from './find.js';

/** A rescue costs less than 1 XLM. A connection that asks for more than this is broken, or not honest. */
const MOST = 5_0000000n;
/** With an old wallet that sleeps it can be more, but on mainnet less than 90 XLM. Nothing of ours may ever cost more than this. */
const NEVER_MORE = 150_0000000n;

/**
 * The most that this transaction can cost its sender. Stops when that is far too much. `waking` is the
 * price for waking up a wallet that sleeps, which can be much more. It may change a little in between.
 */
export function highestCost(transaction: Transaction, waking = 0n): bigint {
  const cost = BigInt(transaction.fee);
  if (cost > MOST + waking + waking / 5n || cost > NEVER_MORE) throw new Stop('COST_TOO_HIGH', 'The network cost is far too high, so we stopped. Nothing moved.', `${cost} stroops`);
  return cost;
}

/** Reads what a wallet app gave back, and refuses anything other than the transaction that we showed. */
export function readSigned(shown: Transaction, signed: string, networkPassphrase: string): Transaction {
  const changed = (detail: string) => new Stop('BAD_APPROVAL', 'Your wallet changed the transaction, so we stopped. Nothing moved.', detail);
  let back;
  try { back = TransactionBuilder.fromXDR(signed, networkPassphrase); } catch { throw changed('unreadable'); }
  const [a, b] = [shown.hash(), back.hash()];
  if (!('operations' in back) || a.length !== b.length || a.some((x, i) => x !== b[i])) throw changed('another transaction came back');
  return back as Transaction;
}

export interface Sent { hash: string; ledger: number; cost: bigint; value?: xdr.ScVal }

type Line = Pick<rpc.Server, 'sendTransaction' | 'getTransaction'>;
const listOf = <T,>(one: T | readonly T[]): readonly T[] => (Array.isArray(one) ? one as readonly T[] : [one as T]);

/** What one connection says about the end. Undefined when it does not know, or does not answer. */
async function endOf(server: Pick<Line, 'getTransaction'>, hash: string, until: number): Promise<Sent | 'failed' | 'too late' | undefined> {
  const now = await inTime(server.getTransaction(hash), 8000).catch(() => undefined);
  if (now?.status === rpc.Api.GetTransactionStatus.SUCCESS) {
    return { hash, ledger: now.ledger, cost: BigInt(now.resultXdr.feeCharged.toString()), ...(now.returnValue && { value: now.returnValue }) };
  }
  if (now?.status === rpc.Api.GetTransactionStatus.FAILED) return 'failed';
  return now && until > 0 && Number(now.latestLedgerCloseTime) > until && Number(now.oldestLedgerCloseTime) < until - 3600 ? 'too late' : undefined;
}
const sameEnd = (a: Sent | string | undefined, b: Sent | string | undefined) => (
  typeof a === 'object' && typeof b === 'object' ? a.ledger === b.ledger && a.cost === b.cost : a === b);

/**
 * Asks Stellar how a transaction ended. With several connections it is only true when all of them say the same. A question that gets lost is not an answer: then we say that we do
 * not know, and never that nothing moved. When its time is over and it did not run, it can never run. But a
 * connection forgets after some days, so it must still know the hour before that.
 */
export async function outcome(servers: Pick<Line, 'getTransaction'> | readonly Pick<Line, 'getTransaction'>[], transaction: Transaction, tries = 30): Promise<Sent> {
  const hash = hex(transaction.hash());
  const until = Number(transaction.timeBounds?.maxTime ?? 0);
  for (let i = 0; i < tries; i++) {
    if (i > 0) await pause(1000);
    const [end, ...others] = await Promise.all(listOf(servers).map((s) => endOf(s, hash, until)));
    if (end === undefined || !others.every((o) => sameEnd(end, o))) continue;
    if (end === 'failed') throw new Stop('SEND_FAILED', 'The transaction failed. No tokens moved.', hash);
    if (end === 'too late') throw new Stop('SEND_FAILED', 'Stellar did not take the transaction in time. Nothing moved.', hash);
    return end;
  }
  throw new Stop('NOT_CONFIRMED', 'Stellar has not said yet how it ended. Look again before you do anything else.', hash);
}

/** Sends a finished transaction and waits until Stellar says it is final. Sending the same one again is harmless: it can only run once. */
export async function send(servers: Line | readonly Line[], transaction: Transaction): Promise<Sent> {
  const all = listOf(servers), refused = new Set<Line>();
  let lost = false;
  // With several connections the next one gets it when one does not take it. Only a "no" of all of them counts.
  for (let i = 0; i < 3 * all.length; i++) {
    const server = all[i % all.length]!;
    if (i > 0) await pause(1000 * Math.ceil(i / all.length));
    const sent = await inTime(server.sendTransaction(transaction), 12_000).catch(() => undefined);
    if (sent?.status === 'PENDING' || sent?.status === 'DUPLICATE') return outcome(all, transaction);
    // After a lost answer, "no" may only mean that the first one has already run. Then we look longer.
    if (sent?.status === 'ERROR') {
      refused.add(server);
      if (refused.size < all.length) continue;
      if (lost) break;
      // The same transaction may have run before, for example when somebody presses twice.
      const ran = await outcome(all, transaction, 1).catch((e: unknown) => { if (e instanceof Stop && e.code !== 'NOT_CONFIRMED') throw e; });
      if (ran) return ran;
      throw new Stop('SEND_FAILED', 'Stellar did not accept this transaction, so it moved nothing.', sent.status);
    }
    lost ||= !sent;
  }
  if (lost) return outcome(all, transaction);
  throw new Stop('SEND_FAILED', 'Stellar is too busy right now. Nothing moved.', 'TRY_AGAIN_LATER');
}
