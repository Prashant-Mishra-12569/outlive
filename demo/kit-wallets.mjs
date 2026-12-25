// Wallets made with passkey-kit, rescued through the real screens: our page, the real extension code and Stellar
// testnet. The wallets run the real old codes that are on mainnet too. We make them ourselves, just now. The
// passkey reader is virtual and a script does the clicking.
//
// PICTURES=some/folder npm run test:kit-wallets    saves pictures of the new screens
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder, hash, nativeToScVal, xdr,
} from '@stellar/stellar-sdk';
import { candidateWallets } from '@outlive/core';
import { addReader, openBrowser, serveFolder } from './browser.mjs';
import { press, see } from './screens.mjs';
import { must } from './start.mjs';
import { accountReady, fund, testnet, txLink } from './stellar.mjs';

/** The first has the oldest form of an entry, the second the later one. Anybody can replace the passkey in both. */
const CODES = {
  b62f6221: 'b62f62217ff256d557513793e9e44317b25b14401a8a6b6149a04d38d72d6c7c',
  '0c0a264d': '0c0a264d4cc0b3e79b8533e2a2e1f0ed21501a5a3f9f2455d2f18c232940b865',
};
const here = fileURLToPath(new URL('.', import.meta.url));
const server = testnet(), networkPassphrase = Networks.TESTNET, XLM = Asset.native().contractId(networkPassphrase);
const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const pictures = process.env.PICTURES;
if (pictures) mkdirSync(pictures, { recursive: true });
async function look(page, name) {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    must(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${name} scrolls sideways at ${width} pixels`);
    await page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
    if (pictures) await page.screenshot({ path: `${pictures}/${name}-${width}.png`, fullPage: true });
  }
}

/** passkey-kit makes every wallet from this name. It is public, in its own code, and holds nothing of value. */
const deployer = Keypair.fromRawEd25519Seed(hash('kalepail'));
async function send(payer, operation, ...more) {
  const tx = await server.prepareTransaction(new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: BASE_FEE, networkPassphrase })
    .addOperation(operation).setTimeout(60).build());
  tx.sign(payer, ...more);
  const sent = await server.sendTransaction(tx), done = await server.pollTransaction(sent.hash, { attempts: 30 });
  must(done.status === 'SUCCESS', `${sent.status} ${done.status}`);
  return sent.hash;
}
async function balance(who) {
  const tx = new TransactionBuilder(await server.getAccount(deployer.publicKey()), { fee: '100', networkPassphrase })
    .addOperation(new Contract(XLM).call('balance', Address.fromString(who).toScVal())).setTimeout(30).build();
  const { hi, lo } = (await server.simulateTransaction(tx)).result.retval.i128;
  return (BigInt(hi) << 64n) + BigInt(lo);
}

const { scvVec, scvSymbol, scvBytes, scvVoid, scvMap } = xdr.ScVal;
/** A passkey without an end and without limits, the way each code wants to hear it. */
const signer = (code, id, publicKey) => scvVec([scvSymbol('Secp256r1'), scvBytes(id), scvBytes(publicKey),
  ...(code === '0c0a264d' ? [scvVoid(), scvVec([scvMap([])])] : [scvVec([scvVoid()]), scvVec([scvVoid()])]), scvVec([scvSymbol('Persistent')])]);

/** What passkey-kit did: a passkey for the site, then a wallet at the address that follows from it. */
async function makeOldWallet(context, payer, code) {
  const page = await context.newPage(), reader = await addReader(context, page);
  await page.goto(oldSite.url);
  const made = await page.evaluate(async () => {
    const key = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { id: 'localhost', name: 'Old wallet' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Old wallet', displayName: 'Old wallet' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    } });
    return { id: [...new Uint8Array(key.rawId)], spki: [...new Uint8Array(key.response.getPublicKey())] };
  });
  const id = new Uint8Array(made.id), publicKey = new Uint8Array(made.spki.slice(-65)), first = signer(code, id, publicKey);
  const address = candidateWallets(id, networkPassphrase).find((c) => c.family === 'passkey-kit').address, bare = code === '0c0a264d';
  const createTx = await send(payer, Operation.createCustomContract({
    address: Address.fromString(deployer.publicKey()), wasmHash: Buffer.from(CODES[code], 'hex'), salt: hash(Buffer.from(id)), constructorArgs: bare ? [] : [first],
    source: deployer.publicKey(),
  }), deployer);
  if (bare) await send(payer, new Contract(address).call('add_signer', first));
  await send(payer, new Contract(XLM).call('transfer', Address.fromString(payer.publicKey()).toScVal(), Address.fromString(address).toScVal(), nativeToScVal(100_0000000n, { type: 'i128' })));
  must(await balance(address) === 100_0000000n, 'The old wallet has no money');
  const passkey = await reader.credentials();
  await page.close();
  return { address, id, createTx, passkey };
}

const oldSite = await serveFolder(`${here}dist/wallet-site`, 4173), oldName = `localhost:${oldSite.port}`;
const ourPage = await serveFolder(`${here}../apps/web/dist`, 4180, { onePage: true });
/** From our page to the passkey, with nothing but the name of the old site. */
async function start(context, passkey) {
  const web = await context.newPage();
  await web.goto(`${ourPage.url}/rescue?money=test`);
  await press(web, 'Make a test wallet for me');
  await see(web, 'This test wallet lives in this browser tab only');
  const to = (await web.locator('.address code').first().textContent()).trim();
  await press(web, 'Use this wallet');
  const opening = context.waitForEvent('page', { timeout: 20_000 });
  await press(web, 'Start the rescue');
  const ext = await opening;
  await addReader(context, ext, passkey);
  await ext.fill('[name=site]', oldName);
  await press(ext, 'Check this site');
  await see(ext, 'This site does not answer');
  await press(ext, 'Use your passkey');
  return { web, ext, to };
}

/** The website goes away when all three wallets are made. */
const made = [], gone = new Promise((ok) => { made.all = ok; });
async function oldWalletWithoutSite(context, code) {
  const payer = Keypair.random();
  await fund(payer.publicKey());
  await accountReady(server, payer.publicKey());
  const wallet = await makeOldWallet(context, payer, code);
  if (made.push(wallet) === 3) await oldSite.stop().then(made.all);
  await gone;
  return { payer, ...wallet };
}

async function rescue(context, code) {
  const { address, createTx, passkey } = await oldWalletWithoutSite(context, code);
  const { web, ext, to } = await start(context, passkey);
  await see(ext, 'We found your wallet');
  await see(ext, 'Move everything out soon');
  await see(ext, 'We tried it, and nothing moved');
  must((await ext.textContent('main')).includes(address), 'Another wallet was found');
  await ext.fill('[name=new-address]', to);
  if (code === 'b62f6221') await look(ext, 'kit-found');
  await press(ext, 'Move these tokens');
  await see(ext, 'Your passkey approved it');
  must(await balance(address) === 100_0000000n, 'Something moved too early');
  await see(web, 'Your new wallet signs last');
  await press(web, 'Move these tokens');
  await see(web, 'Your tokens are out');
  const tx = (await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).split('/').pop();
  must(await balance(address) === 0n && await balance(to) > 10_099_0000000n, 'The balances on Stellar are not what the screen says');
  must((await server.getTransaction(tx)).status === 'SUCCESS', 'The transaction did not succeed');
  step(`wallet with code ${code} rescued: ${txLink(tx)}`);
  return { wallet: address, createTx, rescueTx: tx };
}

/** The publicly known weakness, on our own test wallet: somebody else puts another key in. No passkey is asked. */
async function replaced(context) {
  const { payer, address, id, passkey } = await oldWalletWithoutSite(context, 'b62f6221');
  const rubbish = new Uint8Array(65).fill(7);
  rubbish[0] = 4;
  const replacedTx = await send(payer, new Contract(address).call('update_signer', signer('b62f6221', id, rubbish)));
  const { ext } = await start(context, passkey);
  await see(ext, 'The key inside this wallet is not yours any more');
  must(!(await ext.getByRole('button', { name: 'Move these tokens' }).count()), 'The screen went on with a wallet that is lost');
  await look(ext, 'kit-replaced');
  step(`a wallet with a replaced key gets a clear message: ${txLink(replacedTx)}`);
  return { wallet: address, replacedTx };
}

/** Every case has a browser of its own, so that all can run at the same time. */
async function inBrowser(work) {
  const { context, close } = await openBrowser(`${here}../apps/extension/dist/chrome-mv3-for-tests`);
  try { return await work(context); } catch (e) {
    for (const p of context.pages()) console.error(`--- tab ${p.url()}\n${(await p.textContent('main').catch(() => '')) ?? ''}`.slice(0, 1200));
    throw e;
  } finally { await close(); }
}

try {
  await fund(deployer.publicKey());
  const [b62f6221, first, taken] = await Promise.all([
    inBrowser((c) => rescue(c, 'b62f6221')), inBrowser((c) => rescue(c, '0c0a264d')), inBrowser(replaced),
  ]);
  mkdirSync(`${here}../.demo`, { recursive: true });
  writeFileSync(`${here}../.demo/kit-wallets.json`, `${JSON.stringify({ ranAt: new Date().toISOString(), b62f6221, '0c0a264d': first, replaced: taken }, null, 2)}\n`);
  step('WALLETS OF PASSKEY-KIT: PASS');
} finally {
  await ourPage.stop();
  await oldSite.stop().catch(() => {});
}
