import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { candidateWallets, toStellarSignature } from '../src/index.js';

const TESTNET = 'Test SDF Network ; September 2015';
const HALF_N = 0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8n;
const s = (raw: Uint8Array) => BigInt('0x' + Buffer.from(raw.slice(32)).toString('hex'));

test('one passkey gives one address per toolkit, always the same', () => {
  const id = createHash('sha256').update('demo').digest();
  const [a, b] = candidateWallets(id, TESTNET);
  assert.match(a!.address, /^C[A-Z2-7]{55}$/);
  assert.notEqual(a!.address, b!.address);
  assert.deepEqual(candidateWallets(id, TESTNET), [a, b]);
});

test('testnet and mainnet addresses differ', () => {
  const id = new Uint8Array(32).fill(1);
  const main = candidateWallets(id, 'Public Global Stellar Network ; September 2015');
  assert.notEqual(main[0]!.address, candidateWallets(id, TESTNET)[0]!.address);
});

test('a real phone passkey leads to the wallet that its website showed', () => {
  // Made on a web address that we then deleted. See EVIDENCE.md.
  const id = new Uint8Array(Buffer.from('KvBXXDEM0QAINF_bvv-MPw', 'base64url'));
  assert.deepEqual(candidateWallets(id, TESTNET)[0], {
    family: 'smart-account-kit', address: 'CBSCG6ICLXNUY4HTD7U7QGJWTTOI5XGP7X56RH54OCI2UMYTDDGZVWEP',
  });
});

test('500 browser-style signatures all convert, stay valid and have low s', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  for (let i = 0; i < 500; i += 1) {
    const msg = Buffer.from(`message ${i}`);
    const raw = toStellarSignature(new Uint8Array(sign('sha256', msg, privateKey)));
    assert.equal(raw.length, 64);
    assert.ok(s(raw) <= HALF_N);
    const key = createPublicKey(publicKey.export({ type: 'spki', format: 'pem' }));
    assert.ok(verify('sha256', msg, { key, dsaEncoding: 'ieee-p1363' }, raw));
  }
});

test('garbage is refused', () => {
  for (const bad of [[], [0x30, 1, 2], [0x31, 0], [0x30, 4, 2, 1, 1, 9]]) {
    assert.throws(() => toStellarSignature(new Uint8Array(bad)));
  }
});
