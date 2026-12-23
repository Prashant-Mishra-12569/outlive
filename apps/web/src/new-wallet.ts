import { Keypair, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { connect } from '@outlive/core';
import { NETWORK } from '@outlive/ui';

export interface NewWallet {
  name: string;
  address: string;
  sign(transaction: Transaction): Promise<Transaction>;
}

const read = (text: string) => TransactionBuilder.fromXDR(text, NETWORK.passphrase) as Transaction;
const KEPT = 'outlive-test-wallet';

function testWallet(key: Keypair): NewWallet {
  return {
    name: 'Test wallet',
    address: key.publicKey(),
    async sign(transaction) {
      const copy = read(transaction.toXDR());
      copy.sign(key);
      return copy;
    },
  };
}

/** The test wallet of this tab, if there is one. A reload does not lose it. */
export function keptTestWallet(): NewWallet | undefined {
  const seed = sessionStorage.getItem(KEPT);
  return seed ? testWallet(Keypair.fromSecret(seed)) : undefined;
}

/** Testnet only: a fresh wallet with free test money. Its key stays in this tab. */
export async function makeTestWallet(): Promise<NewWallet> {
  const key = Keypair.random();
  await (await connect(NETWORK.rpc)).fundAddress(key.publicKey());
  sessionStorage.setItem(KEPT, key.secret());
  return testWallet(key);
}

/** Freighter holds its own keys. We only get the address and signed transactions. */
export async function connectFreighter(): Promise<NewWallet> {
  const freighter = await import('@stellar/freighter-api');
  if (!(await freighter.isConnected()).isConnected) throw new Error('We cannot find Freighter in this browser.');
  const { address, error } = await freighter.requestAccess();
  if (error || !address) throw new Error('Freighter did not share an address.');
  const network = await freighter.getNetwork();
  if (network.networkPassphrase !== NETWORK.passphrase) throw new Error('Switch Freighter to Test Net first, then try again.');
  return {
    name: 'Freighter',
    address,
    async sign(transaction) {
      const signed = await freighter.signTransaction(transaction.toXDR(), { networkPassphrase: NETWORK.passphrase, address });
      if (signed.error || !signed.signedTxXdr) throw new Error('Freighter did not sign. Nothing moved.');
      const back = read(signed.signedTxXdr);
      // Send only what we showed, whatever came back.
      if (!same(back.hash(), transaction.hash())) throw new Error('Freighter changed the transaction, so we stopped. Nothing moved.');
      return back;
    },
  };
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
