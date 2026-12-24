import { KNOWN_TOKENS, Stop, balanceOf, connect, outcome, prepareSend, readToken, send, type RescuePlan, type Token } from '@outlive/core';
import type { Transaction } from '@stellar/stellar-sdk';
import { NETWORK, short } from '@outlive/ui';
import type { NewWallet } from './new-wallet';
import { untilSure } from './Unsure';

export interface Ready { transaction: Transaction; plan: RescuePlan; maxCost: bigint; waking: bigint; tokens: Token[] }
/** `unknown` is the short address of a token that is not in our list. Any contract can call itself USDC. */
interface Line { code: string; decimals: number; unknown?: string; oldBefore: bigint; oldAfter: bigint; newBefore: bigint; newAfter: bigint }
/** No lines: the rescue worked, but the balances could not be read afterwards. */
export interface Done { hash: string; cost: bigint; lines: Line[]; from: string; to: string }

/** Without the decimals we would show a wrong amount. */
const noName = (token: string): never => { throw new Stop('NO_CONNECTION', 'We could not read one of the tokens, so we cannot show you the right amount. Nothing moved. Please start again.', token); };

/** Reads the approval, checks that it is our rescue to this wallet, and tries it. */
export async function makeReady(approval: string, to: NewWallet): Promise<Ready> {
  const server = await connect(NETWORK.rpc);
  const ready = await prepareSend(server, approval, {
    networkPassphrase: NETWORK.passphrase, rescueContract: NETWORK.rescueContract, to: to.address,
  });
  const known = KNOWN_TOKENS[NETWORK.passphrase]!;
  const tokens = await Promise.all(ready.plan.moves.map(async ({ token }) =>
    known.find((t) => t.contract === token) ?? await readToken(server, NETWORK.passphrase, token)
      ?? noName(token)));
  return { ...ready, tokens };
}

/** The new wallet signs, the rescue is sent, and the balances are read from Stellar before and after. */
export async function moveTokens(ready: Ready, by: NewWallet, onSending: () => void): Promise<Done> {
  const server = await connect(NETWORK.rpc);
  const { from, to } = ready.plan;
  const read = () => Promise.all(ready.tokens.map((t) => Promise.all([from, to].map((who) =>
    balanceOf(server, NETWORK.passphrase, t.contract, who).then((b) => b ?? 0n)))));
  const before = await read();
  const signed = await by.sign(ready.transaction);
  onSending();
  return untilSure(() => send(server, signed), () => outcome(server, signed, 10), async ({ hash, cost }) => {
    // From here on the tokens are out. A balance that we cannot read must not look like a failure.
    const after = await read().catch(read).catch(() => undefined);
    return {
      hash, cost, from, to,
      lines: !after ? [] : ready.tokens.map((t, i) => ({
        code: t.code, decimals: t.decimals, ...(!KNOWN_TOKENS[NETWORK.passphrase]!.some((k) => k.contract === t.contract) && { unknown: short(t.contract) }),
        oldBefore: before[i]![0]!, oldAfter: after[i]![0]!, newBefore: before[i]![1]!, newAfter: after[i]![1]!,
      })),
    };
  });
}
