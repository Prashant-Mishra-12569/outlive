import { Address, Keypair, StrKey, hash, xdr, type rpc } from '@stellar/stellar-sdk';
import { KNOWN_AUTH_DIGEST_SCHEMES } from 'smart-account-kit';
import { kitCode } from './passkey-kit.js';
import { Stop } from './errors.js';

const utf8 = (s: string) => new TextEncoder().encode(s);

/**
 * Both public Stellar passkey toolkits create wallets from a fixed, published
 * "deployer" name. That means the wallet address follows from the passkey
 * alone: no server, no login and no saved address is needed.
 */
export const WALLET_FAMILIES = [
  { id: 'smart-account-kit', seed: 'openzeppelin-smart-account-kit' },
  { id: 'passkey-kit', seed: 'kalepail' },
] as const;

export type WalletFamily = (typeof WALLET_FAMILIES)[number]['id'];
export interface Candidate { family: WalletFamily; address: string }

/** The address each toolkit would have given this passkey. */
export function candidateWallets(credentialId: Uint8Array, networkPassphrase: string): Candidate[] {
  return WALLET_FAMILIES.map(({ id, seed }) => {
    const deployer = Keypair.fromRawEd25519Seed(hash(utf8(seed))).publicKey();
    const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
      new xdr.HashIdPreimageContractId({
        networkId: hash(utf8(networkPassphrase)),
        contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
          new xdr.ContractIdPreimageFromAddress({
            address: Address.fromString(deployer).toScAddress(),
            salt: hash(credentialId),
          }),
        ),
      }),
    );
    return { family: id, address: StrKey.encodeContract(hash(preimage.toXdr())) };
  });
}

/** Which code does this contract run? Undefined when it runs none of its own. */
export function codeOf({ val }: { val: xdr.LedgerEntryData }): Uint8Array | undefined {
  if (val.type !== 'contractData' || val.contractData.val.type !== 'scvContractInstance') return undefined;
  const { executable } = val.contractData.val.instance;
  return executable.type === 'contractExecutableWasm' ? executable.wasmHash.toBytes() : undefined;
}
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
/** The codes of Smart Account Kit that we can sign for. */
export const isSmartAccount = (codeHash: string) => Object.hasOwn(KNOWN_AUTH_DIGEST_SCHEMES, codeHash);
/** A wallet code that we can sign for. */
export const isKnownCode = (codeHash: string) => isSmartAccount(codeHash) || !!kitCode(codeHash);

/**
 * Asks Stellar which of the possible addresses really exists. The names of both toolkits are public, so
 * anybody can put something at such an address. A wallet that we know therefore comes before anything else.
 */
export async function findWallet(
  server: Pick<rpc.Server, 'getLedgerEntries'>,
  credentialId: Uint8Array,
  networkPassphrase: string,
): Promise<Candidate> {
  const candidates = candidateWallets(credentialId, networkPassphrase);
  const keys = candidates.map(({ address }) => instanceKey(address));
  const { entries } = await server.getLedgerEntries(...keys);
  const found = new Map(entries.map((e) => [e.key.toXdr('base64'), codeOf(e)]));
  const there = candidates.flatMap((c, i) => {
    const key = keys[i]!.toXdr('base64');
    return found.has(key) ? [{ c, known: isKnownCode(hex(found.get(key) ?? new Uint8Array())) }] : [];
  });
  const match = (there.find((t) => t.known) ?? there[0])?.c;
  if (!match) throw new Stop('NO_WALLET', 'No wallet with a public toolkit address belongs to this passkey.');
  return match;
}

export function instanceKey(contract: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: Address.fromString(contract).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.persistent,
  }));
}
