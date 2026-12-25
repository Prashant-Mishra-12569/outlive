import type { ReactNode } from 'react';
import { FullAddress, PLACES, Sheet, amount, txLink } from '@outlive/ui';
import type { Done } from './move';

/** The balances before and after, read from Stellar. The page that shows it says what comes next. */
export function Finished({ done, title = 'Your tokens are out', children }: { done: Done; title?: string; children: ReactNode }) {
  const { network } = PLACES[done.place];
  const receipt = [
    `Outlive receipt, ${network.label.toLowerCase()}, Stellar ${network.money === 'real' ? 'mainnet' : 'testnet'}`, `Transaction: ${done.hash}`, `Old wallet: ${done.from}`, `New wallet: ${done.to}`,
    ...done.lines.map((l) => `${l.code}: old wallet ${amount(l.oldBefore, l.decimals)} before, ${amount(l.oldAfter, l.decimals)} after. New wallet ${amount(l.newBefore, l.decimals)} before, ${amount(l.newAfter, l.decimals)} after.`),
    `Network cost: ${amount(done.cost)} XLM, paid by the new wallet`, '',
  ].join('\n');
  return (
    <Sheet step={3} title={title}>
      <p className="soft">{done.moved.length > 1 ? 'They arrived in one transaction. ' : ''}{done.lines.length > 0 ? 'We read these balances from Stellar before and after.'
        : 'Stellar says that it worked, but we could not read the balances just now. Your new wallet shows them.'}</p>
      <ul className="rows" aria-label="Balances">
        {done.lines.map((l) => [
          <li key={`${l.code} old`}>{l.code}, old wallet<b>{amount(l.oldAfter, l.decimals)}<small>before {amount(l.oldBefore, l.decimals)}</small></b></li>,
          <li key={`${l.code} new`}><span>{l.code}, new wallet{l.unknown && <small>We do not know this token: {l.unknown}</small>}</span><b>{amount(l.newAfter, l.decimals)}<small>before {amount(l.newBefore, l.decimals)}</small></b></li>,
        ])}
        <li>Network cost, paid by the new wallet<b>{amount(done.cost)} XLM</b></li>
      </ul>
      {!done.fits && done.lines.length > 0 && <p className="warning">These balances are not what we expected. Something else moved at the same time, or a connection is wrong. Look into both wallets before you move more.</p>}
      <div className="field">They are in<FullAddress value={done.to} /></div>
      <div className="buttons">
        <a className="button main" href={txLink(done.hash, network.explorer)} target="_blank" rel="noreferrer">See the transaction</a>
        <a className="button" download="outlive-receipt.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(receipt)}`}>Save a receipt</a>
      </div>
      {children}
    </Sheet>
  );
}
