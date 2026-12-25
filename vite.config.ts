import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Fonts as files, not data: URLs, which the server's security policy blocks.
  build: { assetsInlineLimit: 0 },
  server: {
    // The page and the server look like one site, as they are once built.
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'http://localhost:8787', ws: true },
    },
    // Setting `deny` replaces Vite's defaults, so they are repeated here.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/**'] },
  },
});
