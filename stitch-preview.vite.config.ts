import { defineConfig, type Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { legacyPreviewPlugin } from './scripts/legacy-preview-plugin';

// Keep the integrated Stitch entry at / without changing the production landing.
function stitchRootEntry(): Plugin {
  const route = (req: IncomingMessage, _res: ServerResponse, next: () => void) => {
    const [pathname, query] = (req.url ?? '/').split('?');
    if (['GET', 'HEAD'].includes(req.method ?? '') && req.headers.accept?.includes('text/html') &&
        !pathname.startsWith('/@') && !pathname.startsWith('/__') &&
        (!pathname.split('/').pop()?.includes('.') || pathname === '/index.html'))
      req.url = `/stitch-shell-preview.html${query ? `?${query}` : ''}`;
    next();
  };
  return { name: 'stitch-root-entry', configureServer(server) { server.middlewares.use(route); },
    configurePreviewServer(server) { server.middlewares.use(route); } };
}

export default defineConfig(({ mode }) => ({
  root: import.meta.dirname + '/firebase-app',
  publicDir: import.meta.dirname + '/public',
  server: { host: '127.0.0.1', port: 5178, strictPort: true, fs: { allow: [import.meta.dirname] } },
  plugins: [stitchRootEntry(), legacyPreviewPlugin(), react()],
  resolve: { alias: [...(mode === 'test' ? [{ find: '@/lib/firebase', replacement: import.meta.dirname + '/firebase-app/stitch-test-firebase.ts' }] : []), { find: '@', replacement: import.meta.dirname }] },
  define: { __STITCH_BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  css: { postcss: { plugins: [tailwindcss()] } },
  build: {
    outDir: '/tmp/stitch-stage2-build',
    emptyOutDir: true,
    rollupOptions: { input: import.meta.dirname + '/firebase-app/stitch-shell-preview.html' },
  },
}));
