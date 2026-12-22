import { Keypair, StrKey, hash, xdr, Address } from '@stellar/stellar-sdk';

const utf8 = (s) => new TextEncoder().encode(s);

/**
 * Both public Stellar passkey toolkits create wallets from a fixed, published
 * "deployer" name. That means the wallet address follows from the passkey
 * alone: no server, no login and no saved address is needed.
 */
export const WALLET_FAMILIES = [
  { id: 'smart-account-kit', seed: 'openzeppelin-smart-account-kit' },
  { id: 'passkey-kit', seed: 'kalepail' },
];

/** @returns the address each toolkit would have given this passkey. */
export function candidateWallets(credentialId, networkPassphrase) {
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

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

/**
 * Browsers return a DER signature. Stellar wants 64 raw bytes, and it rejects
 * the "high" half of the curve, so s is flipped when needed.
 */
export function toStellarSignature(der) {
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw new Error('Not a DER signature');
  let at = 2;
  const readInt = () => {
    if (der[at] !== 0x02) throw new Error('Not a DER signature');
    const len = der[at + 1];
    const bytes = der.slice(at + 2, at + 2 + len);
    at += 2 + len;
    return bytes.reduce((n, b) => (n << 8n) | BigInt(b), 0n);
  };
  const r = readInt();
  let s = readInt();
  if (at !== der.length) throw new Error('Not a DER signature');
  if (s > P256_N / 2n) s = P256_N - s;
  const out = new Uint8Array(64);
  [r, s].forEach((n, i) => {
    for (let k = 31; k >= 0; k -= 1) {
      out[i * 32 + k] = Number(n & 255n);
      n >>= 8n;
    }
  });
  return out;
}
