// Opens our pages in a real Chromium: three sizes, a weak device, and a person who asked for less movement.
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serveFolder } from './browser.mjs';

const site = await serveFolder(fileURLToPath(new URL('../apps/web/dist', import.meta.url)), 4181, { onePage: true });
const browser = await chromium.launch();

/** Opens the style page and collects everything that goes wrong on it. */
async function open(options, before) {
  const context = await browser.newContext(options);
  const page = await context.newPage(), wrong = [];
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
  page.on('requestfailed', (r) => wrong.push(`${r.url()} did not load`));
  page.on('request', (r) => { if (!r.url().startsWith(site.url) && !/^(data|blob):/.test(r.url())) wrong.push(`asks another site: ${r.url()}`); });
  if (before) await before(page);
  await page.goto(`${site.url}/styleguide`);
  await page.locator('.opening[data-moment=after]').waitFor({ timeout: 25_000 });
  return { page, done: async () => { assert.deepEqual(wrong, []); await context.close(); } };
}
/** A test computer has no graphics chip, and the page would keep its picture. This lets it draw anyway. */
const allow3D = (page) => page.route('**/worker*.js', async (route) => {
  const answer = await route.fetch();
  await route.fulfill({ response: answer, body: (await answer.text()).replace('swiftshader', 'not this one') });
});

const checks = {
  ...Object.fromEntries([375, 768, 1440].map((width) => [`${width} pixels wide: nothing is cut off, every button is easy to press`, async () => {
    const { page, done } = await open({ viewport: { width, height: 850 } });
    // Parts below the screen are not laid out until you scroll to them. Show them all, to measure them all.
    await page.addStyleTag({ content: '.part { content-visibility: visible !important; }' });
    const { side, small, unnamed } = await page.evaluate(() => {
      const all = [...document.querySelectorAll('button, a, input, summary')];
      return {
        side: document.documentElement.scrollWidth - innerWidth,
        small: all.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.outerHTML),
        unnamed: all.filter((e) => !e.textContent && !e.labels?.length && !e.ariaLabel).map((e) => e.outerHTML),
      };
    });
    assert.equal(side, 0, 'the page scrolls to the side');
    assert.deepEqual(small, []); assert.deepEqual(unnamed, []);
    await done();
  }])),
  'the 3D object starts and the ball rolls out': async () => {
    const { page, done } = await open({ viewport: { width: 500, height: 800 } }, allow3D);
    await page.locator('canvas.live').waitFor({ timeout: 1000 });
    assert.equal(await page.locator('.scene img').isVisible(), false, 'the still picture lies under the moving one');
    await done();
  },
  'a device without 3D keeps the picture, with the ball outside': async () => {
    const { page, done } = await open({});
    assert.match(await page.locator('.scene img').getAttribute('srcset'), /outside/);
    assert.equal(await page.locator('canvas.live').count(), 0);
    await done();
  },
  'less movement: the 3D object is not even loaded': async () => {
    const context = await browser.newContext({ reducedMotion: 'reduce' }), page = await context.newPage(), asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.goto(`${site.url}/styleguide`);
    await page.locator('.opening[data-moment=after]').waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(asked.some((url) => /worker|light/.test(url)), false);
    assert.match(await page.locator('.scene img').getAttribute('srcset'), /outside/);
    await context.close();
  },
  'the parts answer: address, steps, amounts': async () => {
    const { page, done } = await open({});
    const field = page.getByRole('textbox', { name: 'Stellar address', exact: true }), ask = page.getByRole('button', { name: 'See what is stuck' });
    await field.fill('hello'); await ask.click();
    await page.getByText('starts with G or C and has 56').waitFor();
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    await page.getByRole('button', { name: 'Finish this step' }).click();
    await page.getByRole('img', { name: 'Step 2 of 3' }).waitFor();
    await page.getByRole('button', { name: 'Finish this step' }).click();
    await page.waitForTimeout(900);
    await page.setViewportSize({ width: 375, height: 800 });
    const out = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(out, 0, 'the ball sticks out while the window gets narrower');
    await page.getByRole('button', { name: 'Count again' }).click();
    await page.waitForTimeout(800);
    assert.equal(await page.locator('.amount [aria-hidden]').textContent(), '100.20');
    await done();
  },
};

let failed = 0;
try {
  await Promise.all(Object.entries(checks).map(async ([name, check]) => {
    try { await check(); console.log(`  pass   ${name}`); } catch (e) { failed++; console.log(`  FAIL   ${name}\n${e.message}`); }
  }));
} finally { await browser.close(); await site.stop(); }
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exitCode = failed ? 1 : 0;
