// The way for real money, run with test money: no contract of ours, one token and one approval at a time. It goes
// through the real screens on Stellar testnet: our page and the real extension code. The passkey reader is virtual
// and a script does the clicking. At the end somebody copies the approvals and tries to use them again.
//
// PICTURES=some/folder npm run test:one-by-one    saves a picture of every new screen
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, xdr } from '@stellar/stellar-sdk';
import { addReader, allowSite, openBrowser, serveFolder } from './browser.mjs';
import { answerLate, comesToFront, copyApproval, makeWallet, press, see } from './screens.mjs';
import { must } from './start.mjs';
import { txLink } from './stellar.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), networkPassphrase = Networks.TESTNET;
const { rpcUrl } = JSON.parse(readFileSync(`${here}../deployments/testnet.json`, 'utf8'));
const server = new rpc.Server(rpcUrl), PAGE = '/rescue?money=test&way=one-by-one';
const started = Date.now(), step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const pictures = process.env.PICTURES;
if (pictures) mkdirSync(pictures, { recursive: true });
async function look(page, name) {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    must(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${name} scrolls sideways at ${width} pixels`);
    await page.getByRole('note', { name: 'You are using test money' }).waitFor();
    await page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
    if (pictures) await page.screenshot({ path: `${pictures}/one-${name}-${width}.png`, fullPage: true });
  }
}

const payer = Keypair.random(), native = Asset.native(), circle = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');
const XLM = native.contractId(networkPassphrase), USDC = circle.contractId(networkPassphrase);
async function send(...operations) {
  const made = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: BASE_FEE, networkPassphrase });
  for (const o of operations) made.addOperation(o);
  const built = made.setTimeout(60).build(), tx = built.operations[0].type === 'invokeHostFunction' ? await server.prepareTransaction(built) : built;
  tx.sign(payer);
  const sent = await server.sendTransaction(tx), done = await server.pollTransaction(sent.hash, { attempts: 30 });
  must(done.status === 'SUCCESS', `Preparing failed: ${sent.status} ${done.status}`);
  return sent.hash;
}
async function balance(token, who) {
  const tx = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: '100', networkPassphrase })
    .addOperation(new Contract(token).call('balance', Address.fromString(who).toScVal())).setTimeout(30).build();
  const { hi, lo } = (await server.simulateTransaction(tx)).result.retval.i128;
  return (BigInt(hi) << 64n) + BigInt(lo);
}
/** Real test USDC of Circle, bought on Stellar's own test market. */
const usdc = (async () => {
  await server.fundAddress(payer.publicKey());
  await send(Operation.changeTrust({ asset: circle }), Operation.pathPaymentStrictReceive({ sendAsset: native, sendMax: '100', destination: payer.publicKey(), destAsset: circle, destAmount: '3' }));
})();
usdc.catch(() => {});

const oldSite = await serveFolder(`${here}dist/wallet-site`, 4177), oldName = `localhost:${oldSite.port}`;
const ourPage = await serveFolder(`${here}../apps/web/dist`, 4180, { onePage: true });
// The same build that people get. So the permission for the old site must really go back at the end.
const browser = await openBrowser(`${here}../apps/extension/dist/chrome-mv3`);
let oldSiteIsUp = true;
const errors = [];
browser.context.on('page', (p) => p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`)));
const main = (page) => page.textContent('main');
try {
  const { address: oldWallet, passkey } = await makeWallet(browser.context, oldSite);
  await usdc;
  await send(new Contract(USDC).call('transfer', Address.fromString(payer.publicKey()).toScVal(), Address.fromString(oldWallet).toScVal(), nativeToScVal(3_0000000n, { type: 'i128' })));
  await oldSite.stop();
  oldSiteIsUp = false;
  step(`old wallet made: ${oldWallet}, with 100 XLM and 3 test USDC. Its website is gone`);

  const web = await browser.context.newPage();
  const start = async () => {
    await allowSite(browser, 'http://localhost/*');
    await web.bringToFront();
    const opening = browser.context.waitForEvent('page', { timeout: 20_000 });
    await press(web, 'Start the rescue');
    const ext = await opening, reader = await addReader(browser.context, ext);
    await reader.put(passkey);
    await ext.fill('[name=site]', oldName);
    await press(ext, 'Check this site');
    await see(ext, 'This site does not answer');
    await press(ext, 'Use your passkey');
    await see(ext, 'We found your wallet');
    await see(ext, 'We tried it, and nothing moved');
    must((await main(ext)).includes('One token at a time'), 'The extension shows the wrong way');
    return ext;
  };
  await web.goto(`${ourPage.url}${PAGE}`);
  await look(web, 'page-start');
  await press(web, 'Make a test wallet for me');
  await see(web, 'This test wallet lives in this browser tab only');
  const newWallet = (await web.locator('.address code').first().textContent()).trim();
  await press(web, 'Use this wallet');

  // The passkey has approved, and then the person changes to another page of ours. Everything must be forgotten.
  const forgotten = await start();
  await forgotten.fill('[name=new-address]', newWallet);
  const closed = forgotten.waitForEvent('close', { timeout: 20_000 });
  await web.goto(`${ourPage.url}/rescue?money=test`);
  await press(web, 'Use this wallet');
  const opening = browser.context.waitForEvent('page', { timeout: 20_000 });
  await press(web, 'Start the rescue');
  const other = await opening;
  await closed;
  await see(other, 'Which site made your wallet?');
  await other.close();
  must(await balance(XLM, oldWallet) === 100_0000000n, 'Something moved');
  step('changing the way in the middle closed the rescue tab and forgot everything');

  await web.goto(`${ourPage.url}${PAGE}`);
  await press(web, 'Use this wallet');
  const ext = await start(), costs = [], approvals = [], hashes = [];
  await look(ext, 'found');
  /** One token through both tabs. The shown cost must be enough for the real one. */
  const move = async (code, text, { token, first = false, trouble = false } = {}) => {
    await ext.getByRole('radio', { name: code }).click();
    await see(ext, 'We tried it, and nothing moved');
    must((await main(ext)).includes(`You move now${text} ${code}`) && (await main(ext)).includes('This goes in two parts') === first, `The screen does not say ${text} ${code}: ${await main(ext)}`);
    if (await ext.locator('[name=new-address]').count()) await ext.fill('[name=new-address]', newWallet);
    must((await main(ext)).includes(newWallet), 'The full new address is not shown');
    if (first) await look(ext, 'ready');
    const shown = /new wallet([\d.]+) XLMat most/.exec(await main(ext))[1], before = await balance(token, oldWallet);
    const copied = copyApproval(web, rpcUrl, networkPassphrase);
    // The connection says "too busy" to everything, exactly when our page checks the approval.
    const busy = async (route) => {
      const { method, id } = route.request().postDataJSON() ?? {};
      if (method === 'getHealth') await route.fallback();
      else await route.fulfill({ json: { jsonrpc: '2.0', id, error: { code: -32000, message: 'too busy' } } });
    };
    if (trouble) await web.route(`${rpcUrl}/**`, busy);
    await press(ext, 'Move this token');
    await see(ext, 'Your passkey approved it');
    must(await balance(token, oldWallet) === before, 'The extension moved something by itself');
    if (first) await look(ext, 'approved');
    if (trouble) {
      await see(web, 'did not answer properly');
      must(!(await main(web)).includes('[object'), 'The page shows an error that nobody can read');
      await look(web, 'page-too-busy');
      await web.unroute(`${rpcUrl}/**`, busy);
      await press(web, 'Try again');
      step('a connection was too busy to check the approval. "Try again" worked without the passkey');
    }
    await see(web, 'Your new wallet signs last');
    await comesToFront(ext, 'our page', 'for the signature');
    must((await main(web)).includes(`${text}`) && (await main(web)).includes(newWallet), 'Our page shows something else');
    if (first) await look(web, 'page-sign');
    approvals.push(await copied);
    await press(web, 'Move this token');
    await see(web, /This token has arrived|You are finished/);
    must(!(await main(web)).includes('not what we expected'), 'The page says that the balances do not fit');
    const link = await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href'), hash = link.split('/').pop();
    if (first) await look(web, 'page-arrived');
    await see(ext, /left your old wallet|You are finished here/);
    const done = await server.getTransaction(hash), paid = Number(done.resultXdr.feeCharged) / 1e7;
    must(done.status === 'SUCCESS', 'The transaction did not succeed');
    must(paid <= Number(shown), `It cost ${paid} XLM, and the screen had said at most ${shown}`);
    costs.push([paid, Number(shown)]); hashes.push(hash);
    step(`${text} ${code} moved, for ${paid} XLM (shown before: at most ${shown}): ${txLink(hash)}`);
  };
  const behind = await answerLate(web, rpcUrl, networkPassphrase, 3, newWallet);
  await move('XLM', '1.00', { token: XLM, first: true });
  must(behind.times() > 0, 'No connection was behind, so this shows nothing');
  await behind.stop();
  step('a connection was some seconds behind, and the page waited for the right balances');
  await comesToFront(ext, 'rescue tab', 'after the first part');
  step('the rescue tab came back by itself for the next part');
  await look(ext, 'next');

  // The new wallet does not accept USDC yet. That one waits, and XLM can still go.
  await ext.getByRole('radio', { name: 'USDC' }).click();
  await see(ext, 'Your new wallet must accept this token first');
  await look(ext, 'must-accept');
  await see(web, 'Token: USDC');
  await look(web, 'page-must-accept');
  await move('XLM', '99.00', { token: XLM, trouble: true });
  step('one token could not go yet, and the other one went without it');
  await ext.getByRole('radio', { name: 'USDC' }).click();
  await see(web, 'Token: USDC');
  await press(web, 'Add this token');
  await see(web, 'Your new wallet accepts this token now');
  await comesToFront(ext, 'rescue tab', 'after the new wallet accepted the token');
  step('the rescue tab saw by itself that the new wallet accepts the token');
  await move('USDC', '3.00', { token: USDC });
  // Nobody presses anything now. We see nothing more, so both tabs say that it is over.
  await see(ext, 'You are finished here');
  await see(web, 'You are finished');
  await see(ext, 'We gave back the permission for localhost');
  await comesToFront(ext, 'our page', 'at the end');
  must(await web.getByRole('list', { name: 'Everything that arrived' }).getByRole('link').count() === 3, 'The page does not list all three transactions');
  await look(web, 'page-finished');
  must(await balance(XLM, oldWallet) === 0n && await balance(USDC, oldWallet) === 0n && await balance(USDC, newWallet) === 3_0000000n, 'The balances on Stellar are not what the screen says');

  // Somebody copied the approvals, and the old wallet has money again. Used twice, or for another wallet or amount: Stellar must say no.
  await send(new Contract(XLM).call('transfer', Address.fromString(payer.publicKey()).toScVal(), Address.fromString(oldWallet).toScVal(), nativeToScVal(200_0000000n, { type: 'i128' })));
  const attack = async (what, change) => {
    const entry = xdr.SorobanAuthorizationEntry.fromXdr(approvals[0], 'base64'), call = entry.rootInvocation.function.contractFn;
    change(call.args);
    const tx = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: BASE_FEE, networkPassphrase })
      .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(call), auth: [entry] })).setTimeout(60).build();
    const sim = await server.simulateTransaction(tx);
    must(rpc.Api.isSimulationError(sim) && /Auth|nonce|ExistingValue/.test(sim.error), `${what}: Stellar said yes, or no for another reason: ${sim.error}`);
    step(`${what}: Stellar said no (${/Error\([^)]*\)/.exec(sim.error)?.[0]})`);
  };
  await attack('the same approval a second time', () => {});
  await attack('the same approval for another new wallet', (args) => { args[1] = Address.fromString(payer.publicKey()).toScVal(); });
  await attack('the same approval for a bigger amount', (args) => { args[2] = nativeToScVal(50_0000000n, { type: 'i128' }); });
  must(await balance(XLM, oldWallet) === 200_0000000n, 'An attack moved something');

  // A stranger saw an approval and sends it before the person does. The money goes to the right wallet all the same, and
  // our page must not say that nothing moved.
  await web.goto(`${ourPage.url}${PAGE}`);
  await press(web, 'Use this wallet');
  const second = await start();
  await second.fill('[name=new-address]', newWallet);
  const seen = copyApproval(web, rpcUrl, networkPassphrase), had = await balance(XLM, newWallet);
  await press(second, 'Move this token');
  await see(web, 'Your new wallet signs last');
  const stolen = xdr.SorobanAuthorizationEntry.fromXdr(await seen, 'base64');
  const strangers = await send(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(stolen.rootInvocation.function.contractFn), auth: [stolen] }));
  must(await balance(XLM, newWallet) === had + 1_0000000n, 'The money of the stolen approval is not in the right wallet');
  await press(web, 'Move this token');
  await see(web, 'Somebody else saw your approval and sent it first');
  must(!/nothing moved|no tokens moved|not what we expected/i.test(await main(web)), 'The page says that nothing moved, or that something is wrong');
  must(/old wallet199\.00before 200\.00/.test(await main(web)), 'The balances do not show what moved');
  await look(web, 'page-stranger');
  await see(second, 'left your old wallet');
  step(`a stranger sent a stolen approval first. The money went to the right wallet, and both screens say it: ${txLink(strangers)}`);

  // The person closes the rescue tab too early. There is more in the old wallet, and a way to go on.
  await second.close();
  await see(web, 'The rescue tab is gone');
  must(!(await main(web)).includes('You are finished'), 'It says finished, and money is still there');
  await look(web, 'page-tab-gone');
  await press(web, 'Move more');
  must(await web.getByRole('button', { name: 'Start the rescue' }).isEnabled(), 'There is no way to go on');
  step('the rescue tab was closed too early, and the page offers to go on');
  must(errors.length === 0, `Errors in the pages:\n${errors.join('\n')}`);
  mkdirSync(`${here}../.demo`, { recursive: true });
  writeFileSync(`${here}../.demo/one-by-one.json`, `${JSON.stringify({ ranAt: new Date().toISOString(), oldWallet, newWallet, hashes, costs }, null, 2)}\n`);
  step('ONE TOKEN AT A TIME, WITHOUT OUR CONTRACT: PASS');
} catch (e) {
  for (const [i, p] of browser.context.pages().entries()) {
    console.error(`--- tab ${p.url()}\n${(await main(p).catch(() => '')) ?? ''}`.slice(0, 1500));
    if (pictures) await p.screenshot({ path: `${pictures}/failed-${i}.png`, fullPage: true }).catch(() => {});
  }
  if (errors.length) console.error(errors.join('\n'));
  throw e;
} finally {
  if (oldSiteIsUp) await oldSite.stop();
  await ourPage.stop();
  await browser.close();
}
