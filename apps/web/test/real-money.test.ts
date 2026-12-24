import { Networks } from '@stellar/stellar-sdk';
import { Stop } from '@outlive/core';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addTestMoney, keptTestWallet, makeTestWallet } from '../src/new-wallet';
import { NotSure, untilSure } from '../src/Unsure';

const real = { passphrase: Networks.PUBLIC }, test_ = { passphrase: Networks.TESTNET };
let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
  vi.stubGlobal('fetch', () => { throw new Error('This test must not use the internet'); });
});
afterEach(() => { vi.unstubAllGlobals(); });

test('a test wallet from the try page is never offered for real money', async () => {
  // Somebody was on the try page before, so this tab still holds the key of a test wallet.
  const { Keypair } = await import('@stellar/stellar-sdk');
  const key = Keypair.random();
  kept.set('outlive-test-wallet', key.secret());
  expect(keptTestWallet(test_)?.address).toBe(key.publicKey());
  expect(keptTestWallet(real)).toBeUndefined();
  await expect(makeTestWallet(real)).rejects.toThrow('only for the test network');
  await expect(addTestMoney(key.publicKey(), real)).rejects.toThrow('only for the test network');
});

test('after sending, we say what happened only when Stellar said it', async () => {
  const unknown = () => Promise.reject(new Stop('NOT_CONFIRMED', 'x', 'the hash')), then = async (cost: number) => `out for ${cost}`;
  expect(await untilSure(async () => 7, unknown, then)).toBe('out for 7');
  await expect(untilSure(() => Promise.reject(new Stop('SEND_FAILED', 'x')), unknown, then)).rejects.toMatchObject({ code: 'SEND_FAILED' });

  // Not sure, still not sure, and then it is out.
  const again = vi.fn(async () => 9).mockImplementationOnce(unknown);
  const first = await untilSure(unknown, again, then).catch((e: unknown) => e as NotSure<string>);
  expect(first).toBeInstanceOf(NotSure);
  if (!(first instanceof NotSure)) throw new Error('not reached');
  expect(first.hash).toBe('the hash');
  const second = await first.look().catch((e: unknown) => e as NotSure<string>);
  expect(second).toBeInstanceOf(NotSure);
  expect(await (second as NotSure<string>).look()).toBe('out for 9');
});
