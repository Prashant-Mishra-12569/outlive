import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { REAL_RESCUES } from '../../../packages/ui/src/real-rescues';
import { answer, dropRescue, leftScreen, type Reply } from '../src/requests';
import { giveBack, isOurScreen, store } from '../src/store';

export default defineBackground(() => {
  // One at a time, so two quick messages cannot open two screens, and a closing tab cannot bring back an old approval.
  let line: Promise<unknown> = Promise.resolve();
  const next = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = line.then(work);
    line = mine.catch(() => undefined);
    return mine;
  };
  const { version } = browser.runtime.getManifest();
  browser.runtime.onMessageExternal.addListener((message, sender, reply: (r: Reply & { version: string }) => void) => {
    next(() => answer(message, sender, store, async (id) => {
      const tab = await browser.tabs.create({ url: `/rescue.html?id=${id}`, openerTabId: sender.tab!.id });
      return tab.id;
    }, {
      realRescues: REAL_RESCUES,
      drop: (old) => dropRescue(old, store, giveBack, async (tab) => {
        // The person may have opened something else in that tab. That is not ours to close.
        if (await isOurScreen(tab).catch(() => false)) await browser.tabs.remove(tab).catch(() => undefined);
      }),
    })).then((r) => reply({ ...r, version }), () => reply({ state: 'refused', version }));
    return true;
  });

  browser.action.onClicked.addListener(() => {
    void browser.tabs.create({ url: '/rescue.html' });
  });

  // The permission must not outlive the screen, also when someone closes it, loads it again or goes to another page in the same tab.
  browser.tabs.onRemoved.addListener((tab) => void next(() => leftScreen(tab, true, store, giveBack)));
  browser.tabs.onUpdated.addListener((tab, { status }) => { if (status === 'loading') void next(() => leftScreen(tab, false, store, giveBack)); });
  browser.runtime.onStartup.addListener(async () => {
    const { origins = [] } = await browser.permissions.getAll();
    for (const origin of origins) await giveBack(origin);
  });
});
