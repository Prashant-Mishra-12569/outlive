import { browser } from 'wxt/browser';
import type { Rescue, Store } from './requests';

const PREFIX = 'rescue:';

/** Kept in memory by the browser and gone when it closes. Web pages cannot read it. */
export const store: Store & { get(id: string): Promise<Rescue | undefined> } = {
  async all() {
    const everything = await browser.storage.session.get(null);
    return Object.entries(everything).filter(([k]) => k.startsWith(PREFIX)).map(([, v]) => v as Rescue);
  },
  async get(id) {
    return (await browser.storage.session.get(PREFIX + id))[PREFIX + id] as Rescue | undefined;
  },
  put: (rescue) => browser.storage.session.set({ [PREFIX + rescue.id]: rescue }),
  remove: (id) => browser.storage.session.remove(PREFIX + id),
};

/** Does this tab still show a screen of ours? It may be closed, or show another page by now. */
export const isOurScreen = async (tab: number) => (await browser.runtime.getContexts({ contextTypes: ['TAB'], tabIds: [tab] })).length > 0;

/** Gives the permission for a site back. Says if it is really gone. */
export async function giveBack(permission: string): Promise<boolean> {
  try { await browser.permissions.remove({ origins: [permission] }); } catch { /* fixed in the test build */ }
  return !(await browser.permissions.contains({ origins: [permission] }));
}
