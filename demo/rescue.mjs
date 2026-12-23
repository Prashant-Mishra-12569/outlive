// The whole rescue through the real screens: our page, the real extension code
// and Stellar testnet. The passkey reader is virtual and a script does the
// clicking. On the way it runs into every problem it can cause for real.
//
// PICTURES=some/folder npm run test:rescue    saves a picture of every screen
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc,
} from '@stellar/stellar-sdk';
import { addReader, openBrowser, serveFolder } from './browser.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const { rpcUrl, contracts } = JSON.parse(readFileSync(`${here}../deployments/testnet.json`, 'utf8'));
const server = new rpc.Server(rpcUrl);
const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const must = (ok, text) => { if (!ok) throw new Error(text); };

const pictures = process.env.PICTURES;
if (pictures) mkdirSync(pictures, { recursive: true });
let count = 0;
/** One picture for a phone width and one for a desktop width. Also checks for sideways scrolling. */
async function look(page, name) {
  count += 1;
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    must(wide <= width, `${name} scrolls sideways at ${width} pixels (${wide})`);
    // Let the page draw itself in the new size first, or parts of the picture stay white.
    await page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
    if (pictures) await page.screenshot({ path: `${pictures}/${String(count).padStart(2, '0')}-${name}-${width}.png`, fullPage: true });
  }
}
const see = (page, text) => page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 45_000 });
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const off = (page, name) => page.getByRole('button', { name, exact: true }).isDisabled();

/** Sends one operation from a testnet account and waits for it. */
async function send(key, operation) {
  const tx = new TransactionBuilder(await server.getAccount(key.publicKey()), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(operation).setTimeout(60).build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(key);
  const sent = await server.sendTransaction(ready);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  must(done.status === 'SUCCESS', `Preparing the sample failed: ${sent.status} ${done.status}`);
}
/** A sample token of our own, so that the new wallet has something it must accept first. */
async function makeSampleToken() {
  const issuer = Keypair.random();
  await server.fundAddress(issuer.publicKey());
  const asset = new Asset('SAMPLE', issuer.publicKey());
  await send(issuer, Operation.createStellarAssetContract({ asset }));
  const contract = asset.contractId(Networks.TESTNET);
  return {
    contract,
    give: (to, amount) => send(issuer, new Contract(contract).call('mint', Address.fromString(to).toScVal(), nativeToScVal(amount, { type: 'i128' }))),
  };
}
/** Reads a balance straight from the network, not from any screen. */
async function balance(token, who) {
  const tx = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(token).call('balance', Address.fromString(who).toScVal())).setTimeout(30).build();
  const { hi, lo } = (await server.simulateTransaction(tx)).result.retval.i128;
  return (BigInt(hi) << 64n) + BigInt(lo);
}

const XLM = Asset.native().contractId(Networks.TESTNET);
const payer = Keypair.random();
const preparing = Promise.all([makeSampleToken(), server.fundAddress(payer.publicKey())]);
preparing.catch(() => {});

const oldSite = await serveFolder(`${here}dist/wallet-site`, 4173);
const ourPage = await serveFolder(`${here}../apps/web/dist`, 4180, { onePage: true });
const browser = await openBrowser(`${here}../apps/extension/dist/chrome-mv3-for-tests`);
let oldSiteIsUp = true;
const errors = [];
browser.context.on('page', (p) => p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`)));
const nextTab = () => browser.context.waitForEvent('page', { timeout: 20_000 });
try {
  // A person makes a wallet on a website.
  const old = await browser.context.newPage();
  const oldReader = await addReader(browser.context, old);
  await old.goto(oldSite.url);
  await old.click('#make');
  await old.waitForFunction(() => /ready|did not work/.test(document.getElementById('status').textContent), null, { timeout: 90_000 });
  must(/ready/.test(await old.textContent('#status')), await old.textContent('#status'));
  const oldWallet = await old.textContent('#address');
  const realPasskey = await oldReader.credentials();
  const [sample] = await preparing;
  await sample.give(oldWallet, 25_5000000n);
  step(`old wallet made: ${oldWallet}, with 100 XLM and 25.50 SAMPLE`);

  // Our page: the new wallet.
  const web = await browser.context.newPage();
  await web.goto(`${ourPage.url}/rescue`);
  await see(web, 'Where should your tokens go?');
  await look(web, 'page-new-wallet');
  await press(web, 'Make a test wallet for me');
  await see(web, 'This test wallet lives in this browser tab only');
  const newWallet = (await web.locator('.address code').first().textContent()).trim();
  await look(web, 'page-test-wallet');
  await press(web, 'Use this wallet');
  await look(web, 'page-start');

  // Closing the screen is safe, and the page notices it.
  let opening = nextTab();
  await press(web, 'Start the rescue');
  const closedOne = await opening;
  await closedOne.waitForLoadState();
  await closedOne.close();
  await see(web, 'The rescue tab was closed');
  await look(web, 'page-tab-closed');

  opening = nextTab();
  await press(web, 'Start the rescue');
  const ext = await opening;
  must(ext.url().startsWith(`chrome-extension://${browser.extensionId}/rescue.html?id=`), `Unexpected tab ${ext.url()}`);
  const reader = await addReader(browser.context, ext);
  await see(ext, 'Which site made your wallet?');
  await look(ext, 'site');
  await look(web, 'page-waiting');
  const extra = await web.evaluate(([id, to]) => new Promise((ok) => chrome.runtime.sendMessage(id, { to, challenge: 'AAAA' }, ok)), [browser.extensionId, newWallet]);
  must(extra?.state === 'refused', 'The extension accepted more than an address');
  step('the extension refused a message with anything more than an address');

  const site = async (name) => { await ext.fill('[name=site]', name); await press(ext, 'Check this site'); };
  await site('*.com');
  await see(ext, 'This does not look like a site address');
  await look(ext, 'not-a-site');

  // The old website still answers: warning, and the name must be typed.
  await site('localhost:4173');
  await see(ext, 'This site still answers');
  must(await off(ext, 'Use your passkey'), 'The button works without typing the name');
  await look(ext, 'site-still-answers');
  await ext.fill('[name=confirm]', 'localhost');
  must(!(await off(ext, 'Use your passkey')), 'Typing the name did not help');
  step('a site that still answers gets a warning, and its name must be typed');

  // The website disappears.
  await oldSite.stop();
  oldSiteIsUp = false;
  await site('localhost:4173 ');
  await see(ext, 'This site does not answer');
  await look(ext, 'site-does-not-answer');

  await press(ext, 'Use your passkey');
  await see(ext, 'No passkey was used');
  await look(ext, 'no-passkey');

  // A passkey that belongs to no known wallet, then three addresses typed by hand.
  const strange = {
    credentialId: randomBytes(16).toString('base64'), isResidentCredential: true, rpId: 'localhost', signCount: 1,
    userHandle: randomBytes(8).toString('base64'),
    privateKey: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
  await reader.put([strange]);
  await press(ext, 'Use your passkey');
  await see(ext, 'We could not work out your wallet address');
  await look(ext, 'no-wallet');
  await ext.fill('[name=address]', contracts.exit.id);
  await press(ext, 'Look for this wallet');
  await see(ext, 'We do not know this wallet type yet');
  await look(ext, 'unknown-type');
  await ext.fill('[name=address]', oldWallet);
  await press(ext, 'Look for this wallet');
  await see(ext, 'This passkey cannot move the tokens alone');
  await look(ext, 'other-passkey');
  step('a strange passkey finds nothing and cannot open the old wallet');

  // The right passkey, first without internet.
  await reader.put(realPasskey);
  await ext.route(`${rpcUrl}/**`, (r) => r.abort());
  await press(ext, 'Use your passkey');
  await see(ext, 'We cannot reach Stellar');
  await look(ext, 'no-connection');
  await ext.unroute(`${rpcUrl}/**`);
  await press(ext, 'Use your passkey');
  await see(ext, 'We found your wallet');
  await see(ext, 'We tried it, and nothing moved');
  must((await ext.textContent('main')).includes(oldWallet), 'Another wallet was found');
  await look(ext, 'found');
  step('the right passkey finds the old wallet, and the trial works');

  // A token we do not know, which the new wallet does not accept yet.
  await ext.getByText('A token is missing?').click();
  await ext.fill('[name=token]', contracts.exit.id);
  await press(ext, 'Add a token');
  await see(ext, 'This address is not a token.');
  await ext.fill('[name=token]', sample.contract);
  await press(ext, 'Add a token');
  await see(ext, 'Your new wallet must accept this token first');
  await look(ext, 'must-accept');
  await see(web, 'Add this token');
  await see(web, 'Token: SAMPLE');
  await look(web, 'page-must-accept');
  await press(web, 'Add this token');
  await see(web, 'Your new wallet accepts this token now');
  await look(web, 'page-accepted');
  await press(ext, 'Try again');
  await see(ext, 'We tried it, and nothing moved');
  step('a token was added by its address, and the new wallet accepted it');

  // Wrong last 6 characters, then a passkey that is not used.
  const end = newWallet.slice(-6);
  must(!(await ext.textContent('main')).includes(end), 'The end of the new address can be copied from this screen');
  await ext.fill('[name=last6]', 'AAAAAA');
  await see(ext, 'These are not the same');
  await look(ext, 'wrong-end');
  must(await off(ext, 'Move these tokens'), 'The button works with a wrong address');
  await ext.fill('[name=last6]', end);
  must((await ext.textContent('main')).includes(newWallet), 'The full new address is not shown');
  await look(ext, 'ready-to-move');
  await reader.put([]);
  await press(ext, 'Move these tokens');
  await see(ext, 'The passkey was not used');
  await look(ext, 'passkey-cancelled');
  must(await balance(XLM, oldWallet) === 100_0000000n, 'Something moved too early');

  await reader.put(realPasskey);
  await press(ext, 'Try again');
  await see(ext, 'We tried it, and nothing moved');
  await press(ext, 'Move these tokens');
  await see(ext, 'Your passkey approved it');
  await look(ext, 'approved');
  must(await balance(XLM, oldWallet) === 100_0000000n, 'The extension moved something by itself');
  step('the passkey approved, and nothing has moved yet');

  // The new wallet signs on our page.
  await see(web, 'Your new wallet signs last');
  await look(web, 'page-last-step');
  await press(web, 'Move these tokens');
  await see(web, 'Your tokens are out');
  await look(web, 'page-done');
  const hash = (await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).split('/').pop();
  const [oldXlm, oldSample, newSample, newXlm] = await Promise.all([
    balance(XLM, oldWallet), balance(sample.contract, oldWallet), balance(sample.contract, newWallet), balance(XLM, newWallet),
  ]);
  must(oldXlm === 0n && oldSample === 0n && newSample === 25_5000000n, 'The balances on Stellar are not what the screen says');
  must(newXlm > 10_099_0000000n, 'The XLM did not arrive');
  must((await server.getTransaction(hash)).status === 'SUCCESS', 'The transaction did not succeed');
  must(errors.length === 0, `Errors in the pages:\n${errors.join('\n')}`);
  step(`rescued: https://stellar.expert/explorer/testnet/tx/${hash}`);
  mkdirSync(`${here}../.demo`, { recursive: true });
  writeFileSync(`${here}../.demo/rescue.json`, `${JSON.stringify({ ranAt: new Date().toISOString(), oldWallet, newWallet, sample: sample.contract, tx: hash }, null, 2)}\n`);
  step(`RESCUE THROUGH THE EXTENSION: PASS, ${count} screens looked at in two sizes`);
} catch (e) {
  for (const [i, p] of browser.context.pages().entries()) {
    console.error(`--- tab ${p.url()}\n${(await p.textContent('main').catch(() => '')) ?? ''}`.slice(0, 1200));
    if (pictures) await p.screenshot({ path: `${pictures}/failed-${i}.png`, fullPage: true }).catch(() => {});
  }
  if (errors.length) console.error(errors.join('\n'));
  throw e;
} finally {
  if (oldSiteIsUp) await oldSite.stop();
  await ourPage.stop();
  await browser.close();
}
