import { xdr, type rpc } from '@stellar/stellar-sdk';
import { KNOWN_AUTH_DIGEST_SCHEMES, type AuthDigestScheme } from 'smart-account-kit';
import { view } from './connection.js';
import { Stop } from './errors.js';
import { codeOf, hex, instanceKey, isKnownCode, isSmartAccount } from './find.js';
import { kitCode, readKitSigner } from './passkey-kit.js';
import { ANOTHER_KEY, checkAnswer, type PasskeyAnswer } from './signature.js';

/** All that is needed to sign for the old wallet. */
export type Wallet = SmartAccount | KitWallet;
interface AnyWallet {
  address: string;
  /** Fingerprint of the code the wallet runs right now. */
  codeHash: string;
  publicKey: Uint8Array;
  credentialId: Uint8Array;
}
/** Made with Smart Account Kit. */
export interface SmartAccount extends AnyWallet {
  kind: 'smart-account-kit';
  scheme: AuthDigestScheme;
  /** The rule that lets this passkey approve anything by itself. */
  ruleId: number;
  verifier: string;
}
/** Made with passkey-kit. It checks the passkey by itself. */
export interface KitWallet extends AnyWallet {
  kind: 'passkey-kit';
  /** Anybody can replace the passkey in this old code. */
  open: boolean;
}

export const KEY_SIZE = 65;
export const MAX_RULE_ID = 15;
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export type WalletType = 'known' | 'unknown' | 'none';

/** Is there a contract at this address, and is it a passkey wallet that we can move tokens out of? */
export const walletType = async (server: Pick<rpc.Server, 'getLedgerEntries'>, address: string): Promise<WalletType> => (await readCode(server, address)).type;

/** The same, with the fingerprint of the code and the time of the answer. */
export async function readCode(
  server: Pick<rpc.Server, 'getLedgerEntries'>, address: string,
): Promise<{ type: WalletType; codeHash?: string; ledger: number }> {
  const { entries, latestLedger: ledger } = await server.getLedgerEntries(instanceKey(address));
  const [entry] = entries;
  if (!entry) return { type: 'none', ledger };
  const code = codeOf(entry);
  if (!code) return { type: 'unknown', ledger };
  const codeHash = hex(code);
  return { type: isKnownCode(codeHash) ? 'known' : 'unknown', codeHash, ledger };
}

/** Reads the wallet's code and finds the rule this passkey can use. */
export async function readWallet(
  server: Pick<rpc.Server, 'getContractInstance' | 'simulateTransaction' | 'getLatestLedger' | 'getLedgerEntries'>,
  networkPassphrase: string,
  address: string,
  credentialId: Uint8Array,
): Promise<Wallet> {
  const { executable } = await server.getContractInstance(address);
  const codeHash = executable.type === 'contractExecutableWasm' ? hex(executable.wasmHash.toBytes()) : 'none';
  const kit = kitCode(codeHash);
  if (kit) return { kind: 'passkey-kit', address, codeHash, credentialId, open: !!kit.open, publicKey: await readKitSigner(server, address, credentialId, kit) };
  const scheme = isSmartAccount(codeHash) ? KNOWN_AUTH_DIGEST_SCHEMES[codeHash] : undefined;
  // Guessing here would mean signing something we do not understand.
  if (!scheme) throw new Stop('UNKNOWN_WALLET_CODE', 'We found the wallet, but we do not know its type yet.', codeHash);

  const { sequence } = await server.getLatestLedger();
  // Almost every wallet uses rule 0. Look at the others only when it does not fit.
  for (const ids of [[0], Array.from({ length: MAX_RULE_ID }, (_, i) => i + 1)]) {
    const rules = await Promise.all(ids.map((id) =>
      view(server, networkPassphrase, address, 'get_context_rule', xdr.ScVal.scvU32(id))));
    for (const [i, rule] of rules.entries()) {
      const signer = usableSigner(rule, credentialId, sequence);
      if (signer) return { kind: 'smart-account-kit', address, codeHash, scheme, ruleId: ids[i]!, credentialId, ...signer };
    }
  }
  throw new Stop('UNSUPPORTED_RULES', 'This passkey cannot move the money by itself. The wallet has extra rules.');
}

/**
 * Is the passkey that just answered really the one inside this wallet? We ask this right after the first touch, so
 * that nobody goes on for nothing. In some old wallets a stranger can put another key in, and then we say so.
 */
export async function checkOwner(wallet: Wallet, answer: PasskeyAnswer, challenge: Uint8Array): Promise<Uint8Array> {
  try { return await checkAnswer(answer, { ...wallet, challenge }); } catch (e) {
    if (e instanceof Stop && e.code === 'WRONG_PASSKEY' && e.detail === ANOTHER_KEY && wallet.kind === 'passkey-kit') {
      throw new Stop('PASSKEY_REPLACED', 'The key inside this wallet is not the key of your passkey. Nothing moved.', wallet.codeHash);
    }
    throw e;
  }
}

/**
 * A rule we can use covers every call, has this passkey as its only signer,
 * has no extra policies and has not run out.
 */
export function usableSigner(
  rule: unknown, credentialId: Uint8Array, ledger: number,
): Pick<SmartAccount, 'verifier' | 'publicKey'> | undefined {
  if (typeof rule !== 'object' || rule === null) return undefined;
  const { context_type: type, signers, policies, valid_until: until } = rule as Record<string, unknown>;
  if (!Array.isArray(type) || type[0] !== 'Default') return undefined;
  if (!Array.isArray(policies) || policies.length > 0) return undefined;
  if (until !== undefined && until !== null && Number(until) < ledger + 100) return undefined;
  if (!Array.isArray(signers) || signers.length !== 1) return undefined;
  const [kind, verifier, keyData] = signers[0] as unknown[];
  if (kind !== 'External' || typeof verifier !== 'string' || !(keyData instanceof Uint8Array)) return undefined;
  if (!same(keyData.slice(KEY_SIZE), credentialId)) return undefined;
  return { verifier, publicKey: new Uint8Array(keyData.slice(0, KEY_SIZE)) };
}
