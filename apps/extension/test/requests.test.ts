import { Keypair } from '@stellar/stellar-sdk';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { answer, readAddress, type Rescue, type Store } from '../src/requests';

const to = Keypair.random().publicKey();
const page = { origin: 'http://localhost:4180', frameId: 0, tab: { id: 5 } };
let saved: Map<string, Rescue>;
let store: Store;
const open = vi.fn(async (_id: string) => 9 as number | undefined);
const ask = (message: unknown = { to }, sender: Parameters<typeof answer>[1] = page) => answer(message, sender, store, open);
const only = () => [...saved.values()][0]!;

beforeEach(() => {
  saved = new Map();
  open.mockClear();
  store = {
    all: async () => [...saved.values()],
    put: async (r) => { saved.set(r.id, r); },
    remove: async (id) => { saved.delete(id); },
  };
});

describe('what a page may send', () => {
  test('a new address and nothing else', () => {
    expect(readAddress({ to })).toBe(to);
    for (const bad of [
      undefined, null, to, 7, [], {}, { to: 7 }, { to: 'nonsense' }, { to: Keypair.random().secret() },
      { to: 'CA5Y3GA6UWNXB4VQOI3V4VIEIKJ52GC4NVUPE4NSDQD37POJC4EKBGFA' },
      { to, challenge: 'AAAA' }, { to, amount: '1' }, { to, site: 'wallet.com' },
    ]) expect(readAddress(bad)).toBeUndefined();
  });

  test('anything else opens nothing and saves nothing', async () => {
    for (const message of [{ to, challenge: 'AAAA' }, { sign: 'this' }]) expect(await ask(message)).toEqual({ state: 'refused' });
    for (const sender of [{}, { ...page, frameId: 3 }, { ...page, tab: {} }, { frameId: 0, tab: { id: 5 } }]) {
      expect(await ask({ to }, sender)).toEqual({ state: 'refused' });
    }
    expect(open).not.toHaveBeenCalled();
    expect(saved.size).toBe(0);
  });
});

describe('one rescue', () => {
  test('asking again does not open a second screen', async () => {
    expect(await ask()).toEqual({ state: 'waiting' });
    expect(await ask()).toEqual({ state: 'waiting' });
    expect(open).toHaveBeenCalledTimes(1);
    expect(only()).toMatchObject({ to, siteTab: 5, screenTab: 9 });
  });

  test('another address is another rescue and never changes the first one', async () => {
    await ask();
    const first = { ...only() };
    await ask({ to: Keypair.random().publicKey() });
    expect(saved.get(first.id)).toEqual(first);
    expect(open).toHaveBeenCalledTimes(2);
  });

  test('the approval goes once, and only to the page that asked', async () => {
    await ask();
    await store.put({ ...only(), state: 'approved', approval: 'signed' });
    for (const other of [{ ...page, tab: { id: 6 } }, { ...page, origin: 'http://localhost:9999' }]) {
      expect(await ask({ to }, other)).toEqual({ state: 'waiting' });
    }
    expect(await ask()).toEqual({ state: 'approved', approval: 'signed' });
    expect([...saved.values()].some((r) => r.approval)).toBe(false);
    expect(await ask()).toEqual({ state: 'waiting' });
  });

  test('the page hears about a closed screen and a token that is not accepted yet', async () => {
    await ask();
    await store.put({ ...only(), state: 'needs-token', token: 'CTOKEN' });
    expect(await ask()).toEqual({ state: 'needs-token', token: 'CTOKEN' });
    await store.put({ ...only(), state: 'closed' });
    expect(await ask()).toEqual({ state: 'closed' });
    expect(saved.size).toBe(0);
  });
});
