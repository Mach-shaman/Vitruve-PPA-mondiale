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

export default defineConfig({
  plugins: [react(), tailwindcss(), vitruveLocalBridgePlugin()],
  server: {
    port: 5173,
    strictPort: false,
    proxy: wbProxy,
  },
  preview: {
    proxy: wbProxy,
  },
});
