// Builds our contracts and puts them on Stellar testnet, from zero.
// Run: npm run deploy        Needs: Rust, Stellar CLI 30.1 or newer, internet.
//      npm run deploy -- sample    only the sample app, next to the exit contract that is there
//
// 1. build   2. account   3. deploy, and pay to keep the contracts alive
// 4. publish one guide and read it back   5. one real exit between two throwaway
// accounts   6. the sample app, with test money in it, and one real exit from it
// 7. every transaction was checked on a second source
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  Address, Asset, Contract, Keypair, Networks, contract, nativeToScVal, rpc, xdr,
} from '@stellar/stellar-sdk';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const RPC = 'https://soroban-testnet.stellar.org';
const HORIZON = 'https://horizon-testnet.stellar.org';
const MAINNET_RPCS = [
  'https://mainnet.sorobanrpc.com',
  'https://rpc.lightsail.network',
  'https://soroban-rpc.mainnet.stellar.gateway.fm',
];
const ACCOUNT = 'outlive-deployer';
const FILE = 'deployments/testnet.json';
const GUIDE = 'guides/phoenix-xlm-usdc.json';
// A new contract on testnet sleeps after 7 days. We pay for 170 days up front.
const KEEP_LEDGERS = 170 * 17_280;
const CLI_NETWORK = ['--rpc-url', RPC, '--network-passphrase', Networks.TESTNET];

const server = new rpc.Server(RPC);
const transactions = [];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const xlm = (stroops) => {
  const n = BigInt(stroops);
  return `${n / 10_000_000n}.${String(n % 10_000_000n).padStart(7, '0')}`;
};
const must = (ok, text) => { if (!ok) throw new Error(text); };

function stellar(...args) {
  const run = spawnSync('stellar', args, { encoding: 'utf8' });
  if (run.error) throw new Error(`Could not start the Stellar CLI: ${run.error.message}`);
  must(run.status === 0, `stellar ${args.slice(0, 2).join(' ')} failed:\n${run.stderr}`);
  return { out: run.stdout.trim(), log: run.stderr };
}

/** Horizon is a second, separate source: it says if a transaction really succeeded. */
async function confirm(what, hash) {
  for (let i = 0; i < 20; i += 1) {
    const res = await fetch(`${HORIZON}/transactions/${hash}`);
    if (res.ok) {
      const tx = await res.json();
      must(tx.successful === true, `${what}: transaction ${hash} failed`);
      const done = { what, hash, ledger: tx.ledger, feeStroops: Number(tx.fee_charged) };
      transactions.push(done);
      console.log(`   ok   ${what}, cost ${xlm(tx.fee_charged)} XLM\n        https://stellar.expert/explorer/testnet/tx/${hash}`);
      return done;
    }
    must(res.status === 404, `Horizon answered ${res.status} for ${hash}`);
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`${what}: transaction ${hash} was not found on testnet`);
}

const hashesIn = (log) => [...new Set([...log.matchAll(/(?:\/tx\/|[Tt]ransaction(?: hash)?(?: is)?:? )([0-9a-f]{64})/g)].map((m) => m[1]))];

async function deploy(name, wasmPath, ...forConstructor) {
  const wasm = readFileSync(wasmPath);
  const common = ['--source', ACCOUNT, ...CLI_NETWORK];
  const up = stellar('contract', 'upload', '--wasm', wasmPath, ...common);
  must(up.out === sha256(wasm), `${name}: the uploaded code is not the code we built`);
  const made = stellar('contract', 'deploy', '--wasm-hash', up.out, ...common, '--', ...forConstructor);
  must(/^C[A-Z2-7]{55}$/.test(made.out), `${name}: no contract address came back`);
  // The same code may already be on testnet. Then there is no upload transaction.
  const [uploadTx] = hashesIn(up.log);
  const [createTx] = hashesIn(made.log);
  must(createTx, `${name}: could not read the transaction from the CLI output`);
  if (uploadTx) await confirm(`upload ${name} code`, uploadTx);
  await confirm(`create ${name} contract`, createTx);
  const live = Buffer.from(await server.getContractWasmByContractId(made.out));
  must(live.equals(wasm), `${name}: the code on Stellar differs from the code we built`);

  // The address and its code expire separately, so both are extended.
  for (const [part, target] of [['address', ['--id', made.out]], ['code', ['--wasm-hash', up.out]]]) {
    const longer = stellar('contract', 'extend', ...target, '--ledgers-to-extend', String(KEEP_LEDGERS),
      '--durability', 'persistent', ...common);
    const [extendTx] = hashesIn(longer.log);
    if (extendTx) await confirm(`keep ${name} ${part} alive`, extendTx);
  }
  const aliveUntilLedger = await firstToExpire(made.out, up.out);
  const { sequence } = await server.getLatestLedger();
  must(aliveUntilLedger - sequence > KEEP_LEDGERS - 17_280, `${name}: it would expire too early`);
  console.log(`   ok   ${name} stays alive until ledger ${aliveUntilLedger}, about ${Math.floor((aliveUntilLedger - sequence) / 17_280)} days`);

  return {
    id: made.out, wasmHash: up.out, wasmBytes: wasm.length, aliveUntilLedger, uploadTx: uploadTx ?? null, createTx,
  };
}

/** The contract stops answering when either its address or its code expires. */
async function firstToExpire(id, wasmHash) {
  const { entries } = await server.getLedgerEntries(
    new Contract(id).getFootprint(),
    xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(wasmHash, 'hex') })),
  );
  must(entries.length === 2, 'Stellar did not return both the contract and its code');
  return Math.min(...entries.map((e) => e.liveUntilLedgerSeq));
}

/** The guide must describe the code that Phoenix runs right now. Read-only. */
async function checkGuideStillFits({ code, body }) {
  for (const url of MAINNET_RPCS) {
    let live;
    try {
      live = sha256(await new rpc.Server(url).getContractWasmByContractId(body.contract));
    } catch { continue; }
    must(live === code, `${body.app} runs new code (${live}). Rewrite the guide first.`);
    return;
  }
  throw new Error('No mainnet connection answered, so the guide could not be checked.');
}

const clientFor = (contractId, keypair) => contract.Client.from({
  contractId,
  rpcUrl: RPC,
  networkPassphrase: Networks.TESTNET,
  ...(keypair && { publicKey: keypair.publicKey(), ...contract.basicNodeSigner(keypair, Networks.TESTNET) }),
});

/** Two ordinary throwaway accounts, no passkey: this proves the published code runs. */
async function tryExit(exitId) {
  const [from, to] = [Keypair.random(), Keypair.random()];
  await Promise.all([from, to].map((k) => server.fundAddress(k.publicKey())));
  const token = Asset.native().contractId(Networks.TESTNET);
  const amount = 100_0000000n;
  const balance = async (k) =>
    BigInt((await server.getAccountEntry(k.publicKey())).balance.toString());
  const client = await clientFor(exitId, to);
  const plan = (min) => client.exit({
    owner: from.publicKey(),
    to: to.publicKey(),
    calls: [{
      contract: token,
      function: 'transfer',
      args: [
        Address.fromString(from.publicKey()).toScVal(),
        Address.fromString(to.publicKey()).toScVal(),
        nativeToScVal(amount, { type: 'i128' }),
      ],
      required: true,
    }],
    floors: [{ token, min }],
    deadline: BigInt(Math.floor(Date.now() / 1000) + 300),
  });

  // Asking for one unit more than arrives must fail with error 6, BelowFloor.
  let refusal = '';
  try {
    const bad = await plan(amount + 1n);
    refusal = bad.simulation?.error ?? '';
  } catch (e) { refusal = e.message; }
  must(/Error\(Contract, #6\)/.test(refusal), `The short exit was not refused as expected: ${refusal || 'it passed'}`);
  console.log('   ok   an exit that is one unit short is refused in a trial run');

  const before = { from: await balance(from), to: await balance(to) };
  const tx = await plan(amount);
  await tx.signAuthEntries({
    address: from.publicKey(),
    signAuthEntry: contract.basicNodeSigner(from, Networks.TESTNET).signAuthEntry,
  });
  const sent = await tx.signAndSend();
  const { hash, feeStroops } = await confirm('one real exit of 100 XLM', sent.sendTransactionResponse.hash);
  const after = { from: await balance(from), to: await balance(to) };

  must(before.from - after.from === amount, 'the old account did not send exactly 100 XLM');
  must(after.to - before.to === amount - BigInt(feeStroops), 'the new account did not get 100 XLM minus the cost');
  console.log(`                 before             after
        old      ${xlm(before.from)}   ${xlm(after.from)} XLM
        new      ${xlm(before.to)}   ${xlm(after.to)} XLM
        moved    ${xlm(amount)} XLM
        cost     ${xlm(feeStroops)} XLM, paid by the new account`);
  return { tx: hash, from: from.publicKey(), to: to.publicKey(), movedStroops: String(amount), signedWith: 'ordinary keys, not a passkey' };
}

/**
 * The sample app gets 100 XLM of test money from a throwaway account. Nobody
 * keeps the key of that account, so the money stays there for the page to look
 * at. A second account does the same and then really leaves, through our exit.
 */
async function sampleApp(exitId, wasmPath) {
  const token = Asset.native().contractId(Networks.TESTNET);
  const app = await deploy('sample app', wasmPath, '--token', token);
  const amount = 100_0000000n;
  const put = async (what) => {
    const saver = Keypair.random();
    await server.fundAddress(saver.publicKey());
    const box = await clientFor(app.id, saver);
    const sent = await (await box.deposit({ owner: saver.publicKey(), amount })).signAndSend();
    const { hash } = await confirm(what, sent.sendTransactionResponse.hash);
    must((await box.saved({ owner: saver.publicKey() })).result === amount, 'the box did not keep exactly 100 XLM');
    return { saver, box, hash };
  };
  const stays = await put('put 100 XLM into the sample app');
  const leaves = await put('put 100 XLM into the sample app, to leave again');
  const owner = leaves.saver.publicKey();
  const balance = async () => BigInt((await server.getAccountEntry(owner)).balance.toString());
  const before = await balance();
  const exit = await clientFor(exitId, leaves.saver);
  const sent = await (await exit.exit({
    owner,
    to: owner,
    calls: [{
      contract: app.id, function: 'withdraw', required: true,
      args: [Address.fromString(owner).toScVal(), nativeToScVal(amount, { type: 'i128' })],
    }],
    floors: [{ token, min: amount * 995n / 1000n }],
    deadline: BigInt(Math.floor(Date.now() / 1000) + 300),
  })).signAndSend();
  const { hash, feeStroops } = await confirm('one real exit from the sample app', sent.sendTransactionResponse.hash);
  must(await balance() - before === amount - BigInt(feeStroops), 'the account did not get 100 XLM minus the cost');
  must((await leaves.box.saved({ owner })).result === 0n, 'the box still holds money for the account that left');
  must((await stays.box.saved({ owner: stays.saver.publicKey() })).result === amount, 'the exit touched the money of someone else');
  console.log(`   ok   ${xlm(amount)} XLM came out, cost ${xlm(feeStroops)} XLM. The money of the other account is still there`);
  return { ...app, token, saver: stays.saver.publicKey(), savedStroops: String(amount), depositTx: stays.hash, exitTx: hash };
}

const save = (deployment) => {
  mkdirSync('deployments', { recursive: true });
  writeFileSync(FILE, `${JSON.stringify(deployment, null, 2)}\n`);
};

console.log('1  Building');
stellar('contract', 'build');

console.log('2  Testnet account');
if (spawnSync('stellar', ['keys', 'address', ACCOUNT]).status !== 0) stellar('keys', 'generate', ACCOUNT);
const deployer = stellar('keys', 'address', ACCOUNT).out;
if (!(await fetch(`${HORIZON}/accounts/${deployer}`)).ok) await server.fundAddress(deployer);
console.log(`   ${deployer}`);

const release = 'target/wasm32v1-none/release';
const SAMPLE = `${release}/outlive_sample_app.wasm`;
if (process.argv[2] === 'sample') {
  console.log('3  The sample app');
  const known = JSON.parse(readFileSync(FILE, 'utf8'));
  const sample = await sampleApp(known.contracts.exit.id, SAMPLE);
  // An older sample app is replaced, together with its transactions.
  save({ ...known, sampleApp: { ...sample, deployedAt: new Date().toISOString(), transactions } });
  console.log(`4  All ${transactions.length} transactions succeeded. Added to ${FILE}`);
  process.exit();
}

console.log('3  Contracts');
const exit = await deploy('exit', `${release}/outlive_exit.wasm`);
const guides = await deploy('guides', `${release}/outlive_registry.wasm`);

console.log('4  One guide');
const guide = JSON.parse(readFileSync(GUIDE, 'utf8'));
await checkGuideStillFits(guide);
const body = Buffer.from(JSON.stringify(guide.body));
const published = stellar('contract', 'invoke', '--id', guides.id, '--source', ACCOUNT, ...CLI_NETWORK, '--send', 'yes',
  '--', 'publish', '--author', deployer, '--code', guide.code, '--version', '1', '--body', body.toString('hex'));
const [guideTx] = hashesIn(published.log);
must(guideTx, 'could not read the guide transaction from the CLI output');
await confirm('publish the Phoenix guide', guideTx);
const { result: stored } = await (await clientFor(guides.id)).get({ author: deployer, code: Buffer.from(guide.code, 'hex') });
must(stored.version === 1 && Buffer.from(stored.body).equals(body), 'the guide we read back is different');
console.log(`   ok   read back from Stellar, all ${body.length} bytes are the same`);

console.log('5  One real exit');
const trial = await tryExit(exit.id);

console.log('6  The sample app');
const first = transactions.splice(0);
const sample = await sampleApp(exit.id, SAMPLE);

save({
  network: 'testnet',
  networkPassphrase: Networks.TESTNET,
  rpcUrl: RPC,
  deployedAt: new Date().toISOString(),
  deployer,
  contracts: { exit, guides },
  guide: { file: GUIDE, author: deployer, code: guide.code, version: 1, bytes: body.length, tx: guideTx },
  firstExit: trial,
  transactions: first,
  sampleApp: { ...sample, deployedAt: new Date().toISOString(), transactions },
});
console.log(`7  All ${first.length + transactions.length} transactions succeeded. Saved ${FILE}`);
