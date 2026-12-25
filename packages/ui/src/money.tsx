import type { ReactNode } from 'react';
import { MONEY, type Money } from './place';

const FLASK = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6M10 3v6l-5.4 9.2A1.9 1.9 0 0 0 6.3 21h11.4a1.9 1.9 0 0 0 1.7-2.8L14 9V3M7.6 15h8.8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const COIN = <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M7.5 14.5 16.5 9M7.5 11 16.5 5.8M7.5 18.2l9-5.4" fill="none" stroke="var(--warn-soft)" strokeWidth="1.7" strokeLinecap="round" /></svg>;
export const moneyIcon = (money: Money) => (money === 'real' ? COIN : FLASK);

/** On every screen of a rescue. Other words, another shape and another colour, so nobody mixes them up. */
export function MoneyBar({ money, children, change }: { money: Money; children?: ReactNode; change?: ReactNode }) {
  return (
    <div className={`money ${money}`} role="note" aria-label={`You are using ${MONEY[money].label.toLowerCase()}`}>
      {moneyIcon(money)}
      <p><b>{MONEY[money].label}</b> <span>{children ?? (money === 'real' ? 'These tokens have real value.' : 'Nothing here has any value.')}</span></p>
      {change}
    </div>
  );
}
