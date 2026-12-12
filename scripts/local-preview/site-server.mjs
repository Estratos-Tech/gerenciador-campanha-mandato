import { createServer, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildReadOnlyBackend } from './backend.mjs';
import { createSiteApis } from './site-chat-api.mjs';
import { createProtectedGeminiCredentials } from './protected-gemini-credentials.mjs';
import { createProtectedInlabsCredentials } from './protected-inlabs-credentials.mjs';
import { createSiteResearchAuthorization } from './site-auth.mjs';
import { resolveFirebaseConfig } from '../../lib/firebase-config.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { values } = parseArgs({ options: { port: { type: 'string', default: '5174' }, 'chat-mode':{type:'string',default:'gemini'} } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Porta inválida.');
const origin = `http://127.0.0.1:${port}`;
const env = loadEnv('development', fileURLToPath(new URL('../../firebase-app', import.meta.url)), 'VITE_');
const { firebaseConfig } = resolveFirebaseConfig({ ...env, DEV: true }, '127.0.0.1');
const authorizeResearch = createSiteResearchAuthorization({ ...firebaseConfig, fetcher: globalThis.fetch });
process.env.VITE_LOCAL_RESEARCH = 'true';
process.env.VITE_LOCAL_CHAT = 'true';
const backend=await buildReadOnlyBackend(root);
const {api,chatApi}=createSiteApis(backend,{origin,mode:values['chat-mode'],firebaseConfig,credentials:createProtectedGeminiCredentials(),inlabsCredentials:createProtectedInlabsCredentials(),authorizeResearch});
const server = await createServer({
  configFile: fileURLToPath(new URL('../../vite.firebase.config.ts', import.meta.url)),
  cacheDir: fileURLToPath(new URL('../../node_modules/.cache/mandato-site-vite', import.meta.url)),
  logLevel: 'warn', clearScreen: false,
  plugins: [{ name: 'authenticated-local-research', configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/__preview/')) return next();
      if (req.url.split('?')[0].startsWith('/__preview/chat')||req.url.split('?')[0].startsWith('/__preview/gemini')) return chatApi(req,res,next);
      if (req.url.split('?')[0] !== '/__preview/research') { res.statusCode = 404; return res.end(); }
      return api(req, res, next);
    });
  } }],
  server: { host: '127.0.0.1', port, strictPort: true,
    watch: { ignored: ['**/.local/**', '**/*-debug.log', '**/functions/lib/**', '**/firebase-dist/**'] },
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  },
});
await server.listen();
console.log(`Site integrado: ${origin}/pesquisa-legislativa — login HML, consultas locais sem persistência.`);
