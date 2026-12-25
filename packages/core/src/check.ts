import { Address, StrKey, hash, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { stellarTime, tryCall, view, type Line } from './connection.js';
import { Stop } from './errors.js';
import { candidateWallets, hex } from './find.js';
import { kitCode, type KitCode } from './passkey-kit.js';
import { rescueArgs } from './rescue.js';
import { KNOWN_TOKENS, holdings, type Holding } from './tokens.js';
import { KEY_SIZE, MAX_RULE_ID, readCode, usableSigner } from './wallet.js';

/** `fix` means: users can leave, but this should be better. `unknown` means: we could not check it. */
export type CheckState = 'pass' | 'fix' | 'fail' | 'unknown';
export interface CheckLine { id: 'found' | 'code' | 'money' | 'cost' | 'backup'; is: CheckState; says: string; why: string; detail?: string }
export interface CheckNetwork {
  name: 'testnet' | 'mainnet'; passphrase: string; server: Line;
  /** Without it, the trial moves the token by itself and not through our rescue contract. */
  rescueContract?: string;
}
export interface WalletCheck {
  /** Can users leave? `wrong` means that the question itself is not right, for example a typing mistake. */
  is: 'yes' | 'no' | 'unknown' | 'wrong';
  says: string; why?: string; note?: string; detail?: string; network?: CheckNetwork['name']; lines: CheckLine[];
}

/** Nobody is here. The trial needs some address that is not the wallet, and nothing is ever sent to it. */
const NEW_WALLET = StrKey.encodeContract(hash(new TextEncoder().encode('outlive check: a new wallet')));

/** Published before the fix for GHSA-jpg9-m7w4-c7wc: another contract could be added as a signer, and that can let anyone approve. */
const OLD_CODE = '1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a';

/**
 * "If you shut down, can your users leave?" Answers from what everyone can read
 * on Stellar. Nothing is signed or sent. A connection that does not answer gives
 * `unknown`, never a yes or a no.
 */
export async function checkWallet(address: string, networks: readonly CheckNetwork[]): Promise<WalletCheck> {
  const wrong = wrongAddress(address);
  if (wrong) return { is: 'wrong', ...wrong, lines: [] };

  const looked = await Promise.allSettled(networks.map((n) => readCode(n.server, address)));
  const at = looked.findIndex((l) => l.status === 'fulfilled' && l.value.type !== 'none');
  const home = looked[at], network = networks[at];
  if (home?.status !== 'fulfilled' || !network) {
    const silent = networks.filter((_, i) => looked[i]!.status === 'rejected').map((n) => n.name);
    const failed = looked.find((l) => l.status === 'rejected');
    if (failed) return { is: 'unknown', says: `Stellar ${silent.join(' and ')} did not answer, so we could not check.`, why: 'Check your internet and try again.', ...detailOf(failed.reason), lines: [] };
    return { is: 'wrong', says: `We found nothing at this address on ${networks.map((n) => n.name).join(' or ')}.`, why: 'Copy the whole address of one of your users’ wallets, or of a test wallet that your site made.', lines: [] };
  }

  const { type, codeHash, ledger } = home.value;
  const kit = codeHash === undefined ? undefined : kitCode(codeHash);
  const lines = kit ? kitLines(kit)
    : type === 'known' ? await readLines(network, address, ledger, codeHash === OLD_CODE)
    : [
      ...unread(['found'], 'We cannot read the signers of a wallet whose code we do not know.'),
      { id: 'code' as const, is: 'fail' as const, says: 'We do not know this wallet’s code', why: 'Outlive stops at code that it does not know, because guessing could go wrong. Use a published version of Smart Account Kit or passkey-kit, or ask us to add yours.', ...(codeHash && { detail: `Code fingerprint: ${codeHash}` }) },
      ...unread(['money', 'cost', 'backup'], 'We do not know this code, so we cannot say.'),
    ];
  return {
    ...verdict(lines), network: network.name, lines,
    ...(network.name === 'mainnet' && { note: 'This answer is about the wallet. Outlive itself moves only test money today. Real money comes after our first real rescue.' }),
  };
}

/** The rescue opens these wallets. This check cannot look inside without knowing the passkey, and says so. */
const kitLines = ({ open }: KitCode): CheckLine[] => [
  ...unread(['found'], KIT),
  open ? {
    id: 'code', is: 'fix', says: 'Anybody can take over a wallet with this code',
    why: 'This old version of passkey-kit lets everybody replace the passkey. The makers of passkey-kit describe it and how to repair it in docs/legacy-wallet-upgrade.md. Upgrade your users’ wallets now, or ask them to move their money out.',
  } : { id: 'code', is: 'pass', says: 'We know this wallet’s code', why: 'It is a published version of passkey-kit, so our rescue knows how to ask for the approval.' },
  ...unread(['money', 'cost', 'backup'], KIT),
];

function wrongAddress(address: string): Pick<WalletCheck, 'says' | 'why'> | undefined {
  if (StrKey.isValidContract(address)) return undefined;
  if (/^S[A-Z2-7]{55}$/.test(address)) return { says: 'This is a secret key, not an address.', why: 'Never paste it anywhere. We did not use it and sent it nowhere.' };
  if (StrKey.isValidEd25519PublicKey(address)) return { says: 'An address that starts with G is not a passkey wallet.', why: 'It opens with secret words or a secret key in any Stellar wallet app, so no website can lock it.' };
  if (/^C[A-Z2-7]{55}$/.test(address)) return { says: 'There is a typing mistake in this address.', why: 'One or more characters are not right. Copy the whole address again.' };
  return { says: 'The address of a passkey wallet starts with C and has 56 letters and numbers.', why: 'Copy the whole address again.' };
}

function verdict(lines: readonly CheckLine[]): Pick<WalletCheck, 'is' | 'says'> {
  const count = (...states: CheckState[]) => lines.filter((l) => states.includes(l.is)).length;
  const todo = count('fail', 'fix'), fix = todo ? ` ${todo} ${todo === 1 ? 'thing' : 'things'} to fix.` : '';
  if (count('fail')) return { is: 'no', says: `Users cannot leave with Outlive yet.${fix}` };
  if (count('unknown')) return { is: 'unknown', says: 'We could not check everything, so this is not a yes.' };
  return { is: 'yes', says: `Users can leave.${fix}` };
}

const QUESTIONS: Record<CheckLine['id'], string> = {
  found: 'Can the wallet be found without your server?', code: 'Do we know this wallet’s code?',
  money: 'Can money leave without your website?', cost: 'Can someone else pay the network cost?', backup: 'Is there a second way in?',
};
const unread = (ids: readonly CheckLine['id'][], why: string, detail?: { detail?: string }): CheckLine[] =>
  ids.map((id) => ({ id, is: 'unknown', says: QUESTIONS[id], why, ...detail }));
const detailOf = (e: unknown) => ({ detail: e instanceof Stop ? e.detail ?? e.message : String(e) });
const KIT = 'This is a wallet of passkey-kit. It does not list its keys, so we cannot look inside from here. In a rescue the passkey itself shows us the way.';
const SILENT = 'Stellar did not answer, so we cannot say. Try again in a minute.';

type RawRule = Record<string, unknown>;
interface Rule { signers: unknown[][]; policies: unknown[] }
/** The rules that may approve every call and have not run out, and if we saw all rules of the wallet. */
async function readRules({ server, passphrase }: CheckNetwork, wallet: string, ledger: number): Promise<{ raw: RawRule[]; rules: Rule[]; all: boolean }> {
  const total = await view(server, passphrase, wallet, 'get_context_rules_count');
  const seen: RawRule[] = [];
  // The rescue looks at the same rule numbers.
  for (const ids of [[0], Array.from({ length: MAX_RULE_ID }, (_, i) => i + 1)]) {
    if (seen.length === total) break;
    const rules = await Promise.all(ids.map((id) => view(server, passphrase, wallet, 'get_context_rule', xdr.ScVal.scvU32(id))));
    seen.push(...rules.filter((r): r is RawRule => typeof r === 'object' && r !== null));
  }
  const alive = seen.filter(({ context_type: type, valid_until: until }) =>
    Array.isArray(type) && type[0] === 'Default' && (until === undefined || until === null || Number(until) >= ledger + 100));
  return {
    raw: seen, all: seen.length > 0 && seen.length === total,
    rules: alive.map(({ signers, policies }) => ({
      signers: Array.isArray(signers) ? signers as unknown[][] : [], policies: Array.isArray(policies) ? policies : ['unreadable'],
    })),
  };
}

const keyOf = (signer: unknown[]) => signer.map((part) => (part instanceof Uint8Array ? hex(part) : String(part))).join(' ');
const passkeyIn = ([kind, , data]: unknown[]) => (kind === 'External' && data instanceof Uint8Array && data.length > KEY_SIZE ? data.slice(KEY_SIZE) : undefined);

async function readLines(network: CheckNetwork, wallet: string, ledger: number, old: boolean): Promise<CheckLine[]> {
  const code: CheckLine = old ? {
    id: 'code', is: 'fix', says: 'We know this wallet’s code, but it is an older version',
    why: 'Users can still leave. A newer version of Smart Account Kit’s wallet code repairs a security problem: a wallet that has another contract as a signer could be opened by anyone. Use the newer code for new wallets.',
    detail: 'GitHub security advisory GHSA-jpg9-m7w4-c7wc',
  } : { id: 'code', is: 'pass', says: 'We know this wallet’s code', why: 'It is a published version of Smart Account Kit, so our rescue knows how to ask for the approval.' };
  const none = (why: string, detail?: { detail?: string }) => [...unread(['found'], why, detail), code, ...unread(['money', 'cost', 'backup'], why, detail)];
  let read;
  try { read = await readRules(network, wallet, ledger); } catch (e) { return none(SILENT, detailOf(e)); }
  const { raw, rules, all } = read;
  if (!raw.length) return none('The wallet did not show us its rules.');

  /** Every passkey that may approve any move by itself, by the same test that the rescue uses. */
  const alone = raw.flatMap((rule) => {
    const { signers, valid_until: until } = rule;
    const id = Array.isArray(signers) && signers.length === 1 ? passkeyIn(signers[0] as unknown[]) : undefined;
    const signer = id && usableSigner(rule, id, ledger);
    return signer ? [{ id, verifier: signer.verifier, ...(typeof until === 'number' && { until }) }] : [];
  });
  return [
    foundLine(network, wallet, alone.length ? alone.map((a) => a.id) : rules.flatMap((r) => r.signers.flatMap((s) => passkeyIn(s) ?? []))),
    code,
    alone.length || all ? await moneyLine(network, wallet, alone) : unread(['money'], 'We could not read every rule of this wallet.')[0]!,
    costLine(rules, all),
    backupLine(rules, all, raw.length),
  ];
}

function foundLine({ passphrase }: CheckNetwork, wallet: string, passkeys: readonly Uint8Array[]): CheckLine {
  if (passkeys.some((id) => candidateWallets(id, passphrase).some((c) => c.address === wallet))) {
    return { id: 'found', is: 'pass', says: 'The wallet can be found without your server', why: 'Its address follows from the passkey alone.' };
  }
  return {
    id: 'found', is: 'fix', says: 'The wallet cannot be found from its passkey',
    why: 'Your site made it under a name of its own, or this passkey was added later. Tell users to keep their wallet address, or make new wallets with the standard deployer of Smart Account Kit.',
  };
}

async function moneyLine(network: CheckNetwork, wallet: string, alone: readonly { verifier: string; until?: number }[]): Promise<CheckLine> {
  const line = (is: CheckState, says: string, why: string, detail?: { detail?: string }): CheckLine => ({ id: 'money', is, says, why, ...detail });
  if (!alone.length) return line('fail', 'No single passkey can move the money by itself', 'This wallet asks for more than one key, or it has extra rules. Outlive needs one passkey that may approve everything.');
  const { server, passphrase, name } = network;
  try {
    const checkers = await Promise.all(alone.map((a) => readCode(server, a.verifier)));
    if (checkers.every((c) => c.type === 'none')) return line('fail', 'The contract that checks the passkey is missing', 'The wallet asks another contract if a passkey is right. We found nothing at its address, so no approval can work.', { detail: alone[0]!.verifier });

    const tokens = await holdings(server, passphrase, wallet, KNOWN_TOKENS[passphrase]!);
    if (!tokens.length) return line('unknown', QUESTIONS.money, `We had nothing to try with: none of the tokens we know is in this wallet. Put a little ${name === 'testnet' ? 'test ' : ''}XLM in it and check again. Its rules do let one passkey approve a move.`);
    const refused = (await Promise.all(tokens.map((t) => tryMove(network, wallet, t)))).flatMap((why, i) => (why ? [{ code: tokens[i]!.code, why }] : []));
    if (refused.length) return line('fail', `A trial move of ${list(refused.map((r) => r.code))} did not work`, 'We tried it with a new address, and nothing moved. Some tokens may only go to addresses that their maker has approved.', { detail: refused.map((r) => `${r.code}: ${r.why}`).join('\n') });

    const tried = `We tried to move all its ${list(tokens.map((t) => t.code))} to a new address, and Stellar accepted the trial. One passkey may approve it alone. Nothing was signed or sent, so this does not test the passkey itself.`;
    const ends = alone.every((a) => a.until !== undefined) && Math.max(...alone.map((a) => a.until!));
    if (ends) return line('fix', 'Money can leave without your website, but not for ever', `The rule that lets one passkey move the money runs out at ledger ${ends}. ${tried}`);
    return line('pass', 'Money can leave without your website', tried);
  } catch (e) { return line('unknown', QUESTIONS.money, SILENT, detailOf(e)); }
}

const list = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Tries to move all of one token out of the wallet. Undefined means that it worked and that nobody else has to approve. */
async function tryMove({ server, passphrase, rescueContract }: CheckNetwork, wallet: string, token: Holding): Promise<string | undefined> {
  const args = [Address.fromString(wallet).toScVal(), Address.fromString(NEW_WALLET).toScVal(), nativeToScVal(token.amount, { type: 'i128' })];
  const trial = rescueContract
    ? await tryCall(server, passphrase, rescueContract, 'rescue', ...rescueArgs({
      from: wallet, to: NEW_WALLET, moves: [{ token: token.contract, amount: token.amount }], deadline: BigInt(await stellarTime(server) + 300),
    }))
    : await tryCall(server, passphrase, token.contract, 'transfer', ...args);
  if ('refused' in trial) return trial.refused;
  const approvals = (trial.auth ?? []).map((e) => approver(e.credentials)), other = approvals.find((a) => a !== wallet && a !== NEW_WALLET);
  if (other || !approvals.includes(wallet)) return other ? `${other} must approve it too` : 'the wallet itself was not asked';
  return undefined;
}

function approver(by: xdr.SorobanCredentials): string {
  const address = by.type === 'sorobanCredentialsAddress' ? by.address.address
    : by.type === 'sorobanCredentialsAddressV2' ? by.addressV2.address : undefined;
  return address ? Address.fromScAddress(address).toString() : by.type;
}

/** On Stellar anyone can pay for a transaction. Only an extra rule of the wallet could ask for one certain helper. */
function costLine(rules: readonly Rule[], all: boolean): CheckLine {
  if (rules.some((r) => !r.policies.length)) return { id: 'cost', is: 'pass', says: 'Someone else can pay the network cost if you stop', why: 'In a rescue the new wallet pays it. This wallet has no extra rule that asks for your service.' };
  return unread(['cost'], all ? 'This wallet has extra rules, and we do not read what they ask for.' : 'We could not read every rule of this wallet.')[0]!;
}

function backupLine(rules: readonly Rule[], all: boolean, total: number): CheckLine {
  const keys = new Set(rules.filter((r) => r.signers.length === 1 && !r.policies.length).map((r) => keyOf(r.signers[0]!)));
  if (keys.size > 1) return { id: 'backup', is: 'pass', says: 'There is a second way in', why: 'Another key may approve a move by itself. Tell users to keep their wallet address, because a second key does not always lead to it.' };
  if (!all) return unread(['backup'], 'We could not read every rule of this wallet.')[0]!;
  if (total > 1 || rules.some((r) => r.signers.length > 1 || r.policies.length)) {
    return { id: 'backup', is: 'fix', says: 'We see no second key that works by itself', why: 'Some rules ask for more than one key, or have conditions that we do not read. Add a backup signer that may approve alone.' };
  }
  return { id: 'backup', is: 'fix', says: 'There is no second way in', why: 'If this one key is lost, nobody can open the wallet. Add a backup signer, best when the wallet is made.' };
}
