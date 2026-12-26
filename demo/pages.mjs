// Opens our pages in a real Chromium: three sizes, a weak device, and a person who asked for less movement.
// Stellar does not answer in these checks, so they never depend on the internet. With "live" it asks Stellar for real.
// SITE=https://… looks at the page online. PICTURES=some/folder saves pictures. ONLY=text runs the checks with this text in their name.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Address, Asset, BASE_FEE, Contract, Keypair, Networks, SorobanDataBuilder, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import axe from 'axe-core';
import { chromium, devices } from 'playwright';
import { addReader, serveFolder } from './browser.mjs';

const isLive = process.argv[2] === 'live';
// Two ports, so that both kinds of checks can run at the same time.
const site = process.env.SITE ? { url: process.env.SITE, stop: async () => {} } : await serveFolder(fileURLToPath(new URL('../apps/web/dist', import.meta.url)), isLive ? 4182 : 4181, { onePage: true });
const browser = await chromium.launch();

const STELLAR = /^https:\/\/(mainnet\.sorobanrpc\.com|rpc\.lightsail\.network|soroban-rpc\.mainnet\.stellar\.gateway\.fm|soroban-testnet\.stellar\.org|friendbot\.stellar\.org)\//;
/** Every public connection says that it is too busy. */
const silent = (page) => page.route(STELLAR, (route) => route.fulfill({
  headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
  json: { jsonrpc: '2.0', id: 1, error: { code: -32004, message: 'preflight queue full; retry later' } },
}));

/** Opens a page and collects everything that goes wrong on it. Only some pages may ask Stellar, no page may ask anyone else, and nothing is ever sent to mainnet. */
async function open(options, { path = '/', before } = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage(), wrong = [];
  page.on('pageerror', (e) => wrong.push(String(e)));
  // A public connection may drop a question. The page then asks again, so only its answer on the screen counts.
  page.on('console', (m) => { if (m.type() === 'error' && !(isLive && STELLAR.test(m.location().url))) wrong.push(m.text()); });
  // Leaving a page cancels everything that it still loads. That is no fault. A missing or a blocked file has another error.
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED' && !(isLive && STELLAR.test(r.url()))) wrong.push(`${r.url()} did not load: ${r.failure()?.errorText}`); });
  page.on('request', (r) => { if (!r.url().startsWith(site.url) && !(['/', '/try', '/rescue', '/phoenix', '/check'].includes(path.split('?')[0]) && STELLAR.test(r.url())) && !/^(data|blob):/.test(r.url())) wrong.push(`asks another site: ${r.url()}`); });
  await context.route(/^https:\/\/(mainnet|rpc\.lightsail|soroban-rpc\.mainnet)/, (route) => {
    if (!route.request().postData()?.includes('"sendTransaction"')) return route.fallback();
    wrong.push('tried to send something to mainnet');
    return route.abort();
  });
  if (before) await before(page);
  await page.goto(site.url + path);
  if (path === '/') await page.locator('.opening[data-moment=after]').waitFor({ timeout: 25_000 });
  return { context, page, done: async () => { assert.deepEqual(wrong, []); await context.close(); } };
}
/** A test computer has no graphics chip, and the page would keep its picture. This lets it draw anyway. */
const allow3D = (page) => page.route('**/worker*.js', async (route) => {
  const answer = await route.fetch();
  await route.fulfill({ response: answer, body: (await answer.text()).replace('swiftshader', 'not this one') });
});

/** A stand-in for the extension of Varial (formerly Freighter). It only shares an address and a network, and signs nothing. A check can change its network. */
const varial = (page, address, network = Networks.TESTNET) => page.addInitScript(([publicKey, passphrase]) => {
  globalThis.varialNetwork = passphrase;
  addEventListener('message', ({ data }) => {
    if (data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return;
    postMessage({ source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: data.messageId, isConnected: true, isAllowed: true, publicKey, networkDetails: { network: 'TESTNET', networkName: 'Test Net', networkPassphrase: globalThis.varialNetwork } }, location.origin);
  });
}, [address, network]);

const TEST_MONEY = '/rescue?money=test', ONE_BY_ONE = '/rescue?money=test&way=one-by-one';
const field = (page) => page.getByRole('textbox', { name: 'Stellar address', exact: true });
const look = (page) => page.getByRole('button', { name: 'See what is stuck' }).click();

const checks = {
  ...Object.fromEntries(['/', '/try', '/rescue', TEST_MONEY, ONE_BY_ONE, '/extension', '/phoenix', '/check'].flatMap((path) => [375, 768, 1440].map((width) => [`${path} at ${width} pixels: nothing is cut off, every button is easy to press`, async () => {
    const { page, done } = await open({ viewport: { width, height: 850 } }, { path, before: silent });
    if (path === '/') await page.getByText('A second example: money in an app').scrollIntoViewIfNeeded();
    await page.locator('h1').first().waitFor();
    const { side, small, unnamed } = await page.evaluate(() => {
      const all = [...document.querySelectorAll('button, a, input, summary')].filter((e) => e.checkVisibility());
      return {
        side: document.documentElement.scrollWidth - innerWidth,
        small: all.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.outerHTML),
        unnamed: all.filter((e) => !e.textContent && !e.labels?.length && !e.ariaLabel).map((e) => e.outerHTML),
      };
    });
    assert.equal(side, 0, 'the page scrolls to the side');
    assert.deepEqual(small, []); assert.deepEqual(unnamed, []);
    await done();
  }]))),
  ...Object.fromEntries(['/', '/try', '/rescue', TEST_MONEY, ONE_BY_ONE, '/extension', '/phoenix', '/check'].flatMap((path) => [375, 1440].map((width) => [`${path} at ${width} pixels: works for a screen reader, with enough contrast, and with the Tab key alone`, async () => {
    // Without movement, so that nothing is measured while it fades in.
    const { page, done } = await open({ viewport: { width, height: 850 }, reducedMotion: 'reduce' }, { path, before: silent });
    await page.locator('h1').first().waitFor();
    await page.evaluate(axe.source);
    const found = await page.evaluate(async () => (await window.axe.run()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`));
    assert.deepEqual(found, []);
    // Every button, link and field gets the focus, one after the other, and you can see where it is.
    const all = await page.evaluate(() => [...document.querySelectorAll('button, a[href], input, summary')].filter((e) => e.checkVisibility() && !e.disabled && e.tabIndex >= 0).length);
    const seen = new Set();
    // Some pages start on their title. One more round then reaches what stands before it.
    for (let i = 0; i <= all; i++) {
      await page.keyboard.press('Tab');
      const now = await page.evaluate(() => {
        const e = document.activeElement;
        if (e === document.body) return undefined;
        const look = getComputedStyle(e), around = getComputedStyle(e.parentElement);
        return { name: `${e.tagName} ${e.textContent || e.name} ${[...document.querySelectorAll('*')].indexOf(e)}`, shown: [look, around].some((s) => s.outlineStyle !== 'none' && s.outlineWidth !== '0px') };
      });
      if (!now) continue;
      assert.ok(now.shown, `you cannot see the focus on: ${now.name}`);
      seen.add(now.name);
    }
    assert.equal(seen.size, all, 'the Tab key does not reach everything');
    await done();
  }]))),
  'a weak line: a part of the page that breaks off twice is asked for again': async () => {
    let asked = 0;
    const { context, page } = await open({}, { path: '/try', before: (p) => p.route('**/assets/Try-*.js', (route) => (++asked < 3 ? route.abort('connectionreset') : route.fallback())) });
    await page.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(asked, 3);
    await context.close();
  },
  'a part of the page that never comes: the page says so and is not empty': async () => {
    const { context, page } = await open({ viewport: { width: 375, height: 850 } }, { path: '/try', before: (p) => p.route('**/assets/Try-*.js', (route) => route.abort('connectionreset')) });
    await page.getByRole('alert').getByRole('heading', { name: 'This page did not load completely' }).waitFor();
    assert.ok(await page.getByRole('link', { name: 'Outlive', exact: true }).isVisible(), 'the top of the page is gone');
    await picture(page, 'did-not-load');
    await page.unroute('**/assets/Try-*.js');
    await page.getByRole('button', { name: 'Load it again' }).click();
    await page.getByRole('heading', { level: 1 }).waitFor();
    await context.close();
  },
  ...Object.fromEntries(['/', '/try', '/rescue', TEST_MONEY, '/phoenix', '/check'].flatMap((path) => [375, 768, 1121, 1440].map((width) => [`${path} at ${width} pixels: you find the extension at the top, and the download works`, async () => {
    const { page, done } = await open({ viewport: { width, height: 850 } }, { path, before: silent });
    const top = page.locator('header.top');
    if (width === 375) await top.getByRole('button', { name: 'Menu' }).click();
    const { width: broad, over } = await top.evaluate((e) => ({ width: document.documentElement.scrollWidth - innerWidth, over: [...e.querySelectorAll('a, button, em')].filter((x) => x.checkVisibility()).some((x, i, all) => all.some((y, j) => { const [a, b] = [x, y].map((z) => z.getBoundingClientRect()); return j > i && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; })) }));
    assert.equal(broad, 0, 'the page scrolls to the side'); assert.equal(over, false, 'two things at the top lie over each other');
    await top.getByRole('link', { name: 'Get the extension' }).click();
    await page.getByRole('heading', { name: 'Get the Outlive extension' }).waitFor();
    const coming = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download the extension' }).click();
    assert.equal((await coming).suggestedFilename(), 'outlive-extension.zip');
    assert.equal(await (await coming).failure(), null);
    await done();
  }]))),
  'the extension page on a phone sends you to a computer, and in a browser that has it, it says so': async () => {
    const phone = await open(devices['Pixel 7'], { path: '/extension', before: silent });
    await phone.page.getByText('Phone browsers cannot run it').waitFor();
    assert.equal(await phone.page.getByRole('link', { name: 'Download the extension' }).count(), 0);
    await phone.done();
    const computer = await open({}, { path: '/extension', before: silent });
    await computer.page.getByRole('button', { name: 'I added it, look again' }).click();
    await computer.page.getByText('We still cannot find it').waitFor();
    await computer.done();
    // It answers an empty message with "refused" and its version, like the real one. The real one is asked in rescue.mjs.
    const has = (version) => (p) => p.addInitScript((v) => { (globalThis.chrome ??= {}).runtime = { sendMessage: (id, message, reply) => setTimeout(() => reply({ state: 'refused', ...(v && { version: v }) })) }; }, version);
    const { version } = JSON.parse(readFileSync(new URL('../apps/extension/package.json', import.meta.url), 'utf8'));
    const { page, done } = await open({}, { path: '/extension', before: has(version) });
    await page.getByRole('heading', { name: 'The Outlive extension is ready' }).waitFor();
    await done();
    // The first ones did not say their version.
    for (const old of [undefined, '0.1.0']) {
      const { page: p, done: close } = await open({ viewport: { width: 375, height: 850 } }, { path: '/extension', before: has(old) });
      await p.getByRole('heading', { name: 'Your Outlive extension is too old' }).waitFor();
      await p.getByText('First take the old one away').waitFor();
      await picture(p, 'extension-old-375');
      await close();
    }
  },
  'the rescue: a connected wallet hides the ways to connect, and a missing extension comes first': async () => {
    const address = Keypair.random().publicKey();
    const { page, done } = await open({ viewport: { width: 375, height: 800 } }, { path: TEST_MONEY, before: async (p) => { await silent(p); await varial(p, address); } });
    const connect = page.getByRole('button', { name: 'Connect Varial (formerly Freighter)' }), make = page.getByRole('button', { name: 'Make a test wallet for me' });
    await connect.click();
    await page.getByRole('heading', { name: 'Your new wallet is connected' }).waitFor({ timeout: 25_000 });
    assert.equal(await page.locator('.address code').textContent(), address);
    assert.equal(await connect.count() + await make.count(), 0, 'it still offers to connect a wallet');
    await picture(page, 'rescue-connected-375');
    await page.getByRole('button', { name: 'Use another wallet' }).click();
    await make.waitFor(); await connect.click();
    await page.getByRole('button', { name: 'Use this wallet' }).click();
    await page.getByRole('heading', { name: 'First add the Outlive extension' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Start the rescue' }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await picture(page, 'rescue-add-375');
    await done();
  },
  ...Object.fromEntries([375, 1440].map((width) => [`the rescue at ${width} pixels asks first which money, and chooses nothing itself`, async () => {
    // Anything that is not exactly one of our addresses leads to the same question.
    for (const path of ['/rescue', '/rescue?money=both', `${TEST_MONEY}&x=1`]) {
      const { page, done } = await open({ viewport: { width, height: 850 } }, { path, before: silent });
      await page.getByRole('heading', { name: 'Which money do you want to rescue?' }).waitFor();
      await page.getByText('Beta, not audited').first().waitFor();
      assert.equal(await page.getByRole('link', { name: /Use real money/ }).getAttribute('href'), '/rescue?money=real');
      assert.equal(await page.getByRole('button', { name: /Connect/ }).count(), 0, 'it goes on without an answer');
      if (path === '/rescue') await picture(page, `choose-${width}`);
      if (path === '/rescue') {
        await page.getByRole('link', { name: /Use test money/ }).click();
        await page.getByRole('heading', { name: 'Where should your tokens go?' }).waitFor();
        await page.getByRole('note', { name: 'You are using test money' }).waitFor();
        await picture(page, `rescue-start-${width}`);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await done();
    }
  }])),
  'the page for real money says so, says beta, and offers no test wallet': async () => {
    for (const width of [375, 1440]) {
      const { page, done } = await open({ viewport: { width, height: 850 } }, { path: '/rescue?money=real', before: silent });
      await page.getByRole('note', { name: 'You are using real money' }).waitFor();
      await page.getByText('Beta, not audited').first().waitFor();
      assert.equal(await page.getByRole('button', { name: /test wallet/i }).count(), 0);
      assert.equal(await page.getByRole('button', { name: /^Connect Varial/ }).count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await picture(page, `rescue-real-${width}`);
      await done();
    }
  },
  'every screen of the test-money pages says "Test money"': async () => {
    for (const path of [TEST_MONEY, ONE_BY_ONE, '/try', '/try?gone', '/phoenix?sample']) {
      const { page, done } = await open({}, { path, before: silent });
      await page.getByRole('note', { name: 'You are using test money' }).waitFor();
      assert.equal(await page.getByRole('note', { name: 'You are using real money' }).count(), 0);
      await done();
    }
    const { page, done } = await open({}, { path: '/phoenix', before: silent });
    await page.getByRole('note', { name: 'You are using real money' }).waitFor();
    await done();
  },
  'Varial on the wrong network: the page says how to switch, sees the change and goes on by itself': async () => {
    const { page, done } = await open({ viewport: { width: 375, height: 850 } }, { path: TEST_MONEY, before: async (p) => { await silent(p); await varial(p, Keypair.random().publicKey(), Networks.PUBLIC); } });
    await page.getByRole('button', { name: 'Connect Varial (formerly Freighter)' }).click();
    await page.getByRole('heading', { name: 'Switch Varial to “Test Net”' }).waitFor();
    await page.waitForTimeout(2500);
    assert.equal(await page.getByRole('heading', { name: 'Your new wallet is connected' }).count(), 0, 'it went on with the wrong network');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await picture(page, 'switch-network-375');
    await page.evaluate((right) => { globalThis.varialNetwork = right; }, Networks.TESTNET);
    await page.getByRole('heading', { name: 'Your new wallet is connected' }).waitFor({ timeout: 25_000 });
    await done();
  },
  'the 3D object starts and the ball rolls out': async () => {
    const { page, done } = await open({ viewport: { width: 500, height: 800 } }, { before: async (p) => { await silent(p); await allow3D(p); } });
    await page.locator('canvas.live').waitFor({ timeout: 1000 });
    assert.equal(await page.locator('.scene img').isVisible(), false, 'the still picture lies under the moving one');
    await done();
  },
  'a device without 3D keeps the picture, with the ball outside': async () => {
    const { page, done } = await open({}, { before: silent });
    assert.match(await page.locator('.scene img').getAttribute('srcset'), /outside/);
    assert.equal(await page.locator('canvas.live').count(), 0);
    await done();
  },
  'less movement: the 3D object is not even loaded': async () => {
    const context = await browser.newContext({ reducedMotion: 'reduce' }), page = await context.newPage(), asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await silent(page);
    await page.goto(site.url);
    await page.locator('.opening[data-moment=after]').waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(asked.some((url) => /\/(worker|light)-/.test(url)), false);
    assert.match(await page.locator('.scene img').getAttribute('srcset'), /outside/);
    await context.close();
  },
  'the ball stays in its groove when the window gets narrower': async () => {
    const { page, done } = await open({}, { path: TEST_MONEY, before: async (p) => { await silent(p); await varial(p, Keypair.random().publicKey()); } });
    await page.getByRole('button', { name: 'Connect Varial (formerly Freighter)' }).click();
    await page.getByRole('button', { name: 'Use this wallet' }).click({ timeout: 25_000 });
    await page.getByRole('img', { name: 'Step 2 of 3' }).waitFor();
    await page.waitForTimeout(900);
    await page.setViewportSize({ width: 375, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await done();
  },
  'Phoenix: a part that costs too much does not block the next one': async () => {
    const owner = Keypair.random().publicKey();
    // The thread that reads from Stellar gives a made-up answer here, so that the expensive part comes first.
    const answer = `const pool = { address: 'P', holds: [{ token: 'a', amount: 1n }, { token: 'b', amount: 1n }], shareToken: 's', shares: 1n, staking: 't' }, part = { pool, owner: '${owner}', shares: 5n };
      const dear = { part: { ...part, stakedSince: 1700000000n }, names: ['PHO', 'USDC'], loses: true, plan: { ...part, networkPassphrase: 'x', receives: [41000000n, 800000n], atLeast: [40000000n, 790000n], cost: 907400000n, waking: 907000000n, seconds: 1, rewards: [] } };
      const old = { part, names: ['PHO', 'USDC'], claim: { owed: [{ code: 'PHO', token: 'a', amount: 4960800000n, decimals: 7, accepted: true }], cost: 92200000n, waking: 92000000n, loses: false } };
      onmessage = ({ data: { id, ask } }) => { if (ask.what === 'leaving') postMessage({ id, reply: { is: 'done', value: { deposits: [[{ code: 'PHO', amount: 41000000n }, { code: 'USDC', amount: 800000n }]], exits: [dear, old], xlm: 100000000n, unread: 0 } } }); };`;
    const { page, done } = await open({ viewport: { width: 375, height: 850 } }, { path: `/phoenix#${owner}`, before: async (p) => { await silent(p); await varial(p, owner, Networks.PUBLIC); await p.route('**/assets/read.worker-*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: answer })); } });
    const leave = page.locator('.leave'), next = page.getByRole('button', { name: 'Look at the next part' });
    await leave.getByText('You can leave').waitFor();
    assert.match(await leave.textContent(), /90\.74 XLM.*wakes it up, and that alone costs about 90\.70 XLM.*you would pay more than you get\. It is better to wait.*holds 10\.00 XLM/);
    await picture(page, 'phoenix-too-expensive-375');
    await next.click();
    await leave.getByText('Rewards are waiting for you').waitFor();
    assert.match(await leave.textContent(), /The pool itself is empty now.*PHO496\.08.*Network cost9\.22 XLM/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await picture(page, 'phoenix-old-pool-375');
    await next.click();
    await leave.getByText('You can leave').waitFor();
    // Real money: nobody can sign before they have read that this is a beta and ticked it.
    await page.getByRole('button', { name: 'Connect a wallet to leave' }).click();
    const out = page.getByRole('button', { name: 'Take my money out' }), tick = page.getByRole('checkbox', { name: /Beta, not audited\. We have only run trials here, no real exit yet\. I understand/ });
    await tick.waitFor({ timeout: 20_000 });
    assert.equal(await out.isDisabled(), true, 'the button works without the tick');
    await tick.scrollIntoViewIfNeeded();
    await picture(page, 'phoenix-understand-375');
    await tick.check();
    assert.equal(await out.isDisabled(), false);
    // It stays for the next part, and "Take my rewards" needs it too.
    await next.click();
    assert.equal(await page.getByRole('button', { name: 'Take my rewards' }).isDisabled(), false);
    await tick.uncheck();
    assert.equal(await page.getByRole('button', { name: 'Take my rewards' }).isDisabled(), true);
    await done();
  },
  'when Stellar does not answer, the home page says so and shows no number': async () => {
    const { page, done } = await open({}, { path: '/', before: silent });
    const phoenix = page.locator('.phoenix');
    await phoenix.scrollIntoViewIfNeeded();
    await phoenix.getByText('Stellar does not answer right now').waitFor({ timeout: 25_000 });
    assert.doesNotMatch(await phoenix.textContent(), /\$\d|\d of \d|\d XLM/);
    await field(page).fill(Keypair.random().publicKey()); await look(page);
    await page.locator('.found').getByText('we cannot say what is inside').waitFor({ timeout: 25_000 });
    assert.equal(await page.getByText('We found nothing').count(), 0, 'no answer is shown as "nothing"');
    await page.getByRole('button', { name: 'Try the sample' }).click();
    await page.getByText('The trial did not work this time').waitFor({ timeout: 25_000 });
    assert.doesNotMatch(await page.locator('.leave').textContent(), /Contract works|\d XLM/);
    await done();
  },
  'the address box helps with the usual mistakes, and throws a secret key away': async () => {
    const { page, done } = await open({}, { path: '/', before: silent });
    const asked = [];
    page.on('request', (r) => asked.push(r.postData() ?? ''));
    for (const [text, answer] of [['', 'Paste an address first'], ['my-wallet.app', 'name of a website'], ['GABC', 'has 56 letters and numbers']]) {
      await field(page).fill(text); await look(page);
      await page.getByText(answer).waitFor();
    }
    const secret = Keypair.random().secret();
    await field(page).fill(secret); await look(page);
    await page.getByText('This is a secret key').waitFor();
    assert.equal(await field(page).inputValue(), '');
    assert.equal(asked.some((body) => body.includes(secret)), false);
    const address = Keypair.random().publicKey(), typo = address.slice(0, -1) + (address.endsWith('A') ? 'B' : 'A');
    await field(page).fill(typo); await look(page);
    await page.getByText('There is a typing mistake').waitFor();
    await done();
  },
  'the Phoenix page: Stellar does not answer, and Varial is not there': async () => {
    const { page, done } = await open({ viewport: { width: 375, height: 800 } }, { path: '/phoenix', before: silent });
    await page.getByRole('button', { name: 'Connect Varial (formerly Freighter)' }).click();
    await page.getByText('We cannot find Varial (formerly Freighter) in this browser').waitFor();
    await field(page).fill(Keypair.random().publicKey());
    await page.getByRole('button', { name: 'See what I have' }).click();
    const leave = page.locator('.leave');
    await leave.getByText('we cannot say what is inside').waitFor({ timeout: 25_000 });
    assert.equal(await page.getByText('We see nothing of yours').count(), 0, 'no answer is shown as "nothing"');
    assert.equal(await page.getByRole('button', { name: 'Take my money out' }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await done();
  },
  'the page for wallet teams: mistakes get help, and no answer is never a yes': async () => {
    const { page, done } = await open({ viewport: { width: 375, height: 800 } }, { path: '/check', before: silent });
    const ask = async (text) => { await field(page).fill(text); await page.getByRole('button', { name: 'Check this wallet' }).click(); };
    await ask('my-wallet.app');
    await page.getByText('We need the address of one wallet').waitFor();
    await ask(Keypair.random().publicKey());
    await page.getByText('An address that starts with G is not a passkey wallet').waitFor();
    await page.getByRole('button', { name: 'Try it with our sample wallet' }).click();
    await page.getByText('did not answer, so we could not check').waitFor({ timeout: 25_000 });
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    assert.equal(await page.getByText(/Users can(not)? leave( with|\.)/).count(), 0, 'no answer is shown as a yes or a no');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await done();
  },
  'the try page on a device without a passkey: it says so, and sends you to your phone': async () => {
    const own = (has) => (p) => p.addInitScript((yes) => { PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => yes; }, has);
    const without = await open({ viewport: { width: 375, height: 800 } }, { path: '/try', before: own(false) });
    await without.page.getByRole('heading', { name: 'This device has no passkey ready' }).waitFor();
    const text = await without.page.locator('.warning').textContent();
    for (const part of ['Open this page on your phone', new URL(site.url).host + '/try', 'scan the code']) assert.ok(text.includes(part), `"${part}" is missing in: ${text}`);
    assert.equal(await without.page.getByRole('button', { name: 'Make a wallet with my passkey' }).isEnabled(), true);
    await picture(without.page, 'try-no-passkey-375');
    await without.done();
    const having = await open({}, { path: '/try', before: own(true) });
    await having.page.getByRole('button', { name: 'Make a wallet with my passkey' }).waitFor();
    await having.page.waitForTimeout(300);
    assert.equal(await having.page.getByText('This device has no passkey').count(), 0);
    await having.done();
    const old = await open({}, { path: '/try', before: (p) => p.addInitScript(() => { delete globalThis.PublicKeyCredential; }) });
    await old.page.getByText('This browser has no passkeys').waitFor();
    await old.page.getByText('Open this page on your phone').waitFor();
    await old.done();
  },
  'the try page: a person who cancels, and a Stellar that does not answer': async () => {
    const { context, page, done } = await open({ viewport: { width: 375, height: 800 } }, { path: '/try', before: silent });
    await page.getByText('Rescue a wallet yourself').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await addReader(context, page);
    await page.getByRole('button', { name: 'Make a wallet with my passkey' }).click();
    await page.getByText('That did not work this time').waitFor({ timeout: 25_000 });
    assert.equal(await page.getByText('Your wallet is ready').count(), 0);
    await page.goto(`${site.url}/try?gone`);
    await page.evaluate(() => { navigator.credentials.get = async () => { throw new DOMException('cancelled', 'NotAllowedError'); }; });
    await page.getByRole('button', { name: 'Use your passkey' }).click();
    await page.getByText('The passkey was not used').waitFor();
    await done();
  },
  'on a phone: the menu opens, and the rescue says that it needs a computer': async () => {
    const { page, done } = await open(devices['Pixel 7'], { path: '/', before: silent });
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('link', { name: 'Rescue a wallet' }).click();
    await page.getByText('The rescue needs a computer').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.getByRole('button', { name: 'I am on a computer' }).click();
    await page.getByText('Which money do you want to rescue?').waitFor();
    await done();
  },
};

const SAMPLE_TOKEN = JSON.parse(readFileSync(new URL('../deployments/testnet.json', import.meta.url), 'utf8')).samplePool.token;
const testnet = new rpc.Server('https://soroban-testnet.stellar.org');
/** Reads an XLM balance straight from testnet, not from any screen. */
async function xlm(who, asker) {
  const tx = new TransactionBuilder(await testnet.getAccount(asker), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(Asset.native().contractId(Networks.TESTNET)).call('balance', Address.fromString(who).toScVal())).setTimeout(30).build();
  const { hi, lo } = (await testnet.simulateTransaction(tx)).result.retval.i128;
  return (BigInt(hi) << 64n) + BigInt(lo);
}
/** A picture of every step, when PICTURES names a folder. */
const picture = async (page, name) => { if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${name}.png`, fullPage: true }); };

/** These ask Stellar for real: Phoenix on mainnet, our sample app on testnet. */
const live = {
  ...Object.fromEntries([375, 1440].map((width) => [`the sample app at ${width} pixels: a live trial exit, and no wallet is needed`, async () => {
    const { page, done } = await open({ viewport: { width, height: 850 } }, { path: '/' });
    await page.getByRole('button', { name: 'Try the sample' }).click();
    const sample = page.locator('.leave');
    await sample.getByText('Yes, all of it').waitFor({ timeout: 40_000 });
    const text = await sample.textContent();
    for (const part of ['Sample, not real money', 'The trial paid100.00 XLM', 'You receive at least99.50 XLM', 'A trial moves nothing']) assert.ok(text.includes(part), `"${part}" is missing in: ${text}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await sample.getByRole('button', { name: 'Look inside my own address' }).click();
    assert.equal(await field(page).evaluate((e) => e === document.activeElement), true);
    await done();
  }])),
  'the rescue with an empty Varial account: free test money first, then it goes on': async () => {
    const { page, done } = await open({}, { path: TEST_MONEY, before: (p) => varial(p, Keypair.random().publicKey()) });
    await page.getByRole('button', { name: 'Connect Varial (formerly Freighter)' }).click();
    await page.getByText('This wallet needs a little test money first').waitFor({ timeout: 25_000 });
    assert.equal(await page.getByRole('button', { name: 'Use this wallet' }).count(), 0);
    await picture(page, 'rescue-empty');
    await page.getByRole('button', { name: 'Add free test money' }).click();
    await page.getByRole('button', { name: 'Use this wallet' }).waitFor({ timeout: 60_000 });
    await done();
  },
  ...Object.fromEntries([375, 1440].map((width) => [`the try page at ${width} pixels: a real wallet, its website gone, and a real rescue with the passkey alone`, async () => {
    const { context, page, done } = await open({ viewport: { width, height: 850 } }, { path: '/try' });
    await addReader(context, page);
    const started = Date.now(), step = async (title, name) => {
      await page.getByRole('heading', { name: title }).waitFor({ timeout: 60_000 });
      await page.waitForTimeout(800);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await picture(page, `try-${name}-${width}`);
    };
    await step('Rescue a wallet yourself', '1');
    await page.getByRole('button', { name: 'Make a wallet with my passkey' }).click();
    await step('Your wallet is ready', '2');
    const old = (await page.locator('.address code').textContent()).trim();
    await page.getByRole('button', { name: 'Make the website disappear' }).click();
    await step('The website is gone', '3');
    // The page must have nothing left: no address on the screen, and nothing kept in the browser.
    const kept = await page.evaluate(async () => JSON.stringify([document.body.textContent, { ...localStorage }, { ...sessionStorage }, await indexedDB.databases(), document.cookie, location.href]));
    assert.equal(kept.includes(old), false, 'the page still knows the old wallet');
    assert.ok(kept.includes(',{},{},[],"",'), `the page kept something: ${kept}`);
    await page.getByRole('button', { name: 'Use your passkey' }).click();
    await step('We found your wallet', '4');
    const [found, to] = (await page.locator('.address code').allTextContents()).map((a) => a.trim());
    assert.equal(found, old);
    const before = await xlm(to, to);
    assert.equal(await xlm(old, to), 100_0000000n, 'something moved before the approval');
    await page.getByRole('button', { name: 'Move these tokens' }).click();
    await step('Your tokens are out', '5');
    const hash = (await page.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).split('/').pop();
    const sent = await testnet.getTransaction(hash);
    assert.equal(sent.status, 'SUCCESS');
    assert.equal(await xlm(old, to), 0n);
    assert.equal(await xlm(to, to), before + 100_0000000n - BigInt(sent.resultXdr.feeCharged.toString()));
    console.log(`  read   rescued in ${((Date.now() - started) / 1000).toFixed(0)} s: https://stellar.expert/explorer/testnet/tx/${hash}`);
    await done();
  }])),
  'the line breaks right after sending: the page is not sure, looks again, and then it knows': async () => {
    const { context, page, done } = await open({ viewport: { width: 375, height: 850 } }, { path: '/try' });
    await addReader(context, page);
    const press = (name) => page.getByRole('button', { name }).click(), see = (name) => page.getByRole('heading', { name }).waitFor({ timeout: 80_000 });
    await press('Make a wallet with my passkey');
    await see('Your wallet is ready');
    await press('Make the website disappear');
    await press('Use your passkey');
    await see('We found your wallet');
    const [old, to] = (await page.locator('.address code').allTextContents()).map((a) => a.trim());
    // The transaction reaches Stellar for real. Only the answer gets lost, and every question after it.
    let sent = false;
    const breaks = async (route) => {
      const { method } = route.request().postDataJSON();
      if (method === 'sendTransaction' && !sent) { sent = true; await route.fetch(); return route.abort(); }
      return sent ? route.abort() : route.continue();
    };
    await page.route('https://soroban-testnet.stellar.org/**', breaks);
    await press('Move these tokens');
    await see('We are not sure yet');
    assert.doesNotMatch(await page.locator('main').textContent(), /Nothing moved|did not work|stopped/);
    assert.equal(await xlm(old, to), 0n, 'this check wants the case in which the tokens have really moved');
    await picture(page, 'try-unsure');
    await press('Look again');
    await page.getByText('Asking Stellar how it ended').waitFor();
    await page.unroute('https://soroban-testnet.stellar.org/**', breaks);
    await see('Your tokens are out');
    await done();
  },
  ...Object.fromEntries([375, 1440].map((width) => [`the page for wallet teams at ${width} pixels: our sample wallet passes, with one thing to fix`, async () => {
    const { page, done } = await open({ viewport: { width, height: 850 } }, { path: '/check' }), answer = page.locator('.place');
    await picture(page, `check-1-${width}`);
    await page.getByRole('button', { name: 'Try it with our sample wallet' }).click();
    await answer.getByRole('heading', { name: 'Users can leave. 1 thing to fix.' }).waitFor({ timeout: 40_000 });
    assert.deepEqual((await answer.locator('.checks .pill').allTextContents()).map((t) => t.trim()), ['Pass', 'Pass', 'Pass', 'Pass', 'Fix this']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await picture(page, `check-2-${width}`);
    await done();
  }])),
  // One after the other: every visitor uses the same pool, and a deposit moves its price.
  'leaving Phoenix: a real deposit in our sample pool, staked, and a real way out, also after the price moved': async () => {
    const visit = async (width) => {
      const { page, done } = await open({ viewport: { width, height: 850 } }, { path: '/phoenix?sample' }), leave = page.locator('.leave');
      await page.getByText('Sample, not real money').waitFor();
      await picture(page, `phoenix-1-${width}`);
      await page.getByRole('button', { name: 'Put test money in the pool' }).click();
      await leave.getByText('You can leave').waitFor({ timeout: 90_000 });
      await picture(page, `phoenix-2-${width}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      return { page, leave, press: (name) => page.getByRole('button', { name }).click(), out: async () => {
        const me = (await leave.locator('.address code').textContent()).trim(), least = Number(/at least([\d.,]+) XLM/.exec(await leave.textContent())[1]), before = await xlm(me, me);
        assert.ok(least > 9 && least < 11, `the least is ${least} XLM`);
        await page.getByRole('button', { name: 'Take my money out' }).click();
        await leave.getByText('Your money is out').waitFor({ timeout: 60_000 });
        await picture(page, `phoenix-3-${width}`);
        const hash = (await page.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).split('/').pop();
        const sent = await testnet.getTransaction(hash), cost = BigInt(sent.resultXdr.feeCharged.toString());
        assert.equal(sent.status, 'SUCCESS');
        assert.ok(await xlm(me, me) - before + cost >= BigInt(Math.round(least * 1e7)), 'less arrived than promised');
        console.log(`  read   left the sample pool: https://stellar.expert/explorer/testnet/tx/${hash}`);
        await done();
      } };
    };
    const first = await visit(375), second = await visit(1440);
    // Rewards that come at the last moment. Our sample pool pays none, so for this the script changes one answer of
    // Stellar until the person has taken them. The transaction that takes them is real.
    // It also says once that the history of the rewards sleeps, as it does on mainnet, so that we see the price.
    let taken = false, sleeps = true;
    await second.page.route('https://soroban-testnet.stellar.org/**', async (route) => {
      const { method, params } = route.request().postDataJSON();
      const [op] = params?.transaction ? TransactionBuilder.fromXDR(params.transaction, Networks.TESTNET).operations : [];
      if (op?.type === 'restoreFootprint') return route.fulfill({ json: { jsonrpc: '2.0', id: 1, result: { minResourceFee: '92000000', transactionData: new SorobanDataBuilder().build().toXdr('base64'), latestLedger: 1 } } });
      const name = op?.func?.type === 'hostFunctionTypeInvokeContract' ? op.func.invokeContract.functionName.toString() : '';
      if (method === 'sendTransaction' && name === 'withdraw_rewards') taken = true;
      if (sleeps && method === 'simulateTransaction' && name === 'withdraw_rewards') {
        const response = await route.fetch(), json = await response.json(), { resources, resourceFee } = xdr.SorobanTransactionData.fromXdr(json.result.transactionData, 'base64');
        const { readOnly, readWrite } = resources.footprint, uses = new SorobanDataBuilder().setReadWrite([...readWrite, ...readOnly]).build().resources;
        const ext = xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] }));
        json.result.transactionData = new xdr.SorobanTransactionData({ ext, resources: uses, resourceFee }).toXdr('base64');
        json.result.minResourceFee = String(92_000_000 + Number(json.result.minResourceFee));
        return route.fulfill({ response, json });
      }
      if (taken || method !== 'simulateTransaction' || name !== 'query_withdrawable_rewards') return route.continue();
      const response = await route.fetch(), json = await response.json();
      const one = xdr.ScVal.scvMap([['reward_address', Address.fromString(SAMPLE_TOKEN).toScVal()], ['reward_amount', nativeToScVal(5_0000000n, { type: 'u128' })]]
        .map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })));
      json.result.results[0].xdr = xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('rewards'), val: xdr.ScVal.scvVec([one]) })]).toXdr('base64');
      return route.fulfill({ response, json });
    });
    await second.press('Take my money out');
    await second.leave.getByText('New rewards are waiting for you').waitFor({ timeout: 40_000 });
    await second.press('Look again');
    await second.leave.getByText('Take your rewards first').waitFor({ timeout: 40_000 });
    assert.match(await second.leave.textContent(), /SAMPLE5\.00.*Phoenix forgets these rewards when your stake ends/);
    assert.equal(await second.page.getByRole('button', { name: 'Take my money out' }).count(), 0, 'the exit is there although rewards wait');
    assert.match(await second.leave.textContent(), /Network cost9\.\d\d XLM.*wakes it up, and that alone costs about 9\.20 XLM/);
    await picture(second.page, 'phoenix-rewards-1440');
    sleeps = false;
    await second.press('Leave without these rewards');
    await second.leave.getByText('You leave 5.00 SAMPLE behind').waitFor();
    await picture(second.page, 'phoenix-give-up-1440');
    await second.press('Take the rewards first');
    await second.press('Take my rewards');
    await second.leave.getByText('Your rewards are in your wallet').waitFor({ timeout: 60_000 });
    await picture(second.page, 'phoenix-rewards-taken-1440');
    await second.press('Go on');
    await second.leave.getByText('You can leave').waitFor({ timeout: 60_000 });
    assert.ok(taken, 'nobody took the rewards');
    await second.out();
    // Now the price moves by more than half a percent. The amounts here are too small for that, so once the script gives the pool's own answer.
    let moves = true;
    await first.page.route('https://soroban-testnet.stellar.org/**', (route) => {
      const { method, params } = route.request().postDataJSON();
      const [op] = method === 'simulateTransaction' ? TransactionBuilder.fromXDR(params.transaction, Networks.TESTNET).operations : [];
      const call = op?.func?.type === 'hostFunctionTypeInvokeContract' && op.func.invokeContract;
      if (!moves || !call || call.functionName.toString() !== 'withdraw_liquidity' || scValToNative(call.args[2]) === 1n) return route.continue();
      moves = false;
      return route.fulfill({ json: { jsonrpc: '2.0', id: 1, result: { error: 'HostError: Error(Contract, #303)', events: [], latestLedger: 1 } } });
    });
    await first.press('Take my money out');
    await first.leave.getByText('The pool pays less than a moment ago').waitFor({ timeout: 30_000 });
    await first.press('Look again');
    await first.leave.getByText('You can leave').waitFor({ timeout: 40_000 });
    await first.out();
  },
  'leaving the real Phoenix: a trial on mainnet, and an address with nothing': async () => {
    const { page, done } = await open({}, { path: '/phoenix' });
    const leave = page.locator('.leave'), ask = async (address) => { await field(page).fill(address); await page.getByRole('button', { name: 'See what I have' }).click(); };
    // Phoenix's own staking contract, so no person's address stands here.
    await ask('CAF3UJ45ZQJP6USFUIMVMGOUETUTXEC35R2247VJYIVQBGKTKBZKNBJ3');
    await leave.getByText('You can leave').waitFor({ timeout: 40_000 });
    await picture(page, 'phoenix-mainnet');
    assert.match(await leave.textContent(), /at least[\d.,]+ XLM.*at least[\d.,]+ USDC.*This address is a contract/);
    await ask(Keypair.random().publicKey());
    await leave.getByText('We see nothing of yours in Phoenix').waitFor({ timeout: 40_000 });
    await done();
  },
  'Phoenix: live numbers, and an answer from every pool': async () => {
    const { page, done } = await open({}, { path: '/' });
    const phoenix = page.locator('.phoenix');
    await phoenix.scrollIntoViewIfNeeded();
    await phoenix.getByText('trial exits worked just now').waitFor({ timeout: 40_000 });
    const [dollars, trials, cost] = await phoenix.locator('.figure b').allTextContents();
    assert.match(dollars, /^\$[\d,]+$/); assert.match(trials, /^\d+ of \d+$/); assert.match(cost, /^\d+\.\d\d XLM$/);
    console.log(`  read   ${dollars}, ${trials} trial exits, ${cost}`);
    await done();
  },
  'an address with money in Phoenix, and an address with nothing': async () => {
    const { page, done } = await open({}, { path: '/' });
    // Phoenix's own staking contract, so no person's address stands here.
    await field(page).fill('CAF3UJ45ZQJP6USFUIMVMGOUETUTXEC35R2247VJYIVQBGKTKBZKNBJ3'); await look(page);
    await page.locator('.found').getByText('XLM and USDC pool').waitFor({ timeout: 40_000 });
    await field(page).fill(Keypair.random().publicKey()); await look(page);
    await page.getByText('We found nothing here').waitFor({ timeout: 40_000 });
    await done();
  },
};

const chosen = Object.entries(isLive ? live : checks).filter(([name]) => name.includes(process.env.ONLY ?? ''));
let failed = 0;
try {
  if (!chosen.length) throw new Error(`No check has "${process.env.ONLY}" in its name`);
  // Eight pages at a time. More of them only slow each other down, and then a slow computer looks like a fault.
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let next = chosen.shift(); next; next = chosen.shift()) {
      const [name, check] = next;
      try { await check(); console.log(`  pass   ${name}`); } catch (e) { failed++; console.log(`  FAIL   ${name}\n${e.message}`); }
    }
  }));
} finally { await browser.close(); await site.stop(); }
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exitCode = failed ? 1 : 0;
