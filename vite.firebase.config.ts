import { fileURLToPath, URL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { defineConfig } from 'vite';

// Mirror Firebase Hosting's public homepage and SPA fallback in local previews.
function servePanelRoutes(req: IncomingMessage, _res: ServerResponse, next: () => void) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    const [pathname, query] = (req.url ?? '/').split('?');
    if (pathname !== '/' && !pathname.startsWith('/@') &&
        !pathname.startsWith('/__') && !pathname.split('/').pop()?.includes('.') &&
        req.headers.accept?.includes('text/html')) {
      req.url = query ? `/painel.html?${query}` : '/painel.html';
    }
  }
  next();
}

export default defineConfig({
  root: 'firebase-app',
  publicDir: '../public',
  css: { postcss: { plugins: [tailwindcss()] } },
  plugins: [
    react(),
    {
      name: 'mandato-prime-panel-routes',
      configureServer(server) {
        server.middlewares.use(servePanelRoutes);
      },
      configurePreviewServer(server) {
        server.middlewares.use(servePanelRoutes);
      },
    },
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  build: {
    outDir: '../firebase-dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        landing: fileURLToPath(new URL('./firebase-app/index.html', import.meta.url)),
        painel: fileURLToPath(new URL('./firebase-app/painel.html', import.meta.url)),
      },
    },
  },
});
