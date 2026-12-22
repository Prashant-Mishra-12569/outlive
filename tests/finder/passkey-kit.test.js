// Compares our wallet finder with the official passkey-kit package.
// It lives apart from packages/core because passkey-kit needs an older SDK.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { PasskeyKit, deriveContractAddress } from 'passkey-kit';
import { candidateWallets } from '../../packages/core/src/passkey.js';

const NETWORKS = [
  'Test SDF Network ; September 2015',
  'Public Global Stellar Network ; September 2015',
];

for (const networkPassphrase of NETWORKS) {
  test(`same address as passkey-kit for 50 random passkeys: ${networkPassphrase}`, () => {
    // The deployer comes from the kit itself, not from our code. No network is used.
    const { deployerPublicKey } = new PasskeyKit({
      rpcUrl: 'https://soroban-testnet.stellar.org',
      networkPassphrase,
      walletWasmHash: '00'.repeat(32),
    });
    for (let i = 0; i < 50; i += 1) {
      const id = randomBytes(16 + (i % 49)); // passkey IDs come in many lengths
      const ours = candidateWallets(id, networkPassphrase).find((w) => w.family === 'passkey-kit');
      assert.equal(ours.address, deriveContractAddress(id, deployerPublicKey, networkPassphrase));
    }
  });
}
