import { Stop, type StopCode } from '@outlive/core';
import { expect, test } from 'vitest';
import { BadSiteName, NoPasskey } from '@outlive/core';
import { NOT_ALLOWED, NOT_A_SITE, STOPS, explain } from '../src/words';

const all = [
  ...Object.keys(STOPS).map((code) => explain(new Stop(code as StopCode, 'raw text', 'raw detail'), 'move')),
  explain(new NoPasskey(), 'find'), explain(new NoPasskey(), 'move'), explain(new BadSiteName(), 'find'),
  explain(new TypeError('x is undefined'), 'move'), NOT_ALLOWED, NOT_A_SITE,
];

test('every stop has its own plain words, and the raw text only stands in the details', () => {
  const stops = all.slice(0, Object.keys(STOPS).length);
  expect(new Set(stops.map((m) => m.title)).size).toBe(stops.length);
  for (const m of all) {
    expect(m.title.length).toBeGreaterThan(10);
    expect(`${m.title} ${m.text}`).not.toMatch(/raw|undefined|simulation|protocol|frontend|authenticat|gas|payload|dApp|is dead|is empty|touch/i);
  }
  expect(explain(new Stop('TRIAL_FAILED', 'x', 'raw detail'), 'move').detail).toContain('raw detail');
});

test('the important ones say what to do', () => {
  expect(explain(new NoPasskey(), 'find').text).toMatch(/phone.*Bluetooth/);
  expect(explain(new NoPasskey(), 'move').text).toBe('Nothing moved. Try again when you are ready.');
  expect(STOPS.TRIAL_FAILED.text).toBe('We tried the rescue and it did not work, so we stopped. Nothing moved.');
  expect(STOPS.NEW_WALLET_CANNOT_HOLD.title).toMatch(/must accept/);
  expect(STOPS.NO_WALLET.text).toMatch(/paste it here/);
  expect(explain(new Stop('NEW_WALLET_TOO_POOR', 'x', '450000000'), 'move').text).toMatch(/Send XLM to your new wallet, then try again\. It needs about 45\.00 XLM\.$/);
  expect(STOPS.TOKEN_STUCK.text).toMatch(/Take it out of the list above/);
});
