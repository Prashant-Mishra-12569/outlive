// Puts the small wallet website into demo/dist/wallet-site, ready to serve anywhere.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = `${here}dist/wallet-site`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [`${here}wallet-site/main.js`], bundle: true, format: 'esm', target: 'es2022', minify: true,
  outfile: `${out}/main.js`, define: { global: 'globalThis' }, legalComments: 'none',
});
for (const file of ['index.html', 'style.css', 'icon.svg']) cpSync(`${here}wallet-site/${file}`, `${out}/${file}`);
