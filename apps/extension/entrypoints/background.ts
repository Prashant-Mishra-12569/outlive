import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { answer, leftScreen, type Reply } from '../src/requests';
import { giveBack, store } from '../src/store';

export default defineBackground(() => {
  // One at a time, so two quick messages cannot open two screens.
  let line: Promise<unknown> = Promise.resolve();
  browser.runtime.onMessageExternal.addListener((message, sender, reply: (r: Reply) => void) => {
    const mine = line.then(() => answer(message, sender, store, async (id) => {
      const tab = await browser.tabs.create({ url: `/rescue.html?id=${id}`, openerTabId: sender.tab!.id });
      return tab.id;
    }));
    line = mine.catch(() => undefined);
    mine.then(reply, () => reply({ state: 'refused' }));
    return true;
  });

  browser.action.onClicked.addListener(() => {
    void browser.tabs.create({ url: '/rescue.html' });
  });

  // The permission must not outlive the screen, also when someone closes it, loads it again or goes to another page in the same tab.
  browser.tabs.onRemoved.addListener((tab) => void leftScreen(tab, true, store, giveBack));
  browser.tabs.onUpdated.addListener((tab, { status }) => { if (status === 'loading') void leftScreen(tab, false, store, giveBack); });
  browser.runtime.onStartup.addListener(async () => {
    const { origins = [] } = await browser.permissions.getAll();
    for (const origin of origins) await giveBack(origin);
  });
});
