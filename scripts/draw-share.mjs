// Takes the picture that a chat shows next to our link, from the real home page.
// Run it again when the opening changes: npm run build && node scripts/draw-share.mjs
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serveFolder } from '../demo/browser.mjs';

const path = (file) => fileURLToPath(new URL(file, import.meta.url));
const site = await serveFolder(path('../apps/web/dist'), 4191, { onePage: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await page.goto(site.url);
  await page.locator('.opening[data-moment=after]').waitFor();
  await page.addStyleTag({ content: 'header nav, .next > :not(.lead), .replay { display: none !important; }' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path('../apps/web/public/share.png') });
} finally { await browser.close(); await site.stop(); }
