import { useEffect, useRef } from 'react';
import { browser } from 'wxt/browser';

/** The Outlive page that started this rescue. */
export const goToPage = async (siteTab: number) => { await browser.tabs.update(siteTab, { active: true }).catch(() => undefined); };

/** Our own screen comes to the front, but only while the person still looks at the page. Whatever else they opened stays open. */
export async function comeBack(siteTab: number): Promise<void> {
  const page = await browser.tabs.get(siteTab).catch(() => undefined), mine = await browser.tabs.getCurrent();
  if (page?.active && mine?.id !== undefined) await browser.tabs.update(mine.id, { active: true });
}

/**
 * The new wallet must accept a token on the Outlive page first. The person should not have to tell us that it did, so
 * we try again by ourselves. `works` says yes when the trial has another answer than before.
 */
export function useAccepted(waits: boolean, works: () => Promise<boolean>, onAccepted: () => void): void {
  const now = useRef({ works, onAccepted });
  useEffect(() => { now.current = { works, onAccepted }; });
  useEffect(() => {
    if (!waits) return;
    let on = true;
    const look = async () => {
      const yes = await now.current.works().catch(() => false);
      if (!on) return;
      if (yes) now.current.onAccepted();
      else setTimeout(() => { if (on) void look(); }, 4000);
    };
    const first = setTimeout(() => void look(), 4000);
    return () => { on = false; clearTimeout(first); };
  }, [waits]);
}
