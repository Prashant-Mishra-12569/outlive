// Checks our saved transactions and contracts on Stellar again, also the few with real money. It needs
// only Node, sends nothing and asks public sources: Horizon and a Stellar RPC.
//
//   npm run verify
//
// It ends with 0 when everything is as we say, with 1 when something is
// different, and with 2 when a source did not answer and nothing was wrong.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Plain, ROOT, again, checkComputer } from './start.mjs';
import { claimsInDeployment, claimsInText, claimsInWallet, judge, perTransaction } from './saved.mjs';

const SAVED = 'deployments/testnet.json', WALLET = 'deployments/sample-wallet.json';
const LEDGERS_PER_DAY = 17_280;
const count = { ok: 0, wrong: 0, 'could not check': 0 };

async function verify() {
  checkComputer();
  const { Contract, rpc, xdr } = await import('@stellar/stellar-sdk');
  const { HORIZON, MAINNET, RPC } = await import('./stellar.mjs');
  const server = new rpc.Server(RPC), real = new rpc.Server(MAINNET.RPC);
  const read = (file) => readFileSync(`${ROOT}${file}`, 'utf8');

  const saved = claimsInDeployment(JSON.parse(read(SAVED)), SAVED);
  const transactions = perTransaction([...saved.claims, ...claimsInWallet(JSON.parse(read(WALLET)), WALLET), ...['EVIDENCE.md', 'README.md'].flatMap((f) => claimsInText(read(f), f))]);

  /** Undefined means: no answer. */
  const tryTo = (work) => again(work, { tries: 4, pause: 1000 }).catch(() => undefined);
  const inTime = (promise) => Promise.race([promise, new Promise((_, no) => { setTimeout(() => no(new Error('too slow')), 15_000).unref(); })]);

  /** The contracts said no, and not a limit on cost or size. */
  const isTrapped = (result) => {
    const { result: r } = result;
    return r.type === 'txFailed' && r.results[0]?.tr?.invokeHostFunctionResult?.type === 'invokeHostFunctionTrapped';
  };
  const askHorizon = ({ hash, mainnet }) => tryTo(async () => {
    const res = await fetch(`${mainnet ? MAINNET.HORIZON : HORIZON}/transactions/${hash}`, { signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) return { found: false };
    if (!res.ok) throw new Error(`answered ${res.status}`);
    const tx = await res.json();
    return {
      found: true, worked: tx.successful, ledger: tx.ledger, cost: BigInt(tx.fee_charged),
      trapped: isTrapped(xdr.TransactionResult.fromXdr(tx.result_xdr, 'base64')),
    };
  });
  // This source forgets a transaction after some days, so "not found" is no answer here.
  const askRpc = ({ hash, mainnet }) => tryTo(async () => {
    const tx = await inTime((mainnet ? real : server).getTransaction(hash));
    if (tx.status === 'NOT_FOUND') return null;
    return { found: true, worked: tx.status === 'SUCCESS', ledger: tx.ledger, cost: BigInt(tx.resultXdr.feeCharged.toString()), trapped: isTrapped(tx.resultXdr) };
  });

  const tell = (state, text, more = []) => {
    count[state] += 1;
    console.log(`  ${{ ok: 'ok', wrong: 'WRONG', 'could not check': 'could not check' }[state].padEnd(7)} ${text}`);
    for (const m of more) console.log(`          ${m}`);
  };

  console.log(`\n  Transactions on Stellar, from ${SAVED}, EVIDENCE.md and README.md\n`);
  const waiting = [...transactions], answered = new Map();
  const silent = { Horizon: 0, 'Stellar RPC': 0 };
  // A few at a time, because public sources refuse to answer too many questions at once.
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let t = waiting.shift(); t; t = waiting.shift()) {
      const [horizon, stellar] = await Promise.all([askHorizon(t), askRpc(t)]);
      if (horizon === undefined) silent.Horizon += 1;
      if (stellar === undefined) silent['Stellar RPC'] += 1;
      answered.set(t.hash, [horizon, stellar]);
    }
  }));
  for (const t of transactions) {
    const answers = answered.get(t.hash), { state, why = [] } = judge(t, answers);
    const result = state !== 'ok' ? '' : t.claims[0].refused ? 'refused, as we say' : 'worked';
    const sources = answers.filter(Boolean).length;
    tell(state, `${t.hash.slice(0, 8)}  ${t.mainnet ? '[real money] ' : ''}${t.what}${result && `: ${result}`}${state === 'ok' && sources === 2 ? ' (two sources)' : ''}`, why);
  }

  console.log('\n  Contracts on Stellar testnet\n');
  const latest = (await tryTo(() => inTime(server.getLatestLedger())))?.sequence;
  for (const c of saved.contracts) {
    const entries = async (...keys) => (await inTime(server.getLedgerEntries(...keys))).entries;
    const found = latest && await tryTo(async () => {
      const [address] = await entries(new Contract(c.id).getFootprint());
      if (!address) return { why: 'there is no contract at this address' };
      const { executable } = address.val.contractData.val.instance;
      const hash = executable.type === 'contractExecutableWasm' ? executable.wasmHash.toBytes() : undefined;
      if (!hash) return { why: 'it has no code of its own' };
      const [code] = await entries(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash) })));
      if (!code) return { why: 'its code is not on Stellar' };
      const bytes = Buffer.from(code.val.contractCode.code);
      return {
        named: Buffer.from(hash).toString('hex'), real: createHash('sha256').update(bytes).digest('hex'), size: bytes.length,
        until: Math.min(address.liveUntilLedgerSeq, code.liveUntilLedgerSeq),
      };
    });
    const title = `${c.name}  ${c.id}`;
    if (!found) { tell('could not check', title); continue; }
    const { why, named, real, size, until } = found;
    const wrong = why ? [why] : [
      named !== real && `the code on Stellar has the fingerprint ${real}, but the contract names ${named}`,
      c.wasmHash !== real && `its code has the fingerprint ${real}, but ${SAVED} says ${c.wasmHash}`,
      c.wasmBytes !== undefined && c.wasmBytes !== size && `its code has ${size} bytes, but ${SAVED} says ${c.wasmBytes}`,
      until < c.aliveUntil && `it is paid for until ledger ${until}, but ${SAVED} says ${c.aliveUntil}`,
      until <= latest && `it ran out at ledger ${until}, and now is ledger ${latest}`,
    ].filter(Boolean);
    if (wrong.length) { tell('wrong', title, wrong); continue; }
    const days = Math.floor((until - latest) / LEDGERS_PER_DAY);
    tell('ok', title, [`code ${real.slice(0, 16)}…, the same as we saved. Paid for until ledger ${until}, about ${days} days from now`]);
  }

  console.log(`\n  ${count.ok} as we say, ${count.wrong} different, ${count['could not check']} could not be checked`);
  for (const [name, times] of Object.entries(silent)) if (times) console.log(`  ${name} did not answer for ${times} of ${transactions.length} transactions.`);
  if (count['could not check']) console.log('  A source that does not answer is no proof. Check your internet, or wait a few minutes and run this again.');
  console.log();
  return count.wrong ? 1 : count['could not check'] ? 2 : 0;
}

process.exitCode = await verify().catch((e) => {
  console.error(`\n  It stopped before the end.\n  ${e instanceof Plain ? e.message : `Something went wrong that we did not expect: ${e.message}`}\n`);
  return 1;
});
