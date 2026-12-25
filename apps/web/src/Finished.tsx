import type { ReactNode } from 'react';
import { FullAddress, PLACES, Sheet, accountLink, amount, txLink } from '@outlive/ui';
import type { Done } from './move';

/** The balances before and after, read from Stellar. The page that shows it says what comes next. */
export function Finished({ done, title = 'Your tokens are out', children }: { done: Done; title?: string; children: ReactNode }) {
  const { network } = PLACES[done.place];
  const receipt = [
    `Outlive receipt, ${network.label.toLowerCase()}, Stellar ${network.money === 'real' ? 'mainnet' : 'testnet'}`, done.hash ? `Transaction: ${done.hash}` : 'Somebody else sent the approval. The tokens arrived with their transaction', `Old wallet: ${done.from}`, `New wallet: ${done.to}`,
    ...done.lines.map((l) => `${l.code}: old wallet ${amount(l.oldBefore, l.decimals)} before, ${amount(l.oldAfter, l.decimals)} after. New wallet ${amount(l.newBefore, l.decimals)} before, ${amount(l.newAfter, l.decimals)} after.`),
    ...(done.cost !== undefined ? [`Network cost: ${amount(done.cost)} XLM, paid by the new wallet`] : []), '',
  ].join('\n');
  return (
    <Sheet step={3} title={title}>
      {!done.hash && <p className="warning">Somebody else saw your approval and sent it first. That is possible, and it cannot change where the money goes: your new wallet. Our own try did not run. It may have cost you a little XLM.</p>}
      {done.lines.length > 0 ? <p className="soft">{done.moved.length > 1 ? 'They arrived in one transaction. ' : ''}We read these balances from Stellar before and after.</p>
        : <p className="warning">Stellar says that it worked, but we could not read the balances just now. Look into your new wallet before you move more.</p>}
      <ul className="rows" aria-label="Balances">
        {done.lines.map((l) => [
          <li key={`${l.code} old`}>{l.code}, old wallet<b>{amount(l.oldAfter, l.decimals)}<small>before {amount(l.oldBefore, l.decimals)}</small></b></li>,
          <li key={`${l.code} new`}><span>{l.code}, new wallet{l.unknown && <small>We do not know this token: {l.unknown}</small>}</span><b>{amount(l.newAfter, l.decimals)}<small>before {amount(l.newBefore, l.decimals)}</small></b></li>,
        ])}
        {done.cost !== undefined && <li>Network cost, paid by the new wallet<b>{amount(done.cost)} XLM</b></li>}
      </ul>
      {!done.fits && done.lines.length > 0 && <p className="warning">The transaction worked, but these balances are not what we expected. A connection may still show old numbers, or something else moved at the same time. Look into both wallets before you move more.</p>}
      <div className="field">They are in<FullAddress value={done.to} /></div>
      <div className="buttons">
        <a className="button main" href={done.hash ? txLink(done.hash, network.explorer) : accountLink(done.to, network.explorer)} target="_blank" rel="noreferrer">{done.hash ? 'See the transaction' : 'See your new wallet'}</a>
        <a className="button" download="outlive-receipt.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(receipt)}`}>Save a receipt</a>
      </div>
      {children}
    </Sheet>
  );
}
