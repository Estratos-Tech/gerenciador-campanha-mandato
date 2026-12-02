require('./helpers/integration-network.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { handleLegislativeResearch } = require('../lib/legislative-research');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore(), tenant = 'retired-research-' + Date.now(), uid = tenant + '-user';
before(async () => {
  await db.collection('users').doc(uid).set({ active: true, role: 'admin', tenantId: tenant });
  await db.collection('tenants').doc(tenant).set({ status: 'active' });
});
after(() => db.terminate());

test('histórico, gravação e análise persistida ficam aposentados sem criar documento de pesquisa', async () => {
  for (const researchAction of ['history', 'get', 'search', 'analyze']) {
    await assert.rejects(handleLegislativeResearch({ auth: { uid }, data: { tenantId: tenant, researchAction, topic: 'transporte', searchId: 'untrusted' } }), { code: 'failed-precondition' });
  }
  const root = db.collection('legislativeResearchClients').doc(tenant);
  assert.equal((await root.get()).exists, false);
  assert.equal((await root.collection('searches').get()).empty, true);
});

test('catálogo sob demanda continua disponível sem histórico ou entregas', async () => {
  const result = await handleLegislativeResearch({ auth: { uid }, data: { tenantId: tenant, researchAction: 'officialSources' } });
  assert.ok(result.sources.includes('dou'));
  assert.equal((await db.collection('legislativeResearchClients').doc(tenant).get()).exists, false);
  assert.equal((await db.collection('legislativeMonitors').doc(tenant).get()).exists, false);
  await assert.rejects(handleLegislativeResearch({ data: { researchAction: 'history' } }), { code: 'unauthenticated' });
});
