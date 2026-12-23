// Puts the small wallet website into demo/dist/wallet-site, ready to serve anywhere.
import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = `${here}dist/wallet-site`;
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [`${here}wallet-site/main.js`], bundle: true, format: 'esm', target: 'es2022', minify: true,
  outfile: `${out}/main.js`, define: { global: 'globalThis' }, legalComments: 'none',
});
cpSync(`${here}wallet-site/index.html`, `${out}/index.html`);
cpSync(`${here}../design/tokens.css`, `${out}/tokens.css`);
