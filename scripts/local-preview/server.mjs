import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildReadOnlyBackend } from './backend.mjs';
import { createLocalApi } from './real-api.mjs';
import { createChatSimulationApi } from './chat-simulation.mjs';
import { createProtectedInlabsCredentials } from './protected-inlabs-credentials.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { port: { type: 'string', default: '4175' } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Porta da prévia inválida.');
const origin = `http://127.0.0.1:${port}`;
const backend=await buildReadOnlyBackend(root);
const localApi = createLocalApi(backend, { origin, loadBackend: () => buildReadOnlyBackend(root), credentials: createProtectedInlabsCredentials() });
const chatApi=createChatSimulationApi(backend,{origin});
const firebaseStub = '\0preview:firebase';
const callableStub = '\0preview:callable';
const csp = `default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:${port}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'self'; object-src 'none'; form-action 'none'; base-uri 'self'`;
const server = await createServer({
  logLevel: 'warn', clearScreen: false,
  configFile: false, envFile: false, root: resolve(root, 'scripts/local-preview'),
  cacheDir: resolve(root, 'node_modules/.cache/mandato-monitor-vite'),
  css: { postcss: { plugins: [tailwindcss()] } },
  resolve: { alias: [
    { find: '@', replacement: root },
    { find: /^tailwindcss$/, replacement: resolve(root, 'node_modules/tailwindcss/index.css') },
    { find: /^tw-animate-css$/, replacement: resolve(root, 'node_modules/tw-animate-css/dist/tw-animate.css') },
    { find: /^shadcn\/tailwind\.css$/, replacement: resolve(root, 'node_modules/shadcn/dist/tailwind.css') },
  ] },
  plugins: [react(), {
    name: 'isolated-visual-test', enforce: 'pre',
    configureServer(server) { server.middlewares.use(chatApi); server.middlewares.use(localApi); },
    resolveId(source, importer) {
      if (source === 'firebase/functions') return callableStub;
      if (/\/lib\/firebase(?:\.ts)?$/.test(source.replaceAll('\\', '/')) ||
          source === '@/lib/firebase' || source === './firebase' && /\/lib\//.test((importer || '').replaceAll('\\', '/'))) return firebaseStub;
      if (source.startsWith('firebase/')) throw new Error('Firebase bloqueado na prévia isolada.');
    },
    load(id) {
      if (id === firebaseStub) return 'export const functions = Object.freeze({}), auth = Object.freeze({currentUser:null});';
      if (id === callableStub) return 'export const httpsCallable = (_, name) => async data => ({data: await window.__previewInvoke(name, data)});';
    },
  }],
  server: { host: '127.0.0.1', port, strictPort: true,
    watch: { ignored: ['**/.local/**', '**/*-debug.log', '**/functions/lib/**', '**/firebase-dist/**'] },
    fs: { allow: [root] }, headers: { 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' } },
});
await server.listen();
console.log(`Prévia com consultas reais: ${origin} — somente leitura, sem Firebase, banco ou e-mail.`);
