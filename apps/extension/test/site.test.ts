import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { checkSite, readSite, type Site } from '../src/site';

test('what people type becomes one exact address', () => {
  const wallet = { host: 'my-wallet.vercel.app', url: 'https://my-wallet.vercel.app/', permission: 'https://my-wallet.vercel.app/*' };
  for (const typed of [
    'my-wallet.vercel.app', ' My-Wallet.vercel.app ', 'https://my-wallet.vercel.app/login?x=1', 'http://my-wallet.vercel.app',
  ]) expect(readSite(typed)).toEqual(wallet);
  expect(readSite('localhost:4173')).toEqual({ host: 'localhost', url: 'http://localhost:4173/', permission: 'http://localhost/*' });
});

test('nothing else is accepted, and never more than one address', () => {
  for (const typed of [
    '', ' ', 'wallet', '*', '*.com', 'https://*/*', '127.0.0.1', '[::1]', 'wallet.com:8443', 'me:pw@wallet.com', 'two words.com',
    'javascript:alert(1)', 'file:///c:/x', 'chrome://settings',
  ]) expect(readSite(typed), typed).toBeUndefined();
});

let server: Server;
let at: (path: string) => Site;
beforeAll(async () => {
  server = createServer((req, res) => {
    const path = req.url!.slice(1);
    if (path === 'slow') return;
    if (path === 'move') { res.writeHead(302, { location: 'https://example.invalid/' }).end(); return; }
    res.writeHead(Number(path)).end();
  });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  const { port } = server.address() as AddressInfo;
  at = (path) => ({ host: 'x', url: `http://127.0.0.1:${port}/${path}`, permission: '' });
});
afterAll(() => { server.closeAllConnections(); server.close(); });

test('a site that works, or sends you on, still answers', async () => {
  expect(await checkSite(at('200'))).toEqual({ kind: 'up' });
  expect(await checkSite(at('move'))).toEqual({ kind: 'up' });
});
test('an error is shown with its number', async () => {
  for (const status of [402, 404, 500]) expect(await checkSite(at(String(status)))).toEqual({ kind: 'error', status });
});
test('no answer in time, or no such name, is silence', async () => {
  expect(await checkSite(at('slow'), fetch, 200)).toEqual({ kind: 'silent' });
  expect(await checkSite({ host: 'x', url: 'https://wallet.invalid/', permission: '' })).toEqual({ kind: 'silent' });
});
