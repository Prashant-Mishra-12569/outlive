// Builds our contracts and puts them on Stellar testnet, from zero.
// Run: npm run deploy        Needs: Rust, Stellar CLI 30.1 or newer, internet.
//      npm run deploy -- rescue    only the rescue contract, from the finished file in deployments/
//      npm run deploy -- sample    only the sample app, next to the exit contract that is there
//      npm run deploy -- pool      only the sample pool: Phoenix's own code from mainnet, on testnet
//
// 1. build   2. account   3. deploy, and pay to keep the contracts alive
// 4. one real exit between two throwaway accounts   5. the sample app, with test
// money in it, and one real exit from it   6. the sample pool
// 7. the rescue contract, one real rescue, and a second copy that is stopped
// 8. every transaction was checked on a second source
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  Address, Asset, Contract, Keypair, Networks, Operation, TransactionBuilder, contract, nativeToScVal, rpc, xdr,
} from '@stellar/stellar-sdk';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const RPC = 'https://soroban-testnet.stellar.org';
const HORIZON = 'https://horizon-testnet.stellar.org';
const MAINNET_RPCS = [
  'https://mainnet.sorobanrpc.com',
  'https://rpc.lightsail.network',
  'https://soroban-rpc.mainnet.stellar.gateway.fm',
];
/** Phoenix's XLM and USDC pool on mainnet and its staking contract. We copy their public code. */
const PHOENIX = {
  pool: 'CBHCRSVX3ZZ7EGTSYMKPEFGZNWRVCSESQR3UABET4MIW52N4EVU6BIZX',
  staking: 'CAF3UJ45ZQJP6USFUIMVMGOUETUTXEC35R2247VJYIVQBGKTKBZKNBJ3',
};
/** The share token code that Phoenix's factory uses for new pools. That pool's own share token is older and starts in another way. */
const PHOENIX_SHARES = '36569aa188be6573d60a3c3e2ebf61d4dfb9790b08d8607af4c09108b73007bd';
const ACCOUNT = 'outlive-deployer', GUARD = 'outlive-guard';
/** The finished rescue contract. The tests run this file, and GitHub checks that our source still makes it. */
const RESCUE = 'deployments/outlive_rescue.wasm';
const FILE = 'deployments/testnet.json';
// A new contract on testnet sleeps after 7 days. We pay for 170 days up front.
const KEEP_LEDGERS = 170 * 17_280;
const CLI_NETWORK = ['--rpc-url', RPC, '--network-passphrase', Networks.TESTNET];

const common = ['--source', ACCOUNT, ...CLI_NETWORK];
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

/** A testnet account whose key the Stellar CLI keeps on this computer. It never holds real money. */
async function accountOf(name) {
  if (spawnSync('stellar', ['keys', 'address', name]).status !== 0) stellar('keys', 'generate', name);
  const address = stellar('keys', 'address', name).out;
  if (!(await fetch(`${HORIZON}/accounts/${address}`)).ok) await server.fundAddress(address);
  return address;
}

/** The same code may already be on testnet. Then there is no upload transaction. */
async function upload(name, wasmPath) {
  const up = stellar('contract', 'upload', '--wasm', wasmPath, ...common);
  must(up.out === sha256(readFileSync(wasmPath)), `${name}: the uploaded code is not the code of this file`);
  const [uploadTx] = hashesIn(up.log);
  if (uploadTx) await confirm(`upload ${name} code`, uploadTx);
  return { hash: up.out, uploadTx: uploadTx ?? null };
}

async function deploy(name, wasmPath, ...forConstructor) {
  const wasm = readFileSync(wasmPath);
  const up = await upload(name, wasmPath);
  const made = stellar('contract', 'deploy', '--wasm-hash', up.hash, ...common, '--', ...forConstructor);
  must(/^C[A-Z2-7]{55}$/.test(made.out), `${name}: no contract address came back`);
  const [createTx] = hashesIn(made.log);
  must(createTx, `${name}: could not read the transaction from the CLI output`);
  await confirm(`create ${name} contract`, createTx);
  const live = Buffer.from(await server.getContractWasmByContractId(made.out));
  must(live.equals(wasm), `${name}: the code on Stellar differs from the code we built`);
  const aliveUntilLedger = await keepAlive(name, made.out, up.hash);
  return {
    id: made.out, wasmHash: up.hash, wasmBytes: wasm.length, aliveUntilLedger, uploadTx: up.uploadTx, createTx,
  };
}

/** The address and its code expire separately, so both are extended. */
async function keepAlive(name, id, wasmHash) {
  for (const [part, target] of [['address', ['--id', id]], ['code', ['--wasm-hash', wasmHash]]]) {
    const longer = stellar('contract', 'extend', ...target, '--ledgers-to-extend', String(KEEP_LEDGERS),
      '--durability', 'persistent', ...common);
    const [extendTx] = hashesIn(longer.log);
    if (extendTx) await confirm(`keep ${name} ${part} alive`, extendTx);
  }
  const aliveUntilLedger = await firstToExpire(id, wasmHash);
  const { sequence } = await server.getLatestLedger();
  must(aliveUntilLedger - sequence > KEEP_LEDGERS - 17_280, `${name}: it would expire too early`);
  console.log(`   ok   ${name} stays alive until ledger ${aliveUntilLedger}, about ${Math.floor((aliveUntilLedger - sequence) / 17_280)} days`);
  return aliveUntilLedger;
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

/** Code from mainnet, by the address of a contract or by its fingerprint. Read-only. */
async function mainnetCode(id) {
  for (const url of [...MAINNET_RPCS, ...MAINNET_RPCS]) {
    const mainnet = new rpc.Server(url);
    try { return Buffer.from(await (id.startsWith('C') ? mainnet.getContractWasmByContractId(id) : mainnet.getContractWasmByHash(id, 'hex'))); } catch { /* try the next one */ }
  }
  throw new Error('No mainnet connection answered.');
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

/** One operation, signed by an ordinary key. */
async function sendAs(key, what, operation) {
  const built = new TransactionBuilder(await server.getAccount(key.publicKey()), { fee: '1000', networkPassphrase: Networks.TESTNET })
    .addOperation(operation).setTimeout(120).build();
  const tx = operation.body.type === 'changeTrust' ? built : await server.prepareTransaction(built);
  tx.sign(key);
  const sent = await server.sendTransaction(tx);
  await server.pollTransaction(sent.hash, { attempts: 30 });
  return confirm(what, sent.hash);
}

/**
 * The sample pool runs Phoenix's own code, copied byte for byte from mainnet. It
 * holds test XLM and a token that we made up. So the whole way out of Phoenix can
 * be used with real transactions and without real money. Nobody keeps the key of
 * the account that filled the pool, so its part stays inside.
 */
async function samplePool() {
  mkdirSync('target/phoenix', { recursive: true });
  const code = {};
  for (const [name, id] of Object.entries({ ...PHOENIX, shares: PHOENIX_SHARES })) {
    const file = `target/phoenix/${name}.wasm`;
    writeFileSync(file, await mainnetCode(id));
    code[name] = await upload(`Phoenix ${name}`, file);
  }
  const [issuer, filler] = [Keypair.random(), Keypair.random()];
  await Promise.all([issuer, filler].map((k) => server.fundAddress(k.publicKey())));
  const asset = new Asset('SAMPLE', issuer.publicKey());
  await sendAs(issuer, 'create the SAMPLE token', Operation.createStellarAssetContract({ asset }));
  await sendAs(filler, 'the first account accepts SAMPLE', Operation.changeTrust({ asset }));
  const [sample, native] = [asset, Asset.native()].map((a) => a.contractId(Networks.TESTNET));
  await sendAs(issuer, 'make 900 SAMPLE', new Contract(sample).call('mint', Address.fromString(filler.publicKey()).toScVal(), nativeToScVal(900_0000000n, { type: 'i128' })));

  const { config } = (await (await contract.Client.from({ contractId: PHOENIX.staking, rpcUrl: MAINNET_RPCS[0], networkPassphrase: Networks.PUBLIC })).query_config()).result;
  const [token_a, token_b] = [native, sample].sort((a, b) => Buffer.compare(Address.fromString(a).toBuffer(), Address.fromString(b).toBuffer()));
  const made = stellar('contract', 'deploy', '--wasm-hash', code.pool.hash, ...common, '--',
    '--stake_wasm_hash', code.staking.hash, '--token_wasm_hash', code.shares.hash,
    '--lp_init_info', JSON.stringify({
      admin: filler.publicKey(), fee_recipient: filler.publicKey(), swap_fee_bps: 50, default_slippage_bps: 10000,
      max_allowed_slippage_bps: 10000, max_allowed_spread_bps: 10000, max_referral_bps: 5000,
      stake_init_info: { manager: filler.publicKey(), max_complexity: config.max_complexity, min_bond: String(config.min_bond), min_reward: String(config.min_reward) },
      token_init_info: { token_a, token_b },
    }),
    '--factory_addr', filler.publicKey(), '--share_token_name', 'SAMPLE POOL', '--share_token_symbol', 'POOL', '--default_slippage_bps', '10000', '--max_allowed_fee_bps', '10000');
  const [createTx] = hashesIn(made.log);
  await confirm('create the sample pool', createTx);
  const pool = await clientFor(made.out, filler);
  const [shares, staking] = [(await pool.query_share_token_address()).result, (await pool.query_stake_contract_address()).result];
  const alive = [await keepAlive('sample pool', made.out, code.pool.hash), await keepAlive('sample staking', staking, code.staking.hash), await keepAlive('sample shares', shares, code.shares.hash)];
  const token = stellar('contract', 'extend', '--id', sample, '--ledgers-to-extend', String(KEEP_LEDGERS), '--durability', 'persistent', ...common);
  await confirm('keep the SAMPLE token alive', hashesIn(token.log)[0]);

  const [desired_a, desired_b] = [token_a, token_b].map((t) => (t === native ? 9_000_0000000n : 900_0000000n));
  const filled = await (await pool.provide_liquidity({
    sender: filler.publicKey(), desired_a, min_a: undefined, desired_b, min_b: undefined, custom_slippage_bps: undefined, deadline: undefined, auto_stake: false,
  })).signAndSend();
  await confirm('put 9,000 XLM and 900 SAMPLE into the pool', filled.sendTransactionResponse.hash);
  const wasm = (name) => ({ copiedFrom: PHOENIX[name] ?? 'the code for new pools in Phoenix’s factory', wasmHash: code[name].hash });
  return { id: made.out, shares, staking, token: sample, asset: `SAMPLE:${issuer.publicKey()}`, aliveUntilLedger: Math.min(...alive), createTx, code: { pool: wasm('pool'), staking: wasm('staking'), shares: wasm('shares') } };
}

/**
 * The rescue contract: the same file that the tests run. Then one real rescue
 * between two throwaway accounts. A second copy is stopped by its guard, to
 * show that a stopped contract refuses, and that our real one is not touched.
 */
async function rescueContract() {
  const guard = await accountOf(GUARD);
  const made = await deploy('rescue', RESCUE, '--guard', guard);
  const [from, to] = [Keypair.random(), Keypair.random()];
  await Promise.all([from, to].map((k) => server.fundAddress(k.publicKey())));
  const token = Asset.native().contractId(Networks.TESTNET), amount = 100_0000000n;
  const balance = async (k) => BigInt((await server.getAccountEntry(k.publicKey())).balance.toString());
  const plan = async (id, more = {}) => (await clientFor(id, to)).rescue({
    owner: from.publicKey(), to: to.publicKey(), moves: [{ token, amount }], deadline: BigInt(Math.floor(Date.now() / 1000) + 300), ...more,
  });
  /** The number of our own error that the trial gives. */
  const refusal = async (id, more) => {
    try { return /Error\(Contract, #(\d+)\)/.exec((await plan(id, more)).simulation?.error ?? '')?.[1] ?? 'it passed'; } catch (e) { return /Error\(Contract, #(\d+)\)/.exec(e.message)?.[1] ?? e.message; }
  };
  must(await refusal(made.id, { to: from.publicKey() }) === '4', 'the same wallet twice was not refused with error 4');
  must(await refusal(made.id, { deadline: BigInt(Math.floor(Date.now() / 1000) + 3600) }) === '3', 'a deadline in an hour was not refused with error 3');

  const before = { from: await balance(from), to: await balance(to) };
  const tx = await plan(made.id);
  await tx.signAuthEntries({ address: from.publicKey(), signAuthEntry: contract.basicNodeSigner(from, Networks.TESTNET).signAuthEntry });
  const sent = await tx.signAndSend();
  const { hash, feeStroops } = await confirm('one real rescue of 100 XLM', sent.sendTransactionResponse.hash);
  must(before.from - await balance(from) === amount, 'the old account did not send exactly 100 XLM');
  must(await balance(to) - before.to === amount - BigInt(feeStroops), 'the new account did not get 100 XLM minus the cost');

  const copy = stellar('contract', 'deploy', '--wasm-hash', made.wasmHash, ...common, '--', '--guard', guard);
  const [copyTx] = hashesIn(copy.log);
  await confirm('create a second copy of the rescue contract', copyTx);
  const stop = stellar('contract', 'invoke', '--id', copy.out, '--source', GUARD, ...CLI_NETWORK, '--send', 'yes', '--', 'stop');
  const [stopTx] = hashesIn(stop.log);
  await confirm('the guard stops the second copy', stopTx);
  must(await refusal(copy.out) === '1', 'the stopped copy did not refuse with error 1');
  must((await (await clientFor(made.id)).stopped()).result === false, 'the real contract is stopped too');
  console.log('   ok   the stopped copy refuses a rescue, and the real one still works');
  return {
    contract: { ...made, guard },
    story: {
      firstRescue: { tx: hash, from: from.publicKey(), to: to.publicKey(), movedStroops: String(amount), signedWith: 'ordinary keys, not a passkey' },
      stoppedCopy: { id: copy.out, createTx: copyTx, stopTx },
    },
  };
}

const save = (deployment) => {
  mkdirSync('deployments', { recursive: true });
  writeFileSync(FILE, `${JSON.stringify(deployment, null, 2)}\n`);
};

console.log('1  Building');
if (!['pool', 'rescue'].includes(process.argv[2])) stellar('contract', 'build');

console.log('2  Testnet account');
const deployer = await accountOf(ACCOUNT);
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

if (process.argv[2] === 'rescue') {
  console.log('3  The rescue contract');
  const known = JSON.parse(readFileSync(FILE, 'utf8')), { contract: made, story } = await rescueContract();
  save({ ...known, contracts: { ...known.contracts, rescue: made }, rescue: { ...story, deployedAt: new Date().toISOString(), transactions } });
  console.log(`4  All ${transactions.length} transactions succeeded. Added to ${FILE}`);
  process.exit();
}

if (process.argv[2] === 'pool') {
  console.log('3  The sample pool');
  const known = JSON.parse(readFileSync(FILE, 'utf8')), pool = await samplePool();
  save({ ...known, samplePool: { ...pool, deployedAt: new Date().toISOString(), transactions } });
  console.log(`4  All ${transactions.length} transactions succeeded. Added to ${FILE}`);
  process.exit();
}

console.log('3  The exit contract');
const exit = await deploy('exit', `${release}/outlive_exit.wasm`);

console.log('4  One real exit');
const trial = await tryExit(exit.id);

console.log('5  The sample app');
const first = transactions.splice(0);
const sample = await sampleApp(exit.id, SAMPLE);
const second = transactions.splice(0);

console.log('6  The sample pool');
const pool = await samplePool();
const third = transactions.splice(0);

console.log('7  The rescue contract');
const { contract: rescue, story } = await rescueContract();

save({
  network: 'testnet',
  networkPassphrase: Networks.TESTNET,
  rpcUrl: RPC,
  deployedAt: new Date().toISOString(),
  deployer,
  contracts: { exit, rescue },
  firstExit: trial,
  transactions: first,
  sampleApp: { ...sample, deployedAt: new Date().toISOString(), transactions: second },
  samplePool: { ...pool, deployedAt: new Date().toISOString(), transactions: third },
  rescue: { ...story, deployedAt: new Date().toISOString(), transactions },
});
console.log(`8  All ${first.length + second.length + third.length + transactions.length} transactions succeeded. Saved ${FILE}`);
