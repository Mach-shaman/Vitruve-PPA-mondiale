import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { vitruveLocalBridgePlugin } from './server/viteLocalBridge.mjs';

const wbProxy = {
  '/api/wb': {
    target: 'https://api.worldbank.org',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/wb/, ''),
  },
};

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export default defineConfig({
  plugins: [react(), tailwindcss(), vitruveLocalBridgePlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    headers: securityHeaders,
    proxy: wbProxy,
  },
  preview: {
    host: '127.0.0.1',
    headers: securityHeaders,
    proxy: wbProxy,
  },
});
