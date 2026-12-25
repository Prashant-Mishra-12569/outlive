import { Keypair } from '@stellar/stellar-sdk';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { MOST_OPEN, answer, comparePasted, dropRescue, leftScreen, readAddress, release, takeScreen, type Rescue, type Store } from '../src/requests';

const to = Keypair.random().publicKey();
const page = { origin: 'http://localhost:4180', url: 'http://localhost:4180/rescue?money=test', frameId: 0, tab: { id: 5 } };
const on = (search: string, more: object = {}) => ({ ...page, url: `${page.origin}/rescue${search}`, ...more });
let saved: Map<string, Rescue>;
let store: Store;
const open = vi.fn(async (_id: string) => 9 as number | undefined);
const back = vi.fn(async (_permission: string) => true), closeScreen = vi.fn(async (_tab: number) => {});
let realRescues = false;
const ask = (message: unknown = { to }, sender: Parameters<typeof answer>[1] = page) => answer(message, sender, store, open, {
  realRescues, drop: (old) => dropRescue(old, store, back, closeScreen),
});
const only = () => [...saved.values()][0]!;

beforeEach(() => {
  saved = new Map();
  open.mockClear(); back.mockClear(); closeScreen.mockClear();
  realRescues = false;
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
    for (const sender of [{}, { ...page, frameId: 3 }, { ...page, tab: {} }, { frameId: 0, tab: { id: 5 } }, { ...page, origin: 'http://localhost:9999' }, { ...page, origin: 'http://localhost:41801' }, { ...page, origin: 'http://localhost' }, { ...page, origin: 'https://outlive-stellar.vercel.app.evil.com' }]) {
      expect(await ask({ to }, sender)).toEqual({ state: 'refused' });
    }
    expect(open).not.toHaveBeenCalled();
    expect(saved.size).toBe(0);
  });
});

test('the new address must come from the wallet, whole and exact', () => {
  expect(comparePasted('  ', to)).toBe('nothing');
  expect(comparePasted(` ${to}\n`, to)).toBe('same');
  for (const part of [to.slice(-6), to.slice(1), to.toLowerCase(), `${to.slice(0, 4)}…${to.slice(-6)}`, `${to.slice(0, -1)}${to.endsWith('A') ? 'B' : 'A'}`]) expect(comparePasted(part, to)).toBe('not-whole');
  expect(comparePasted(Keypair.random().publicKey(), to)).toBe('another');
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
    for (const other of [{ ...page, tab: { id: 6 } }, { ...page, origin: 'http://localhost:4183' }, { ...page, origin: 'https://outlive-stellar.vercel.app' }]) {
      expect(await ask({ to }, other)).toEqual({ state: 'waiting' });
    }
    expect(await ask()).toEqual({ state: 'approved', approval: 'signed' });
    expect([...saved.values()].some((r) => r.approval)).toBe(false);
    expect(await ask()).toEqual({ state: 'waiting' });
  });

  test('a page cannot fill the browser with tabs', async () => {
    const another = () => ask({ to: Keypair.random().publicKey() });
    for (let i = 0; i < MOST_OPEN; i++) expect(await another()).toEqual({ state: 'waiting' });
    expect(await another()).toEqual({ state: 'refused' });
    expect(open).toHaveBeenCalledTimes(MOST_OPEN);
    // A closed one makes room again.
    await store.put({ ...only(), state: 'closed' });
    expect(await another()).toEqual({ state: 'waiting' });
  });

  test('when our screen cannot open, the page hears it and does not wait for ever', async () => {
    open.mockRejectedValueOnce(new Error('no window')).mockResolvedValueOnce(undefined);
    expect(await ask()).toEqual({ state: 'refused' });
    expect(await ask()).toEqual({ state: 'refused' });
    expect(saved.size).toBe(0);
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

describe('test money and real money never mix', () => {
  const names = async () => (await store.all()).map((r) => [r.place, r.state]);

  test('only our three rescue pages may ask, and real money only when it is switched on', async () => {
    for (const search of ['', '?money=REAL', '?money=real&way=one-by-one', '?money=test&money=real', '?way=one-by-one&money=test', '?money=real#x&y', '?money=test&x=1']) {
      const url = `${page.origin}/rescue${search}`;
      expect(await ask({ to }, { ...page, url }), search).toEqual({ state: 'refused' });
    }
    for (const url of [undefined, 'nonsense', `${page.origin}/try?money=test`, `${page.origin}/?money=test`]) expect(await ask({ to }, { ...page, ...(url ? { url } : { url: '' }) })).toEqual({ state: 'refused' });
    expect(await ask({ to }, on('?money=real'))).toEqual({ state: 'refused' });
    expect(open).not.toHaveBeenCalled();
    realRescues = true;
    expect(await ask({ to }, on('?money=real'))).toEqual({ state: 'waiting' });
    expect(await names()).toEqual([['real', 'waiting']]);
  });

  test('when the page changes its money, the approval, the permission and the screen from before are gone', async () => {
    realRescues = true;
    const site = 'https://old-wallet.com/*';
    for (const [from, there] of [['?money=test', '?money=real'], ['?money=real', '?money=test'], ['?money=test&way=one-by-one', '?money=real'], ['?money=real', '?money=test&way=one-by-one']] as const) {
      saved.clear(); back.mockClear(); closeScreen.mockClear();
      await ask({ to }, on(from));
      await store.put({ ...only(), permission: site, state: 'approved', approval: 'signed for the other money' });
      const before = only().id;
      expect(await ask({ to }, on(there)), `${from} to ${there}`).toEqual({ state: 'waiting' });
      expect(saved.has(before)).toBe(false);
      expect([...saved.values()].some((r) => r.approval || r.permission)).toBe(false);
      expect([back.mock.calls, closeScreen.mock.calls]).toEqual([[[site]], [[9]]]);
      // Going back does not bring it back.
      expect(await ask({ to }, on(from))).toEqual({ state: 'waiting' });
    }
  });

  test('another tab with the other money is left alone, and gets nothing of this one', async () => {
    realRescues = true;
    await ask({ to }, on('?money=real'));
    await store.put({ ...only(), state: 'approved', approval: 'for real money' });
    expect(await ask({ to }, on('?money=test', { tab: { id: 6 } }))).toEqual({ state: 'waiting' });
    expect(await ask({ to }, on('?money=real'))).toEqual({ state: 'approved', approval: 'for real money' });
  });
});

describe('one token at a time', () => {
  const practice = on('?money=test&way=one-by-one');
  test('after an approval the same rescue goes on, and no approval comes twice', async () => {
    await ask({ to }, practice);
    const { id } = only();
    for (const approval of ['first', 'second']) {
      await store.put({ ...only(), state: 'approved', approval, permission: 'https://old-wallet.com/*' });
      expect(await ask({ to }, practice)).toEqual({ state: 'approved', approval });
      expect(only()).toMatchObject({ id, state: 'waiting', permission: 'https://old-wallet.com/*' });
      expect(only().approval).toBeUndefined();
      expect(await ask({ to }, practice)).toEqual({ state: 'waiting' });
    }
    expect(open).toHaveBeenCalledTimes(1);
  });

  test('when the screen closes after an approval, the page gets the approval and then hears the end', async () => {
    await ask({ to }, practice);
    await store.put({ ...only(), state: 'approved', approval: 'last' });
    await leftScreen(9, true, store, back);
    expect(await ask({ to }, practice)).toEqual({ state: 'approved', approval: 'last' });
    expect(await ask({ to }, practice)).toEqual({ state: 'closed' });
    expect(saved.size).toBe(0);
  });

  test('"I am finished" is something else than a tab that is gone', async () => {
    await ask({ to }, practice);
    await store.put({ ...only(), state: 'finished' });
    await leftScreen(9, true, store, back);
    expect(await ask({ to }, practice)).toEqual({ state: 'finished' });
    expect(saved.size).toBe(0);
    // The browser did not take the permission back. We try again when our screen closes.
    await ask({ to }, practice);
    await store.put({ ...only(), state: 'finished', permission: 'https://old-wallet.com/*' });
    expect(await ask({ to }, practice)).toEqual({ state: 'finished' });
    await leftScreen(9, true, store, back);
    expect(back).toHaveBeenCalledWith('https://old-wallet.com/*');
    expect(only().permission).toBeUndefined();
  });

  test('it keeps the permission between two tokens, also when another rescue of the same site ends', async () => {
    const site = 'https://old-wallet.com/*';
    await ask({ to }, practice);
    await store.put({ ...only(), state: 'approved', approval: 'first', permission: site });
    expect(await release(site, 'another', store, back)).toBe('needed');
    await leftScreen(9, true, store, back);
    expect(await release(site, 'another', store, back)).toBe('gone');
  });
});

describe('the permission for a site goes back', () => {
  const site = 'https://old-wallet.com/*';
  beforeEach(async () => { await ask(); await store.put({ ...only(), permission: site }); });

  test('when the screen is closed', async () => {
    await leftScreen(9, true, store, back);
    expect(back.mock.calls).toEqual([[site]]);
    expect(only().permission).toBeUndefined();
    expect(await ask()).toEqual({ state: 'closed' });
  });

  test('when the screen is loaded again or shows another page, and the rescue can go on', async () => {
    await leftScreen(9, false, store, back);
    expect(back.mock.calls).toEqual([[site]]);
    expect(only()).toMatchObject({ state: 'waiting' });
    expect(only().permission).toBeUndefined();
  });

  test('but not when some other tab changes, and an approval is never lost', async () => {
    await leftScreen(5, true, store, back);
    expect(back).not.toHaveBeenCalled();
    await store.put({ ...only(), state: 'approved', approval: 'signed' });
    await leftScreen(9, true, store, back);
    expect(await ask()).toEqual({ state: 'approved', approval: 'signed' });
  });

  test('but not while another rescue of the same site still needs it', async () => {
    const first = only();
    await store.put({ ...first, id: 'second', siteTab: 6, screenTab: 10 });
    await leftScreen(9, true, store, back);
    expect(back).not.toHaveBeenCalled();
    expect(saved.get(first.id)!.permission).toBeUndefined();
    await leftScreen(10, true, store, back);
    expect(back.mock.calls).toEqual([[site]]);
    // We say which one it is: gone, still needed, or stuck.
    expect(await release(site, 'third', store, back)).toBe('gone');
    expect(await release(site, 'third', store, async () => false)).toBe('stuck');
    await store.put({ ...first, id: 'second', permission: site });
    expect(await release(site, 'third', store, back)).toBe('needed');
    // One that is approved needs nothing any more, so two that end together do not wait for each other.
    await store.put({ ...first, id: 'second', permission: site, state: 'approved' });
    expect(await release(site, 'third', store, back)).toBe('gone');
  });

  test('a page that takes its approval in the same moment gets it only once', async () => {
    await store.put({ ...only(), state: 'approved', approval: 'signed' });
    back.mockImplementationOnce(async () => { expect(await ask()).toEqual({ state: 'approved', approval: 'signed' }); return true; });
    await leftScreen(9, true, store, back);
    expect(saved.size).toBe(0);
  });

  test('a copy of our tab waits for the first one, and takes over when that is gone', async () => {
    const { id } = only(), open = async () => true, gone = async () => false;
    expect(await takeScreen(id, 9, store, gone)).toMatchObject({ id, screenTab: 9 });
    expect(await takeScreen(id, 12, store, open)).toEqual({ elsewhere: 9 });
    await leftScreen(9, true, store, back);
    expect(await takeScreen(id, 12, store, gone)).toMatchObject({ screenTab: 12, state: 'waiting' });
    await store.put({ ...only(), permission: site });
    back.mockClear();
    await leftScreen(12, true, store, back);
    expect(back.mock.calls).toEqual([[site]]);
    expect(await takeScreen('unknown', 12, store, gone)).toBeUndefined();
  });

  test('a permission that did not go back is remembered, so we try again', async () => {
    back.mockResolvedValueOnce(false);
    await leftScreen(9, false, store, back);
    expect(only().permission).toBe(site);
  });
});
