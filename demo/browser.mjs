// A real Chromium with a virtual passkey reader, for tests and demos.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { TransactionBuilder } from '@stellar/stellar-sdk';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };

/** Does any program answer on this port? "localhost" has two addresses, and a program may use only one of them. */
const isTaken = async (port) => (await Promise.all(['127.0.0.1', '::1'].map((host) => new Promise((ok) => {
  const line = connect({ host, port, timeout: 1000 });
  for (const [event, taken] of [['connect', true], ['error', false], ['timeout', false]]) line.once(event, () => { line.destroy(); ok(taken); });
})))).includes(true);

/**
 * Serves a folder on localhost until stop() is called. When another program uses the port, it takes a free one.
 * With onePage, every address without a file gets index.html.
 */
export async function serveFolder(folder, port, { onePage = false } = {}) {
  const server = createServer(async (req, res) => {
    let path = normalize(new URL(req.url, 'http://x').pathname).replace(/^[/\\]+/, '') || 'index.html';
    if (onePage && !path.includes('.')) path = 'index.html';
    try {
      const body = await readFile(join(folder, path));
      res.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });
  const listen = (at) => new Promise((ok, fail) => { server.once('error', fail); server.listen(at, 'localhost', ok); });
  // Some computers keep a port for themselves. Then nobody answers there, and it still cannot be used.
  // The extension only listens to our page on ports 4180 to 4189, so our page first tries the next ones.
  const wanted = Array.from({ length: onePage ? Math.max(1, 4190 - port) : 1 }, (_, i) => port + i);
  let ready = false;
  for (const at of wanted) if (!ready && !await isTaken(at)) ready = await listen(at).then(() => true, () => false);
  if (!ready) await listen(0);
  const used = server.address().port;
  return {
    url: `http://localhost:${used}`, port: used, moved: used !== port,
    stop: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }),
  };
}

/** Opens Chromium with one unpacked extension loaded. */
export async function openBrowser(extension, { show = false } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'outlive-browser-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: !show, slowMo: show ? 250 : 0,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 20_000 });
  return {
    context,
    extensionId: new URL(worker.url()).host,
    close: async () => { await context.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); },
  };
}

/**
 * Chrome asks the person before an extension may use a site, and no script can press that button. This gives the
 * same permission for one site on Chrome's own extensions page, so that the real extension build can be used.
 */
export async function allowSite({ context, extensionId }, origin) {
  const page = await context.newPage();
  await page.goto('chrome://extensions/');
  await page.evaluate(([id, site]) => chrome.developerPrivate.addHostPermission(id, site), [extensionId, origin]);
  await page.close();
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

/**
 * A stand-in for the wallet app Varial (formerly Freighter): it shares one address, signs what the page asks, and shows
 * the network that the person chose. Returns the list of networks it signed for, and a way to change the network.
 */
export async function addVarial(page, key, network) {
  const signedFor = [];
  await page.exposeFunction('signLikeVarial', (text, passphrase) => {
    signedFor.push(passphrase);
    const transaction = TransactionBuilder.fromXDR(text, passphrase);
    transaction.sign(key);
    return transaction.toXDR();
  });
  await page.addInitScript(([publicKey, passphrase]) => {
    globalThis.varialNetwork = passphrase;
    addEventListener('message', async ({ data }) => {
      if (data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return;
      const signedTransaction = data.type === 'SUBMIT_TRANSACTION' ? await globalThis.signLikeVarial(data.transactionXdr, data.networkPassphrase) : undefined;
      postMessage({ source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: data.messageId, isConnected: true, isAllowed: true, publicKey, signedTransaction, signerAddress: publicKey, networkDetails: { network: 'X', networkName: 'X', networkPassphrase: globalThis.varialNetwork } }, location.origin);
    });
  }, [key.publicKey(), network]);
  return { signedFor, shows: (now) => page.evaluate((n) => { globalThis.varialNetwork = n; }, now) };
}
