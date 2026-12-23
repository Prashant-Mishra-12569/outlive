// A real passkey wallet on testnet is rescued after its website is off, without our screens.
// Run: npm run test:no-screens
// Everything is real except the passkey reader, which is virtual.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Keypair, Networks, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, balanceOf, connect, findWallet, holdings, planRescue, prepareSend, readWallet, send,
  signRescue, stellarTime, tryRescue,
} from '@outlive/core';
import { OTHER_CALL, WRONG_KEY, attack, roomOf, strangersPasskey } from './attacks.mjs';
import { addReader, openBrowser, passkeyFrom, serveFolder } from './browser.mjs';
import { makeWallet } from './screens.mjs';
import { must } from './start.mjs';
import { txLink, xlm } from './stellar.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const { contracts, rpcUrl } = JSON.parse(readFileSync(`${here}../deployments/testnet.json`, 'utf8'));
const networkPassphrase = Networks.TESTNET;
const rescueContract = contracts.rescue.id;
const PORT = 4173;
const hexAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Buffer.from(v).toString('hex')]));
const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
const report = { ranAt: new Date().toISOString(), network: 'testnet', passkeyReader: 'virtual' };

const server = await connect([rpcUrl]);
// Our own connection for the attacks. Everything we take from the core package
// travels as text, the same way the website and the extension will do it.
const direct = new rpc.Server(rpcUrl);
const [token] = KNOWN_TOKENS[networkPassphrase];
const balance = (who) => balanceOf(server, networkPassphrase, token.contract, who);

const newKey = Keypair.random();
const thieves = [Keypair.random(), Keypair.random()];
const funded = Promise.all([newKey, ...thieves].map((k) => direct.fundAddress(k.publicKey())));
funded.catch(() => {}); // reported where we wait for it

const site = await serveFolder(`${here}dist/wallet-site`, PORT);
const browser = await openBrowser(`${here}passkey-page`);
let siteIsUp = true;
try {
  // 1. A person makes a wallet on a website.
  const { address: oldWallet, createTx, fundTx, passkey: credentials } = await makeWallet(browser.context, site);
  Object.assign(report, { oldWallet, createTx, fundTx });
  step(`wallet made with Smart Account Kit: ${oldWallet}`);

  // 2. The website disappears.
  await site.stop();
  siteIsUp = false;
  must(await fetch(site.url).then(() => false, () => true), 'The website still answers');
  step('website is off, it does not answer');

  // 3. Our side: an extension page and the passkey. Nothing else from the site.
  const page = await browser.context.newPage();
  await page.goto(`chrome-extension://${browser.extensionId}/page.html`);
  await addReader(browser.context, page, credentials);
  const ask = passkeyFrom(page, 'localhost');
  const { id } = await ask(crypto.getRandomValues(new Uint8Array(32)));
  const found = await findWallet(server, id, networkPassphrase);
  must(found.address === oldWallet, `We found ${found.address}, but the kit made ${oldWallet}`);
  report.finder = 'same address as the real Smart Account Kit wallet';
  const old = await readWallet(server, networkPassphrase, found.address, id);
  step(`found the same address from the passkey alone, wallet code ${old.codeHash.slice(0, 8)}, rule ${old.ruleId}`);

  await funded;
  const to = newKey.publicKey();
  const held = await holdings(server, networkPassphrase, old.address, KNOWN_TOKENS[networkPassphrase]);
  const full = held.find((t) => t.code === 'XLM').amount;
  const plan = planRescue({
    networkPassphrase, rescueContract, from: old.address, to, moves: [{ token: token.contract, amount: full }],
  }, await stellarTime(server));
  await tryRescue(server, plan, old);
  step(`trial rescue of ${xlm(full)} XLM worked, nothing moved`);
  const approval = await signRescue(server, plan, old, async (challenge, credentialId) => {
    const answer = await ask(challenge, credentialId);
    // All of this becomes public on Stellar anyway. The passkey itself is never saved.
    report.signature = hexAll({
      publicKey: old.publicKey, credentialId, challenge, authenticatorData: answer.authenticatorData,
      clientDataJSON: answer.clientDataJSON, signature: answer.signature,
    });
    return answer;
  });
  report.signedApproval = approval;
  step('passkey approved this exact rescue');

  // 4. Three attacks, each really sent to testnet.
  const [oldBefore, ...thievesBefore] = await Promise.all([old.address, ...thieves.map((t) => t.publicKey())].map(balance));
  const [thief, secondThief] = thieves;
  // Each attack changes one thing and keeps the rest, also the deadline. If two
  // things changed, the network could refuse it for the wrong reason.
  const toThief = { ...plan, to: thief.publicKey() };
  const toSecondThief = { ...plan, to: secondThief.publicKey() };
  const small = { ...plan, moves: [{ token: token.contract, amount: 10_0000000n }] };

  const strangerPage = await browser.context.newPage();
  await strangerPage.goto(`chrome-extension://${browser.extensionId}/page.html`);
  const stranger = await strangersPasskey(browser.context, strangerPage);
  // The stranger signs correctly, with their own passkey, for a wallet that is not theirs.
  const strangerApproval = await signRescue(server, toThief, { ...old, ...stranger.key }, stranger.ask);
  const smallApproval = await signRescue(server, small, old, ask);
  const { transaction: good } = await prepareSend(server, approval, { networkPassphrase, rescueContract, to });
  const room = roomOf(good);
  report.attacks = await Promise.all([
    { name: "Someone else's passkey", approval: strangerApproval, plan: toThief, sender: thief, expected: WRONG_KEY },
    { name: 'Amount changed after the approval', approval: smallApproval, plan, sender: newKey, expected: OTHER_CALL },
    { name: 'New address changed after the approval', approval, plan: toSecondThief, sender: secondThief, expected: OTHER_CALL },
  ].map((a) => attack(direct, { ...a, room })));
  for (const a of report.attacks) step(`refused: ${a.name}\n          the network said: ${a.reason}\n          ${txLink(a.tx)}`);
  const [oldAfter, ...thievesAfter] = await Promise.all([old.address, ...thieves.map((t) => t.publicKey())].map(balance));
  must(oldAfter === oldBefore, 'An attack moved money out of the old wallet');
  must(thievesAfter.every((b, i) => b < thievesBefore[i]), 'A thief should only have paid costs');
  step(`after the attacks the old wallet still holds ${xlm(oldAfter)} XLM`);

  // 5. The rescue. The new wallet signs last.
  const start = { old: await balance(old.address), new: await balance(to) };
  const ready = await prepareSend(server, approval, { networkPassphrase, rescueContract, to });
  const toSign = TransactionBuilder.fromXDR(ready.transaction.toXDR(), networkPassphrase);
  toSign.sign(newKey);
  const done = await send(server, toSign);
  const end = { old: await balance(old.address), new: await balance(to) };
  must(start.old - end.old === full && end.old === 0n, 'The old wallet did not send the full amount');
  must(end.new === start.new + full - done.cost, 'The new wallet did not receive the full amount minus the cost');
  step(`rescued: ${txLink(done.hash)}`);
  console.log(`
                     before             after
        old wallet   ${xlm(start.old).padStart(14)}  ${xlm(end.old).padStart(14)} XLM
        new wallet   ${xlm(start.new).padStart(14)}  ${xlm(end.new).padStart(14)} XLM
        moved        ${xlm(full).padStart(14)} XLM
        network cost ${xlm(done.cost).padStart(14)} XLM, paid by the new wallet
`);
  const text = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
  report.rescue = { tx: done.hash, ledger: done.ledger, newWallet: to, before: text(start), after: text(end), movedStroops: String(full), costStroops: String(done.cost) };

  mkdirSync(`${here}../.demo`, { recursive: true });
  writeFileSync(`${here}../.demo/rescue-without-screens.json`, `${JSON.stringify(report, null, 2)}\n`);
  step('RESCUE WITHOUT THE SCREENS: PASS');
} finally {
  if (siteIsUp) await site.stop();
  await browser.close();
}
