import { Keypair, Networks, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { Stop, connect, newWalletAccount, readSigned } from '@outlive/core';
import { NETWORK, type Money, type MoneyNetwork } from '@outlive/ui';
import { VARIAL, WrongNetwork } from './varial';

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

/** A test wallet is gone when its tab closes. Real money must never get into one, so it does not exist outside the test network. */
const isTest = (passphrase: string) => passphrase === Networks.TESTNET;
const testOnly = (passphrase: string) => { if (!isTest(passphrase)) throw new Error('Test wallets and test money are only for the test network.'); };

/** The test wallet of this tab, if there is one. A reload does not lose it. */
export function keptTestWallet({ passphrase }: { passphrase: string } = NETWORK): NewWallet | undefined {
  if (!isTest(passphrase)) return undefined;
  const seed = sessionStorage.getItem(KEPT);
  return seed ? testWallet(Keypair.fromSecret(seed)) : undefined;
}

/** Testnet only: a fresh wallet with free test money. Its key stays in this tab, and one tab has one test wallet. */
export async function makeTestWallet({ passphrase }: { passphrase: string } = NETWORK): Promise<NewWallet> {
  testOnly(passphrase);
  const kept = keptTestWallet();
  if (kept) return kept;
  const key = Keypair.random();
  await (await connect(NETWORK.rpc)).fundAddress(key.publicKey());
  sessionStorage.setItem(KEPT, key.secret());
  return testWallet(key);
}

const LAST = 'outlive-money';
/** Test money and real money share nothing. When this tab changes from one to the other, the test wallet is forgotten too. */
export function startWith(money: Money): void {
  const last = sessionStorage.getItem(LAST);
  if (last !== null && last !== money) sessionStorage.removeItem(KEPT);
  sessionStorage.setItem(LAST, money);
}

/** Is this wallet on Stellar already? Without any XLM it cannot pay the network cost, and the rescue would stop at the very end. */
export async function hasMoney(address: string, network: Pick<MoneyNetwork, 'rpc'>): Promise<boolean> {
  try { await newWalletAccount(await connect(network.rpc), address); return true; } catch (e) {
    if (e instanceof Stop && e.code === 'NEW_WALLET_MISSING') return false;
    throw e;
  }
}
/** Testnet only: free test money from Stellar. */
export const addTestMoney = async (address: string, { passphrase }: { passphrase: string } = NETWORK) => { testOnly(passphrase); await (await connect(NETWORK.rpc)).fundAddress(address); };

/** Does the wallet app show the network that we need, right now? */
export async function showsNetwork({ passphrase }: MoneyNetwork): Promise<boolean> {
  const now = await (await import('@stellar/freighter-api')).getNetwork();
  if (now.error || !now.networkPassphrase) throw new Error(`${VARIAL} did not say which network it uses. Open it, unlock it, and try again.`);
  return now.networkPassphrase === passphrase;
}

/** The wallet app holds its own keys, and its old package still works. We only get the address and signed transactions. */
export async function connectVarial(network: MoneyNetwork): Promise<NewWallet> {
  const freighter = await import('@stellar/freighter-api');
  const right = async () => { if (!await showsNetwork(network)) throw new WrongNetwork(network); };
  if (!(await freighter.isConnected()).isConnected) throw new Error(`We cannot find ${VARIAL} in this browser.`);
  const { address, error } = await freighter.requestAccess();
  if (error || !address) throw new Error(`${VARIAL} did not share an address.`);
  await right();
  return {
    name: VARIAL,
    address,
    async sign(transaction) {
      // The person may have changed the network or the account since. So we look again right before every signature.
      await right();
      const shown = (await freighter.getAddress()).address;
      if (!shown) throw new Error(`${VARIAL} did not say which account is open. Open it, unlock it, and try again. Nothing moved.`);
      if (shown !== address) throw new Error(`${VARIAL} shows another account now. Go back to the account that you connected, then try again. Nothing moved.`);
      const signed = await freighter.signTransaction(transaction.toXDR(), { networkPassphrase: network.passphrase, address });
      if (signed.error || !signed.signedTxXdr) throw new Error(`${VARIAL} did not sign. Nothing moved.`);
      return readSigned(transaction, signed.signedTxXdr, network.passphrase);
    },
  };
}
