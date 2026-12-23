import { copyFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import extension from '../extension/package.json' with { type: 'json' };

/** People download the extension from our page. It is the one that `npm run build` just made. */
const download: Plugin = {
  name: 'extension-download',
  apply: 'build',
  writeBundle: ({ dir }) => copyFileSync(join(import.meta.dirname, `../extension/dist/outliveextension-${extension.version}-chrome.zip`), join(dir!, 'outlive-extension.zip')),
};

export default defineConfig({
  // Windows can write the same folder as c: and C:. With one spelling, React is never put in the page twice.
  root: realpathSync.native(import.meta.dirname),
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [react(), download],
  define: { global: 'globalThis' },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2000 },
  preview: { host: 'localhost', port: 4180, strictPort: true },
});
