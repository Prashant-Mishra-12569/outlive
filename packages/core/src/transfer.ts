import { Address, Operation, StrKey, TransactionBuilder, rpc, scValToNative, xdr, type Account, type Transaction } from '@stellar/stellar-sdk';
import { Stop } from './errors.js';
import { address, call, i128, invocation, newWalletAccount } from './exit.js';
import { VALID_LEDGERS, approve, checkNewWallet, sleepingParts, trialFailed, type Server } from './rescue.js';
import { highestCost } from './sending.js';
import type { AskPasskey } from './signature.js';
import { KNOWN_TOKENS, type Token } from './tokens.js';
import { canPay, wakes, wakingCost } from './waking.js';
import type { Wallet } from './wallet.js';

// The way for real money. No contract of ours is in between: the passkey approves one plain transfer on the
// token itself, and the new wallet sends it and pays. One token, one approval. If one does not go, the
// others still can.

export interface TransferPlan { networkPassphrase: string; from: string; to: string; token: string; amount: bigint }

/** A token that may go this way. `most` is our limit for one approval, `first` the small part that goes first. */
export interface LimitedToken extends Token { most: bigint; first: bigint }
const LIMITS: Readonly<Record<string, readonly [most: bigint, first: bigint]>> = {
  XLM: [500_0000000n, 1_0000000n], USDC: [100_0000000n, 1_0000000n], EURC: [100_0000000n, 1_0000000n],
};
/** Only these, by their exact addresses, and only up to a limit. Outlive is a beta and nobody has audited it. */
export const transferTokens = (networkPassphrase: string): LimitedToken[] => (KNOWN_TOKENS[networkPassphrase] ?? []).flatMap((t) => {
  const limit = LIMITS[t.code];
  return limit ? [{ ...t, most: limit[0], first: limit[1] }] : [];
});

/** What to move next. First a small part, so that a mistake costs little. Then the rest, up to the limit. */
export function nextAmount({ most, first }: LimitedToken, held: bigint, tried: boolean): bigint {
  const wanted = tried ? most : first;
  return held < wanted ? held : wanted;
}

/** One token to the new wallet. Everything that is not on our list, or is more than our limit, stops here. */
export function planTransfer(plan: TransferPlan): TransferPlan {
  const bad = (why: string) => new Stop('BAD_PLAN', why);
  const token = transferTokens(plan.networkPassphrase).find((t) => t.contract === plan.token);
  if (!token) throw bad('We do not move this token here.');
  if (!StrKey.isValidContract(plan.from)) throw bad('The old wallet address is not valid.');
  if (!StrKey.isValidEd25519PublicKey(plan.to)) throw bad('The new wallet must be a normal Stellar address that starts with G.');
  if (plan.amount < 1n) throw bad('An amount must be more than zero.');
  if (plan.amount > token.most) throw bad('This is more than our limit for one move.');
  return { ...plan };
}

const transferCall = ({ token, from, to, amount }: TransferPlan) => call(token, 'transfer', [address(from), address(to), i128(amount)]);
/** Exactly what the old wallet approves: this one transfer. */
export const approvedTransfer = (plan: TransferPlan) => invocation(transferCall(plan));

/** The most that we offer for a place in the next block. Stellar takes less when it is not busy. */
const FEE = '10000';
const transaction = (source: Account, plan: TransferPlan, auth: xdr.SorobanAuthorizationEntry[], until = 0) => {
  const made = new TransactionBuilder(source, { fee: FEE, networkPassphrase: plan.networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(transferCall(plan)), auth }));
  return made.setTimebounds(0, until).build();
};

/** A trial does not run the check of the passkey. This is more than that check costs with every wallet code that we accept. */
export const PASSKEY_CHECK = 300_000n;

/**
 * Runs the transfer without signing or sending it. Nothing moves. Says what it will cost at most, and how much of
 * that is for waking up an old wallet that sleeps.
 */
export async function tryTransfer(server: Server, plan: TransferPlan, wallet: Wallet): Promise<{ cost: bigint; waking: bigint }> {
  const source = await checkNewWallet(server, { networkPassphrase: plan.networkPassphrase, to: plan.to, moves: [plan] });
  const sim = await server.simulateTransaction(transaction(source, plan, []));
  if (rpc.Api.isSimulationError(sim)) throw trialFailed(sim.error);
  // The passkey will approve our own call. If Stellar needs any other approval, something is not as it looks.
  const others = (sim.result?.auth ?? []).filter((e) => e.credentials.type !== 'sorobanCredentialsSourceAccount');
  if (others.length !== 1 || others[0]!.rootInvocation.toXdr('base64') !== approvedTransfer(plan).toXdr('base64')) {
    throw new Stop('TRIAL_DIFFERS', 'The trial did something we did not expect, so we stopped. Nothing moved.');
  }
  const asleep = new Set([...wakes(sim.transactionData.build()), ...await sleepingParts(server, wallet, [])]);
  const waking = await wakingCost(server, plan.networkPassphrase, plan.to, [...asleep]);
  if (waking) await canPay(server, plan.networkPassphrase, plan.to, waking);
  return { cost: BigInt(sim.minResourceFee) + BigInt(FEE) + PASSKEY_CHECK + waking, waking };
}

/** Asks for the passkey and returns the signed approval as text. `ledger` is the newest one on Stellar. */
export const signTransfer = async (ledger: number, plan: TransferPlan, wallet: Wallet, ask: AskPasskey): Promise<string> => {
  if (wallet.address !== plan.from) throw new Stop('BAD_PLAN', 'The plan is for another wallet.');
  return approve({ networkPassphrase: plan.networkPassphrase, until: ledger + VALID_LEDGERS, calls: approvedTransfer(planTransfer(plan)), rules: 1 }, wallet, ask);
};

/** Reads a signed approval and refuses anything that is not one of our transfers to `to`, on this network, within our limits. */
export function readSignedTransfer(signedEntry: string, expect: { networkPassphrase: string; to: string }): { entry: xdr.SorobanAuthorizationEntry; plan: TransferPlan } {
  const bad = (detail: string) => new Stop('BAD_APPROVAL', 'This approval does not fit the rescue.', detail);
  let entry: xdr.SorobanAuthorizationEntry;
  try { entry = xdr.SorobanAuthorizationEntry.fromXdr(signedEntry, 'base64'); } catch { throw bad('unreadable'); }
  const fn = entry.rootInvocation.function;
  if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw bad('not a contract call');
  try {
    const [from, to, amount] = fn.contractFn.args.map((a) => scValToNative(a) as unknown);
    if (to !== expect.to) throw bad('it pays another wallet');
    const plan = planTransfer({ ...expect, from: String(from), token: Address.fromScAddress(fn.contractFn.contractAddress).toString(), amount: amount as bigint });
    const by = entry.credentials.type === 'sorobanCredentialsAddress' ? entry.credentials.address.address : undefined;
    if (!by || Address.fromScAddress(by).toString() !== plan.from) throw bad('another wallet approved it');
    // Rebuild the approval from what we read. Any hidden extra makes it differ.
    if (approvedTransfer(plan).toXdr('base64') !== entry.rootInvocation.toXdr('base64')) throw bad('unexpected calls');
    return { entry, plan };
  } catch (e) { throw e instanceof Stop ? e : bad('unreadable arguments'); }
}

/** Builds the transaction for the new wallet to sign, and tries it with the real approval. `now` is the time on Stellar. */
export async function prepareTransfer(
  server: Server, signedEntry: string, expect: { networkPassphrase: string; to: string }, now: number,
): Promise<{ transaction: Transaction; plan: TransferPlan; maxCost: bigint; waking: bigint }> {
  const { entry, plan } = readSignedTransfer(signedEntry, expect);
  const tx = transaction(await newWalletAccount(server, plan.to), plan, [entry], now + 300);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw trialFailed(sim.error);
  const made = rpc.assembleTransaction(tx, sim).build();
  const waking = await wakingCost(server, plan.networkPassphrase, plan.to, wakes(sim.transactionData.build()));
  return { transaction: made, plan, maxCost: highestCost(made, waking), waking };
}
