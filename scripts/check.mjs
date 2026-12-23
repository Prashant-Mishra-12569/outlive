// If your wallet website shuts down, can your users leave? One command for wallet teams.
// Run: npm run check -- --wallet C...      Needs: internet. It only reads: nothing is signed or sent.
//      --network testnet or mainnet        without it, we look on both
//      --json                              for automatic tests: npm run -s check -- --wallet C... --json
// Ends with 0 when users can leave, 1 when they cannot, 2 when we could not check or the address is wrong.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const root = new URL('..', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const CODES = { yes: 0, no: 1, unknown: 2, wrong: 2 };
const LABELS = { pass: 'pass', fix: 'fix', fail: 'fail', unknown: 'not checked' };

let options;
try {
  ({ values: options } = parseArgs({ options: { wallet: { type: 'string' }, network: { type: 'string' }, json: { type: 'boolean' } } }));
} catch (e) { options = { problem: e.message.split('. ')[0] }; }
const problem = options.problem
  ?? (!options.wallet ? 'Which wallet? Give the address of one of your wallets. It starts with C.'
    : options.network !== undefined && !['testnet', 'mainnet'].includes(options.network) ? 'The network is testnet or mainnet.' : undefined);

if (problem) finish({ is: 'wrong', says: problem, why: 'For example, our sample wallet:', example: `npm run check -- --wallet ${read('deployments/sample-wallet.json').address}`, lines: [] });
else finish(await check());

async function check() {
  // Our own code is built first, so that this works right after "npm ci". Its messages must not mix with the answer.
  try { execSync('npm run -s build -w @outlive/core', { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) {
    return { is: 'unknown', says: 'We could not build our own code, so we did not check. Did you run "npm ci"?', detail: `${e.stdout}${e.stderr}`.trim(), lines: [] };
  }
  const { checkWallet, readThrough } = await import('@outlive/core');
  const { rpcUrl, networkPassphrase, contracts } = read('deployments/testnet.json');
  const networks = [
    { name: 'testnet', passphrase: networkPassphrase, server: readThrough([rpcUrl]), rescueContract: contracts.rescue.id },
    { name: 'mainnet', passphrase: 'Public Global Stellar Network ; September 2015', server: readThrough(['https://mainnet.sorobanrpc.com', 'https://rpc.lightsail.network', 'https://soroban-rpc.mainnet.stellar.gateway.fm']) },
  ];
  return checkWallet(options.wallet.trim(), networks.filter((n) => !options.network || n.name === options.network));
}

function finish(result) {
  process.exitCode = CODES[result.is];
  if (options.json || process.argv.includes('--json')) { console.log(JSON.stringify(result, null, 2)); return; }
  /** Long texts in short lines. */
  const under = (text, space) => text.split('\n').flatMap((l) => l.match(/.{1,72}(?:\s|$)|\S+/g) ?? ['']).map((l) => space + l.trimEnd()).join('\n');
  if (result.lines.length) {
    console.log(`\n  Read from Stellar ${result.network} just now\n`);
    for (const { is, says, why, detail } of result.lines) {
      console.log(`  ${LABELS[is].padEnd(12)} ${says}`);
      if (is !== 'pass') console.log(under(detail ? `${why}\n${detail}` : why, ' '.repeat(15)));
    }
    console.log(`\n  ${result.says}`);
    console.log('  We only read. Nothing was signed or sent, so the passkey itself was not tested.');
  } else {
    console.log(`\n  ${result.says}`);
    for (const more of [result.why, result.detail && `Details: ${result.detail}`]) if (more) console.log(under(more, '  '));
    if (result.example) console.log(`    ${result.example}`);
  }
  if (result.note) console.log(`  ${result.note}`);
  console.log('');
}
