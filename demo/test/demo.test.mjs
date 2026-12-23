// The parts of the demo and of npm run verify that work without internet.
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { serveFolder } from '../browser.mjs';
import { claimsInDeployment, claimsInText, claimsInWallet, judge, perTransaction } from '../saved.mjs';
import { again, tooOld } from '../start.mjs';
import { NO_INTERNET, NO_STELLAR, NO_TEST_MONEY, checkConnection, fund, patient } from '../stellar.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const quick = { tries: 2, pause: 0 };
const healthy = () => Response.json({ result: { status: 'healthy' } });
const broken = () => { throw new TypeError('fetch failed'); };

test('an old Node gets a clear message, a new one does not', () => {
  for (const old of ['18.20.0', 'v20.19.0', '22.11.9']) assert.match(tooOld(old, '>=22.12'), /needs Node 22\.12 or newer/);
  for (const good of ['22.12.0', '22.20.1', 'v24.0.0', '26.14.0']) assert.equal(tooOld(good, '>=22.12'), undefined);
});

test('trying again stops at the first answer, at the limit, or when it makes no sense', async () => {
  let times = 0;
  assert.equal(await again(async (i) => { times = i; if (i < 3) throw new Error('no'); return 'yes'; }, { tries: 3, pause: 0 }), 'yes');
  assert.equal(times, 3);
  await assert.rejects(again(async (i) => { times = i; throw new Error('no'); }, quick), /no/);
  assert.equal(times, 2);
  await assert.rejects(again(async (i) => { times = i; throw new Error('not found'); }, { ...quick, giveUp: (e) => /not found/.test(e.message) }), /not found/);
  assert.equal(times, 1);
});

test('no internet, a silent Stellar and a healthy one are three different answers', async () => {
  await checkConnection({ get: async () => healthy(), ...quick });
  await assert.rejects(checkConnection({ get: async () => broken(), ...quick }), { message: NO_INTERNET });
  const onlyStellarIsDown = async (url) => (url.includes('soroban') ? new Response('', { status: 503 }) : new Response('ok'));
  await assert.rejects(checkConnection({ get: onlyStellarIsDown, ...quick }), { message: NO_STELLAR });
});

test('Friendbot is asked again, and a silent Friendbot has its own message', async () => {
  const notes = [];
  let asked = 0;
  await fund('GTEST', { ...quick, get: async () => (asked++ ? new Response('{}') : broken()), note: (...a) => notes.push(a.slice(0, 2)) });
  assert.deepEqual([asked, notes], [2, [[2, 2]]]);
  await fund('GTEST', { ...quick, get: async () => new Response('account already funded', { status: 400 }) });
  await assert.rejects(fund('GTEST', { ...quick, get: async () => new Response('', { status: 502 }) }), { message: NO_TEST_MONEY });
});

test('a patient connection asks again when it breaks, but not after "not found"', async () => {
  let asked = 0;
  const server = patient({ url: 'x', read() { asked += 1; if (asked === 1) broken(); return `${this.url}${asked}`; }, missing() { asked += 1; throw new Error('Account not found'); } });
  assert.equal(await server.read(), 'x2');
  asked = 0;
  await assert.rejects(server.missing(), /not found/);
  assert.equal(asked, 1);
});

test('a port that another program uses is left alone, on both addresses of localhost', async (t) => {
  for (const host of ['127.0.0.1', '::1']) {
    const other = createServer();
    try { await new Promise((ok, no) => { other.once('error', no); other.listen(0, host, ok); }); } catch { t.diagnostic(`no ${host} here`); continue; }
    const site = await serveFolder(root, other.address().port);
    try {
      assert.equal(site.moved, true);
      assert.notEqual(site.port, other.address().port);
      assert.equal((await fetch(`${site.url}/package.json`)).status, 200);
    } finally { await site.stop(); other.close(); }
  }
});

const A = 'a'.repeat(64), B = 'b'.repeat(64);
const link = (hash) => `[x](https://stellar.expert/explorer/testnet/tx/${hash})`;

test('claims are read from headings, table rows and costs', () => {
  const claims = claimsInText(`# One\nSee ${link(A)}.\n## Two attacks, refused\n| Thief | 1,000.0000001 XLM | ${link(B)} |\n`, 'X.md');
  assert.deepEqual(claims, [
    { hash: A, from: 'X.md', refused: false, what: 'One' },
    { hash: B, from: 'X.md', refused: true, what: 'Thief (Two attacks, refused)', cost: 10_000_000_001n },
  ]);
  assert.equal(perTransaction([...claims, ...claims]).length, 2);
});

test('a claim passes only with an answer that says the same', () => {
  const worked = { found: true, worked: true, trapped: false, ledger: 5, cost: 7n }, refused = { ...worked, worked: false, trapped: true };
  const says = (claim, ...answers) => judge({ claims: [{ hash: A, from: 'X.md', refused: false, ...claim }] }, answers).state;
  assert.equal(says({ ledger: 5, cost: 7n }, worked, null), 'ok');
  assert.equal(says({ refused: true }, refused), 'ok');
  assert.equal(says({}, undefined, null), 'could not check');
  for (const [claim, ...answers] of [
    [{}, refused], [{ refused: true }, worked], [{ refused: true }, { ...refused, trapped: false }], [{ ledger: 6 }, worked],
    [{ cost: 8n }, worked], [{}, { found: false }], [{}, worked, refused],
  ]) assert.equal(says(claim, ...answers), 'wrong');
});

test('our own files: every transaction of testnet.json is in EVIDENCE.md, and three attacks are marked as refused', () => {
  const read = (file) => readFileSync(`${root}${file}`, 'utf8');
  const evidence = claimsInText(read('EVIDENCE.md'), 'EVIDENCE.md');
  const { claims, contracts } = claimsInDeployment(JSON.parse(read('deployments/testnet.json')), 'testnet.json');
  claims.push(...claimsInWallet(JSON.parse(read('deployments/sample-wallet.json')), 'sample-wallet.json'));
  const written = new Set(evidence.map((c) => c.hash));
  assert.deepEqual(claims.filter((c) => !written.has(c.hash)), []);
  assert.ok(evidence.filter((c) => c.refused).length >= 3);
  assert.equal(contracts.length, 5);
  for (const c of contracts) assert.ok(read('EVIDENCE.md').includes(c.id) && read('EVIDENCE.md').includes(c.wasmHash.slice(0, 16)));
});
