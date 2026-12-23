import { TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { Stop } from './errors.js';

/** Our exits cost less than 1 XLM. A connection that asks for more than this is broken, or not honest. */
const MOST = 5_0000000n;

/** The most that this transaction can cost its sender. Stops when that is far too much. */
export function highestCost(transaction: Transaction): bigint {
  const cost = BigInt(transaction.fee);
  if (cost > MOST) throw new Stop('COST_TOO_HIGH', 'The network cost is far too high, so we stopped. Nothing moved.', `${cost} stroops`);
  return cost;
}

/** Reads what a wallet app gave back, and refuses anything other than the transaction that we showed. */
export function readSigned(shown: Transaction, signed: string, networkPassphrase: string): Transaction {
  const changed = (detail: string) => new Stop('BAD_SIGNED_EXIT', 'Your wallet changed the transaction, so we stopped. Nothing moved.', detail);
  let back;
  try { back = TransactionBuilder.fromXDR(signed, networkPassphrase); } catch { throw changed('unreadable'); }
  const [a, b] = [shown.hash(), back.hash()];
  if (!('operations' in back) || a.length !== b.length || a.some((x, i) => x !== b[i])) throw changed('another transaction came back');
  return back as Transaction;
}
