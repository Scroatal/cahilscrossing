import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  build: { rollupOptions: { input: {
    game: fileURLToPath(new URL('./index.html', import.meta.url)),
    fleet: fileURLToPath(new URL('./fleet.html', import.meta.url)),
    assets: fileURLToPath(new URL('./assets.html', import.meta.url)),
  } } },
  server: {
    host: '0.0.0.0', port: 5173, strictPort: true,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
      '/api': { target: 'http://127.0.0.1:8787' },
    },
  },
  preview: {
    host: '0.0.0.0', port: 5173, strictPort: true,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
      '/api': { target: 'http://127.0.0.1:8787' },
    },
  },
});
