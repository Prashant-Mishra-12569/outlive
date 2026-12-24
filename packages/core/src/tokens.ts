import {
  Address, Asset, Networks, Operation, TransactionBuilder, type Transaction, type rpc,
} from '@stellar/stellar-sdk';
import { stellarTime, view, type Clock, type Reader } from './connection.js';
import { Stop } from './errors.js';

export interface Token { code: string; contract: string; decimals: number }
export interface Holding extends Token { amount: bigint }

const classic = (network: string, code: string, issuer?: string): Token => ({
  code,
  contract: (issuer ? new Asset(code, issuer) : Asset.native()).contractId(network),
  decimals: 7,
});

/**
 * Stellar has no public list of what a wallet holds. We look for these tokens
 * and for the ones a person adds, so we may not see every token.
 */
export const KNOWN_TOKENS: Record<string, Token[]> = {
  [Networks.TESTNET]: [
    classic(Networks.TESTNET, 'XLM'),
    classic(Networks.TESTNET, 'USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'),
  ],
  [Networks.PUBLIC]: [
    classic(Networks.PUBLIC, 'XLM'),
    classic(Networks.PUBLIC, 'USDC', 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN'),
    classic(Networks.PUBLIC, 'AQUA', 'GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA'),
    // The other tokens inside Phoenix's pools.
    classic(Networks.PUBLIC, 'PHO', 'GAX5TXB5RYJNLBUR477PEXM4X75APK2PGMTN6KEFQSESGWFXEAKFSXJO'),
    classic(Networks.PUBLIC, 'EURC', 'GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2'),
    classic(Networks.PUBLIC, 'VEUR', 'GDXLSLCOPPHTWOQXLLKSVN4VN3G67WD2ENU7UMVAROEYVJLSPSEWXIZN'),
    classic(Networks.PUBLIC, 'VCHF', 'GDXLSLCOPPHTWOQXLLKSVN4VN3G67WD2ENU7UMVAROEYVJLSPSEWXIZN'),
    classic(Networks.PUBLIC, 'USDx', 'GAVH5ZWACAY2PHPUG4FL3LHHJIYIHOFPSIUGM2KHK25CJWXHAV6QKDMN'),
    classic(Networks.PUBLIC, 'EURx', 'GAVH5ZWACAY2PHPUG4FL3LHHJIYIHOFPSIUGM2KHK25CJWXHAV6QKDMN'),
    classic(Networks.PUBLIC, 'GBPx', 'GAVH5ZWACAY2PHPUG4FL3LHHJIYIHOFPSIUGM2KHK25CJWXHAV6QKDMN'),
  ],
};

/** Undefined means the token refuses this address, for example no trustline. */
export async function balanceOf(
  server: Reader, networkPassphrase: string, token: string, owner: string,
): Promise<bigint | undefined> {
  const amount = await view(server, networkPassphrase, token, 'balance', Address.fromString(owner).toScVal());
  return typeof amount === 'bigint' ? amount : undefined;
}

/** Every token from the list that this wallet holds. `unread` hears about each token that gave no number. */
export async function holdings(
  server: Reader, networkPassphrase: string, owner: string, tokens: readonly Token[], unread: (token: Token) => void = () => {},
): Promise<Holding[]> {
  const amounts = await Promise.all(tokens.map((t) => balanceOf(server, networkPassphrase, t.contract, owner)));
  tokens.filter((_, i) => amounts[i] === undefined).forEach(unread);
  return tokens.flatMap((t, i) => (amounts[i] ? [{ ...t, amount: amounts[i] }] : []));
}

/**
 * Reads the name and decimals of a token that a person added by address. Every contract can say what it
 * wants here, so only short names in plain letters pass, and only decimals that a real token could have.
 */
export async function readToken(
  server: Reader, networkPassphrase: string, contract: string,
): Promise<Token | undefined> {
  const [code, decimals] = await Promise.all([
    view(server, networkPassphrase, contract, 'symbol'),
    view(server, networkPassphrase, contract, 'decimals'),
  ]);
  if (typeof code !== 'string' || !/^[\x21-\x7e]{1,12}$/.test(code)) return undefined;
  if (typeof decimals !== 'number' || decimals < 0 || decimals > 18) return undefined;
  return { code: code === 'native' ? 'XLM' : code, contract, decimals };
}

/**
 * A normal Stellar account must accept a token before it can receive it. This
 * builds that transaction for the account to sign.
 */
export async function acceptToken(
  server: Reader & Clock & Pick<rpc.Server, 'getAccount'>, networkPassphrase: string, contract: string, account: string,
): Promise<{ code: string; transaction: Transaction }> {
  // The token says its own name, so check that this name really gives this address.
  const name = await view(server, networkPassphrase, contract, 'name');
  const [code = '', issuer = ''] = typeof name === 'string' ? name.split(':') : [];
  let asset: Asset | undefined;
  try { asset = new Asset(code, issuer); } catch { /* not a normal Stellar token */ }
  if (asset?.contractId(networkPassphrase) !== contract) {
    throw new Stop('NEW_WALLET_CANNOT_HOLD', 'This is not a normal Stellar token, so we cannot add it for you.', contract);
  }
  const transaction = new TransactionBuilder(await server.getAccount(account), { fee: '1000', networkPassphrase })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimebounds(0, await stellarTime(server) + 300)
    .build();
  return { code, transaction };
}
