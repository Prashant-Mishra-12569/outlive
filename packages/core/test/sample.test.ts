import { createHash, createPublicKey, verify } from 'node:crypto';
import { scValToNative, xdr } from '@stellar/stellar-sdk';
import { computeEntryAuthDigest } from 'smart-account-kit';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { candidateWallets, readSignedRescue } from '../src/index.js';
import { checkAnswer } from '../src/signature.js';
import sample from './samples/testnet-rescue.json' with { type: 'json' };

const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, 'hex'));
const publicKey = bytes(sample.publicKey);
const credentialId = bytes(sample.credentialId);
const challenge = bytes(sample.challenge);
const answer = {
  id: credentialId, authenticatorData: bytes(sample.authenticatorData),
  clientDataJSON: bytes(sample.clientDataJSON), signature: bytes(sample.signature),
};
const signedEntry = () => {
  const { credentials } = xdr.SorobanAuthorizationEntry.fromXdr(sample.signedApproval, 'base64');
  if (credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
  return credentials.address;
};

// These tests must also work on a computer without internet.
beforeAll(() => { vi.stubGlobal('fetch', () => { throw new Error('This test must not use the internet'); }); });
afterAll(() => { vi.unstubAllGlobals(); });

test('Node says the saved signature is real, without any of our code', () => {
  const part = (from: number) => Buffer.from(publicKey.slice(from, from + 32)).toString('base64url');
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: part(1), y: part(33) } });
  const signed = Buffer.concat([answer.authenticatorData, createHash('sha256').update(answer.clientDataJSON).digest()]);
  expect(verify('sha256', signed, key, answer.signature)).toBe(true);
  signed[0]! ^= 1;
  expect(verify('sha256', signed, key, answer.signature)).toBe(false);
});

test('our own check accepts it, and refuses it when any one part changes', async () => {
  const want = { credentialId, publicKey, challenge };
  await expect(checkAnswer(answer, want)).resolves.toHaveLength(64);
  const flip = (b: Uint8Array, at = b.length - 1) => b.map((x, i) => (i === at ? x ^ 1 : x));
  for (const changed of [
    { ...answer, id: flip(answer.id) },
    { ...answer, authenticatorData: flip(answer.authenticatorData) },
    { ...answer, signature: flip(answer.signature) },
    { ...answer, clientDataJSON: new Uint8Array(Buffer.from(Buffer.from(answer.clientDataJSON).toString().replace('"origin":"', '"origin":"x'))) },
  ]) await expect(checkAnswer(changed, want)).rejects.toThrow('This is not the passkey of this wallet.');
  await expect(checkAnswer(answer, { ...want, challenge: flip(challenge) })).rejects.toThrow('This is not the passkey of this wallet.');
});

test('the passkey signed exactly this rescue: this wallet, this amount, this new address', () => {
  const { plan } = readSignedRescue(sample.signedApproval, {
    networkPassphrase: sample.network, rescueContract: sample.rescueContract, to: sample.newWallet,
  });
  expect(plan).toMatchObject({ from: sample.oldWallet, to: sample.newWallet });
  expect(plan.moves.map((m) => String(m.amount))).toEqual([sample.movedStroops]);
  const { authDigest } = computeEntryAuthDigest(
    sample.network, sample.signedApproval, signedEntry().signatureExpirationLedger, [0, 0], 'preimage-v1',
  );
  expect(Buffer.from(authDigest).toString('hex')).toBe(sample.challenge);
});

test('the approval carries the saved signature, and the passkey leads to this wallet', async () => {
  const { signers } = scValToNative(signedEntry().signature) as { signers: Record<string, Uint8Array> };
  const raw = await checkAnswer(answer, { credentialId, publicKey, challenge });
  const [sent] = Object.values(signers);
  expect(Object.values(signers)).toHaveLength(1);
  expect(Buffer.from(sent!).includes(Buffer.from(raw))).toBe(true);
  expect(candidateWallets(credentialId, sample.network)).toContainEqual({ family: 'smart-account-kit', address: sample.oldWallet });
});
