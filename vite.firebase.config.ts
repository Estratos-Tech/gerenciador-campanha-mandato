import { fileURLToPath, URL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import { legacyPreviewPlugin } from './scripts/legacy-preview-plugin';
import tailwindcss from '@tailwindcss/postcss';
import { defineConfig, loadEnv } from 'vite';
import { resolveFirebaseConfig } from './lib/firebase-config.mjs';
import { resolveAppCheckSiteKey } from './lib/firebase-app-check-config.mjs';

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

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('./firebase-app', import.meta.url)), 'VITE_');
  resolveFirebaseConfig({ ...env, DEV: command === 'serve' });
  // A published bundle must not defer a missing App Check key until the first protected request.
  resolveAppCheckSiteKey(env.VITE_APP_CHECK_SITE_KEY, { required: command === 'build' });
  return {
  root: 'firebase-app',
  cacheDir: '../node_modules/.vite-fns',
  publicDir: '../public',
  css: { postcss: { plugins: [tailwindcss()] } },
  plugins: [
    legacyPreviewPlugin(),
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
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('.', import.meta.url)) },
      { find: /^tailwindcss$/, replacement: fileURLToPath(new URL('./node_modules/tailwindcss/index.css', import.meta.url)) },
      { find: /^tw-animate-css$/, replacement: fileURLToPath(new URL('./node_modules/tw-animate-css/dist/tw-animate.css', import.meta.url)) },
      { find: /^shadcn\/tailwind\.css$/, replacement: fileURLToPath(new URL('./node_modules/shadcn/dist/tailwind.css', import.meta.url)) },
    ],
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
  };
});
