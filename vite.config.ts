import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      // Yandex serves /sdk.js from the uploaded archive. In local dev we proxy
      // the official SDK file instead of downloading it into the repository.
      '/sdk.js': {
        target: 'https://sdk.games.s3.yandex.net',
        changeOrigin: true,
        secure: true,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
