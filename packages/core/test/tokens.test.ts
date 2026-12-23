import { Account, Asset, Keypair, Networks, nativeToScVal } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { acceptToken } from '../src/index.js';

const network = Networks.TESTNET;
const me = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const real = new Asset('USDC', issuer).contractId(network);
/** A token contract that says `name` when it is asked. */
const saying = (name: string) => ({
  simulateTransaction: async () => ({ transactionData: '', result: { retval: nativeToScVal(name) } }),
  getAccount: async () => new Account(me, '7'),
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
