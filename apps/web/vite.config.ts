import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  define: { global: 'globalThis' },
  build: { chunkSizeWarningLimit: 2000 },
  preview: { host: 'localhost', port: 4180, strictPort: true },
});
