// A wallet that nobody used for months falls asleep on Stellar. Is it still found and rescued?
// Run: npm run test:asleep (needs Docker)
//
// Months are too long for a test. So this starts a private Stellar network on this computer, with
// the real Stellar software, where everything that nobody uses falls asleep after about a minute.
// The wallet codes, the passkey checker and our rescue contract are the real ones.
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Address, Asset, Contract, Keypair, Operation, TransactionBuilder, hash, nativeToScVal, rpc, xdr } from '@stellar/stellar-sdk';
import { balanceOf, findWallet, holdings, planRescue, prepareSend, readWallet, send, signRescue, stellarTime, tryRescue } from '@outlive/core';
import { must } from '../../demo/start.mjs';
import { instanceKey } from '../../packages/core/dist/find.js';

const IMAGE = 'stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c';
const NAME = 'outlive-asleep', PORT = 8017, SLEEPS_AFTER = 60;
const networkPassphrase = 'Standalone Network ; February 2017';
const here = fileURLToPath(new URL('.', import.meta.url));
const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)} s  ${text}`);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const settingsFile = '/opt/stellar-default/local/core/etc/config-settings/p30/testnet.json';

const server = new rpc.Server(`http://localhost:${PORT}/rpc`, { allowHttp: true });
const xlm = Asset.native().contractId(networkPassphrase);

async function submit(who, operation) {
  const tx = new TransactionBuilder(await server.getAccount(who.publicKey()), { fee: '1000000', networkPassphrase })
    .addOperation(operation).setTimeout(60).build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(who);
  return send(server, ready);
}
async function fund(who) {
  for (let i = 0; i < 30; i++) {
    if ((await fetch(`http://localhost:${PORT}/friendbot?addr=${who.publicKey()}`)).ok) return;
    await pause(1000);
  }
  throw new Error('No test money');
}

/** A passkey that answers like a browser does. */
function passkey() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = new Uint8Array(randomBytes(32));
  const sha = (b) => createHash('sha256').update(b).digest();
  return {
    id, keyData: Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url'), id]),
    ask: async (challenge) => {
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: Buffer.from(challenge).toString('base64url'), origin: 'https://wallet-that-died.com', crossOrigin: false }));
      const authenticatorData = Buffer.concat([sha('wallet-that-died.com'), Buffer.from([0x1d, 0, 0, 0, 0])]);
      return { id, authenticatorData, clientDataJSON, signature: sign('sha256', Buffer.concat([authenticatorData, sha(clientDataJSON)]), privateKey) };
    },
  };
}

const folder = mkdtempSync(join(tmpdir(), 'outlive-asleep-'));
try {
  const settings = JSON.parse(docker('run', '--rm', '--entrypoint', 'cat', IMAGE, settingsFile));
  const sleep = settings.updated_entry.find((e) => e.state_archival).state_archival;
  Object.assign(sleep, { min_persistent_ttl: SLEEPS_AFTER, starting_eviction_scan_level: 1 });
  writeFileSync(join(folder, 'short.json'), JSON.stringify(settings));
  docker('run', '-d', '--name', NAME, '-p', `127.0.0.1:${PORT}:8000`,
    '-v', `${join(folder, 'short.json')}:${settingsFile.replace('testnet', 'short')}:ro`,
    IMAGE, '--local', '--enable', 'rpc', '--limits', 'short');
  step('starting a private Stellar network');
  const [payer, deployer, newKey] = [Keypair.random(), Keypair.fromRawEd25519Seed(hash(Buffer.from('openzeppelin-smart-account-kit'))), Keypair.random()];
  for (;;) {
    must(Date.now() - started < 300_000, 'The private network did not start');
    try { if ((await server.getHealth()).status === 'healthy' && (await fetch(`http://localhost:${PORT}/friendbot?addr=${payer.publicKey()}`)).ok) break; } catch { /* not yet */ }
    await pause(2000);
  }
  await Promise.all([deployer, newKey].map(fund));
  step(`it runs, and what nobody uses falls asleep after ${SLEEPS_AFTER} ledgers`);

  // 1. One wallet for each code that we accept, made like the kit makes them.
  const codes = readdirSync(`${here}../rescue/wallet-codes`).filter((f) => f.endsWith('.wasm'));
  const upload = async (wasm) => { await submit(payer, Operation.uploadContractWasm({ wasm })); return hash(wasm); };
  const create = async (who, wasmHash, salt, constructorArgs) => {
    const { value } = await submit(who, Operation.createCustomContract({ address: Address.fromString(who.publicKey()), wasmHash, salt, constructorArgs }));
    return Address.fromScVal(value).toString();
  };
  await submit(payer, Operation.createStellarAssetContract({ asset: Asset.native() }));
  const file = (name) => readFileSync(`${here}../rescue/wallet-codes/${name}`);
  const verifier = await create(payer, await upload(file(codes.find((c) => c.startsWith('verifier')))), randomBytes(32), []);
  const wallets = [];
  for (const code of codes.filter((c) => !c.startsWith('verifier'))) {
    const key = passkey();
    const signer = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('External'), Address.fromString(verifier).toScVal(), xdr.ScVal.scvBytes(key.keyData)]);
    const address = await create(deployer, await upload(file(code)), hash(key.id), [xdr.ScVal.scvVec([signer]), xdr.ScVal.scvMap([])]);
    await submit(payer, new Contract(xlm).call('transfer', Address.fromString(payer.publicKey()).toScVal(), Address.fromString(address).toScVal(), nativeToScVal(100_0000000n, { type: 'i128' })));
    wallets.push({ code: code.slice(0, 8), address, key });
    step(`wallet ${code.slice(0, 8)}… made, with 100 XLM: ${address}`);
  }

  // 2. Nobody does anything, until Stellar has put every wallet to sleep and moved it to its archive.
  // For an entry in the archive, Stellar says "alive until ledger 0".
  const asleep = async ({ address }) => (await server.getLedgerEntries(instanceKey(address))).entries[0]?.liveUntilLedgerSeq === 0;
  const waiting = Date.now();
  while (!(await Promise.all(wallets.map(asleep))).every(Boolean)) {
    must(Date.now() - waiting < 400_000, 'Not every wallet went to the archive, so this shows nothing');
    await pause(3000);
  }
  step(`ledger ${(await server.getLatestLedger()).sequence}: all ${wallets.length} wallets sleep in the archive`);

  // 3. The rescue, with the same code as our extension and our website.
  const rescueContract = await create(payer, await upload(readFileSync(`${here}../../deployments/outlive_rescue.wasm`)), randomBytes(32), [Address.fromString(payer.publicKey()).toScVal()]);
  const to = newKey.publicKey();
  for (const { code, address, key } of wallets) {
    const found = await findWallet(server, key.id, networkPassphrase);
    must(found.address === address, `We found ${found.address}`);
    const old = await readWallet(server, networkPassphrase, address, key.id);
    const held = await holdings(server, networkPassphrase, address, [{ code: 'XLM', contract: xlm, decimals: 7 }]);
    must(held[0]?.amount === 100_0000000n, 'We do not see the 100 XLM');
    const plan = planRescue({ networkPassphrase, rescueContract, from: address, to, moves: held.map((t) => ({ token: t.contract, amount: t.amount })) }, await stellarTime(server));
    const { waking } = await tryRescue(server, plan, old);
    must(waking > 0n, 'We did not notice that the wallet sleeps');
    const approval = await signRescue(server, plan, old, key.ask);
    const before = await balanceOf(server, networkPassphrase, xlm, to);
    const ready = await prepareSend(server, approval, { networkPassphrase, rescueContract, to });
    ready.transaction.sign(newKey);
    const done = await send(server, ready.transaction);
    const after = await balanceOf(server, networkPassphrase, xlm, to);
    must(after - before === 100_0000000n - done.cost, 'The new wallet did not get everything');
    must(!(await balanceOf(server, networkPassphrase, xlm, address)), 'The old wallet still holds something');
    must(done.cost <= ready.maxCost, 'It cost more than we said');
    const x = (n) => Number(n) / 1e7;
    step(`wallet ${code}… woke up and moved its 100 XLM, for ${x(done.cost)} XLM. We said before: waking costs ${x(waking)}, then with everything ${x(ready.waking)}, in all at most ${x(ready.maxCost)}`);
  }
  step('A WALLET THAT SLEEPS IS FOUND AND RESCUED: PASS');
} finally {
  try { docker('rm', '-f', NAME); } catch { /* it never started */ }
  rmSync(folder, { recursive: true, force: true });
}
