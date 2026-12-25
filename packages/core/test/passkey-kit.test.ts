import { Address, Keypair, Networks, StrKey, hash, scValToNative, xdr } from '@stellar/stellar-sdk';
import { describe, expect, test } from 'vitest';
import { checkOwner, planRescue, readSignedRescue, signRescue, type KitWallet } from '../src/index.js';
import { KIT_CODES, approvalMessage, readKitSigner, signerEntries, usableKitSigner, type KitCode } from '../src/passkey-kit.js';
import { memoryPasskey } from './fake-passkey.js';

const { scvVec, scvSymbol, scvBytes, scvVoid, scvU32, scvU64, scvMap } = xdr.ScVal;
const at = (name: string) => StrKey.encodeContract(hash(new TextEncoder().encode(name)));
const wallet = at('old wallet'), rescueContract = at('rescue'), token = at('token'), to = Keypair.random().publicKey();
const passkey = memoryPasskey(), now = { ledger: 1000, time: 1_800_000_000 };
const limited = scvMap([new xdr.ScMapEntry({ key: Address.fromString(token).toScVal(), val: scvVoid() })]);
const signer = (until: xdr.ScVal, limits: xdr.ScVal, key = passkey.publicKey) => scvVec([scvSymbol('Secp256r1'), scvBytes(key), until, limits]);
const one = (v: xdr.ScVal) => scvVec([v]);
const [bare, wrapped, seconds] = (['bare', 'wrapped', 'seconds'] as const).map((layout): KitCode => ({ layout })) as [KitCode, KitCode, KitCode];

describe('the passkey inside a wallet of passkey-kit', () => {
  const reads = (value: xdr.ScVal, code: KitCode) => usableKitSigner(value, code, now) !== undefined;

  test('both old layouts and the new one, each only with its own code', () => {
    const [old, later] = [signer(scvVoid(), one(scvMap([]))), signer(one(scvVoid()), one(scvVoid()))];
    expect([bare, wrapped, seconds].map((c) => reads(old, c))).toEqual([true, false, false]);
    expect([bare, wrapped, seconds].map((c) => reads(later, c))).toEqual([false, true, true]);
    expect(usableKitSigner(later, wrapped, now)).toEqual(passkey.publicKey);
    // An empty list is "no limits" in the old codes, and "nothing at all" in the new ones.
    expect([wrapped, seconds].map((c) => reads(signer(one(scvVoid()), one(scvMap([]))), c))).toEqual([true, false]);
  });

  test('a passkey that has run out, or soon will, is a no', () => {
    const ends = (n: number) => [signer(scvU32(n), one(scvMap([]))), signer(one(scvU32(n)), one(scvVoid()))] as const;
    expect([reads(ends(999)[0], bare), reads(ends(999)[1], wrapped), reads(ends(1050)[1], wrapped)]).toEqual([false, false, false]);
    expect([reads(ends(5000)[0], bare), reads(ends(5000)[1], wrapped)]).toEqual([true, true]);
    const second = (n: number) => reads(signer(one(scvU64(BigInt(n))), one(scvVoid())), seconds);
    expect([second(now.time - 1), second(now.time + 60), second(now.time + 3600)]).toEqual([false, false, true]);
    // A ledger where seconds belong, and the other way round, is not guessed.
    expect(reads(ends(5000)[1], seconds)).toBe(false);
    expect(reads(signer(one(scvU64(2_000_000_000n)), one(scvVoid())), wrapped)).toBe(false);
  });

  test('a passkey with limits, another kind of key, or anything strange is a no', () => {
    for (const code of [bare, wrapped, seconds]) {
      const until = code === bare ? scvVoid() : one(scvVoid());
      expect(reads(signer(until, one(limited)), code)).toBe(false);
      expect(reads(signer(until, one(scvVoid()), new Uint8Array(65)), code)).toBe(false);
      expect(reads(signer(until, one(scvVoid()), new Uint8Array(64).fill(4)), code)).toBe(false);
      for (const strange of [scvVoid(), scvVec([]), scvVec([scvSymbol('Ed25519'), until, one(scvVoid())]), scvVec([scvSymbol('Policy'), scvBytes(passkey.publicKey), until, one(scvVoid())])]) expect(reads(strange, code)).toBe(false);
    }
  });

  const stellar = (kept: { forSomeTime?: [xdr.ScVal, number]; forGood?: [xdr.ScVal, number] }) => ({
    getLatestLedger: async () => ({ closeTime: String(Math.floor(Date.now() / 1000)) }),
    getLedgerEntries: async (...keys: xdr.LedgerKey[]) => {
      expect(keys.map((k) => k.toXdr('base64'))).toEqual(signerEntries(wallet, passkey.credentialId).map((k) => k.toXdr('base64')));
      return {
        latestLedger: 1000,
        entries: [kept.forSomeTime, kept.forGood].flatMap((e, i) => (e ? [{ key: keys[i]!, liveUntilLedgerSeq: e[1], val: { type: 'contractData', contractData: { val: e[0] } } }] : [])),
      };
    },
  }) as never;
  const good = signer(one(scvVoid()), one(scvVoid()));

  test('it is read from the memory of the wallet, also when it sleeps there', async () => {
    const read = (kept: Parameters<typeof stellar>[0]) => readKitSigner(stellar(kept), wallet, passkey.credentialId, wrapped);
    await expect(read({ forGood: [good, 5000] })).resolves.toEqual(passkey.publicKey);
    await expect(read({ forGood: [good, 0] })).resolves.toEqual(passkey.publicKey);
    // What was kept for some time only is gone after that time. While it lives, the wallet uses it first.
    await expect(read({ forSomeTime: [good, 5000] })).resolves.toEqual(passkey.publicKey);
    await expect(read({ forSomeTime: [good, 999] })).rejects.toMatchObject({ code: 'PASSKEY_REMOVED' });
    await expect(read({ forSomeTime: [signer(one(scvVoid()), one(limited)), 5000], forGood: [good, 5000] })).rejects.toMatchObject({ code: 'UNSUPPORTED_RULES' });
    await expect(read({})).rejects.toMatchObject({ code: 'PASSKEY_REMOVED' });
  });
});

describe('the approval of a wallet of passkey-kit', () => {
  const plan = planRescue({ networkPassphrase: Networks.TESTNET, rescueContract, from: wallet, to, moves: [{ token, amount: 7n }] }, now.time);
  const old: KitWallet = { kind: 'passkey-kit', address: wallet, codeHash: 'b62f', open: true, publicKey: passkey.publicKey, credentialId: passkey.credentialId };
  const server = { getLatestLedger: async () => ({ sequence: 1000 }) } as never;

  test('the passkey signs the message of Stellar itself, and the answer stands in one map', async () => {
    const signed = await signRescue(server, plan, old, passkey.ask);
    expect(readSignedRescue(signed, { networkPassphrase: Networks.TESTNET, rescueContract, to }).plan).toEqual(plan);
    const entry = xdr.SorobanAuthorizationEntry.fromXdr(signed, 'base64');
    expect(passkey.asked.at(-1)).toEqual(approvalMessage(entry, Networks.TESTNET));
    expect(approvalMessage(entry, Networks.PUBLIC)).not.toEqual(approvalMessage(entry, Networks.TESTNET));
    if (entry.credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
    const { signature } = entry.credentials.address;
    const map = signature.type === 'scvVec' && signature.vec?.length === 1 && signature.vec[0]!.type === 'scvMap' ? signature.vec[0]!.map! : [];
    expect(map).toHaveLength(1);
    expect(map[0]!.key.toXdr('base64')).toBe(scvVec([scvSymbol('Secp256r1'), scvBytes(passkey.credentialId)]).toXdr('base64'));
    const [kind, answer] = scValToNative(map[0]!.val) as [string, Record<string, Uint8Array>];
    expect(kind).toBe('Secp256r1');
    expect(Object.keys(answer)).toEqual(['authenticator_data', 'client_data_json', 'signature']);
    expect(answer.signature).toHaveLength(64);
  });

  test('when a stranger has replaced the key, we say exactly that, and nothing is approved', async () => {
    const taken = { ...old, publicKey: memoryPasskey().publicKey };
    await expect(signRescue(server, plan, taken, passkey.ask)).rejects.toMatchObject({ code: 'PASSKEY_REPLACED' });
    // A stranger can also leave something there that is no key at all.
    const rubbish = new Uint8Array(65).fill(7); rubbish[0] = 4;
    await expect(signRescue(server, plan, { ...old, publicKey: rubbish }, passkey.ask)).rejects.toMatchObject({ code: 'PASSKEY_REPLACED' });
    // Already after the first touch, before anybody chooses tokens.
    const challenge = new Uint8Array(32).fill(3), answer = await passkey.ask(challenge, passkey.credentialId);
    await expect(checkOwner(taken, answer, challenge)).rejects.toMatchObject({ code: 'PASSKEY_REPLACED' });
    await expect(checkOwner(old, answer, challenge)).resolves.toHaveLength(64);
    // Another passkey that answers is only another passkey.
    const other = memoryPasskey();
    await expect(checkOwner(old, await other.ask(challenge, other.credentialId), challenge)).rejects.toMatchObject({ code: 'WRONG_PASSKEY' });
  });
});

test('ten codes, and every one has a file that the Rust tests use', async () => {
  const { readdirSync } = await import('node:fs');
  const files = readdirSync(new URL('../../../tests/rescue/wallet-codes', import.meta.url)).flatMap((f) => /^passkey-kit-([0-9a-f]{64})\.wasm$/.exec(f)?.[1] ?? []);
  expect(Object.keys(KIT_CODES).sort()).toEqual(files.sort());
  expect(files).toHaveLength(10);
});
