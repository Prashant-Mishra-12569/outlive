import { Stop } from '@outlive/core';
import { Sheet, Working, txLink, type Message, Problem } from '@outlive/ui';

/** We sent it, and did not hear how it ended. `look` asks Stellar again. */
export class NotSure<T> extends Error {
  constructor(readonly hash: string, readonly look: () => Promise<T>) { super('Stellar has not said yet how it ended.'); }
}

/** Ends with the result, or with NotSure as long as nobody knows. */
export async function untilSure<Sent, T>(first: () => Promise<Sent>, again: () => Promise<Sent>, then: (sent: Sent) => Promise<T>): Promise<T> {
  let sent: Sent;
  try { sent = await first(); } catch (e) {
    if (e instanceof Stop && e.code === 'NOT_CONFIRMED') throw new NotSure(e.detail ?? '', () => untilSure(again, again, then));
    throw e;
  }
  return then(sent);
}

/** The only right step now is to look again. Starting a new rescue would only confuse. */
export function Unsure({ hash, real, busy, problem, onLook }: { hash: string; real: boolean; busy: string; problem?: Message | undefined; onLook: () => void }) {
  return (
    <Sheet step={3} title="We are not sure yet">
      <p className="soft">We sent it to Stellar, but we did not hear how it ended. Everything moved, or nothing moved. Your tokens are in one of your two wallets.</p>
      <p className="soft">Please do not start again now. Look again until you know. After about 5 minutes there is always an answer.</p>
      {busy && <Working>{busy}</Working>}
      {problem && <Problem {...problem} />}
      <button className="main" disabled={!!busy} onClick={onLook}>Look again</button>
      <a className="button" href={txLink(hash, real ? 'public' : 'testnet')} target="_blank" rel="noreferrer">See the transaction</a>
    </Sheet>
  );
}
