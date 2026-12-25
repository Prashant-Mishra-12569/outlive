// The dress rehearsal for real money, without real money. Run: npm run test:real-money (needs Docker)
//
// This starts a private Stellar network on this computer, with the real Stellar software and the name of the real
// network. So every address, code and signature is made exactly like on the real one. Our page and our extension are
// built with real rescues switched on. Whatever they ask the three public connections goes to the private network,
// and nothing leaves this computer. The passkey reader and the wallet app are stand-ins, and a script clicks.
//
// PICTURES=some/folder saves pictures of the screens.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Address, Asset, Contract, Keypair, Networks, Operation, TransactionBuilder, hash, nativeToScVal, rpc, xdr } from '@stellar/stellar-sdk';
import { send } from '@outlive/core';
import { addReader, openBrowser, serveFolder } from '../../demo/browser.mjs';
import { press, see } from '../../demo/screens.mjs';
import { must } from '../../demo/start.mjs';

const IMAGE = 'stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c';
const NAME = 'outlive-real-money', PORT = 8018, networkPassphrase = Networks.PUBLIC, REAL = '/rescue?money=real';
const HOSTS = ['mainnet.sorobanrpc.com', 'rpc.lightsail.network', 'soroban-rpc.mainnet.stellar.gateway.fm'];
const here = fileURLToPath(new URL('.', import.meta.url)), root = `${here}../../`;
const started = Date.now(), step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)} s  ${text}`);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const pictures = process.env.PICTURES;
if (pictures) mkdirSync(pictures, { recursive: true });

const server = new rpc.Server(`http://localhost:${PORT}/rpc`, { allowHttp: true }), XLM = Asset.native().contractId(networkPassphrase);
const [payer, varial, stranger] = [Keypair.random(), Keypair.random(), Keypair.random()], deployer = Keypair.fromRawEd25519Seed(hash(Buffer.from('openzeppelin-smart-account-kit')));
const fund = async (who) => {
  for (let i = 0; i < 40; i++) { if (await fetch(`http://localhost:${PORT}/friendbot?addr=${who.publicKey()}`).then((r) => r.ok, () => false)) return; await pause(1000); }
  throw new Error('The private network gave no money');
};
async function submit(who, operation) {
  const tx = await server.prepareTransaction(new TransactionBuilder(await server.getAccount(who.publicKey()), { fee: '1000000', networkPassphrase }).addOperation(operation).setTimeout(60).build());
  tx.sign(who);
  return send(server, tx);
}
const pay = (to, amount) => submit(payer, new Contract(XLM).call('transfer', Address.fromString(payer.publicKey()).toScVal(), Address.fromString(to).toScVal(), nativeToScVal(amount, { type: 'i128' })));
async function balance(who) {
  const tx = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: '100', networkPassphrase }).addOperation(new Contract(XLM).call('balance', Address.fromString(who).toScVal())).setTimeout(30).build();
  const { hi, lo } = (await server.simulateTransaction(tx)).result.retval.i128;
  return (BigInt(hi) << 64n) + BigInt(lo);
}

let browser, ourPage, oldSite;
const errors = [], asked = new Set();
/** What a connection does: the truth, silence, or another balance than the others. */
const mood = Object.fromEntries(HOSTS.map((h) => [h, 'true']));
async function look(page, name) {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole('note', { name: 'You are using real money' }).waitFor();
    must(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${name} scrolls sideways at ${width} pixels`);
    await page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
    if (pictures) await page.screenshot({ path: `${pictures}/real-${name}-${width}.png`, fullPage: true });
  }
}
try {
  docker('run', '-d', '--name', NAME, '-p', `127.0.0.1:${PORT}:8000`, '-e', `NETWORK_PASSPHRASE=${networkPassphrase}`, IMAGE, '--local', '--enable', 'rpc');
  for (;;) {
    must(Date.now() - started < 240_000, 'The private network did not start');
    try { if ((await server.getHealth()).status === 'healthy') break; } catch { /* not yet */ }
    await pause(1500);
  }
  must((await server.getNetwork()).passphrase === networkPassphrase, 'The private network has another name');
  await fund(payer);
  await Promise.all([deployer, varial].map(fund));
  step('a private network with the name of the real one runs on this computer');

  // The old wallet: the code and the checker that Smart Account Kit uses, and a passkey that a browser made.
  const file = (start) => readFileSync(`${root}tests/rescue/wallet-codes/${readdirSync(`${root}tests/rescue/wallet-codes`).find((f) => f.startsWith(start))}`);
  await submit(payer, Operation.createStellarAssetContract({ asset: Asset.native() }));
  const create = async (who, wasm, salt, constructorArgs) => {
    await submit(payer, Operation.uploadContractWasm({ wasm }));
    const { value } = await submit(who, Operation.createCustomContract({ address: Address.fromString(who.publicKey()), wasmHash: hash(wasm), salt, constructorArgs }));
    return Address.fromScVal(value).toString();
  };
  oldSite = await serveFolder(`${root}demo/dist/wallet-site`, 4178);
  ourPage = await serveFolder(`${root}apps/web/dist-real`, 4180, { onePage: true });
  browser = await openBrowser(`${root}apps/extension/dist/chrome-mv3-for-tests-real`);
  const { context } = browser;
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`)));
  // Nothing may leave this computer. The three public names lead to the private network.
  await context.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol.startsWith('http'), async (route) => {
    const { hostname } = new URL(route.request().url()), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    asked.add(hostname);
    if (!HOSTS.includes(hostname) || mood[hostname] === 'silent') return route.abort();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const question = route.request().postDataJSON();
    const answer = await (await fetch(`http://localhost:${PORT}/rpc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(question) })).json();
    // This one says that it is another block. Then nothing that it says can be the same.
    if (mood[hostname] === 'lies' && question.method === 'simulateTransaction' && answer.result?.results?.[0]) {
      const value = xdr.ScVal.fromXdr(answer.result.results[0].xdr, 'base64');
      if (value.type === 'scvI128') answer.result.results[0].xdr = nativeToScVal(7_0000000n, { type: 'i128' }).toXdr('base64');
    }
    return route.fulfill({ headers, json: answer });
  });

  const maker = await context.newPage(), firstReader = await addReader(context, maker);
  await maker.goto(oldSite.url);
  const made = await maker.evaluate(async () => {
    const key = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { id: 'localhost', name: 'Old wallet' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Old wallet', displayName: 'Old wallet' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    } });
    return { id: [...new Uint8Array(key.rawId)], spki: [...new Uint8Array(key.response.getPublicKey())] };
  });
  const passkey = await firstReader.credentials(), id = Buffer.from(made.id), verifier = await create(payer, file('verifier'), randomBytes(32), []);
  const signer = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('External'), Address.fromString(verifier).toScVal(), xdr.ScVal.scvBytes(Buffer.concat([Buffer.from(made.spki.slice(-65)), id]))]);
  const oldWallet = await create(deployer, file('c514d35e'), hash(id), [xdr.ScVal.scvVec([signer]), xdr.ScVal.scvMap([])]);
  await pay(oldWallet, 600_0000000n);
  await maker.close();
  const { port } = oldSite;
  await oldSite.stop();
  oldSite = undefined;
  step(`old wallet made with the code of the real network, with 600 XLM: ${oldWallet}. Its website is gone`);

  // The wallet app. The person can change its network at any time.
  const web = await context.newPage(), signedFor = [];
  await web.exposeFunction('signLikeVarial', (text, passphrase) => {
    signedFor.push(passphrase);
    const tx = TransactionBuilder.fromXDR(text, passphrase);
    tx.sign(varial);
    return tx.toXDR();
  });
  await web.addInitScript(([publicKey, test]) => {
    globalThis.varialNetwork = test;
    addEventListener('message', async ({ data }) => {
      if (data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return;
      const signedTransaction = data.type === 'SUBMIT_TRANSACTION' ? await globalThis.signLikeVarial(data.transactionXdr, data.networkPassphrase) : undefined;
      postMessage({ source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: data.messageId, isConnected: true, isAllowed: true, publicKey, signedTransaction, signerAddress: publicKey, networkDetails: { network: 'X', networkName: 'X', networkPassphrase: globalThis.varialNetwork } }, location.origin);
    });
  }, [varial.publicKey(), Networks.TESTNET]);
  const varialShows = (network) => web.evaluate((n) => { globalThis.varialNetwork = n; }, network);
  const text = async (page) => page.textContent('main');

  // A test wallet from before must not follow the person to the real money.
  await web.goto(`${ourPage.url}/rescue`);
  await see(web, 'Which money do you want to rescue?');
  must(!(await text(web)).includes('Coming after our first real rescue'), 'This build still has the lock');
  await web.evaluate(([seed]) => { sessionStorage.setItem('outlive-test-wallet', seed); sessionStorage.setItem('outlive-money', 'test'); }, [stranger.secret()]);
  await web.getByRole('link', { name: /Use real money/ }).click();
  await see(web, 'Where should your tokens go?');
  must(await web.evaluate(() => sessionStorage.getItem('outlive-test-wallet')) === null, 'The test wallet is still there');
  must(await web.getByRole('button', { name: /test wallet/ }).count() === 0, 'Real money offers a test wallet');
  must((await text(web)).includes('Beta, not audited'), 'The page does not say that it is a beta');
  await look(web, 'page-start');
  step('real money starts from zero: the test wallet is forgotten, and none is offered');

  await press(web, 'Connect Varial (formerly Freighter)');
  await see(web, 'to “Main Net”');
  await look(web, 'page-switch');
  await varialShows(networkPassphrase);
  await see(web, 'Your new wallet is connected');
  step('Varial was on the test network. The page said how to switch, and went on by itself');
  await press(web, 'Use this wallet');
  const opening = context.waitForEvent('page', { timeout: 20_000 });
  await press(web, 'Start the rescue');
  const ext = await opening, reader = await addReader(context, ext);
  await reader.put(passkey);
  await ext.fill('[name=site]', `localhost:${port}`);
  await press(ext, 'Check this site');
  await see(ext, 'This site does not answer');
  await look(ext, 'site');

  // Two connections that do not agree, and then only one that answers.
  mood[HOSTS[0]] = 'lies';
  await press(ext, 'Use your passkey');
  await see(ext, 'do not say the same');
  await look(ext, 'not-agreed');
  mood[HOSTS[0]] = 'silent'; mood[HOSTS[1]] = 'silent';
  await press(ext, 'Try again');
  await see(ext, 'We need two connections to Stellar');
  mood[HOSTS[1]] = 'true';
  await press(ext, 'Try again');
  await see(ext, 'We tried it, and nothing moved');
  step('one connection that lies, or only one that answers: it stops. With two that agree it goes on');

  const costs = [];
  const move = async (amount, first) => {
    await see(ext, 'We tried it, and nothing moved');
    must((await text(ext)).includes(`${amount} XLM`), `The screen does not say ${amount} XLM`);
    if (first) {
      await ext.fill('[name=new-address]', varial.publicKey());
      const button = ext.getByRole('button', { name: 'Move this token' });
      must(await button.isDisabled(), 'It goes on without "I understand"');
      await look(ext, 'ready');
      await ext.getByRole('checkbox', { name: /I understand/ }).check();
      must(!await button.isDisabled(), 'The button stays closed');
    }
    const before = await balance(oldWallet);
    await press(ext, 'Move this token');
    await see(ext, 'Your passkey approved it');
    await see(web, 'Your new wallet signs last');
    if (first) {
      const button = web.getByRole('button', { name: 'Move this token' });
      must(await button.isDisabled(), 'Our page goes on without "I understand"');
      await look(web, 'page-sign');
      await web.getByRole('checkbox', { name: /I understand/ }).check();
      await varialShows(Networks.TESTNET);
      await press(web, 'Move this token');
      await see(web, 'to “Main Net”');
      must(signedFor.length === 0 && await balance(oldWallet) === before, 'It signed on the wrong network');
      await varialShows(networkPassphrase);
      step('Varial changed its network right before the signature: nothing was signed until it was right again');
    } else await press(web, 'Move this token');
    await see(web, 'This token has arrived');
    must(!(await text(web)).includes('not what we expected'), 'The page says that the balances do not fit');
    must((await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).startsWith('https://stellar.expert/explorer/public/tx/'), 'The link leads to another network');
    if (first) await look(web, 'page-arrived');
    await see(ext, `${amount} XLM left your old wallet`);
    costs.push(/new wallet([\d.]+) XLM/.exec((await text(web)).split('Network cost, paid by the')[1])[1]);
    step(`${amount} XLM moved, for ${costs.at(-1)} XLM`);
  };
  await move('1.00', true);
  await move('500.00');
  await see(ext, 'We tried it, and nothing moved');
  await move('99.00');
  await press(ext, 'I am finished');
  await see(web, 'You are finished');
  await look(web, 'page-finished');
  must(await balance(oldWallet) === 0n && await balance(varial.publicKey()) > 10_599_0000000n, 'The balances are not what the screen says');
  must(signedFor.length === 3 && signedFor.every((p) => p === networkPassphrase), 'The wallet app signed for another network');
  must([...asked].every((h) => HOSTS.includes(h)), `It asked somebody else: ${[...asked].join(', ')}`);
  must(errors.length === 0, `Errors in the pages:\n${errors.join('\n')}`);
  step(`asked only these connections: ${[...asked].join(', ')}`);
  step('THE WAY FOR REAL MONEY, ON A PRIVATE NETWORK: PASS');
} catch (e) {
  for (const [i, p] of (browser?.context.pages() ?? []).entries()) {
    console.error(`--- tab ${p.url()}\n${(await p.textContent('main').catch(() => '')) ?? ''}`.slice(0, 1500));
    if (pictures) await p.screenshot({ path: `${pictures}/failed-${i}.png`, fullPage: true }).catch(() => {});
  }
  if (errors.length) console.error(errors.join('\n'));
  throw e;
} finally {
  await oldSite?.stop(); await ourPage?.stop(); await browser?.close();
  try { docker('rm', '-f', NAME); } catch { /* it never started */ }
}
