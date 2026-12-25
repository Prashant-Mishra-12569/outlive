// What we claim about our saved transactions, read from our own files. No network here.

const TX = /https:\/\/stellar\.expert\/explorer\/(testnet|public)\/tx\/([0-9a-f]{64})/g;
const COST = /\b([\d,]+)\.(\d{7}) XLM\b/g;
const stroops = (whole, part) => BigInt(whole.replaceAll(',', '') + part);

/**
 * Every transaction link in a text file. A link under a heading that says
 * "refused" must have been refused, all others must have worked. When a table
 * row names one network cost, that must be true as well.
 */
export function claimsInText(text, file) {
  const claims = [];
  let heading = '';
  for (const line of text.split('\n')) {
    if (/^#+ /.test(line)) heading = line.replace(/^#+ /, '').trim();
    const links = [...line.matchAll(TX)], costs = [...line.matchAll(COST)], isRow = line.startsWith('|');
    const cost = isRow && links.length === 1 && costs.length === 1 ? stroops(costs[0][1], costs[0][2]) : undefined;
    const what = isRow ? `${line.split('|')[1].trim()} (${heading})` : heading;
    const refused = /\brefused\b/i.test(heading);
    for (const [, network, hash] of links) claims.push({ hash, from: file, refused, what, ...(network === 'public' && { mainnet: true }), ...(cost !== undefined && { cost }) });
  }
  return claims;
}

/** Every transaction and contract in deployments/testnet.json. All of them must have worked. */
export function claimsInDeployment(saved, file) {
  const { contracts, transactions, sampleApp: sample, samplePool: pool, firstExit, rescue } = saved;
  const listed = [...transactions, ...sample.transactions, ...pool.transactions, ...rescue.transactions]
    .map((t) => ({ hash: t.hash, what: t.what, from: file, refused: false, ledger: t.ledger, cost: BigInt(t.feeStroops) }));
  const named = [...Object.values(contracts), sample].flatMap((c) => [c.uploadTx, c.createTx])
    .concat(rescue.firstRescue.tx, rescue.stoppedCopy.createTx, rescue.stoppedCopy.stopTx, firstExit.tx, sample.depositTx, sample.exitTx, pool.createTx)
    .filter(Boolean).map((hash) => ({ hash, from: file, refused: false }));
  return {
    claims: [...listed, ...named],
    contracts: Object.entries({
      ...contracts, 'sample app': sample,
      ...Object.fromEntries(['pool', 'staking', 'shares'].map((part) => [`sample pool: ${part}`, {
        id: part === 'pool' ? pool.id : pool[part], wasmHash: pool.code[part].wasmHash, aliveUntilLedger: pool.aliveUntilLedger,
      }])),
    }).map(([name, c]) => ({ name: `${name} contract`, id: c.id, wasmHash: c.wasmHash, wasmBytes: c.wasmBytes, aliveUntil: c.aliveUntilLedger })),
  };
}

/** How the sample wallet of the check page was made. */
export const claimsInWallet = ({ createTx, fundTx, keepTx }, file) => Object.entries({ 'make the sample wallet': createTx, 'put 100 XLM into the sample wallet': fundTx, 'keep the sample wallet alive': keepTx })
  .map(([what, hash]) => ({ hash, what, from: file, refused: false }));

/** One entry for each transaction, with everything that any file claims about it. */
export function perTransaction(claims) {
  const all = new Map();
  for (const claim of claims) all.set(claim.hash, [...(all.get(claim.hash) ?? []), claim]);
  return [...all].map(([hash, own]) => ({ hash, what: own.find((c) => c.what)?.what ?? 'transaction', ...(own.some((c) => c.mainnet) && { mainnet: true }), claims: own }));
}

/**
 * Compares the claims with what the sources say. Each answer is
 * { found, worked, trapped, ledger, cost }, or undefined when that source did not answer or no longer knows.
 * "ok" needs an answer. Without one it is "could not check", never a pass.
 */
export function judge({ claims }, answers) {
  const known = answers.filter(Boolean);
  if (!known.length) return { state: 'could not check' };
  const wrong = known.flatMap((a) => {
    if (!a.found) return ['Stellar does not know this transaction'];
    return claims.flatMap((c) => [
      a.worked === c.refused && `it ${a.worked ? 'worked' : 'was refused'}, but ${c.from} says that it ${c.refused ? 'was refused' : 'worked'}`,
      c.refused && !a.worked && !a.trapped && 'it was not refused by the contracts, but for another reason',
      c.ledger !== undefined && c.ledger !== a.ledger && `it is in ledger ${a.ledger}, but ${c.from} says ${c.ledger}`,
      c.cost !== undefined && c.cost !== a.cost && `it cost ${a.cost} stroops, but ${c.from} says ${c.cost}`,
    ].filter(Boolean));
  });
  return wrong.length ? { state: 'wrong', why: [...new Set(wrong)] } : { state: 'ok' };
}
