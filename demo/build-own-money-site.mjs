// Puts our private real-money copy of Tea Caddy into demo/dist/own-money-site. Only we use it, once, for our own
// 5 XLM. Without "real" it is the same site for the test network, to try the whole story first.
//
//   node build-own-money-site.mjs          test money
//   node build-own-money-site.mjs real     real money
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), real = process.argv[2] === 'real';
const out = `${here}dist/own-money-site${real ? '-real' : ''}`;
const RPC = real ? ['https://mainnet.sorobanrpc.com', 'https://rpc.lightsail.network', 'https://soroban-rpc.mainnet.stellar.gateway.fm'] : ['https://soroban-testnet.stellar.org'];
/** The passkey checker of Smart Account Kit on each network. CHECKER is only for our private test network. */
const checker = process.env.CHECKER ?? (real ? 'CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR' : 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [`${here}own-money-site/main.js`], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: `${out}/main.js`, legalComments: 'none',
  define: { global: 'globalThis', __REAL__: String(real), __RPC__: JSON.stringify(RPC), __CHECKER__: JSON.stringify(checker) },
});
const words = {
  __CONNECTIONS__: RPC.join(' '), __MONEY__: real ? 'Real money' : 'Test money', __START__: '5',
  __WARNING__: real ? 'This is real money. Beta, not audited. If the passkey is lost, the 5 XLM are lost.' : 'This is test money. Beta, not audited.',
};
writeFileSync(`${out}/index.html`, readFileSync(`${here}own-money-site/index.html`, 'utf8').replace(/__[A-Z]+__/g, (name) => words[name]));
for (const file of ['style.css', 'icon.svg']) cpSync(`${here}wallet-site/${file}`, `${out}/${file}`);
cpSync(`${here}own-money-site/own.css`, `${out}/own.css`);
// Search engines stay out, nobody can show the page inside another one, and the address with its ending goes to nobody.
writeFileSync(`${out}/robots.txt`, 'User-agent: *\nDisallow: /\n');
writeFileSync(`${out}/vercel.json`, `${JSON.stringify({ headers: [{ source: '/(.*)', headers: [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'Cache-Control', value: 'no-store' },
] }] }, null, 2)}\n`);
