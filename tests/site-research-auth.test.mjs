import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSiteResearchAuthorization } from '../scripts/local-preview/site-auth.mjs';

const projectId = 'campanha-ulissis-lima-hml';
const request = { headers: { authorization: 'Bearer synthetic-token' } };
const data = { tenantId: 'tenant-a', researchAction: 'officialSources' };
const field = value => typeof value === 'boolean' ? { booleanValue: value } : { stringValue: value };
function setup(profile = { active: true, role: 'admin', tenantId: 'tenant-a' }, tenant = { status: 'active' }) {
  const calls = [];
  const authorize = createSiteResearchAuthorization({ projectId, apiKey: 'synthetic-public-key', fetcher: async (input, init) => {
    const url = new URL(input); calls.push({ url, init });
    if (url.hostname === 'identitytoolkit.googleapis.com') return Response.json({ users: [{ localId: 'user-a' }] });
    const value = url.pathname.includes('/users/') ? profile : tenant;
    return Response.json({ fields: Object.fromEntries(Object.entries(value).map(([key, value]) => [key, field(value)])) });
  } });
  return { authorize, calls };
}

test('o site local valida identidade HML e lê perfil e tenant, sem operação de escrita no Firestore', async () => {
  const { authorize, calls } = setup();
  assert.equal(await authorize(request, data), 'tenant-a:user-a');
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url.hostname, 'identitytoolkit.googleapis.com');
  assert.equal(JSON.parse(calls[0].init.body).idToken, 'synthetic-token');
  for (const { url, init } of calls.slice(1)) {
    assert.equal(url.hostname, 'firestore.googleapis.com'); assert.equal(init.method, 'GET');
    assert.equal(init.headers.Authorization, 'Bearer synthetic-token');
  }
});
test('recusa sessão ausente, outro tenant, perfil territorial e cliente pausado', async () => {
  const missing = setup(); await assert.rejects(missing.authorize({ headers: {} }, data)); assert.equal(missing.calls.length, 0);
  await assert.rejects(setup().authorize(request, { ...data, tenantId: 'tenant-b' }));
  await assert.rejects(setup({ active: true, role: 'admin', tenantId: 'tenant-a', accessScope: 'territory_agenda' }).authorize(request, data));
  await assert.rejects(setup(undefined, { status: 'paused' }).authorize(request, data));
});
test('identidade recusada não consulta perfil; encerrar consulta própria permite liberação após revogação', async () => {
  let calls = 0;
  const authorize = createSiteResearchAuthorization({ projectId, apiKey: 'synthetic', fetcher: async () => { calls++; return new Response('', { status: 401 }); } });
  await assert.rejects(authorize(request, data)); assert.equal(calls, 1);
  const close = setup({ active: false });
  assert.equal(await close.authorize(request, { ...data, researchAction: 'officialClose' }), 'tenant-a:user-a');
  assert.equal(close.calls.length, 1);
});
test('a configuração de prévia do site recusa produção', () => {
  assert.throws(() => createSiteResearchAuthorization({ projectId: 'campanha-ulissis-lima', apiKey: 'synthetic' }));
});
test('erro do transporte de identidade não expõe o corpo ou o token na resposta local', async () => {
  const authorize = createSiteResearchAuthorization({ projectId, apiKey: 'synthetic', fetcher: async () => { throw Error('synthetic-private-provider-detail'); } });
  await assert.rejects(authorize(request, data), error => error.httpStatus === 403 && !error.message.includes('synthetic-private-provider-detail'));
});
