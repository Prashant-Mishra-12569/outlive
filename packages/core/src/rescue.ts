import {
  Account, Address, Asset, Networks, StrKey, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr, Operation, type Transaction,
} from '@stellar/stellar-sdk';
import { signAuthEntryWithSigners } from 'smart-account-kit';
import { Stop } from './errors.js';
import { address, call, i128, invocation, newWalletAccount, struct, type Move } from './exit.js';
import { highestCost } from './sending.js';
import { approvalMessage, kitSignature, signerEntries } from './passkey-kit.js';
import { encodeAnswer, type AskPasskey } from './signature.js';
import { balanceOf } from './tokens.js';
import { canPay, sleeping, wakes, wakingCost } from './waking.js';
import { checkOwner, type Wallet } from './wallet.js';

// The same limit as in contracts/rescue.
export const MAX_MOVES = 8;
/** About 5 minutes. After that the approval is useless. */
export const VALID_LEDGERS = 60;
/** The contract itself refuses a deadline that is more than 10 minutes away. */
const VALID_SECONDS = 300;

export interface RescuePlan {
  networkPassphrase: string;
  rescueContract: string;
  from: string;
  to: string;
  moves: Move[];
  /** Seconds since 1970. The contract refuses the rescue after this. */
  deadline: bigint;
}

/** A plain move out of the old wallet: every token in full, or nothing. `now` is the time on Stellar. */
export function planRescue(input: Omit<RescuePlan, 'deadline'>, now: number): RescuePlan {
  const bad = (why: string) => new Stop('BAD_PLAN', why);
  const { rescueContract, from, to, moves } = input;
  // Our contract is on the test network only. Real money goes with transfer.ts.
  if (input.networkPassphrase === Networks.PUBLIC) throw bad('Our contract does not move real money.');
  if (!StrKey.isValidContract(rescueContract)) throw bad('The rescue contract address is not valid.');
  if (!StrKey.isValidContract(from)) throw bad('The old wallet address is not valid.');
  if (from === rescueContract) throw bad('This is our contract, not a wallet.');
  if (!StrKey.isValidEd25519PublicKey(to)) throw bad('The new wallet must be a normal Stellar address that starts with G.');
  if (moves.length < 1) throw bad('Choose at least one token.');
  if (moves.length > MAX_MOVES) throw bad(`Move at most ${MAX_MOVES} tokens at a time.`);
  if (new Set(moves.map((m) => m.token)).size !== moves.length) throw bad('A token is in the list twice.');
  if (moves.some((m) => !StrKey.isValidContract(m.token))) throw bad('A token address is not valid.');
  if (moves.some((m) => m.amount < 1n)) throw bad('An amount must be more than zero.');
  return { ...input, moves: moves.map((m) => ({ ...m })), deadline: BigInt(now + VALID_SECONDS) };
}

/** The contract takes only tokens and amounts. It makes the transfers itself and can call nothing else. */
export const rescueArgs = ({ from, to, moves, deadline }: Pick<RescuePlan, 'from' | 'to' | 'moves' | 'deadline'>): xdr.ScVal[] => [
  address(from),
  address(to),
  xdr.ScVal.scvVec(moves.map((m) => struct({ token: address(m.token), amount: i128(m.amount) }))),
  nativeToScVal(deadline, { type: 'u64' }),
];
const rescueCall = (plan: RescuePlan) => call(plan.rescueContract, 'rescue', rescueArgs(plan));

/** Exactly what the old wallet approves: this rescue and these transfers. */
export function approvedCalls(plan: RescuePlan): xdr.SorobanAuthorizedInvocation {
  return invocation(rescueCall(plan), plan.moves.map((m) =>
    invocation(call(m.token, 'transfer', [address(plan.from), address(plan.to), i128(m.amount)]))));
}

export type Server = Pick<rpc.Server, 'simulateTransaction' | 'getAccount' | 'getLedgerEntries'>;

/** The most that we offer for a place in the next block. Stellar takes less when it is not busy. */
const FEE = '10000';

function rescueTransaction(source: Account, plan: RescuePlan, auth: xdr.SorobanAuthorizationEntry[]): Transaction {
  return new TransactionBuilder(source, { fee: FEE, networkPassphrase: plan.networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(rescueCall(plan)), auth }))
    .setTimebounds(0, Number(plan.deadline))
    .build();
}

/** Can the new wallet hold these tokens? A normal account must first say yes to each. */
export async function checkNewWallet(server: Server, plan: Pick<RescuePlan, 'networkPassphrase' | 'to' | 'moves'>): Promise<Account> {
  const account = await newWalletAccount(server, plan.to);
  const native = Asset.native().contractId(plan.networkPassphrase);
  const others = plan.moves.filter((m) => m.token !== native);
  const balances = await Promise.all(others.map((m) => balanceOf(server, plan.networkPassphrase, m.token, plan.to)));
  const refused = others.find((_, i) => balances[i] === undefined);
  if (refused) throw new Stop('NEW_WALLET_CANNOT_HOLD', 'The new wallet must accept this token first.', refused.token);
  return account;
}

export const trialFailed = (detail: string) => new Stop('TRIAL_FAILED', 'We tried the rescue and it did not work, so we stopped. Nothing moved.', detail);

/** The tokens that do not even move alone, for example because their maker has frozen them. */
async function stuck(server: Server, plan: RescuePlan): Promise<string[]> {
  const alone = await Promise.all(plan.moves.map(async (m) => {
    const sim = await server.simulateTransaction(rescueTransaction(new Account(plan.to, '0'), { ...plan, moves: [m] }, []));
    return rpc.Api.isSimulationError(sim) ? [m.token] : [];
  }));
  return alone.flat();
}

/**
 * Runs the rescue without signing or sending it. Nothing moves. Says what it costs to wake up the old
 * wallet, which is zero when it does not sleep.
 */
export async function tryRescue(server: Server, plan: RescuePlan, wallet: Wallet): Promise<{ waking: bigint }> {
  const source = await checkNewWallet(server, plan);
  const sim = await server.simulateTransaction(rescueTransaction(source, plan, []));
  if (rpc.Api.isSimulationError(sim)) {
    const blocked = plan.moves.length > 1 ? await stuck(server, plan) : [];
    if (blocked.length && blocked.length < plan.moves.length) throw new Stop('TOKEN_STUCK', 'One token does not move, so we stopped. Nothing moved.', blocked[0]);
    throw trialFailed(sim.error);
  }
  // The passkey will approve our own list of calls. If Stellar needs any other
  // approval from the old wallet, something is not as it looks, so we stop.
  const wanted = approvedCalls(plan).toXdr('base64');
  const owner = (sim.result?.auth ?? []).filter((e) => e.credentials.type !== 'sorobanCredentialsSourceAccount');
  if (owner.length !== 1 || owner[0]!.rootInvocation.toXdr('base64') !== wanted) {
    throw new Stop('TRIAL_DIFFERS', 'The trial did something we did not expect, so we stopped. Nothing moved.');
  }
  // The trial knows which balances and tokens sleep. It does not run the passkey check, so we look at that ourselves.
  const asleep = new Set([...wakes(sim.transactionData.build()), ...await sleepingParts(server, wallet, [plan.rescueContract])]);
  const waking = await wakingCost(server, plan.networkPassphrase, plan.to, [...asleep]);
  if (waking) await canPay(server, plan.networkPassphrase, plan.to, waking);
  return { waking };
}

/** What a wallet needs to check its passkey. A trial does not run that check, so it does not show what sleeps there. */
export const sleepingParts = (server: Server, wallet: Wallet, others: readonly string[]) => (wallet.kind === 'passkey-kit'
  ? sleeping(server, [wallet.address, ...others], [signerEntries(wallet.address, wallet.credentialId)[1]])
  : sleeping(server, [wallet.address, wallet.verifier, ...others]));

/**
 * Asks for the passkey and returns the signed approval as text. The message to
 * sign is built here from the plan, never from what a connection sent us.
 */
export async function signRescue(
  server: Pick<rpc.Server, 'getLatestLedger'>, plan: RescuePlan, wallet: Wallet, ask: AskPasskey,
): Promise<string> {
  if (wallet.address !== plan.from) throw new Stop('BAD_PLAN', 'The plan is for another wallet.');
  const { sequence } = await server.getLatestLedger();
  // One rule number for the rescue and one for every transfer inside it.
  return approve({ networkPassphrase: plan.networkPassphrase, until: sequence + VALID_LEDGERS, calls: approvedCalls(plan), rules: 1 + plan.moves.length }, wallet, ask);
}

interface Approval {
  networkPassphrase: string;
  /** The last ledger in which it works. */
  until: number;
  calls: xdr.SorobanAuthorizedInvocation;
  /** How many calls there are. Smart Account Kit's wallets want to know a rule for each. */
  rules: number;
}
/** The passkey approves exactly these calls. The answer is checked here, before anybody else sees it. */
export async function approve({ networkPassphrase, until, calls, rules }: Approval, wallet: Wallet, ask: AskPasskey): Promise<string> {
  const nonce = new DataView(crypto.getRandomValues(new Uint8Array(8)).buffer).getBigInt64(0);
  const unsigned = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({
      address: Address.fromString(wallet.address).toScAddress(),
      nonce,
      signatureExpirationLedger: until,
      signature: xdr.ScVal.scvVoid(),
    })),
    rootInvocation: calls,
  });
  if (wallet.kind === 'passkey-kit') {
    const challenge = approvalMessage(unsigned, networkPassphrase);
    const answer = await ask(challenge, wallet.credentialId);
    const raw = await checkOwner(wallet, answer, challenge);
    return withSignature(unsigned, kitSignature(wallet.credentialId, answer, raw)).toXdr('base64');
  }
  // The kit's types ask for Node's Buffer, but plain bytes work and browsers have no Buffer.
  const bytes = (b: Uint8Array) => b as never;
  const keyData = bytes(new Uint8Array([...wallet.publicKey, ...wallet.credentialId]));
  return signAuthEntryWithSigners(unsigned.toXdr('base64'), [{
    signer: { tag: 'External', values: [wallet.verifier, keyData] },
    signAuthDigest: async (digest: Uint8Array) => {
      const challenge = new Uint8Array(digest);
      const answer = await ask(challenge, wallet.credentialId);
      const raw = await checkOwner(wallet, answer, challenge);
      return bytes(encodeAnswer(answer, raw));
    },
  }], {
    networkPassphrase,
    contextRuleIds: Array.from({ length: rules }, () => wallet.ruleId),
    authDigestScheme: wallet.scheme,
    expiration: until,
  });
}

function withSignature(entry: xdr.SorobanAuthorizationEntry, signature: xdr.ScVal): xdr.SorobanAuthorizationEntry {
  if (entry.credentials.type !== 'sorobanCredentialsAddress') throw new Error('not an approval of a wallet');
  const { address: by, nonce, signatureExpirationLedger } = entry.credentials.address;
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: by, nonce, signatureExpirationLedger, signature })),
    rootInvocation: entry.rootInvocation,
  });
}

type Expected = Pick<RescuePlan, 'networkPassphrase' | 'rescueContract' | 'to'>;

/**
 * Reads a signed approval and refuses anything that is not one of our rescues to
 * `to`. The website does this before it asks the new wallet to sign.
 */
export function readSignedRescue(signedEntry: string, expect: Expected): { entry: xdr.SorobanAuthorizationEntry; plan: RescuePlan } {
  const bad = (detail: string) => new Stop('BAD_APPROVAL', 'This approval does not fit the rescue.', detail);
  let entry: xdr.SorobanAuthorizationEntry;
  try {
    entry = xdr.SorobanAuthorizationEntry.fromXdr(signedEntry, 'base64');
  } catch { throw bad('unreadable'); }
  const fn = entry.rootInvocation.function;
  if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw bad('not a contract call');
  let plan: RescuePlan;
  try {
    const [from, to, moves, deadline] = fn.contractFn.args.map((a) => scValToNative(a) as unknown);
    plan = {
      ...expect,
      from: String(from),
      to: String(to),
      moves: (moves as Move[]).map(({ token, amount }) => ({ token, amount })),
      deadline: deadline as bigint,
    };
    if (plan.to !== expect.to) throw bad('it pays another wallet');
    const by = entry.credentials.type === 'sorobanCredentialsAddress' ? entry.credentials.address.address : undefined;
    if (!by || Address.fromScAddress(by).toString() !== plan.from) throw bad('another wallet approved it');
    // Rebuild the approval from what we read. Any hidden extra makes it differ.
    if (approvedCalls(plan).toXdr('base64') !== entry.rootInvocation.toXdr('base64')) throw bad('unexpected calls');
  } catch (e) { throw e instanceof Stop ? e : bad('unreadable arguments'); }
  return { entry, plan };
}

/** Builds the transaction for the new wallet to sign, and tries it with the real approval. */
export async function prepareSend(
  server: Server, signedEntry: string, expect: Expected,
): Promise<{ transaction: Transaction; plan: RescuePlan; maxCost: bigint; waking: bigint }> {
  const { entry, plan } = readSignedRescue(signedEntry, expect);
  const byNewWallet = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: invocation(rescueCall(plan)),
  });
  const tx = rescueTransaction(await newWalletAccount(server, plan.to), plan, [entry, byNewWallet]);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw trialFailed(sim.error);
  const transaction = rpc.assembleTransaction(tx, sim).build();
  const waking = await wakingCost(server, plan.networkPassphrase, plan.to, wakes(sim.transactionData.build()));
  return { transaction, plan, maxCost: highestCost(transaction, waking), waking };
}
