import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { oneSpelling } from '../../packages/ui/one-spelling';
import extension from '../extension/package.json' with { type: 'json' };

/** People download the extension from our page. It is the one that `npm run build` just made. */
const download: Plugin = {
  name: 'extension-download',
  apply: 'build',
  writeBundle: ({ dir }) => copyFileSync(join(import.meta.dirname, `../extension/dist/outliveextension-${extension.version}-chrome.zip`), join(dir!, 'outlive-extension.zip')),
};

export default defineConfig({
  plugins: [oneSpelling(), react(), download],
  define: { global: 'globalThis' },
  worker: { format: 'es', plugins: () => [oneSpelling()] },
  build: { chunkSizeWarningLimit: 2000 },
  // No other page may show ours inside itself. Online the same rule stands in public/vercel.json.
  preview: { host: 'localhost', port: 4180, strictPort: true, headers: { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" } },
});
