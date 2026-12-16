const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { initializeApp } = require('firebase-admin/app');
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore();
const { setupV2 } = require('./helpers/mandato-v2-fixture.cjs');
const { handleMandateTerritoryPublic } = require('../lib/mandate-public');
after(() => db.terminate());

test('mapa e foto exigem grant C02 efetivo antes e depois da consulta externa', async () => {
  const fixture = await setupV2(db);
  const profile = await fixture.custom('territory-' + randomUUID(), ['politica.territorio.read']);
  const uid = await fixture.user([profile]);
  let calls = 0;
  const query = async input => { calls++; return { rows: [{ id: input.action }] }; };
  for (const action of ['politicians', 'photo']) {
    const result = await handleMandateTerritoryPublic(db, uid, fixture.tenant, { action, uf: 'df' }, query);
    assert.equal(result.rows[0].id, action);
  }
  assert.equal(calls, 2);
  await assert.rejects(handleMandateTerritoryPublic(db, fixture.b, fixture.tenant, { action: 'politicians', uf: 'df' }, query), { code: 'permission-denied' });
  assert.equal(calls, 2);
  await assert.rejects(handleMandateTerritoryPublic(db, uid, 'other-tenant', { action: 'photo', uf: 'df' }, query), { code: 'permission-denied' });
  assert.equal(calls, 2);
  await assert.rejects(handleMandateTerritoryPublic(db, uid, fixture.tenant, { action: 'politicians', uf: 'df' }, async () => {
    await fixture.root.collection('profiles').doc(profile).update({ permissionIds: [] });
    await fixture.root.update({ policyRevision: 2 });
    return { rows: [{ id: 'revoked' }] };
  }), { code: 'permission-denied' });
});

test('consulta pública legada v1 mantém o comportamento autenticado anterior', async () => {
  const tenant = randomUUID(), uid = randomUUID();
  await db.doc(`tenants/${tenant}`).set({ status: 'active', systemMode: 'mandate' });
  await db.doc(`users/${uid}`).set({ active: true, role: 'admin', accessScope: 'full', tenantId: tenant });
  const result = await handleMandateTerritoryPublic(db, uid, tenant, { action: 'politicians', uf: 'sp' }, async () => ({ rows: [{ id: 'legacy' }] }));
  assert.equal(result.rows[0].id, 'legacy');
});
