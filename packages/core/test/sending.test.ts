import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { highestCost, readSigned } from '../src/index.js';

const key = Keypair.random(), other = Keypair.random().publicKey();
const pay = (amount = '1', fee = '100') => new TransactionBuilder(new Account(key.publicKey(), '1'), { fee, networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 0 } })
  .addOperation(Operation.payment({ destination: other, asset: Asset.native(), amount })).build();

test('a wallet that signs exactly what we showed is fine', () => {
  const shown = pay(), signed = pay();
  signed.sign(key);
  expect(readSigned(shown, signed.toXDR(), Networks.TESTNET).signatures).toHaveLength(1);
});

test('a wallet that changes anything is refused', () => {
  for (const changed of [pay('2'), pay('1', '200')]) {
    changed.sign(key);
    expect(() => readSigned(pay(), changed.toXDR(), Networks.TESTNET)).toThrow(/changed the transaction/);
  }
  expect(() => readSigned(pay(), 'nonsense', Networks.TESTNET)).toThrow(/changed the transaction/);
});

test('a connection cannot make you pay far too much', () => {
  expect(highestCost(pay('1', '50000000'))).toBe(5_0000000n);
  expect(() => highestCost(pay('1', '50000001'))).toThrow(expect.objectContaining({ code: 'COST_TOO_HIGH' }));
  // Waking up an old wallet may cost much more, but then only that much more.
  expect(highestCost(pay('1', '490000000'), 40_0000000n)).toBe(49_0000000n);
  expect(() => highestCost(pay('1', '530000001'), 40_0000000n)).toThrow(expect.objectContaining({ code: 'COST_TOO_HIGH' }));
});
