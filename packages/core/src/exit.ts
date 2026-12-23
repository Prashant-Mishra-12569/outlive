import {
  Account, Address, Asset, StrKey, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
  Operation, type Transaction,
} from '@stellar/stellar-sdk';
import { signAuthEntryWithSigners } from 'smart-account-kit';
import { Stop } from './errors.js';
import { highestCost } from './sending.js';
import { checkAnswer, encodeAnswer, type AskPasskey } from './signature.js';
import { balanceOf } from './tokens.js';
import type { Wallet } from './wallet.js';

// The same limits as in contracts/exit.
export const MAX_FLOORS = 8;
/** About 5 minutes. After that the approval is useless. */
export const VALID_LEDGERS = 60;
const VALID_SECONDS = 300;

export interface Move { token: string; amount: bigint }
export interface ExitPlan {
  networkPassphrase: string;
  exitContract: string;
  from: string;
  to: string;
  moves: Move[];
  /** Seconds since 1970. The contract refuses the exit after this. */
  deadline: bigint;
}

const symbol = (s: string) => xdr.ScVal.scvSymbol(s);
const i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' });
const address = (a: string) => Address.fromString(a).toScVal();
/** Stellar reads a struct as a map with its field names in alphabetical order. */
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(fields).sort().map((k) => new xdr.ScMapEntry({ key: symbol(k), val: fields[k]! })));

/**
 * A plain move out of the old wallet. Every step is required and the least the
 * new wallet must receive is the full amount: all of it, or nothing.
 */
export function planExit(input: Omit<ExitPlan, 'deadline'>, now = Date.now()): ExitPlan {
  const bad = (why: string) => new Stop('BAD_PLAN', why);
  const { exitContract, from, to, moves } = input;
  if (!StrKey.isValidContract(exitContract)) throw bad('The exit contract address is not valid.');
  if (!StrKey.isValidContract(from)) throw bad('The old wallet address is not valid.');
  if (!StrKey.isValidEd25519PublicKey(to)) throw bad('The new wallet must be a normal Stellar address that starts with G.');
  if (moves.length < 1) throw bad('Choose at least one token.');
  if (moves.length > MAX_FLOORS) throw bad(`Move at most ${MAX_FLOORS} tokens at a time.`);
  if (new Set(moves.map((m) => m.token)).size !== moves.length) throw bad('A token is in the list twice.');
  if (moves.some((m) => !StrKey.isValidContract(m.token))) throw bad('A token address is not valid.');
  if (moves.some((m) => m.amount < 1n)) throw bad('An amount must be more than zero.');
  return { ...input, moves: moves.map((m) => ({ ...m })), deadline: BigInt(Math.floor(now / 1000) + VALID_SECONDS) };
}

/** For apps the payout can move a little, so accept half a percent less. */
export function minimumsFromTrial(received: readonly Move[]): Move[] {
  return received.map(({ token, amount }) => {
    if (amount < 1n) throw new Stop('BAD_PLAN', 'The trial paid out nothing.');
    const min = (amount * 995n) / 1000n;
    return { token, amount: min < 1n ? 1n : min };
  });
}

export function call(contract: string, name: string, args: xdr.ScVal[]): xdr.InvokeContractArgs {
  return new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(contract).toScAddress(), functionName: name, args,
  });
}

export function invocation(args: xdr.InvokeContractArgs, subInvocations: xdr.SorobanAuthorizedInvocation[] = []) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(args), subInvocations,
  });
}

const transferArgs = (plan: ExitPlan, m: Move) => [address(plan.from), address(plan.to), i128(m.amount)];

interface Step { contract: string; name: string; args: xdr.ScVal[] }
/** The arguments of our exit contract. Every step is required, and every token has a least amount. */
export function exitArgs(from: string, to: string, steps: readonly Step[], least: readonly Move[], deadline: bigint): xdr.ScVal[] {
  return [
    address(from),
    address(to),
    xdr.ScVal.scvVec(steps.map((s) => struct({
      contract: address(s.contract),
      function: symbol(s.name),
      args: xdr.ScVal.scvVec(s.args),
      required: xdr.ScVal.scvBool(true),
    }))),
    xdr.ScVal.scvVec(least.map((m) => struct({ token: address(m.token), min: i128(m.amount) }))),
    nativeToScVal(deadline, { type: 'u64' }),
  ];
}

function exitCall(plan: ExitPlan): xdr.InvokeContractArgs {
  return call(plan.exitContract, 'exit', exitArgs(
    plan.from, plan.to, plan.moves.map((m) => ({ contract: m.token, name: 'transfer', args: transferArgs(plan, m) })), plan.moves, plan.deadline,
  ));
}

/** Exactly what the old wallet approves: this exit and these transfers. */
export function approvedCalls(plan: ExitPlan): xdr.SorobanAuthorizedInvocation {
  return invocation(exitCall(plan), plan.moves.map((m) => invocation(call(m.token, 'transfer', transferArgs(plan, m)))));
}

type Server = Pick<rpc.Server, 'simulateTransaction' | 'getAccount' | 'getLatestLedger'>;

function exitTransaction(
  source: Account, networkPassphrase: string, args: xdr.InvokeContractArgs, auth: xdr.SorobanAuthorizationEntry[],
): Transaction {
  return new TransactionBuilder(source, { fee: '100', networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(args), auth }))
    .setTimeout(VALID_SECONDS)
    .build();
}

export async function newWalletAccount(server: Pick<rpc.Server, 'getAccount'>, to: string): Promise<Account> {
  try {
    return await server.getAccount(to);
  } catch (e) {
    if (e instanceof Error && /not found/i.test(e.message)) {
      throw new Stop('NEW_WALLET_MISSING', 'The new wallet needs a few XLM before it can receive money.');
    }
    throw e;
  }
}

/** Can the new wallet hold these tokens? A normal account must first say yes to each. */
export async function checkNewWallet(server: Server, plan: ExitPlan): Promise<void> {
  await newWalletAccount(server, plan.to);
  const native = Asset.native().contractId(plan.networkPassphrase);
  const others = plan.moves.filter((m) => m.token !== native);
  const balances = await Promise.all(others.map((m) => balanceOf(server, plan.networkPassphrase, m.token, plan.to)));
  const refused = others.find((_, i) => balances[i] === undefined);
  if (refused) throw new Stop('NEW_WALLET_CANNOT_HOLD', 'The new wallet must accept this token first.', refused.token);
}

/** Runs the exit without signing or sending it. Nothing moves. */
export async function tryExit(server: Server, plan: ExitPlan): Promise<{ received: Move[] }> {
  await checkNewWallet(server, plan);
  const source = await newWalletAccount(server, plan.to);
  const sim = await server.simulateTransaction(exitTransaction(source, plan.networkPassphrase, exitCall(plan), []));
  if (rpc.Api.isSimulationError(sim)) {
    throw new Stop('TRIAL_FAILED', 'We tried the exit and it did not work, so we stopped. Nothing moved.', sim.error);
  }
  // The passkey will approve our own list of calls. If Stellar needs any other
  // approval from the old wallet, something is not as it looks, so we stop.
  const wanted = approvedCalls(plan).toXdr('base64');
  const owner = (sim.result?.auth ?? []).filter((e) => e.credentials.type !== 'sorobanCredentialsSourceAccount');
  if (owner.length !== 1 || owner[0]!.rootInvocation.toXdr('base64') !== wanted) {
    throw new Stop('TRIAL_DIFFERS', 'The trial did something we did not expect, so we stopped. Nothing moved.');
  }
  return { received: readReceived(sim.result!.retval) };
}

function readReceived(value: xdr.ScVal): Move[] {
  return (scValToNative(value) as { token: string; amount: bigint }[]).map(({ token, amount }) => ({ token, amount }));
}

/**
 * Asks for the passkey and returns the signed approval as text. The message to
 * sign is built here from the plan, never from what a connection sent us.
 */
export async function signExit(
  server: Pick<rpc.Server, 'getLatestLedger'>, plan: ExitPlan, wallet: Wallet, ask: AskPasskey,
): Promise<string> {
  if (wallet.address !== plan.from) throw new Stop('BAD_PLAN', 'The plan is for another wallet.');
  const { sequence } = await server.getLatestLedger();
  const nonce = new DataView(crypto.getRandomValues(new Uint8Array(8)).buffer).getBigInt64(0);
  const unsigned = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({
      address: Address.fromString(plan.from).toScAddress(),
      nonce,
      signatureExpirationLedger: sequence + VALID_LEDGERS,
      signature: xdr.ScVal.scvVoid(),
    })),
    rootInvocation: approvedCalls(plan),
  });
  // The kit's types ask for Node's Buffer, but plain bytes work and browsers have no Buffer.
  const bytes = (b: Uint8Array) => b as never;
  const keyData = bytes(new Uint8Array([...wallet.publicKey, ...wallet.credentialId]));
  return signAuthEntryWithSigners(unsigned.toXdr('base64'), [{
    signer: { tag: 'External', values: [wallet.verifier, keyData] },
    signAuthDigest: async (digest: Uint8Array) => {
      const challenge = new Uint8Array(digest);
      const answer = await ask(challenge, wallet.credentialId);
      const raw = await checkAnswer(answer, { ...wallet, challenge });
      return bytes(encodeAnswer(answer, raw));
    },
  }], {
    networkPassphrase: plan.networkPassphrase,
    // One rule number for the exit and one for every transfer inside it.
    contextRuleIds: Array.from({ length: 1 + plan.moves.length }, () => wallet.ruleId),
    authDigestScheme: wallet.scheme,
    expiration: sequence + VALID_LEDGERS,
  });
}

/**
 * Reads a signed approval and refuses anything that is not one of our exits to
 * `to`. The website does this before it asks the new wallet to sign.
 */
export function readSignedExit(
  signedEntry: string, expect: Pick<ExitPlan, 'networkPassphrase' | 'exitContract' | 'to'>,
): { entry: xdr.SorobanAuthorizationEntry; plan: ExitPlan } {
  const bad = (detail: string) => new Stop('BAD_SIGNED_EXIT', 'This approval does not fit the exit.', detail);
  let entry: xdr.SorobanAuthorizationEntry;
  try {
    entry = xdr.SorobanAuthorizationEntry.fromXdr(signedEntry, 'base64');
  } catch { throw bad('unreadable'); }
  const fn = entry.rootInvocation.function;
  if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw bad('not a contract call');
  let plan: ExitPlan;
  try {
    const [from, to, , floors, deadline] = fn.contractFn.args.map((a) => scValToNative(a) as unknown);
    plan = {
      ...expect,
      from: String(from),
      to: String(to),
      moves: (floors as { token: string; min: bigint }[]).map((f) => ({ token: f.token, amount: f.min })),
      deadline: deadline as bigint,
    };
  } catch { throw bad('unreadable arguments'); }
  if (plan.to !== expect.to) throw bad('it pays another wallet');
  // Rebuild the approval from what we read. Any hidden extra makes it differ.
  if (approvedCalls(plan).toXdr('base64') !== entry.rootInvocation.toXdr('base64')) throw bad('unexpected calls');
  return { entry, plan };
}

/** Builds the transaction for the new wallet to sign, and tries it with the real approval. */
export async function prepareSend(
  server: Server, signedEntry: string, expect: Pick<ExitPlan, 'networkPassphrase' | 'exitContract' | 'to'>,
): Promise<{ transaction: Transaction; plan: ExitPlan; maxCost: bigint }> {
  const { entry, plan } = readSignedExit(signedEntry, expect);
  const args = exitCall(plan);
  const byNewWallet = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: invocation(args),
  });
  const source = await newWalletAccount(server, plan.to);
  const tx = exitTransaction(source, plan.networkPassphrase, args, [entry, byNewWallet]);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Stop('TRIAL_FAILED', 'We tried the exit and it did not work, so we stopped. Nothing moved.', sim.error);
  }
  const transaction = rpc.assembleTransaction(tx, sim).build();
  return { transaction, plan, maxCost: highestCost(transaction) };
}

/** Sends a finished transaction and waits until Stellar says it is final. */
export async function send(
  server: Pick<rpc.Server, 'sendTransaction' | 'pollTransaction'>, transaction: Transaction,
): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  const sent = await server.sendTransaction(transaction);
  if (sent.status !== 'PENDING' && sent.status !== 'DUPLICATE') {
    throw new Stop('SEND_FAILED', 'Stellar did not accept the transaction. Nothing moved.', sent.status);
  }
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
    throw new Stop('NOT_CONFIRMED', 'Stellar has not confirmed it yet. Check the transaction before you try again.', sent.hash);
  }
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Stop('SEND_FAILED', 'The transaction failed. No tokens moved.', sent.hash);
  }
  return done;
}

export async function sendExit(
  server: Pick<rpc.Server, 'sendTransaction' | 'pollTransaction'>, transaction: Transaction,
): Promise<{ hash: string; ledger: number; cost: bigint; received: Move[] }> {
  const done = await send(server, transaction);
  return {
    hash: done.txHash,
    ledger: done.ledger,
    cost: BigInt(done.resultXdr.feeCharged.toString()),
    received: done.returnValue ? readReceived(done.returnValue) : [],
  };
}
