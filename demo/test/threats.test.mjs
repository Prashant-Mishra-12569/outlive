// Every threat in docs/threats.md must name a test that really exists.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const root = fileURLToPath(new URL('../../', import.meta.url));
const SCRIPTS = {
  'demo/rescue.mjs': 'the script through the screens',
  'demo/one-by-one.mjs': 'the script, one token at a time',
  'tests/real-money/run.mjs': 'the script for real money, on a private network',
};

test('every threat names a test, and every named test exists', () => {
  const rows = read('docs/threats.md').split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| What could go wrong'));
  assert.ok(rows.length > 40, 'The table was not read');
  for (const row of rows) {
    const named = [...row.split(' | ').at(-1).matchAll(/\[([^\]]+)\]\(\.\.\/([^)]+)\)/g)];
    assert.ok(named.length > 0, `No test for: ${row}`);
    for (const [, name, file] of named) {
      const code = readFileSync(`${root}${file}`, 'utf8');
      // The only proofs that are not one test: the scripts that go through every screen.
      if (SCRIPTS[file] === name) continue;
      const exists = file.endsWith('.rs') ? new RegExp(`#\\[test\\]\\s+(#\\[[^\\n]+\\s+)*fn ${name}\\(`).test(code)
        : file === 'demo/pages.mjs' ? code.includes(`  '${name}': async () => {`) : code.includes(`test('${name}'`);
      assert.ok(exists, `${file} has no test called "${name}"`);
    }
  }
});

test('our page runs only its own code and talks only to the connections we name', () => {
  const [, rules] = read('apps/web/index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  const allowed = Object.fromEntries(rules.split(';').map((r) => r.trim().split(' ')).map(([name, ...from]) => [name, from]));
  assert.deepEqual([allowed['default-src'], allowed['script-src'], allowed['worker-src']], [["'none'"], ["'self'"], ["'self'"]]);
  assert.deepEqual([allowed['base-uri'], allowed['form-action']], [["'none'"], ["'none'"]]);
  const mainnet = read('packages/ui/src/network.ts').match(/rpc: \[('https[^\]]+)\]/)[1].match(/https[^']+/g);
  assert.deepEqual(allowed['connect-src'].toSorted(), [
    "'self'", JSON.parse(read('deployments/testnet.json')).rpcUrl, 'https://friendbot.stellar.org', ...mainnet,
  ].toSorted());
  const headers = Object.fromEntries(JSON.parse(read('apps/web/public/vercel.json')).headers[0].headers.map((h) => [h.key, h.value]));
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Content-Security-Policy'], "frame-ancestors 'none'");
});

test('the finished contract file has five functions, and none of the tools to do more', () => {
  const file = new WebAssembly.Module(readFileSync(`${root}deployments/outlive_rescue.wasm`));
  const functions = WebAssembly.Module.exports(file).filter((e) => e.kind === 'function').map((e) => e.name);
  assert.deepEqual(functions.toSorted(), ['__constructor', 'guard', 'rescue', 'stop', 'stopped']);
  // A contract can only act through Stellar's own tools. These groups hold every tool that saves something,
  // makes or changes a contract, approves something or calls another contract. The short names are Stellar's:
  // https://github.com/stellar/rs-soroban-env/blob/v30.0.1/soroban-env-common/env.json
  const acts = WebAssembly.Module.imports(file).map((i) => `${i.module}.${i.name}`).filter((tool) => /^[lad]\./.test(tool));
  assert.deepEqual(acts.toSorted(), [
    'a.0', // ask for an approval. Not a.3, which approves in its own name.
    'd._', // call a contract, and undo everything when that fails. Not d.0, which goes on after a failed call.
    'l.0', 'l.1', 'l._', // look up and save its own few settings
  ].toSorted());
});
