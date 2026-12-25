import type { Wallet } from '@outlive/core';
import { FullAddress } from '@outlive/ui';
import { comparePasted } from './requests';

/** Four old wallet codes let anybody replace the passkey. */
export function OpenToOthers({ wallet }: { wallet: Wallet }) {
  if (wallet.kind !== 'passkey-kit' || !wallet.open) return null;
  return (
    <div className="warning">
      <h2>Move everything out soon</h2>
      <p>This old kind of wallet has a publicly known weakness: a stranger can put another passkey in it, and then yours does not open it any more. Your passkey still fits today. Do not send anything to this wallet again.</p>
    </div>
  );
}

/** We do not show the address that the page sent until it is the same. Otherwise people copy it from here, and the check protects nobody. */
export function NewAddress({ to, typed, onType }: { to: string; typed: string; onType: (typed: string) => void }) {
  const pasted = comparePasted(typed, to);
  if (pasted === 'same') return <div className="field">Your tokens go to<FullAddress value={to} /><small>Look into your new wallet once more. Is this its whole address?</small></div>;
  return (
    <label className="field">Paste the address of your new wallet
      <input name="new-address" className="mono" value={typed} onChange={(e) => onType(e.target.value)} placeholder="G…" autoComplete="off" spellCheck={false} />
      <small>Open your new wallet, copy its address there and paste it here. Do not copy it from a web page. Only a test wallet shows its address on the Outlive page.</small>
      {pasted === 'not-whole' && <small className="wrong" role="alert">This is not a whole address. It starts with G and has 56 characters.</small>}
      {pasted === 'another' && <small className="wrong" role="alert">This is not the address that the Outlive page sent us. Maybe another account is open in your wallet. If you copied the right one, stop: your tokens would go to a stranger.</small>}
    </label>
  );
}
