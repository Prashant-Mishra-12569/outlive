import { MAINNET, NETWORK } from './network';

export type Money = 'test' | 'real';
export interface MoneyNetwork {
  money: Money;
  label: 'Test money' | 'Real money';
  passphrase: string;
  rpc: readonly string[];
  /** So many connections, each run by somebody else, must say the same. */
  agree: 1 | 2;
  /** What the wallet app calls this network. */
  inVarial: 'Test Net' | 'Main Net';
  explorer: 'testnet' | 'public';
}
/** One settings object for each kind of money. Nothing else in our code knows a network, so they cannot mix. */
export const MONEY: Readonly<Record<Money, Readonly<MoneyNetwork>>> = Object.freeze({
  test: Object.freeze({ money: 'test', label: 'Test money', passphrase: NETWORK.passphrase, rpc: Object.freeze([...NETWORK.rpc]), agree: 1, inVarial: 'Test Net', explorer: 'testnet' }),
  real: Object.freeze({ money: 'real', label: 'Real money', passphrase: MAINNET.passphrase, rpc: Object.freeze([...MAINNET.rpc]), agree: 2, inVarial: 'Main Net', explorer: 'public' }),
});

/**
 * The three rescue pages. `test`: our contract moves all test tokens with one touch. `practice`: test money, one token
 * after the other, exactly like real money. `real`: real money, without a contract of ours.
 */
export type Place = 'test' | 'practice' | 'real';
interface PlaceSettings { address: string; network: Readonly<MoneyNetwork>; oneByOne: boolean }
export const PLACES: Readonly<Record<Place, Readonly<PlaceSettings>>> = Object.freeze({
  test: Object.freeze({ address: '/rescue?money=test', network: MONEY.test, oneByOne: false }),
  practice: Object.freeze({ address: '/rescue?money=test&way=one-by-one', network: MONEY.test, oneByOne: true }),
  real: Object.freeze({ address: '/rescue?money=real', network: MONEY.real, oneByOne: true }),
});

/** Which of the three pages is this? Any other address is none of them, and then the person chooses. */
export function placeOf(url: string | undefined): Place | undefined {
  let here: URL;
  try { here = new URL(url ?? ''); } catch { return undefined; }
  const address = here.pathname.replace(/\/$/, '') + here.search;
  return (Object.keys(PLACES) as Place[]).find((p) => PLACES[p].address === address);
}
