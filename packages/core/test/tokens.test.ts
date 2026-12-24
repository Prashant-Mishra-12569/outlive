import { Account, Asset, Keypair, Networks, nativeToScVal, type Transaction } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { acceptToken, holdings, readToken } from '../src/index.js';

const network = Networks.TESTNET;
const me = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const real = new Asset('USDC', issuer).contractId(network);
/** A token contract that says `name` when it is asked. */
const saying = (name: string) => ({
  simulateTransaction: async () => ({ transactionData: '', result: { retval: nativeToScVal(name) } }),
  getAccount: async () => new Account(me, '7'),
  getLatestLedger: async () => ({ closeTime: String(Math.floor(Date.now() / 1000)) }),
}) as unknown as Parameters<typeof acceptToken>[0];

test('the new wallet can accept a normal Stellar token', async () => {
  const { code, transaction } = await acceptToken(saying(`USDC:${issuer}`), network, real, me);
  expect(code).toBe('USDC');
  expect(transaction.source).toBe(me);
  expect(transaction.operations).toHaveLength(1);
  expect(transaction.operations[0]).toMatchObject({ type: 'changeTrust', line: { code: 'USDC', issuer } });
});

test('a token that lies about its name is refused', async () => {
  for (const name of [`USDC:${Keypair.random().publicKey()}`, `USDT:${issuer}`, 'USDC', 'native', '']) {
    await expect(acceptToken(saying(name), network, real, me)).rejects.toMatchObject({ code: 'NEW_WALLET_CANNOT_HOLD' });
  }
});

/** A token contract that answers each question from this list. No answer means: the contract said no. */
const token = (says: Record<string, unknown>) => ({
  simulateTransaction: async (tx: Transaction) => {
    const [op] = tx.operations;
    if (op?.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') throw new Error('not a call');
    const answer = says[op.func.invokeContract.functionName.toString()];
    return answer === undefined ? { error: 'no' } : { transactionData: '', result: { retval: answer } };
  },
}) as never;
const u32 = (n: number) => nativeToScVal(n, { type: 'u32' });

test('a token with a strange name or impossible decimals is not shown at all', async () => {
  const read = (symbol: unknown, decimals: number) => readToken(token({ symbol: nativeToScVal(symbol), decimals: decimals < 0 ? nativeToScVal(decimals, { type: 'i32' }) : u32(decimals) }), network, real);
  expect(await read('USDC', 7)).toEqual({ code: 'USDC', contract: real, decimals: 7 });
  expect(await read('native', 7)).toMatchObject({ code: 'XLM' });
  expect(await read('ABC', 18)).toMatchObject({ decimals: 18 });
  for (const [symbol, decimals] of [['USDC', 19], ['USDC', 4_000_000_000], ['USDC', -5], ['', 7], ['U\u202eSD', 7], ['USDC\n100', 7], ['ÙSDC', 7], ['A'.repeat(13), 7], [7, 7]] as const) {
    expect(await read(symbol, decimals), `${JSON.stringify(symbol)} ${decimals}`).toBeUndefined();
  }
});

test('a known token that we could not read is named, and never just missing', async () => {
  const usdc = { code: 'USDC', contract: real, decimals: 7 };
  const unread: string[] = [];
  expect(await holdings(token({}), network, me, [usdc], (t) => unread.push(t.code))).toEqual([]);
  expect(unread).toEqual(['USDC']);
  const none: string[] = [];
  expect(await holdings(token({ balance: nativeToScVal(0n, { type: 'i128' }) }), network, me, [usdc], (t) => none.push(t.code))).toEqual([]);
  expect(none).toEqual([]);
});
