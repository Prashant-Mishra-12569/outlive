import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { answer, type Reply } from '../src/requests';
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

  // The permission must not outlive the screen, also when someone just closes it.
  browser.tabs.onRemoved.addListener(async (tab) => {
    for (const rescue of await store.all()) {
      if (rescue.screenTab !== tab) continue;
      if (rescue.permission) await giveBack(rescue.permission);
      if (rescue.state !== 'approved') await store.put({ ...rescue, state: 'closed' });
    }
  });
  browser.runtime.onStartup.addListener(async () => {
    const { origins = [] } = await browser.permissions.getAll();
    for (const origin of origins) await giveBack(origin);
  });
});
