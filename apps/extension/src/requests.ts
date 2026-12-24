import { StrKey } from '@stellar/stellar-sdk';
import { SITE } from '../../../packages/ui/src/network';

/** The only pages that may talk to this extension: ours, and the same page on the person's own computer. */
export const PAGES = [`${SITE}/*`, 'http://localhost/*'];
/** Chrome lets every page on localhost through, so we look again. Our page uses port 4180, or one of the next nine when that is taken. */
const isOurs = (origin: string) => origin === SITE || /^http:\/\/localhost:418\d$/.test(origin);

/** A person needs one screen, and maybe a second one. */
export const MOST_OPEN = 3;

/** One rescue. The address and the page that asked never change after the start. */
export interface Rescue {
  id: string;
  to: string;
  origin: string;
  siteTab: number;
  /** The tab with our own screen. */
  screenTab?: number;
  /** The one site we may use right now, given back at the end. */
  permission?: string;
  state: 'waiting' | 'needs-token' | 'approved' | 'closed';
  token?: string;
  approval?: string;
}

export type Reply =
  | { state: 'waiting' | 'closed' | 'refused' }
  | { state: 'needs-token'; token: string }
  | { state: 'approved'; approval: string };

export interface Store {
  all(): Promise<Rescue[]>;
  put(rescue: Rescue): Promise<void>;
  remove(id: string): Promise<void>;
}
export interface Sender { origin?: string; frameId?: number; tab?: { id?: number } }

/** A page may send one thing: a new address. Anything else, or anything extra, is refused. */
export function readAddress(message: unknown): string | undefined {
  if (typeof message !== 'object' || message === null) return undefined;
  const { to } = message as { to?: unknown };
  if (Object.keys(message).length !== 1 || typeof to !== 'string') return undefined;
  return StrKey.isValidEd25519PublicKey(to) ? to : undefined;
}

/**
 * The person pastes the address from the new wallet itself. All of it must be the one that the page sent. A few
 * characters are not enough: a computer finds another address with the same end in a short time.
 */
export function comparePasted(typed: string, sent: string): 'nothing' | 'not-whole' | 'another' | 'same' {
  const pasted = typed.trim();
  if (!pasted) return 'nothing';
  if (pasted === sent) return 'same';
  return StrKey.isValidEd25519PublicKey(pasted) ? 'another' : 'not-whole';
}

/**
 * The page sends its new address again and again, and each time gets the state
 * of its own rescue. The first time opens our screen. An approval is handed
 * over once, only to the tab that asked, and then forgotten.
 */
export async function answer(
  message: unknown, sender: Sender, store: Store, openScreen: (id: string) => Promise<number | undefined>,
): Promise<Reply> {
  const to = readAddress(message);
  const siteTab = sender.tab?.id;
  if (!to || !sender.origin || !isOurs(sender.origin) || siteTab === undefined || sender.frameId !== 0) return { state: 'refused' };

  const all = await store.all();
  const mine = all.find((r) => r.to === to && r.siteTab === siteTab && r.origin === sender.origin);
  if (!mine) {
    // A page could send one address after the other and fill the browser with tabs.
    if (all.filter((r) => r.siteTab === siteTab && (r.state === 'waiting' || r.state === 'needs-token')).length >= MOST_OPEN) return { state: 'refused' };
    const id = crypto.randomUUID();
    await store.put({ id, to, origin: sender.origin, siteTab, state: 'waiting' });
    const screenTab = await openScreen(id).catch(() => undefined);
    if (screenTab === undefined) {
      await store.remove(id);
      return { state: 'refused' };
    }
    await store.put({ id, to, origin: sender.origin, siteTab, state: 'waiting', screenTab });
    return { state: 'waiting' };
  }
  if (mine.state === 'approved') {
    await store.remove(mine.id);
    return { state: 'approved', approval: mine.approval! };
  }
  if (mine.state === 'closed') {
    await store.remove(mine.id);
    return { state: 'closed' };
  }
  return mine.state === 'needs-token' ? { state: 'needs-token', token: mine.token! } : { state: 'waiting' };
}

/** `needed`: another rescue of the same site still uses it, and gives it back at its own end. `stuck`: the browser did not take it. */
export type Released = 'gone' | 'needed' | 'stuck';
/** Gives a permission back, but not while another rescue of the same site still needs it. */
export async function release(permission: string, id: string, store: Store, giveBack: (permission: string) => Promise<boolean>): Promise<Released> {
  const uses = (r: Rescue) => r.id !== id && r.permission === permission && (r.state === 'waiting' || r.state === 'needs-token');
  if ((await store.all()).some(uses)) return 'needed';
  return await giveBack(permission) ? 'gone' : 'stuck';
}

/**
 * Our screen was closed, loaded again, or shows another page now. The permission
 * goes back at once. If that fails, we keep its name and try again the next time.
 */
export async function leftScreen(tab: number, closed: boolean, store: Store, giveBack: (permission: string) => Promise<boolean>): Promise<void> {
  for (const { id, screenTab } of await store.all()) {
    if (screenTab !== tab) continue;
    const before = (await store.all()).find((r) => r.id === id);
    const gone = !before?.permission || await release(before.permission, id, store, giveBack) !== 'stuck';
    // Giving back takes a moment. In it the page may have taken its approval, and then there is nothing left to save.
    const now = (await store.all()).find((r) => r.id === id);
    if (!now) continue;
    const { permission, ...rescue } = now;
    await store.put({ ...rescue, ...(!gone && permission && { permission }), ...(closed && rescue.state !== 'approved' && { state: 'closed' as const }) });
  }
}

/**
 * A rescue belongs to one screen. A copy of that tab may take over only when the first one is gone.
 * Otherwise nobody would give the permission back when the copy closes.
 */
export async function takeScreen(id: string, tab: number | undefined, store: Store, isOpen: (tab: number) => Promise<boolean>): Promise<Rescue | { elsewhere: number } | undefined> {
  const rescue = (await store.all()).find((r) => r.id === id);
  if (!rescue || tab === undefined) return undefined;
  if (rescue.screenTab !== undefined && rescue.screenTab !== tab && await isOpen(rescue.screenTab)) return { elsewhere: rescue.screenTab };
  const mine: Rescue = { ...rescue, screenTab: tab, ...(rescue.state === 'closed' && { state: 'waiting' as const }) };
  await store.put(mine);
  return mine;
}
