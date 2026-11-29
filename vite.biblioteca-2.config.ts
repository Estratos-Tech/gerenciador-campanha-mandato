import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { defineConfig } from 'vite';

/** Isolated fixture server: it never loads the real Firebase client. */
export default defineConfig({
  root: 'firebase-app',
  publicDir: '../public',
  plugins: [react(), { name: 'b2-isolate-relative-firebase-client', enforce: 'pre',
    resolveId(source, importer) {
      if (source === './firebase' && importer?.split('?')[0].endsWith('/lib/mandate-public-client.ts')) return fileURLToPath(new URL('./tests/fixtures/biblioteca-2-transport.ts', import.meta.url));
    },
    load(id) {
      if (id.split('?')[0] === fileURLToPath(new URL('./lib/firebase.ts', import.meta.url))) throw new Error('O cliente Firebase real não pode entrar na prévia B2.');
    },
  }, { name: 'b2-offline-page-routes', configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      const pathname = (request.url || '/').split('?')[0];
      if (request.headers.accept?.includes('text/html') && pathname !== '/' && !pathname.includes('.') && !pathname.startsWith('/@')) request.url = `/biblioteca-2-routes.html${(request.url || '').includes('?') ? '?' + request.url!.split('?')[1] : ''}`;
      next();
    });
  } }],
  css: { postcss: { plugins: [tailwindcss()] } },
  resolve: { alias: [
    { find: '@/lib/firebase', replacement: fileURLToPath(new URL('./tests/fixtures/biblioteca-2-transport.ts', import.meta.url)) },
    { find: 'firebase/functions', replacement: fileURLToPath(new URL('./tests/fixtures/biblioteca-2-transport.ts', import.meta.url)) },
    { find: 'firebase/firestore', replacement: fileURLToPath(new URL('./tests/fixtures/biblioteca-2-sdk.ts', import.meta.url)) },
    { find: 'firebase/auth', replacement: fileURLToPath(new URL('./tests/fixtures/biblioteca-2-sdk.ts', import.meta.url)) },
    { find: '@', replacement: fileURLToPath(new URL('.', import.meta.url)) },
  ] },
  build: { outDir: '../.local/biblioteca-2-fixtures', emptyOutDir: true, rolldownOptions: { input: {
    library: fileURLToPath(new URL('./firebase-app/biblioteca-2-dev.html', import.meta.url)),
    scenarios: fileURLToPath(new URL('./firebase-app/biblioteca-2-scenarios.html', import.meta.url)),
    routes: fileURLToPath(new URL('./firebase-app/biblioteca-2-routes.html', import.meta.url)),
  } } },
});
