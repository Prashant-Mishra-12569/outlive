// A real Chromium with a virtual passkey reader, for tests and demos.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };

/** Serves a folder on localhost until stop() is called. With onePage, every address without a file gets index.html. */
export async function serveFolder(folder, port, { onePage = false } = {}) {
  const server = createServer(async (req, res) => {
    let path = normalize(new URL(req.url, 'http://x').pathname).replace(/^[/\\]+/, '') || 'index.html';
    if (onePage && !path.includes('.')) path = 'index.html';
    try {
      const body = await readFile(join(folder, path));
      res.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, 'localhost', ok); });
  return {
    url: `http://localhost:${port}`,
    stop: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }),
  };
}

/** Opens Chromium with one unpacked extension loaded. */
export async function openBrowser(extension, { show = false } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'outlive-browser-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: !show,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 20_000 });
  return {
    context,
    extensionId: new URL(worker.url()).host,
    close: async () => { await context.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); },
  };
}

/** Adds a virtual passkey reader to a page. It says yes to every request. */
export async function addReader(context, page, credentials = []) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    },
  });
  const put = async (list) => {
    await cdp.send('WebAuthn.clearCredentials', { authenticatorId });
    for (const credential of list) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
  };
  await put(credentials);
  return { put, credentials: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials };
}

/** Uses the passkey of `site` from the given page, like the extension will. */
export function passkeyFrom(page, site) {
  return async (challenge, credentialId) => {
    await page.bringToFront();
    const answer = await page.evaluate(async ({ site: rpId, challenge: c, id }) => {
      const got = await navigator.credentials.get({
        publicKey: {
          challenge: new Uint8Array(c), rpId, userVerification: 'required', timeout: 20_000,
          ...(id && { allowCredentials: [{ type: 'public-key', id: new Uint8Array(id) }] }),
        },
      });
      const bytes = (b) => [...new Uint8Array(b)];
      return {
        id: bytes(got.rawId), signature: bytes(got.response.signature),
        authenticatorData: bytes(got.response.authenticatorData), clientDataJSON: bytes(got.response.clientDataJSON),
      };
    }, { site, challenge: [...challenge], id: credentialId && [...credentialId] });
    return Object.fromEntries(Object.entries(answer).map(([k, v]) => [k, new Uint8Array(v)]));
  };
}
