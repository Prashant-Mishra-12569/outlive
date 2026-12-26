import {
  KNOWN_TOKENS, Stop, allSay, approvalUsed, balanceOf, connect, connectTo, outcome, patient, prepareSend, prepareTransferOnAll, readToken, send, stellarTime, type Move, type Sent, type Token,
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
  /** Only one token at a time: anybody who sees this approval could send it, and then we must notice it. `had`: the balances before. */
  sole?: { approval: string; had: bigint[][] };
}
/** `unknown` is the short address of a token that is not in our list. Any contract can call itself USDC. */
interface Line { code: string; decimals: number; unknown?: string; oldBefore: bigint; oldAfter: bigint; newBefore: bigint; newAfter: bigint }
/**
 * No lines: the rescue worked, but the balances could not be read afterwards. `fits`: they changed by exactly what was
 * approved. No `hash`: somebody else sent the approval, and the tokens arrived with a transaction that is not ours.
 */
export interface Done { place: Place; hash?: string; cost?: bigint; lines: Line[]; from: string; to: string; fits: boolean; moved: { code: string; amount: bigint; decimals: number }[] }

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
/** What the old and the new wallet hold of each token. */
const balances = (servers: Awaited<ReturnType<typeof connectTo>>, passphrase: string, { tokens, plan }: Pick<Ready, 'tokens' | 'plan'>) => (
  allSay(servers, (s) => Promise.all(tokens.map((t) => Promise.all([plan.from, plan.to].map((who) => balanceOf(s, passphrase, t.contract, who).then((b) => b ?? 0n)))))));
/** Without the decimals we would show a wrong amount. */
const noName = (token: string): never => { throw new Stop('NO_CONNECTION', 'We could not read one of the tokens, so we cannot show you the right amount. Nothing moved. Please start again.', token); };

/** Reads the approval, checks that it is our rescue to this wallet, with this kind of money, and tries it. */
export async function makeReady(approval: string, to: NewWallet, place: Place): Promise<Ready> {
  const { network, oneByOne } = PLACES[place], known = KNOWN_TOKENS[network.passphrase]!;
  if (oneByOne) {
    const servers = await connectTo(network.rpc, network.agree), times = await Promise.all(servers.map((s) => patient(() => stellarTime(s)))), now = Math.min(...times);
    // The time decides how long the transaction can still run. A wrong clock must not make that longer.
    if (Math.max(...times) - now > 60) throw new Stop('NOT_AGREED', 'Two connections to Stellar do not say the same, so we stopped. Nothing moved.', times.join(' / '));
    const { transaction, plan, maxCost, waking } = await prepareTransferOnAll(servers, approval, { networkPassphrase: network.passphrase, to: to.address }, now).catch(async (e: unknown) => {
      // A connection sees the approval here. If somebody has sent it already, "nothing moved" would be wrong.
      if (!await allSay(servers, (s) => approvalUsed(s, approval)).catch(() => false)) throw e;
      throw new Stop('TRIAL_FAILED', 'Somebody else has already sent this approval. The money went to your new wallet, as you approved. Look there, then go back to the rescue tab.');
    });
    const what = {
      plan: { from: plan.from, to: plan.to, moves: [{ token: plan.token, amount: plan.amount }] },
      tokens: [known.find((t) => t.contract === plan.token) ?? noName(plan.token)],
    };
    return { place, transaction, maxCost, waking, ...what, sole: { approval, had: await balances(servers, network.passphrase, what) } };
  }
  const server = await connect(network.rpc);
  const ready = await patient(() => prepareSend(server, approval, { networkPassphrase: network.passphrase, rescueContract: NETWORK.rescueContract, to: to.address }));
  const tokens = await Promise.all(ready.plan.moves.map(async ({ token }) =>
    known.find((t) => t.contract === token) ?? await readToken(server, network.passphrase, token) ?? noName(token)));
  return { ...ready, place, tokens };
}

/** The new wallet signs, the rescue is sent, and the balances are read from Stellar before and after. */
export async function moveTokens(ready: Ready, by: NewWallet, onSending: () => void): Promise<Done> {
  const { place, sole, plan: { from, to, moves } } = ready, { network } = PLACES[place], known = KNOWN_TOKENS[network.passphrase]!;
  let servers = await connectTo(network.rpc, network.agree);
  const read = () => balances(servers, network.passphrase, ready);
  const before = await read();
  const signed = await by.sign(ready.transaction);
  onSending();
  /** Our transaction did not run. But did somebody else send the approval? Then the tokens are in the new wallet all the same. */
  const end = async (work: Promise<Sent>): Promise<Sent | undefined> => {
    try { return await work; } catch (e) {
      if (!sole || !(e instanceof Stop) || e.code !== 'SEND_FAILED') throw e;
      const unsure = new Stop('NOT_CONFIRMED', 'Stellar has not said yet how it ended.', hex(signed.hash()));
      const now = await read().catch(() => { throw unsure; }), used = await allSay(servers, (s) => approvalUsed(s, sole.approval)).catch(() => { throw unsure; });
      // After some minutes Stellar forgets the approval. Then the balances say it.
      if (used || (sole.had[0]![0]! - now[0]![0]! >= moves[0]!.amount && now[0]![1]! > sole.had[0]![1]!)) return undefined;
      throw e;
    }
  };
  const again = async () => {
    // A connection may be gone by now, so we look for new ones. When none answers, we still do not know.
    servers = await connectTo(network.rpc, network.agree).catch(() => servers);
    return end(outcome(servers, signed, 10));
  };
  return untilSure(() => end(send(servers, signed)), again, async (sent) => {
    // From here on the tokens are out. A balance that we cannot read must not look like a failure.
    // Somebody else may have been faster than our last look. Then the balances from before the approval count.
    const was = !sent && sole ? sole.had : before;
    const look = async () => {
      const after = await read();
      const lines: Line[] = ready.tokens.map((t, i) => ({
        code: t.code, decimals: t.decimals, ...(!known.some((k) => k.contract === t.contract) && { unknown: short(t.contract) }),
        oldBefore: was[i]![0]!, oldAfter: after[i]![0]!, newBefore: was[i]![1]!, newAfter: after[i]![1]!,
      }));
      // XLM also pays the network cost, so a little less of it arrives. When somebody else sent it, we do not know our cost.
      const fits = lines.every((l, i) => {
        const wanted = moves[i]!.amount, pays = l.code === 'XLM' && !l.unknown;
        return l.oldBefore - l.oldAfter === wanted && (pays && !sent ? l.newAfter > l.newBefore : l.newAfter - l.newBefore === wanted - (pays ? sent!.cost : 0n));
      });
      return { lines, fits };
    };
    let now = await look().catch(() => undefined);
    // A connection can be some seconds behind and still show an old balance, of one wallet or of both. We look again
    // before we say that something is wrong.
    for (let i = 0; i < 8 && !now?.fits; i++) {
      await new Promise((ok) => { setTimeout(ok, 2000); });
      now = await look().catch(() => now);
    }
    return {
      place, ...(sent && { hash: sent.hash, cost: sent.cost }), from, to, lines: now?.lines ?? [], fits: !!now?.fits,
      moved: ready.tokens.map((t, i) => ({ code: t.code, amount: moves[i]!.amount, decimals: t.decimals })),
    };
  });
}
