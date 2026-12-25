import { Address, hash, scValToNative, xdr, type rpc } from '@stellar/stellar-sdk';
import { stellarTime, type Clock } from './connection.js';
import { Stop } from './errors.js';

// Wallets made with passkey-kit. Their contract keeps every passkey in an entry of its own on Stellar. The
// passkey signs Stellar's own message for an approval, and there are no rules with numbers.

/** How a wallet code writes down until when a passkey may approve. */
type Layout = 'bare' | 'wrapped' | 'seconds';
export interface KitCode {
  layout: Layout;
  /** Anybody can replace the passkey in it. The makers of passkey-kit have published this themselves. */
  open?: true;
}
/** Only these exact codes. Each one is tested with its real file in tests/rescue/src/real/kit.rs. */
export const KIT_CODES: Readonly<Record<string, KitCode>> = {
  '0c0a264d4cc0b3e79b8533e2a2e1f0ed21501a5a3f9f2455d2f18c232940b865': { layout: 'bare', open: true },
  '19868df3653d427cafa1c30bdb6cec1ca5c8c815eeabab8a8bae6d83efb1fedd': { layout: 'bare', open: true },
  b62f62217ff256d557513793e9e44317b25b14401a8a6b6149a04d38d72d6c7c: { layout: 'wrapped', open: true },
  c5509dfa5f022deb8ae621f073adac5fd788feca0b24d15b5f392ab22c2ff222: { layout: 'wrapped', open: true },
  c079d3a4136eb6ca68eb724acd3d8af11b0be4a0ed82605925a6dfd4dd83a97c: { layout: 'wrapped' },
  ecd990f0b45ca6817149b6175f79b32efb442f35731985a084131e8265c4cd90: { layout: 'wrapped' },
  e45c42b944a767bd5f37f8c4a469b48917d28e23481dbfd550419c84cdacde92: { layout: 'wrapped' },
  fdefad64b96837147e1c333e51f537b696eab925e9f147e63d597c04e3c903f0: { layout: 'seconds' },
  '502ea4e7bdb3ea99880941f1d35ceb67fb598692c0bb40f842ef9c9f17d58b58': { layout: 'seconds' },
  '97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e': { layout: 'seconds' },
};
export const kitCode = (codeHash: string): KitCode | undefined => (Object.hasOwn(KIT_CODES, codeHash) ? KIT_CODES[codeHash] : undefined);

const { scvVec, scvMap, scvSymbol, scvBytes } = xdr.ScVal;
/** The name under which the wallet keeps a passkey. */
const signerName = (credentialId: Uint8Array) => scvVec([scvSymbol('Secp256r1'), scvBytes(credentialId)]);

/** Where the wallet may keep it: for some time only, or for good. The wallet looks in this order too. */
export const signerEntries = (wallet: string, credentialId: Uint8Array): [xdr.LedgerKey, xdr.LedgerKey] => {
  const at = (durability: xdr.ContractDataDurability) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: Address.fromString(wallet).toScAddress(), key: signerName(credentialId), durability,
  }));
  return [at(xdr.ContractDataDurability.temporary), at(xdr.ContractDataDurability.persistent)];
};

/** The passkey must have this much time left, or the approval could run out before it is used. */
const SPARE_LEDGERS = 100, SPARE_SECONDS = 900;

/**
 * The public key of a passkey that may approve everything by itself and does not end soon. Anything that we do
 * not read exactly is a no.
 */
export function usableKitSigner(value: xdr.ScVal, { layout }: KitCode, now: { ledger: number; time: number }): Uint8Array | undefined {
  const parts = value.type === 'scvVec' ? value.vec ?? [] : [];
  const [kind, key, until, limits] = parts;
  if (parts.length !== 4 || kind?.type !== 'scvSymbol' || kind.sym.toString() !== 'Secp256r1') return undefined;
  if (key?.type !== 'scvBytes') return undefined;
  const publicKey = new Uint8Array(scValToNative(key) as Uint8Array);
  if (publicKey.length !== 65 || publicKey[0] !== 4) return undefined;

  /** A value alone in a list. */
  const alone = (v: xdr.ScVal | undefined) => (v?.type === 'scvVec' && v.vec?.length === 1 ? v.vec[0] : undefined);
  const end = layout === 'bare' ? until : alone(until);
  if (end?.type !== 'scvVoid') {
    if (end?.type !== (layout === 'seconds' ? 'scvU64' : 'scvU32')) return undefined;
    const last = BigInt(scValToNative(end) as number | bigint);
    if (last < BigInt(layout === 'seconds' ? now.time + SPARE_SECONDS : now.ledger + SPARE_LEDGERS)) return undefined;
  }
  const limit = alone(limits);
  // In the older codes an empty list means "no limits". In the newer ones it means "nothing at all".
  const free = limit?.type === 'scvVoid' ? layout !== 'bare' : limit?.type === 'scvMap' && limit.map?.length === 0 && layout !== 'seconds';
  return free ? publicKey : undefined;
}

/** Reads the passkey out of the wallet's own memory on Stellar. The old codes have no function that says it. */
export async function readKitSigner(
  server: Pick<rpc.Server, 'getLedgerEntries'> & Clock, wallet: string, credentialId: Uint8Array, code: KitCode,
): Promise<Uint8Array> {
  const names = signerEntries(wallet, credentialId);
  const { entries, latestLedger: ledger } = await server.getLedgerEntries(...names);
  const [forSomeTime, forGood] = names.map((name) => entries.find((e) => e.key.toXdr('base64') === name.toXdr('base64')));
  // What was kept for some time only is gone when that time is over. The other one only sleeps, and wakes up.
  const alive = forSomeTime && (forSomeTime.liveUntilLedgerSeq ?? 0) >= ledger ? forSomeTime : forGood;
  if (alive?.val.type !== 'contractData') throw new Stop('PASSKEY_REMOVED', 'This wallet does not know your passkey any more, so it cannot open it. Nothing moved.');
  const publicKey = usableKitSigner(alive.val.contractData.val, code, { ledger, time: await stellarTime(server) });
  if (!publicKey) throw new Stop('UNSUPPORTED_RULES', 'This passkey cannot move the money by itself. It has run out, or it has limits.');
  return publicKey;
}

/** What Stellar wants to have signed for an approval. */
export function approvalMessage(entry: xdr.SorobanAuthorizationEntry, networkPassphrase: string): Uint8Array {
  if (entry.credentials.type !== 'sorobanCredentialsAddress') throw new Error('not an approval of a wallet');
  const { nonce, signatureExpirationLedger } = entry.credentials.address;
  return hash(xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(new xdr.HashIdPreimageSorobanAuthorization({
    networkId: hash(new TextEncoder().encode(networkPassphrase)), nonce, signatureExpirationLedger, invocation: entry.rootInvocation,
  })).toXdr());
}

/** The signature in the form that passkey-kit's wallets read: one list with one map, from passkey to answer. */
export function kitSignature(credentialId: Uint8Array, answer: { authenticatorData: Uint8Array; clientDataJSON: Uint8Array }, raw: Uint8Array): xdr.ScVal {
  const field = (name: string, bytes: Uint8Array) => new xdr.ScMapEntry({ key: scvSymbol(name), val: scvBytes(bytes) });
  const signed = scvMap([
    field('authenticator_data', answer.authenticatorData), field('client_data_json', answer.clientDataJSON), field('signature', raw),
  ]);
  return scvVec([scvMap([new xdr.ScMapEntry({ key: signerName(credentialId), val: scvVec([scvSymbol('Secp256r1'), signed]) })])]);
}
