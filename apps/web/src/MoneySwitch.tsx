import { MONEY, MoneyBar, REAL_RESCUES, type Money } from '@outlive/ui';

/**
 * The bar with the switch. The other money is another address, so the page loads again from zero: the wallet, the plan
 * and the approval are gone. `locked`: the real one is visible, and its page says why it is not open yet.
 */
export function MoneySwitch({ money, test, real, locked = false }: { money: Money; test: string; real: string; locked?: boolean }) {
  const to = { test, real };
  return (
    <MoneyBar money={money} change={(
      <nav aria-label="Test money or real money">
        {(['test', 'real'] as const).map((m) => (
          <a key={m} href={to[m]} {...(m === money && { 'aria-current': 'page' as const })}>{MONEY[m].label}{m === 'real' && locked && <small>not open yet</small>}</a>
        ))}
      </nav>
    )} />
  );
}
export const rescuesLocked = !REAL_RESCUES;
