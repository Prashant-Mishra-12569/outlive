// Makes the sample wallet of the check page: a real passkey wallet on testnet, with 100 test XLM.
// Run: npm run sample-wallet        Needs: internet. It replaces deployments/sample-wallet.json.
// The passkey reader is virtual and forgets the passkey at the end, so nobody can use this wallet again.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE_FEE, Contract, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder, nativeToScVal, rpc } from '@stellar/stellar-sdk';
import { KNOWN_TOKENS, checkWallet, readThrough, send } from '@outlive/core';
import { chromium } from 'playwright';
import { addReader, serveFolder } from './browser.mjs';

const RPC = 'https://soroban-testnet.stellar.org', networkPassphrase = Networks.TESTNET;
// A new wallet on testnet sleeps after 7 days. We pay for 170 days up front.
const KEEP_LEDGERS = 170 * 17_280;
const here = fileURLToPath(new URL('.', import.meta.url));
const server = new rpc.Server(RPC);

/** Makes the wallet on our small wallet website, the way a person does it. */
async function make() {
  const site = await serveFolder(`${here}dist/wallet-site`, 4191), browser = await chromium.launch();
  try {
    const context = await browser.newContext(), page = await context.newPage();
    await addReader(context, page);
    await page.goto(site.url);
    await page.click('#make');
    await page.waitForFunction(() => /ready|did not work/.test(document.getElementById('status').textContent), null, { timeout: 90_000 });
    const status = await page.textContent('#status');
    if (!/ready/.test(status)) throw new Error(status);
    return { address: await page.textContent('#address'), ...await page.evaluate(() => ({ ...document.getElementById('wallet').dataset })) };
  } finally { await browser.close(); await site.stop(); }
}

/** Pays to keep everything alive that the check reads: the wallet, its rule, its code and its money. */
async function keepAlive(wallet) {
  const payer = Keypair.random();
  await server.fundAddress(payer.publicKey());
  const build = async (operation, data) => {
    const made = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: BASE_FEE, networkPassphrase }).addOperation(operation).setTimeout(60);
    if (data) made.setSorobanData(data);
    return made.build();
  };
  const [xlm] = KNOWN_TOKENS[networkPassphrase], keys = new Map();
  for (const question of [
    new Contract(wallet).call('get_context_rule', nativeToScVal(0, { type: 'u32' })), new Contract(wallet).call('get_context_rules_count'),
    new Contract(xlm.contract).call('balance', nativeToScVal(wallet, { type: 'address' })),
  ]) {
    const tried = await server.simulateTransaction(await build(question));
    if (rpc.Api.isSimulationError(tried)) throw new Error(tried.error);
    for (const key of tried.transactionData.getReadOnly()) keys.set(key.toXdr('base64'), key);
  }
  const longer = await server.prepareTransaction(await build(
    Operation.extendFootprintTtl({ extendTo: KEEP_LEDGERS }), new SorobanDataBuilder().setReadOnly([...keys.values()]).build(),
  ));
  longer.sign(payer);
  const { txHash } = await send(server, longer);
  const { entries } = await server.getLedgerEntries(...keys.values());
  return { keepTx: txHash, aliveUntilLedger: Math.min(...entries.map((e) => e.liveUntilLedgerSeq)) };
}

const made = await make();
console.log(`  made   ${made.address}`);
const kept = await keepAlive(made.address);
console.log(`  kept   until ledger ${kept.aliveUntilLedger}`);
const answer = await checkWallet(made.address, [{ name: 'testnet', passphrase: networkPassphrase, server: readThrough([RPC]) }]);
if (answer.is !== 'yes') throw new Error(`The check says: ${answer.says}`);
writeFileSync(`${here}../deployments/sample-wallet.json`, `${JSON.stringify({ network: 'testnet', ...made, ...kept, madeAt: new Date().toISOString() }, null, 2)}\n`);
console.log(`  check  ${answer.says}`);
