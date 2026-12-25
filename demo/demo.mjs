// The whole story with one command: a wallet, its website gone, the rescue and three attacks.
//
//   npm run demo               takes about a minute
//   npm run demo -- --show     the same in a window that you can watch
//
// It uses the real extension, our real page and Stellar testnet. Only the passkey
// reader is virtual, and a script does the clicking. A line is printed only after
// it was checked on Stellar.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Plain, ROOT, again, checkComputer, must, wait } from './start.mjs';

const EVIDENCE = 'https://github.com/Prashant-Mishra-12569/outlive/blob/main/EVIDENCE.md#a-person-rescues-a-wallet-from-a-deleted-website';
const show = process.argv.includes('--show');
const started = Date.now();
const since = (then) => Number(((Date.now() - then) / 1000).toFixed(1));
const report = { ranAt: new Date().toISOString(), network: 'testnet', result: 'not finished', passkeyReader: 'virtual', steps: [] };

const print = (text = '') => console.log(text);
/** On a real screen, says what happens right now. The next line takes its place. */
const now = (text = '') => { if (process.stdout.isTTY) process.stdout.write(`\r\x1b[K${text && `     ${text}`}`); };
const note = (text) => { now(); print(`     ${text}`); };
function line(number, what, result, detail, more = {}) {
  now();
  print(`  ${number}  ${what.padEnd(42)}${result}`);
  if (detail) print(`     ${detail}`);
  report.steps.push({ step: number, what, result, ...(detail && { detail }), ...more });
}
const seconds = (n) => `${n.toFixed(1)} s`;
const save = () => {
  mkdirSync(`${ROOT}.demo`, { recursive: true });
  writeFileSync(`${ROOT}.demo/last-run.json`, `${JSON.stringify(report, null, 2)}\n`);
};

let checkConnection, fund, closeAll = async () => {}, tabs = () => [];

async function demo() {
  print('\n  Outlive demo on Stellar testnet\n');
  checkComputer();
  now('Getting ready…');
  const stellar = await import('./stellar.mjs');
  ({ checkConnection, fund } = stellar);
  const { RPC, accountReady, testnet, txLink, xlm } = stellar;
  const { browserProblem, buildAll, getBrowser } = await import('./prepare.mjs');
  const { Keypair, Networks } = await import('@stellar/stellar-sdk');

  await checkConnection();
  await getBrowser({ note, progress: now });
  now('Building the extension, our page and a small wallet website…');
  const server = testnet();
  // One account pays for the attack with the new wallet, the other two want the money.
  const [helper, ...thieves] = [0, 1, 2].map(() => Keypair.random());
  const slow = (i, of) => note(`Friendbot, which gives out free test money, is slow. We ask again (${i} of ${of}).`);
  const funded = (async () => {
    // One after the other, because Friendbot does not like many questions at once.
    for (const k of [helper, ...thieves]) { await fund(k.publicKey(), { note: slow }); await accountReady(server, k.publicKey()); }
  })();
  funded.catch(() => {}); // reported where we wait for it
  /** Without test money nothing here can work, so do not wait for the rest. */
  const unlessNoMoney = (work) => Promise.race([work, funded.then(() => work)]);
  await buildAll();

  const { addReader, allowSite, openBrowser, serveFolder } = await import('./browser.mjs');
  const { copyApproval, makeWallet, press, see, seeOrProblem } = await import('./screens.mjs');
  const { OTHER_CALL, WRONG_KEY, attack, roomOf, strangersPasskey } = await import('./attacks.mjs');
  const { KNOWN_TOKENS, balanceOf, prepareSend, readSignedRescue, readWallet, signRescue } = await import('@outlive/core');
  const { contracts } = JSON.parse(readFileSync(`${ROOT}deployments/testnet.json`, 'utf8'));
  const networkPassphrase = Networks.TESTNET, rescueContract = contracts.rescue.id;
  const token = KNOWN_TOKENS[networkPassphrase].find((t) => t.code === 'XLM').contract;
  const balance = async (who) => {
    const held = await balanceOf(server, networkPassphrase, token, who);
    must(held !== undefined, `Stellar did not tell us the balance of ${who}`);
    return held;
  };
  const worked = async (hash) => {
    const tx = await server.pollTransaction(hash, { attempts: 10 });
    must(tx.status === 'SUCCESS', `Stellar says ${tx.status} for ${hash}`);
    return tx;
  };

  const oldSite = await serveFolder(`${ROOT}demo/dist/wallet-site`, 4173);
  const ourPage = await serveFolder(`${ROOT}apps/web/dist`, 4183, { onePage: true });
  let siteIsUp = true;
  const stopOldSite = async () => { if (siteIsUp) { siteIsUp = false; await oldSite.stop(); } };
  closeAll = async () => { await stopOldSite(); await ourPage.stop(); };
  const siteName = `localhost:${oldSite.port}`;
  if (oldSite.moved) note(`Another program uses port 4173, so the wallet website uses ${oldSite.port}.`);
  const browser = await openBrowser(`${ROOT}apps/extension/dist/chrome-mv3`, { show }).catch((e) => { throw browserProblem(e); });
  const { context } = browser;
  tabs = () => context.pages();
  closeAll = async () => { await stopOldSite(); await ourPage.stop(); await browser.close(); };
  const wrong = [];
  context.on('page', (p) => p.on('pageerror', (e) => wrong.push(`${p.url()}: ${e.message}`)));
  note(`Ready in ${seconds(since(started))}. The extension, our page and the wallet website were built from this folder.`);
  print();

  // Our page makes the new wallet while the old one is made on the other website.
  const web = await context.newPage();
  await web.goto(`${ourPage.url}/rescue?money=test`);
  const newWallet = again(async (time) => {
    if (time > 1) slow(time, 3);
    await press(web, 'Make a test wallet for me');
    await seeOrProblem(web, 'This test wallet lives in this browser tab only');
    return (await web.locator('.address code').first().textContent()).trim();
  }, { tries: 3 });
  newWallet.catch(() => {});

  // 1 and 2. A person makes a wallet on a website, with the real Smart Account Kit.
  now('A person makes a wallet with a passkey on a small website…');
  const old = await unlessNoMoney(again(async (time) => {
    if (time > 1) note('The wallet website had trouble with Stellar. We open it again.');
    const begin = Date.now(), done = [];
    const made = await makeWallet(context, oldSite, { rpcUrl: RPC, patience: 60_000, onSuccess: (hash) => done.push({ hash, at: Date.now() }) });
    return { ...made, begin, done };
  }, { tries: 3 }));
  // The website does both at the same time, so either one can be first. We may hear of the last one a moment later.
  for (let i = 0; i < 20 && old.done.length < 2; i += 1) await wait(250);
  const [created, paid] = [old.createTx, old.fundTx].map((hash) => old.done.find((t) => t.hash === hash));
  must(created && paid && old.done.length === 2, 'The wallet website named other transactions than the ones it sent');
  await Promise.all([old.createTx, old.fundTx].map(worked));
  const full = await balance(old.address);
  must(full === 100_0000000n, `The old wallet holds ${xlm(full)} XLM and not 100`);
  report.oldWallet = old.address;
  line(1, 'Made a wallet with a passkey', seconds((created.at - old.begin) / 1000), txLink(created.hash), { tx: created.hash });
  line(2, 'Put 100 XLM in it', `at the same time, ${seconds((paid.at - old.begin) / 1000)}`, txLink(paid.hash), { tx: paid.hash });

  // 3. The website disappears.
  let begin = Date.now();
  await stopOldSite();
  must(await fetch(oldSite.url).then(() => false, () => true), 'The wallet website still answers');
  line(3, "Turned the wallet's website off", since(begin) < 0.1 ? 'under 0.1 s' : seconds(since(begin)), `${siteName} does not answer`);

  // 4. The normal ways to the money: open the website, or use its passkey somewhere else.
  const opened = await old.page.goto(oldSite.url).then(() => 'it opened', (e) => e.message);
  must(/ERR_CONNECTION_REFUSED/.test(opened), `The old website: ${opened}`);
  await old.page.close();
  const other = await context.newPage();
  await other.route('https://another-site.example/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Another site</title>' }));
  await addReader(context, other, old.passkey);
  await other.goto('https://another-site.example/');
  const refusal = await other.evaluate(() => navigator.credentials.get({
    publicKey: { challenge: new Uint8Array(32), rpId: 'localhost', userVerification: 'required' },
  }).then(() => 'it worked', (e) => e.name));
  must(refusal === 'SecurityError', `Another website asked for the passkey: ${refusal}`);
  await other.close();
  line(4, 'Tried the normal way', 'blocked, as expected', 'The website does not open, and the browser lets no other website use its passkey');

  // 5. The rescue, with the buttons that a person presses. First everything up to the approval.
  now('Outlive looks for the wallet, with nothing but the passkey…');
  const to = await newWallet;
  report.newWallet = to;
  await web.bringToFront();
  await press(web, 'Use this wallet');
  const copied = copyApproval(web, RPC, networkPassphrase);
  await allowSite(browser, 'http://localhost/*');
  begin = Date.now();
  const opening = context.waitForEvent('page', { timeout: 20_000 });
  await press(web, 'Start the rescue');
  const ext = await opening;
  must(ext.url().startsWith(`chrome-extension://${browser.extensionId}/rescue.html?id=`), `Unexpected tab ${ext.url()}`);
  await addReader(context, ext, old.passkey);
  await ext.fill('[name=site]', siteName);
  await press(ext, 'Check this site');
  await seeOrProblem(ext, 'This site does not answer');
  // A busy connection is no reason to stop: a person would press the button again.
  const find = async () => { await press(ext, 'Use your passkey'); await seeOrProblem(ext, 'We found your wallet'); };
  await again(find, { tries: 3 });
  must((await ext.textContent('main')).includes(old.address), 'Outlive found another wallet');
  const tried = () => seeOrProblem(ext, 'We tried it, and nothing moved');
  await tried().catch(() => again(async () => { await press(ext, 'Try again'); await tried(); }, { tries: 3 }));
  await ext.fill('[name=new-address]', to);
  now('Your passkey approves this one rescue…');
  await press(ext, 'Move these tokens');
  await seeOrProblem(ext, 'Your passkey approved it');
  await see(ext, 'We gave back the permission for localhost');
  await seeOrProblem(web, 'Your new wallet signs last');
  const untilApproved = since(begin);

  // 6 to 8. Now the approval exists and the money is still there. This is the moment for an attack.
  now('Three attacks, sent to Stellar for real…');
  await funded;
  const approval = await copied;
  const { plan } = readSignedRescue(approval, { networkPassphrase, rescueContract, to });
  must(plan.from === old.address && plan.moves.length === 1 && plan.moves[0].amount === full, 'The approval is not for the full amount');
  const { transaction: good } = await prepareSend(server, approval, { networkPassphrase, rescueContract, to });
  const strangerPage = await context.newPage();
  await strangerPage.goto(`${ourPage.url}/rescue?money=test`);
  const stranger = await strangersPasskey(context, strangerPage);
  const wallet = await readWallet(server, networkPassphrase, old.address, Buffer.from(old.passkey[0].credentialId, 'base64'));
  // Each attack changes one thing and keeps the rest, also the deadline. If two
  // things changed, the network could refuse it for the wrong reason.
  const [toThief, toSecondThief] = thieves.map((t) => ({ ...plan, to: t.publicKey() }));
  const lessMoney = { ...plan, moves: [{ token, amount: full / 2n }] };
  const strangersApproval = await signRescue(server, toThief, { ...wallet, ...stranger.key }, stranger.ask);
  await strangerPage.close();
  // Its key stays in the page and in this memory. It is test money, and nothing saves the key.
  const newKey = Keypair.fromSecret(await web.evaluate(() => sessionStorage.getItem('outlive-test-wallet')));
  const room = roomOf(good);
  const attacks = await Promise.all([
    { name: "Someone else's passkey", approval: strangersApproval, plan: toThief, sender: thieves[0], expected: WRONG_KEY },
    { name: 'Amount changed after the approval', approval, plan: lessMoney, sender: helper, newWallet: newKey, expected: OTHER_CALL },
    { name: 'New address changed after the approval', approval, plan: toSecondThief, sender: thieves[1], expected: OTHER_CALL },
  ].map((a) => attack(server, { ...a, room })));
  const before = { old: await balance(old.address), new: await balance(to) };
  must(before.old === full, 'An attack moved money out of the old wallet');

  // The last step of the rescue: the new wallet signs on our page.
  now('The new wallet signs, and the money moves…');
  await web.bringToFront();
  begin = Date.now();
  await press(web, 'Move these tokens');
  await seeOrProblem(web, 'Your tokens are out');
  const took = untilApproved + since(begin);
  const hash = (await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).split('/').pop();
  const cost = BigInt((await worked(hash)).resultXdr.feeCharged.toString());
  const after = { old: await balance(old.address), new: await balance(to) };
  must(before.old - after.old === full, 'The old wallet did not send the full amount');
  must(after.new === before.new + full - cost, 'The new wallet did not get the full amount minus the network cost');
  must(wrong.length === 0, `Errors in the pages:\n${wrong.join('\n')}`);
  line(5, 'Rescued it with Outlive', seconds(took), txLink(hash), { tx: hash });

  const n = (value) => xlm(value).padStart(16);
  print(`
                         before           after
     old wallet  ${n(before.old)}${n(after.old)} XLM
     new wallet  ${n(before.new)}${n(after.new)} XLM
     moved       ${n(full)} XLM
     network cost${n(cost)} XLM, paid by the new wallet

  Attacks, sent to Stellar just before the money moved
`);
  const text = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, xlm(v)]));
  Object.assign(report, { balancesInXlm: { before: text(before), after: text(after), moved: xlm(full), networkCost: xlm(cost) }, attacks });
  attacks.forEach((a, i) => line(6 + i, a.name, `refused: ${a.inPlainWords}`, txLink(a.tx), { tx: a.tx }));

  report.result = 'worked';
  report.seconds = since(started);
  save();
  print(`
  The website died. Your money didn't.

  Finished in ${Math.round(report.seconds)} seconds. Everything is saved in .demo/last-run.json
  The passkey reader is virtual here. A script pressed the buttons and said yes to Chrome's
  permission question. A person also did a whole rescue by hand, with a finger on a phone
  and the PIN of a laptop:
  ${EVIDENCE}
`);
  if (show) await wait(6000);
}

/** Says in plain words why it stopped. When Stellar or Friendbot is the reason, says so. */
async function whyItStopped(error) {
  if (error instanceof Plain) return error.message;
  try {
    await checkConnection?.({ tries: 1 });
    // The key of this account is thrown away at once. It only asks if Friendbot still works.
    if (fund) await fund((await import('@stellar/stellar-sdk')).Keypair.random().publicKey(), { tries: 1 });
  } catch (e) { if (e instanceof Plain) return e.message; }
  return `Something went wrong that we did not expect. Please run it again.\n  It said: ${error.message}`;
}

const tooLong = setTimeout(() => finish(new Plain('This takes much too long, so we stopped. Stellar may be slow right now. Please run it again.')), 8 * 60_000);
let finished = false;
async function finish(error) {
  if (finished) return;
  finished = true;
  clearTimeout(tooLong);
  if (error) {
    const screens = await Promise.all(tabs().map(async (p) => ({ url: p.url(), text: await p.evaluate(() => document.body.innerText).catch(() => '') })));
    const why = await whyItStopped(error);
    now();
    print(`\n  It stopped before the end.\n  ${why}\n`);
    Object.assign(report, { result: 'stopped', why, seconds: since(started), ...(!(error instanceof Plain) && { detail: String(error.stack), screens }) });
    save();
  }
  await closeAll().catch(() => {});
  process.exit(error ? 1 : 0);
}
await demo().then(() => finish(), finish);
