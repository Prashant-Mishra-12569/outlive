import {
  KNOWN_TOKENS, Stop, allSay, balanceOf, connect, connectTo, outcome, prepareSend, prepareTransfer, readToken, send, stellarTime, type Move, type Token,
} from '@outlive/core';
import type { Transaction } from '@stellar/stellar-sdk';
import { NETWORK, PLACES, short, type Place } from '@outlive/ui';
import type { NewWallet } from './new-wallet';
import { untilSure } from './Unsure';

export interface Ready {
  place: Place;
  transaction: Transaction;
  plan: { from: string; to: string; moves: Move[] };
  maxCost: bigint;
  waking: bigint;
  tokens: Token[];
}
/** `unknown` is the short address of a token that is not in our list. Any contract can call itself USDC. */
interface Line { code: string; decimals: number; unknown?: string; oldBefore: bigint; oldAfter: bigint; newBefore: bigint; newAfter: bigint }
/** No lines: the rescue worked, but the balances could not be read afterwards. `fits`: they changed by exactly what was approved. */
export interface Done { place: Place; hash: string; cost: bigint; lines: Line[]; from: string; to: string; fits: boolean; moved: { code: string; amount: bigint; decimals: number }[] }

/** Without the decimals we would show a wrong amount. */
const noName = (token: string): never => { throw new Stop('NO_CONNECTION', 'We could not read one of the tokens, so we cannot show you the right amount. Nothing moved. Please start again.', token); };

/** Reads the approval, checks that it is our rescue to this wallet, with this kind of money, and tries it. */
export async function makeReady(approval: string, to: NewWallet, place: Place): Promise<Ready> {
  const { network, oneByOne } = PLACES[place], known = KNOWN_TOKENS[network.passphrase]!;
  if (oneByOne) {
    const servers = await connectTo(network.rpc, network.agree), now = Math.max(...await Promise.all(servers.map((s) => stellarTime(s))));
    // Every connection must read the same approval and say that it works. The newest number of the new wallet counts.
    const all = await Promise.all(servers.map((s) => prepareTransfer(s, approval, { networkPassphrase: network.passphrase, to: to.address }, now)));
    const { transaction, plan, maxCost, waking } = all.reduce((a, b) => (BigInt(b.transaction.sequence) > BigInt(a.transaction.sequence) ? b : a));
    return {
      place, transaction, maxCost, waking, plan: { from: plan.from, to: plan.to, moves: [{ token: plan.token, amount: plan.amount }] },
      tokens: [known.find((t) => t.contract === plan.token) ?? noName(plan.token)],
    };
  }
  const server = await connect(network.rpc);
  const ready = await prepareSend(server, approval, { networkPassphrase: network.passphrase, rescueContract: NETWORK.rescueContract, to: to.address });
  const tokens = await Promise.all(ready.plan.moves.map(async ({ token }) =>
    known.find((t) => t.contract === token) ?? await readToken(server, network.passphrase, token) ?? noName(token)));
  return { ...ready, place, tokens };
}

/** The new wallet signs, the rescue is sent, and the balances are read from Stellar before and after. */
export async function moveTokens(ready: Ready, by: NewWallet, onSending: () => void): Promise<Done> {
  const { place, plan: { from, to, moves } } = ready, { network } = PLACES[place], known = KNOWN_TOKENS[network.passphrase]!;
  const servers = await connectTo(network.rpc, network.agree), server = servers[0]!;
  const read = () => allSay(servers, (s) => Promise.all(ready.tokens.map((t) => Promise.all([from, to].map((who) =>
    balanceOf(s, network.passphrase, t.contract, who).then((b) => b ?? 0n))))));
  const before = await read();
  const signed = await by.sign(ready.transaction);
  onSending();
  return untilSure(() => send(server, signed), () => outcome(server, signed, 10), async ({ hash, cost }) => {
    // From here on the tokens are out. A balance that we cannot read must not look like a failure.
    const after = await read().catch(read).catch(() => undefined);
    const lines = !after ? [] : ready.tokens.map((t, i) => ({
      code: t.code, decimals: t.decimals, ...(!known.some((k) => k.contract === t.contract) && { unknown: short(t.contract) }),
      oldBefore: before[i]![0]!, oldAfter: after[i]![0]!, newBefore: before[i]![1]!, newAfter: after[i]![1]!,
    }));
    return {
      place, hash, cost, from, to, lines,
      // XLM also pays the network cost, so a little less of it arrives.
      fits: lines.every((l, i) => l.oldBefore - l.oldAfter === moves[i]!.amount && l.newAfter - l.newBefore === moves[i]!.amount - (l.code === 'XLM' && !l.unknown ? cost : 0n)),
      moved: ready.tokens.map((t, i) => ({ code: t.code, amount: moves[i]!.amount, decimals: t.decimals })),
    };
  });
}
