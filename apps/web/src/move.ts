import { KNOWN_TOKENS, balanceOf, connect, prepareSend, readToken, send, type RescuePlan, type Token } from '@outlive/core';
import type { Transaction } from '@stellar/stellar-sdk';
import { NETWORK } from '@outlive/ui';
import type { NewWallet } from './new-wallet';

export interface Ready { transaction: Transaction; plan: RescuePlan; maxCost: bigint; waking: bigint; tokens: Token[] }
interface Line { code: string; decimals: number; oldBefore: bigint; oldAfter: bigint; newBefore: bigint; newAfter: bigint }
export interface Done { hash: string; cost: bigint; lines: Line[]; from: string; to: string }

/** Reads the approval, checks that it is our rescue to this wallet, and tries it. */
export async function makeReady(approval: string, to: NewWallet): Promise<Ready> {
  const server = await connect(NETWORK.rpc);
  const ready = await prepareSend(server, approval, {
    networkPassphrase: NETWORK.passphrase, rescueContract: NETWORK.rescueContract, to: to.address,
  });
  const known = KNOWN_TOKENS[NETWORK.passphrase]!;
  const tokens = await Promise.all(ready.plan.moves.map(async ({ token }) =>
    known.find((t) => t.contract === token) ?? await readToken(server, NETWORK.passphrase, token)
      ?? { code: 'Token', contract: token, decimals: 0 }));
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
  const { hash, cost } = await send(server, signed);
  const after = await read();
  return {
    hash, cost, from, to,
    lines: ready.tokens.map((t, i) => ({
      code: t.code, decimals: t.decimals,
      oldBefore: before[i]![0]!, oldAfter: after[i]![0]!, newBefore: before[i]![1]!, newAfter: after[i]![1]!,
    })),
  };
}
