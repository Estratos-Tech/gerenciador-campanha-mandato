const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');

if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '') ||
    process.env.GCLOUD_PROJECT !== 'demo-mandato-governance')
  throw Error('Somente emulador demo em loopback.');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { listMandatoPlatformTenants } = require('../lib/mandato-platform');
const db = getFirestore(initializeApp({ projectId: 'demo-mandato-governance' }));

const options = { enabled: true, cursorKey: randomBytes(32) };
const actor = 'list-platform-actor';
const otherActor = 'list-platform-other-actor';
const role = { active: true, role: 'admin', platformRole: 'platform_admin' };
const actorRef = db.doc(`users/${actor}`);
const otherRef = db.doc(`users/${otherActor}`);
const tenantA = db.doc('tenants/list-platform-a');
const tenantB = db.doc('tenants/list-platform-b');
const tenantC = db.doc('tenants/list-platform-c');
const unrecognized = db.doc('tenants/list-platform-unknown');
const missing = db.doc('tenants/list-platform-missing');
const fixtures = [actorRef, otherRef, tenantA, tenantB, tenantC, unrecognized, missing];

before(async () => {
  const batch = db.batch();
  batch.set(actorRef, role);
  batch.set(otherRef, { ...role, accessScope: 'full', tenantId: tenantC.id });
  batch.set(tenantA, { status: 'active', revision: 2, clientName: 'Legacy fixture',
    branding: { displayName: ' Gabinete A ', internal: 'synthetic-private' },
    email: 'synthetic@example.invalid', serviceValue: 123, ownerUserId: actor, integration: 'synthetic-private' });
  batch.set(tenantB, { status: 'onboarding', clientName: 'Gabinete B' });
  batch.set(tenantC, { status: 'paused', revision: -5 });
  batch.set(unrecognized, { status: 'unexpected' });
  batch.set(missing, { clientName: 'Sem status' });
  await batch.commit();
});
after(async () => {
  const batch = db.batch();
  for (const ref of fixtures) batch.delete(ref);
  try { await batch.commit(); } finally { await db.terminate(); }
});

const list = (patch = {}, uid = actor, config = options) =>
  listMandatoPlatformTenants(db, uid, { version: 1, action: 'listTenants', ...patch }, config);
const reason = (code, value) => error => error.code === code && error.details?.reason === value;

test('plataforma lista três estados reconhecidos com DTO mínimo e revisões legadas nulas', async () => {
  const before = await tenantA.get();
  assert.deepEqual(await list(), {
    items: [
      { id: tenantA.id, displayName: 'Gabinete A', status: 'active', revision: 2 },
      { id: tenantB.id, displayName: 'Gabinete B', status: 'onboarding', revision: null },
      { id: tenantC.id, displayName: tenantC.id, status: 'paused', revision: null },
    ],
    nextCursor: null,
  });
  assert.deepEqual((await list({ status: 'paused' }, otherActor)).items.map(item => item.id), [tenantC.id]);
  assert.ok((await tenantA.get()).updateTime.isEqual(before.updateTime));
});

test('plataforma pagina em ordem estável com cursor e página final', async () => {
  const first = await list({ pageSize: 1 });
  assert.deepEqual(first.items.map(item => item.id), [tenantA.id]);
  assert.equal(typeof first.nextCursor, 'string');
  const rest = await list({ pageSize: 2, cursor: first.nextCursor });
  assert.deepEqual(rest.items.map(item => item.id), [tenantB.id, tenantC.id]);
  assert.equal(rest.nextCursor, null);
});

test('plataforma recusa cursor adulterado, de outro operador, filtro ou chave', async () => {
  const { nextCursor } = await list({ pageSize: 1 });
  const [id, signature] = nextCursor.split('.');
  const changed = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
  const bad = reason('invalid-argument', 'INVALID_REQUEST');
  await assert.rejects(list({ cursor: `${id}.${changed}` }), bad);
  await assert.rejects(list({ cursor: nextCursor }, otherActor), bad);
  await assert.rejects(list({ cursor: nextCursor, status: 'active' }), bad);
  await assert.rejects(list({ cursor: nextCursor }, actor, { ...options, cursorKey: randomBytes(32) }), bad);
});

test('plataforma revalida a âncora quando ela sai do filtro', async () => {
  await tenantB.update({ status: 'active' });
  try {
    const page = await list({ status: 'active', pageSize: 1 });
    assert.equal(typeof page.nextCursor, 'string');
    await tenantA.update({ status: 'paused' });
    await assert.rejects(list({ status: 'active', cursor: page.nextCursor }),
      reason('invalid-argument', 'INVALID_REQUEST'));
  } finally {
    await tenantA.update({ status: 'active' });
    await tenantB.update({ status: 'onboarding' });
  }
});

test('plataforma revalida autorização antes de continuar uma página', async () => {
  const { nextCursor } = await list({ pageSize: 1 });
  try {
    for (const patch of [{ active: false }, { platformRole: 'tenant_admin' },
      { accessScope: 'territory_agenda' }, { role: 'leader' }]) {
      await actorRef.set({ ...role, ...patch });
      await assert.rejects(list({ cursor: nextCursor }), reason('permission-denied', 'ACTION_FORBIDDEN'));
    }
    await assert.rejects(list({}, 'absent-platform-actor'), reason('permission-denied', 'ACTION_FORBIDDEN'));
    await assert.rejects(listMandatoPlatformTenants(db, undefined, {}, options), reason('unauthenticated', 'AUTH_REQUIRED'));
  } finally {
    await actorRef.set(role);
  }
});

test('plataforma bloqueia serviço desligado e rejeita parâmetros fora do contrato', async () => {
  const unavailable = reason('failed-precondition', 'POLICY_UNAVAILABLE');
  await assert.rejects(list({}, actor, {}), unavailable);
  await assert.rejects(list({}, actor, { enabled: true, cursorKey: randomBytes(16) }), unavailable);
  const bad = reason('invalid-argument', 'INVALID_REQUEST');
  for (const patch of [{ status: 'unknown' }, { pageSize: 0 }, { pageSize: 51 }, { pageSize: '1' },
    { cursor: '../foreign' }, { tenantId: tenantA.id }, { action: 'createActivation' }, { version: 2 }])
    await assert.rejects(list(patch), bad);
});
