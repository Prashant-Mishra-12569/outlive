import { StrKey } from '@stellar/stellar-sdk';
import { SITE } from '../../../packages/ui/src/network';

/** The only pages that may talk to this extension: ours, and the same page on the person's own computer. */
export const PAGES = [`${SITE}/*`, 'http://localhost/*'];
/** Chrome lets every page on localhost through, so we look again. Our page uses port 4180, or one of the next nine when that is taken. */
const isOurs = (origin: string) => origin === SITE || /^http:\/\/localhost:418\d$/.test(origin);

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

  const mine = (await store.all()).find((r) => r.to === to && r.siteTab === siteTab && r.origin === sender.origin);
  if (!mine) {
    const id = crypto.randomUUID();
    await store.put({ id, to, origin: sender.origin, siteTab, state: 'waiting' });
    const screenTab = await openScreen(id);
    await store.put({ id, to, origin: sender.origin, siteTab, state: 'waiting', ...(screenTab !== undefined && { screenTab }) });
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

/**
 * Our screen was closed, loaded again, or shows another page now. The permission
 * goes back at once. If that fails, we keep its name and try again the next time.
 */
export async function leftScreen(tab: number, closed: boolean, store: Store, giveBack: (permission: string) => Promise<boolean>): Promise<void> {
  for (const { permission, ...rescue } of await store.all()) {
    if (rescue.screenTab !== tab) continue;
    const gone = !permission || await giveBack(permission);
    await store.put({ ...rescue, ...(!gone && { permission }), ...(closed && rescue.state !== 'approved' && { state: 'closed' as const }) });
  }
}
