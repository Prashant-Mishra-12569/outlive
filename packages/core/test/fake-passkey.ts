import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import type { AskPasskey } from '../src/index.js';

/** A passkey in memory. It answers like a browser does. For tests only. */
export function memoryPasskey(site = 'wallet-that-died.com') {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const credentialId = new Uint8Array(randomBytes(16));
  const asked: Uint8Array[] = [];
  const ask: AskPasskey = async (challenge) => {
    asked.push(challenge);
    const clientDataJSON = Buffer.from(JSON.stringify({
      type: 'webauthn.get',
      challenge: Buffer.from(challenge).toString('base64url'),
      origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
      crossOrigin: false,
    }));
    const authenticatorData = Buffer.concat([createHash('sha256').update(site).digest(), Buffer.from([0x1d, 0, 0, 0, 0])]);
    const signed = Buffer.concat([authenticatorData, createHash('sha256').update(clientDataJSON).digest()]);
    return { id: credentialId, authenticatorData, clientDataJSON, signature: sign('sha256', signed, privateKey) };
  };
  return {
    credentialId,
    publicKey: new Uint8Array([4, ...Buffer.from(x!, 'base64url'), ...Buffer.from(y!, 'base64url')]),
    ask,
    asked,
  };
}
