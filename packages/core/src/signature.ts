import { xdr } from '@stellar/stellar-sdk';
import { Stop } from './errors.js';

/** What a browser gives back after someone used their passkey. */
export interface PasskeyAnswer {
  id: Uint8Array;
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  /** DER, exactly as the browser returns it. */
  signature: Uint8Array;
}

/** Asks for the passkey. passkey.ts has the browser part. */
export type AskPasskey = (challenge: Uint8Array, credentialId: Uint8Array) => Promise<PasskeyAnswer>;

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

/**
 * Browsers return a DER signature. Stellar wants 64 raw bytes, and it rejects
 * the "high" half of the curve, so s is flipped when needed.
 */
export function toStellarSignature(der: Uint8Array): Uint8Array {
  const bad = () => new Error('Not a DER signature');
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw bad();
  let at = 2;
  const readInt = () => {
    const len = der[at + 1];
    if (der[at] !== 0x02 || !len || len > 33 || at + 2 + len > der.length) throw bad();
    const n = der.slice(at + 2, at + 2 + len).reduce((sum, b) => (sum << 8n) | BigInt(b), 0n);
    at += 2 + len;
    if (n === 0n || n >= P256_N) throw bad();
    return n;
  };
  const r = readInt();
  let s = readInt();
  if (at !== der.length) throw bad();
  if (s > P256_N / 2n) s = P256_N - s;
  const out = new Uint8Array(64);
  [r, s].forEach((value, i) => {
    let n = value;
    for (let k = 31; k >= 0; k -= 1) {
      out[i * 32 + k] = Number(n & 255n);
      n >>= 8n;
    }
  });
  return out;
}

/** The right passkey answered, but the wallet holds another public key for it. */
export const ANOTHER_KEY = 'the signature does not fit the wallet';
const own = (b: Uint8Array) => new Uint8Array(b);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/**
 * Checks the answer on this computer first, the same way Stellar will.
 * A wrong passkey is then a clear message and not a failed transaction.
 */
export async function checkAnswer(
  answer: PasskeyAnswer,
  want: { credentialId: Uint8Array; publicKey: Uint8Array; challenge: Uint8Array },
): Promise<Uint8Array> {
  const wrong = (detail: string) => new Stop('WRONG_PASSKEY', 'This is not the passkey of this wallet.', detail);
  if (!same(answer.id, want.credentialId)) throw wrong('another passkey answered');
  const client = JSON.parse(new TextDecoder().decode(answer.clientDataJSON)) as { type?: string; challenge?: string };
  if (client.type !== 'webauthn.get') throw wrong('not a passkey sign-in answer');
  if (!same(fromBase64Url(client.challenge ?? ''), want.challenge)) throw wrong('the answer is for another question');
  if (((answer.authenticatorData[32] ?? 0) & 0b101) !== 0b101) throw wrong('the person was not verified');

  const raw = toStellarSignature(answer.signature);
  const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', own(answer.clientDataJSON)));
  const signed = new Uint8Array([...answer.authenticatorData, ...clientHash]);
  const ecdsa = { name: 'ECDSA', namedCurve: 'P-256' };
  // In some old wallets a stranger can leave something there that is no key at all.
  const key = await crypto.subtle.importKey('raw', own(want.publicKey), ecdsa, false, ['verify']).catch(() => undefined);
  const ok = !!key && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, own(raw), signed);
  if (!ok) throw wrong(ANOTHER_KEY);
  return raw;
}

/** The form in which the passkey checker contract wants to read the answer. */
export function encodeAnswer(answer: PasskeyAnswer, rawSignature: Uint8Array): Uint8Array {
  const field = (name: string, bytes: Uint8Array) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: xdr.ScVal.scvBytes(bytes) });
  return xdr.ScVal.scvMap([
    field('authenticator_data', answer.authenticatorData),
    field('client_data', answer.clientDataJSON),
    field('signature', rawSignature),
  ]).toXdr();
}
