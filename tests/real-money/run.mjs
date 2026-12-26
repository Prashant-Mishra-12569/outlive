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
import { addReader, addVarial, openBrowser, serveFolder } from '../../demo/browser.mjs';
import { makeOwnWallet } from '../../demo/own-wallet.mjs';
import { comesToFront, press, see } from '../../demo/screens.mjs';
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

  const file = (start) => readFileSync(`${root}tests/rescue/wallet-codes/${readdirSync(`${root}tests/rescue/wallet-codes`).find((f) => f.startsWith(start))}`);
  await submit(payer, Operation.createStellarAssetContract({ asset: Asset.native() }));
  const create = async (who, wasm, salt, constructorArgs) => {
    await submit(payer, Operation.uploadContractWasm({ wasm }));
    const { value } = await submit(who, Operation.createCustomContract({ address: Address.fromString(who.publicKey()), wasmHash: hash(wasm), salt, constructorArgs }));
    return Address.fromScVal(value).toString();
  };
  ourPage = await serveFolder(`${root}apps/web/dist`, 4180, { onePage: true });
  browser = await openBrowser(`${root}apps/extension/dist/chrome-mv3-for-tests`);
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

  // The old wallet: made by a person on our private copy of Tea Caddy, the one for real money. Its checker has another
  // address here, because nobody else can put it at the one of the real network.
  const verifier = await create(payer, file('verifier'), randomBytes(32), []);
  await submit(payer, Operation.uploadContractWasm({ wasm: file('c514d35e') }));
  execFileSync(process.execPath, [`${root}demo/build-own-money-site.mjs`, 'real'], { env: { ...process.env, CHECKER: verifier } });
  oldSite = await serveFolder(`${root}demo/dist/own-money-site-private`, 4178);
  const { address: oldWallet, passkey } = await makeOwnWallet(context, oldSite, varial, networkPassphrase, { look: pictures && ((page, name) => page.screenshot({ path: `${pictures}/caddy-${name}.png`, fullPage: true })) });
  must(await balance(oldWallet) === 5_0000000n, 'The private site did not put exactly 5 XLM in the wallet');
  step('our private real-money site made the wallet and put 5 XLM in it. Pressing again put nothing more in');
  await pay(oldWallet, 595_0000000n);
  const { port } = oldSite;
  await oldSite.stop();
  oldSite = undefined;
  step(`old wallet made with the code of the real network, with 600 XLM: ${oldWallet}. Its website is gone`);

  // The wallet app. The person can change its network at any time.
  const web = await context.newPage(), { signedFor, shows: varialShows } = await addVarial(web, varial, Networks.TESTNET);
  const text = async (page) => page.textContent('main');

  // The switch: with it, nobody gets in, also not with the address of the page.
  const paused = await serveFolder(`${root}apps/web/dist-paused`, 4186, { onePage: true }), closed = await context.newPage();
  await closed.goto(`${paused.url}/rescue?money=real`);
  await see(closed, 'Rescues with real money are paused right now');
  await see(closed, 'Paused right now');
  must(await closed.getByRole('link', { name: /Use real money/ }).count() === 0 && await closed.getByRole('button', { name: /Connect/ }).count() === 0, 'There is a way in, and it is paused');
  await closed.close(); await paused.stop();
  step('one setting pauses real rescues, and then there is no way in');

  // A test wallet from before must not follow the person to the real money.
  await web.goto(`${ourPage.url}/rescue`);
  await see(web, 'Which money do you want to rescue?');
  must(!(await text(web)).includes('Paused right now'), 'Real rescues are paused in this build');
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
    await see(web, /This token has arrived|You are finished/);
    must(!(await text(web)).includes('not what we expected'), 'The page says that the balances do not fit');
    must((await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).startsWith('https://stellar.expert/explorer/public/tx/'), 'The link leads to another network');
    if (first) await look(web, 'page-arrived');
    await comesToFront(ext, 'rescue tab', `after ${amount} XLM`);
    costs.push(/new wallet([\d.]+) XLM/.exec((await text(web)).split('Network cost, paid by the')[1])[1]);
    step(`${amount} XLM moved, for ${costs.at(-1)} XLM`);
  };
  await move('1.00', true);
  await move('500.00');
  await see(ext, 'We tried it, and nothing moved');
  await move('99.00');
  await see(web, 'You are finished');
  await look(web, 'page-finished');
  must(await balance(oldWallet) === 0n && await balance(varial.publicKey()) > 10_594_0000000n, 'The balances are not what the screen says');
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
