// The story that we want to do once with 5 XLM of our own, here first with test money on Stellar testnet: make the
// wallet on our private copy of Tea Caddy, put 5 XLM in it, delete the website, see 404, rescue the money with
// Outlive. The passkey reader and the wallet app are stand-ins, and a script does the clicking.
//
// PICTURES=some/folder npm run test:own-money    saves pictures
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Address, Asset, Contract, Keypair, Networks, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import { addReader, addVarial, openBrowser, serveFolder } from './browser.mjs';
import { makeOwnWallet } from './own-wallet.mjs';
import { comesToFront, press, see } from './screens.mjs';
import { must } from './start.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), networkPassphrase = Networks.TESTNET;
const { rpcUrl } = JSON.parse(readFileSync(`${here}../deployments/testnet.json`, 'utf8')), server = new rpc.Server(rpcUrl), XLM = Asset.native().contractId(networkPassphrase);
const started = Date.now(), step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const pictures = process.env.PICTURES, varial = Keypair.random();
if (pictures) mkdirSync(pictures, { recursive: true });
const look = async (page, name) => { if (pictures) await page.screenshot({ path: `${pictures}/own-${name}.png`, fullPage: true }); };
async function balance(who) {
  const tx = new TransactionBuilder(await server.getAccount(varial.publicKey()), { fee: '100', networkPassphrase }).addOperation(new Contract(XLM).call('balance', Address.fromString(who).toScVal())).setTimeout(30).build();
  const { hi, lo } = (await server.simulateTransaction(tx)).result.retval.i128;
  return (BigInt(hi) << 64n) + BigInt(lo);
}

await server.fundAddress(varial.publicKey());
const oldSite = await serveFolder(`${here}dist/own-money-site`, 4179), ourPage = await serveFolder(`${here}../apps/web/dist`, 4180, { onePage: true });
const browser = await openBrowser(`${here}../apps/extension/dist/chrome-mv3-for-tests`), { context } = browser;
let up = true;
try {
  const { address, passkey, createLink, fundLink } = await makeOwnWallet(context, oldSite, varial, networkPassphrase, { look });
  must(await balance(address) === 5_0000000n, 'It does not hold exactly 5 XLM');
  step(`wallet made: ${createLink}`);
  step(`5 XLM put in it: ${fundLink}`);
  await oldSite.stop();
  up = false;
  // On its own domain the deleted site answers with 404. Here an empty server does the same.
  const empty = await serveFolder(`${here}dist/no-such-folder`, oldSite.port), gone = await context.newPage();
  must((await gone.goto(oldSite.url)).status() === 404, 'The website is still there');
  await gone.close(); await empty.stop();
  step('the website is deleted: 404');

  const web = await context.newPage(), { shows } = await addVarial(web, varial, networkPassphrase);
  await web.goto(`${ourPage.url}/rescue`);
  await web.getByRole('link', { name: /Use test money/ }).click();
  await web.getByRole('link', { name: 'Practise one token at a time' }).click();
  await press(web, 'Connect Varial (formerly Freighter)');
  await press(web, 'Use this wallet');
  const opening = context.waitForEvent('page', { timeout: 20_000 });
  await press(web, 'Start the rescue');
  const ext = await opening, reader = await addReader(context, ext);
  await reader.put(passkey);
  await ext.fill('[name=site]', `localhost:${oldSite.port}`);
  await press(ext, 'Check this site');
  await see(ext, 'This site does not answer');
  await press(ext, 'Use your passkey');
  for (const amount of ['1.00', '4.00']) {
    await see(ext, 'We tried it, and nothing moved');
    must((await ext.textContent('main')).includes(address) && (await ext.textContent('main')).includes(`${amount} XLM`), `It does not show ${amount} XLM of our wallet`);
    if (await ext.locator('[name=new-address]').count()) await ext.fill('[name=new-address]', varial.publicKey());
    await press(ext, 'Move this token');
    await see(web, 'Your new wallet signs last');
    // Varial changes its network just now. Nothing may be signed until it is right again.
    if (amount === '1.00') await shows(Networks.PUBLIC);
    await press(web, 'Move this token');
    if (amount === '1.00') { await see(web, 'to “Test Net”'); await shows(networkPassphrase); }
    await see(web, /This token has arrived|You are finished/);
    step(`${amount} XLM rescued: ${await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')}`);
    await comesToFront(ext, 'rescue tab', `after ${amount} XLM`);
  }
  await see(web, 'You are finished');
  await look(web, 'finished');
  must(await balance(address) === 0n, 'Something is still in the old wallet');
  step('OUR OWN MONEY, THE WHOLE STORY WITH TEST MONEY: PASS');
} catch (e) {
  for (const p of context.pages()) console.error(`--- tab ${p.url()}\n${(await p.textContent('main').catch(() => '')) ?? ''}`.slice(0, 1200));
  throw e;
} finally {
  if (up) await oldSite.stop();
  await ourPage.stop(); await browser.close();
}
