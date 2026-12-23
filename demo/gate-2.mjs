// Gate 2: a real passkey wallet on testnet is rescued after its website is off.
// Everything is real except the passkey reader, which is virtual.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  Address, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, approvedCalls, balanceOf, connect, findWallet, holdings, planExit, prepareSend, readWallet, sendExit,
  signExit, tryExit,
} from '@outlive/core';
import { addReader, openBrowser, passkeyFrom, serveFolder } from './browser.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const { contracts, rpcUrl } = JSON.parse(readFileSync(`${here}../deployments/testnet.json`, 'utf8'));
const networkPassphrase = Networks.TESTNET;
const exitContract = contracts.exit.id;
const PORT = 4173;
// What the network must say in its log. The first means: the wallet ran its own
// check and refused the passkey. The second: this is not the call that was approved.
const WRONG_KEY = { asked: true, says: /failed account authentication/i };
const OTHER_CALL = { asked: false, says: /Unauthorized function call for address/ };
const must = (ok, text) => { if (!ok) throw new Error(text); };
const xlm = (n) => `${n / 10_000_000n}.${String(n % 10_000_000n).padStart(7, '0')}`;
const hexAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Buffer.from(v).toString('hex')]));
const link = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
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
  const wallet = await browser.context.newPage();
  const errors = [];
  wallet.on('pageerror', (e) => errors.push(e.message));
  const reader = await addReader(browser.context, wallet);
  await wallet.goto(site.url);
  await wallet.click('#make');
  await wallet.waitForFunction(() => /ready|did not work/.test(document.getElementById('status').textContent), null, { timeout: 90_000 });
  const status = await wallet.textContent('#status');
  must(/ready/.test(status), `The wallet site failed: ${status} ${errors.join(' ')}`);
  const oldWallet = await wallet.textContent('#address');
  const { createTx, fundTx } = await wallet.evaluate(() => ({ ...document.getElementById('wallet').dataset }));
  Object.assign(report, { oldWallet, createTx, fundTx });
  step(`wallet made with Smart Account Kit: ${oldWallet}`);
  const credentials = await reader.credentials();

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
  const plan = planExit({
    networkPassphrase, exitContract, from: old.address, to, moves: [{ token: token.contract, amount: full }],
  });
  await tryExit(server, plan);
  step(`trial exit of ${xlm(full)} XLM worked, nothing moved`);
  const approval = await signExit(server, plan, old, async (challenge, credentialId) => {
    const answer = await ask(challenge, credentialId);
    // All of this becomes public on Stellar anyway. The passkey itself is never saved.
    report.signature = hexAll({
      publicKey: old.publicKey, credentialId, challenge, authenticatorData: answer.authenticatorData,
      clientDataJSON: answer.clientDataJSON, signature: answer.signature,
    });
    return answer;
  });
  report.signedApproval = approval;
  step('passkey approved this exact exit');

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
  const stranger = await strangersPasskey(strangerPage);
  // The stranger signs correctly, with their own passkey, for a wallet that is not theirs.
  const strangerApproval = await signExit(server, toThief, { ...old, ...stranger.key }, stranger.ask);
  const smallApproval = await signExit(server, small, old, ask);
  const { transaction: good } = await prepareSend(server, approval, { networkPassphrase, exitContract, to });
  const goodData = new SorobanDataBuilder(good.toEnvelope().v1.tx.ext.sorobanData.toXdr('base64'));
  report.attacks = await Promise.all([
    attack("Someone else's passkey", strangerApproval, toThief, thief, WRONG_KEY, goodData),
    attack('Amount changed after the approval', smallApproval, plan, newKey, OTHER_CALL, goodData),
    attack('New address changed after the approval', approval, toSecondThief, secondThief, OTHER_CALL, goodData),
  ]);
  const [oldAfter, ...thievesAfter] = await Promise.all([old.address, ...thieves.map((t) => t.publicKey())].map(balance));
  must(oldAfter === oldBefore, 'An attack moved money out of the old wallet');
  must(thievesAfter.every((b, i) => b < thievesBefore[i]), 'A thief should only have paid costs');
  step(`after the attacks the old wallet still holds ${xlm(oldAfter)} XLM`);

  // 5. The rescue. The new wallet signs last.
  const start = { old: await balance(old.address), new: await balance(to) };
  const ready = await prepareSend(server, approval, { networkPassphrase, exitContract, to });
  const toSign = TransactionBuilder.fromXDR(ready.transaction.toXDR(), networkPassphrase);
  toSign.sign(newKey);
  const done = await sendExit(server, toSign);
  const end = { old: await balance(old.address), new: await balance(to) };
  must(start.old - end.old === full && end.old === 0n, 'The old wallet did not send the full amount');
  must(end.new === start.new + full - done.cost, 'The new wallet did not receive the full amount minus the cost');
  step(`rescued: ${link(done.hash)}`);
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
  writeFileSync(`${here}../.demo/gate-2.json`, `${JSON.stringify(report, null, 2)}\n`);
  step('GATE 2: PASS');
} finally {
  if (siteIsUp) await site.stop();
  await browser.close();
}

/** A different person with a different passkey for the same site name. */
async function strangersPasskey(page) {
  await addReader(browser.context, page);
  const made = await page.evaluate(async () => {
    const c = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { id: 'localhost', name: 'Sample' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'stranger', displayName: 'stranger' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      },
    });
    const key = await crypto.subtle.importKey('spki', c.response.getPublicKey(), { name: 'ECDSA', namedCurve: 'P-256' }, true, []);
    return { credentialId: [...new Uint8Array(c.rawId)], publicKey: [...new Uint8Array(await crypto.subtle.exportKey('raw', key))] };
  });
  return {
    key: { credentialId: new Uint8Array(made.credentialId), publicKey: new Uint8Array(made.publicKey) },
    ask: passkeyFrom(page, 'localhost'),
  };
}

/**
 * Stellar's trial run would already stop these. To be sure that the network
 * itself refuses too, we skip that advice and send the transaction anyway.
 */
async function attack(name, signedEntry, plan, sender, expected, goodData) {
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(signedEntry, 'base64');
  const root = xdr.SorobanAuthorizedInvocation.fromXdr(approvedCalls(plan).toXdr('base64'), 'base64').function;
  const args = root.contractFn;
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(args);
  const bySender = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: root, subInvocations: [] }),
  });
  const build = async (auth) => new TransactionBuilder(await direct.getAccount(sender.publicKey()), { fee: '100', networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func, auth })).setTimeout(60);

  const advice = await direct.simulateTransaction((await build([entry, bySender])).build());
  must(rpc.Api.isSimulationError(advice), `${name}: the trial run did not refuse it`);

  // Give it everything a good exit may read and write, and plenty of fee, so
  // that only the approval can stop it.
  const guess = await direct.simulateTransaction((await build([])).build());
  must(!rpc.Api.isSimulationError(guess), `${name}: could not prepare the attack: ${guess.error}`);
  const data = guess.transactionData;
  const nonce = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: Address.fromString(plan.from).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce: entry.credentials.address.nonce })),
    durability: xdr.ContractDataDurability.temporary,
  }));
  const reads = [...data.getReadOnly(), ...goodData.getReadOnly()];
  const writes = [...data.getReadWrite(), ...goodData.getReadWrite(), nonce];
  const unique = (keys) => [...new Map(keys.map((k) => [k.toXdr('base64'), k])).values()];
  const writeSet = new Set(writes.map((k) => k.toXdr('base64')));
  const soroban = new SorobanDataBuilder(data.build())
    .setReadOnly(unique(reads).filter((k) => !writeSet.has(k.toXdr('base64')))).setReadWrite(unique(writes))
    .setResources(60_000_000, 100_000, 20_000).setResourceFee(20_000_000n).build();
  const tx = (await build([entry, bySender])).setSorobanData(soroban).build();
  tx.sign(sender);
  const sent = await direct.sendTransaction(tx);
  must(sent.status === 'PENDING', `${name}: not accepted for sending: ${sent.status} ${sent.errorResult?.toXdr('base64') ?? ''}`);
  const result = await direct.pollTransaction(sent.hash, { attempts: 30 });
  must(result.status === 'FAILED', `${name}: expected a failure, got ${result.status}`);
  const log = readLog(result);
  const asked = log.some((l) => l.includes('fn_call') && l.includes('__check_auth'));
  const reason = log.find((l) => expected.says.test(l));
  must(reason && asked === expected.asked, `${name}: refused for another reason:\n${log.join('\n')}`);
  step(`refused: ${name}\n          the network said: ${reason}\n          ${link(sent.hash)}`);
  return { name, tx: sent.hash, result: 'refused by the network', reason };
}

/** The network's own log of a transaction, one line per event. */
function readLog(result) {
  const plain = (v) => JSON.stringify(scValToNative(v), (_, x) => (typeof x === 'bigint' ? String(x) : x instanceof Uint8Array ? 'bytes' : x));
  return (result.diagnosticEventsXdr ?? []).map((e) => {
    const { topics, data } = e.event.body.v0;
    return `${topics.map(plain).join(' ')} ${plain(data)}`;
  }).filter((l) => !l.includes('core_metrics'));
}
