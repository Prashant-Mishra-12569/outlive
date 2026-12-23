import { Stop } from './errors.js';
import type { AskPasskey } from './signature.js';

/** The browser does not say why: cancelled, too late, or no passkey for this site. */
export class NoPasskey extends Error {}
export class BadSiteName extends Error {}

const bytes = (b: ArrayBuffer) => new Uint8Array(b);

/** Uses the passkey of one site. Without a passkey name, the person chooses one. */
export function passkeyOf(host: string): (challenge: Uint8Array, id?: Uint8Array) => ReturnType<AskPasskey> {
  return async (challenge, id) => {
    let found: Credential | null;
    try {
      found = await navigator.credentials.get({
        publicKey: {
          challenge: new Uint8Array(challenge), rpId: host, userVerification: 'required', timeout: 180_000,
          ...(id && { allowCredentials: [{ type: 'public-key' as const, id: new Uint8Array(id) }] }),
        },
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'SecurityError') throw new BadSiteName(e.message);
      if (e instanceof DOMException && ['NotAllowedError', 'AbortError', 'TimeoutError'].includes(e.name)) throw new NoPasskey(e.message);
      throw e;
    }
    if (!(found instanceof PublicKeyCredential)) throw new Stop('WRONG_PASSKEY', 'The browser gave no passkey answer.');
    const { authenticatorData, clientDataJSON, signature } = found.response as AuthenticatorAssertionResponse;
    return {
      id: bytes(found.rawId), authenticatorData: bytes(authenticatorData),
      clientDataJSON: bytes(clientDataJSON), signature: bytes(signature),
    };
  };
}
