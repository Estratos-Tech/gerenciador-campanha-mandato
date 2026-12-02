import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

async function client(dev, local) {
  const result = await build({ entryPoints: ['lib/research-api.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
    define: { 'import.meta.env.DEV': JSON.stringify(dev), 'import.meta.env.VITE_LOCAL_RESEARCH': JSON.stringify(local) },
    plugins: [{ name: 'synthetic-firebase', setup(builder) {
      builder.onResolve({ filter: /^(?:@\/lib\/firebase|firebase\/functions)$/ }, args => ({ path: args.path, namespace: 'synthetic' }));
      builder.onLoad({ filter: /.*/, namespace: 'synthetic' }, args => ({ contents: args.path === 'firebase/functions'
        ? 'export const httpsCallable=()=>async data=>({data:globalThis.__siteClient.callable(data)});'
        : 'export const auth=globalThis.__siteClient.auth, functions={};' }));
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}#${crypto.randomUUID()}`);
}
test('produção mantém a Callable mesmo com flag local presente; não envia token ao endpoint local', async () => {
  globalThis.__siteClient = { auth: { currentUser: null }, callable: data => ({ remote: true, action: data.action }) };
  const { requestResearch } = await client(false, 'true');
  assert.deepEqual(await requestResearch({ action: 'legislativeResearch' }), { remote: true, action: 'legislativeResearch' });
});
test('o site local exige sessão e encaminha a consulta com token ao mesmo host', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.__siteClient = { auth: { currentUser: null }, callable: () => { throw Error('Remote callable forbidden'); } };
  try {
    const { requestResearch } = await client(true, 'true');
    await assert.rejects(requestResearch({}), /Entre/);
    globalThis.__siteClient.auth.currentUser = { getIdToken: async () => 'synthetic-token' };
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/__preview/research'); assert.equal(init.method, 'POST');
      assert.equal(init.headers.Authorization, 'Bearer synthetic-token');
      assert.deepEqual(JSON.parse(init.body), { tenantId: 'tenant-a' });
      return Response.json({ sources: ['camara'] });
    };
    assert.deepEqual(await requestResearch({ tenantId: 'tenant-a' }), { sources: ['camara'] });
    globalThis.fetch = async () => Response.json({ error: 'Acesso negado.' }, { status: 403 });
    await assert.rejects(requestResearch({}), /Acesso negado/);
  } finally { globalThis.fetch = originalFetch; delete globalThis.__siteClient; }
});
