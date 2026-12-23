import { realpathSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Windows can write the same folder as c: and C:. With one spelling, React is never put in the page twice.
  root: realpathSync.native(import.meta.dirname),
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [react()],
  define: { global: 'globalThis' },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2000 },
  preview: { host: 'localhost', port: 4180, strictPort: true },
});
