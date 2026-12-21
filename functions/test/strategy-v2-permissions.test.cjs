const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sdk, projectId, load, store } = require('./helpers/credential-fixtures.cjs');
const { v2ReadProfile, v2SystemProfilePermissions } = require('../lib/mandato-policy-v2');
const { systemProfileSeedV2 } = require('../lib/mandato-migration-v2');
const { MANDATO_PROFILES } = require('../lib/mandato-policy');
const { readMandatoPlanCeiling } = require('../lib/mandato-plan-entitlements');
const { V2_PERMISSIONS } = require('../lib/mandato-permission-catalog');

process.env.GCLOUD_PROJECT = projectId;
delete process.env.GOOGLE_CLOUD_PROJECT;
delete process.env.FIREBASE_CONFIG;
delete process.env.FIRESTORE_EMULATOR_HOST;

const read = 'politica.estrategias.read';
const write = 'politica.estrategias.write';
const analyze = 'politica.estrategias.analyze';

test('perfil legislativo C02 recebe as três ações e aceita snapshots anteriores', () => {
  const tenantId = 'tenant-strategy-v2';
  const seeded = systemProfileSeedV2(tenantId).find(p => p.id === 'assessor_legislativo');
  assert.deepEqual([read, write, analyze].every(id => seeded.permissionIds.includes(id)), true);
  const legacy = [...MANDATO_PROFILES.assessor_legislativo].sort();
  const previous = [...new Set([...legacy, 'legislativo.planos-eleitorais.read'])].sort();
  for (const permissionIds of [legacy, previous, seeded.permissionIds]) {
    const profile = v2ReadProfile('assessor_legislativo', { ...seeded, permissionIds }, tenantId);
    assert.deepEqual(profile.permissionIds, seeded.permissionIds);
  }
  assert.deepEqual(v2SystemProfilePermissions('gestor_gabinete').includes(read), false);
  for (const id of [read, write, analyze])
    assert.equal(V2_PERMISSIONS.find(permission => permission.id === id).areaId, 'legislative');
  assert.throws(() => v2ReadProfile('assessor_legislativo', { ...seeded, permissionIds: [...legacy, 'politica.estrategias.read'].sort() }, tenantId));
});

test('teto efetivo C10 inclui Estratégias sem reescrever o termo histórico', async () => {
  const terms = [{ effectiveCompetence: '2000-01', planId: 'current', permissionIds: ['legislativo.proposicoes.read'] }];
  const db = { doc: path => path };
  const plan = { status: 'active', revision: 2, permissionIds: ['politica.recepcao.manage'] };
  const tx = { get: async path => ({ data: () => path === 'mandatoPlans/current' ? plan : { terms } }) };
  const ceiling = await readMandatoPlanCeiling(db, tx, 'tenant-strategy-v2', { platformBillingVersion: 1 });
  for (const action of [read, write, analyze]) assert.ok(ceiling.has(action));
  assert.ok(ceiling.has('politica.recepcao.manage'));
  assert.equal(ceiling.has('politica.recepcao.history.read'), false);
  assert.equal(ceiling.has('politica.eventos.ata.read'), false);
  assert.equal(ceiling.has('politica.eventos.ata.write'), false);
  assert.deepEqual(terms[0].permissionIds, ['legislativo.proposicoes.read']);
});

function fixture(permissionIds = [read]) {
  const f = store();
  const tenantId = 'tenant-strategy-v2';
  const uid = 'member-strategy-v2';
  f.docs.set(`users/${uid}`, {
    tenantId, governanceTenantId: tenantId, policyVersion: 2, active: true,
    revision: 1, profileIds: ['strategy-profile'], role: 'admin',
  });
  f.docs.set(`tenants/${tenantId}`, { status: 'active', systemMode: 'mandate' });
  f.docs.set(`mandatoGovernance/${tenantId}`, {
    policyVersion: 2, catalogVersion: 2, state: 'ready', legacyConverged: true,
    policyRevision: 1, revision: 1, managerCount: 1, profileCount: 6,
    delegablePermissionIds: [read, write, analyze].sort(),
  });
  f.docs.set(`mandatoGovernance/${tenantId}/profiles/strategy-profile`, {
    schemaVersion: 2, tenantId, name: 'Estratégia', nameKey: 'estratégia',
    kind: 'custom', status: 'active', revision: 1, permissionIds: [...permissionIds].sort(),
  });
  const api = load('instagram-analytics', {
    'firebase-admin/app': { getApps: () => [{}] },
    'firebase-admin/firestore': { ...sdk('firebase-admin/firestore'), getFirestore: () => f.db },
    'firebase-functions/v2/scheduler': { onSchedule: (_options, run) => ({ run }) },
  });
  const call = (action, data = {}) => api.handleCampaignStrategy({ auth: { uid }, data: { action, ...data } });
  const instagram = (action, data = {}) => api.handleInstagramAnalytics({ auth: { uid }, data: { action, ...data } });
  return { ...f, api, call, instagram, tenantId, uid };
}

test('C02 lê Estratégias sem transformar papel legado admin em permissão de escrita', async () => {
  const f = fixture();
  const overview = await f.call('bootstrap');
  assert.deepEqual(overview.strategies, []);
  assert.equal((await f.instagram('status')).connected, false);
  await assert.rejects(f.call('saveStrategy', { title: 'Sem grant' }), { code: 'permission-denied' });
  await assert.rejects(f.call('strategyOverviewChat', { message: 'Analisar' }), { code: 'permission-denied' });
  await assert.rejects(f.instagram('beginOauth'), { code: 'permission-denied' });
  assert.equal(f.writes.length, 0);
});

test('C02 revalida grants e tenant em cada operação de Estratégias', async () => {
  const f = fixture([read, write]);
  const saved = await f.call('saveStrategy', { title: 'Plano autorizado', objective: 'Teste' });
  assert.equal(saved.strategy.title, 'Plano autorizado');
  await assert.rejects(f.call('strategyChat', { strategyId: saved.strategy.id, message: 'Analisar' }), { code: 'permission-denied' });
  f.docs.set('campaignStrategies/foreign-strategy', { tenantId: 'other-tenant', title: 'Outro gabinete' });
  await assert.rejects(f.call('strategyMessages', { strategyId: 'foreign-strategy' }), { code: 'not-found' });
  f.docs.get(`mandatoGovernance/${f.tenantId}/profiles/strategy-profile`).permissionIds = [read];
  await assert.rejects(f.call('saveStrategy', { title: 'Após revogação' }), { code: 'permission-denied' });
});

test('C02 mantém conexão OAuth fechada enquanto callback e snapshots usam política legada', async () => {
  const f = fixture([read, 'gabinete.integracoes.read', 'gabinete.integracoes.manage']);
  await assert.rejects(f.instagram('beginOauth'), { code: 'failed-precondition' });
  await assert.rejects(f.instagram('completeOauth', { code: 'x', state: 'x' }), { code: 'failed-precondition' });
  await assert.rejects(f.instagram('disconnect'), { code: 'failed-precondition' });
  assert.equal(f.writes.length, 0);
});
