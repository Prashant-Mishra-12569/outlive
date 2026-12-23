import { Address, nativeToScVal } from '@stellar/stellar-sdk';
import { tryCall, view, type Reader } from './connection.js';
import { Stop } from './errors.js';
import { exitArgs, minimumsFromTrial, type Move } from './exit.js';

/** An app that keeps money for a person and gives it back with `withdraw(owner, amount)`. */
export interface SavingsApp { networkPassphrase: string; exitContract: string; app: string; token: string }
export interface AppTrial { inside: bigint; receives: bigint; atLeast: bigint; cost: bigint; seconds: number }

/**
 * Tries to leave an app without its website. First we ask the app alone, to
 * learn what it pays. Then we try the whole exit with that amount minus half a
 * percent as the least. Nothing is signed or sent, so nothing moves.
 */
export async function tryLeavingApp(server: Reader, app: SavingsApp, owner: string, onInside?: (amount: bigint) => void): Promise<AppTrial> {
  const failed = (detail: string) => new Stop('TRIAL_FAILED', 'We tried the exit and it did not work. Nothing moved.', detail);
  const who = Address.fromString(owner).toScVal();
  const inside = await view(server, app.networkPassphrase, app.app, 'saved', who);
  if (typeof inside !== 'bigint') throw failed('the app does not say what is inside');
  if (inside < 1n) throw failed('the app holds nothing for this address');
  onInside?.(inside);

  const start = performance.now();
  const args = [who, nativeToScVal(inside, { type: 'i128' })];
  const alone = await tryCall(server, app.networkPassphrase, app.app, 'withdraw', ...args);
  if ('refused' in alone) throw failed(alone.refused);
  if (typeof alone.gives !== 'bigint') throw failed('the app does not say what it pays');
  const [least] = minimumsFromTrial([{ token: app.token, amount: alone.gives }]);

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
  const whole = await tryCall(server, app.networkPassphrase, app.exitContract, 'exit',
    ...exitArgs(owner, owner, [{ contract: app.app, name: 'withdraw', args }], [least!], deadline));
  if ('refused' in whole) throw failed(whole.refused);
  const [received] = Array.isArray(whole.gives) ? whole.gives as Move[] : [];
  if (received?.token !== app.token || received.amount < least!.amount) throw failed('the exit paid something else');
  return { inside, receives: received.amount, atLeast: least!.amount, cost: whole.cost, seconds: (performance.now() - start) / 1000 };
}
