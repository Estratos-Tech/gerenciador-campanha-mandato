const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');

if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '') ||
    process.env.GCLOUD_PROJECT !== 'demo-mandato-governance')
  throw Error('Somente emulador demo em loopback.');
const { bootstrapTenantIsolation } = require('../lib/index');
const { migrateLegacyTenantIsolation } = require('../lib/legacy-tenant-isolation');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore();

const tenantId = 'legacy-isolation-test';
const foreign = 'legacy-isolation-foreign';
const actorUid = 'legacy-isolation-admin';
const actor = { role: 'admin', platformRole: 'platform_admin', active: true, accessScope: 'full' };
const actorRef = db.doc(`users/${actorUid}`);
const tenant = db.doc(`tenants/${tenantId}`);
const financeSource = db.doc('financeSettings/current');
const financeDestination = db.doc(`financeSettings/${tenantId}--current`);
const options = { actorUid, tenantId, collections: ['isolationTestSources'],
  tenantSeed: { status: 'active', systemMode: 'campaign' } };
const migrate = (patch = {}) => migrateLegacyTenantIsolation(db, { ...options, ...patch });
const audits = () => db.collection('auditLogs').where('tenantId', '==', tenantId).get();

afterEach(async () => {
  const snapshots = await Promise.all(['isolationTestSources', 'isolationTestPeople']
    .map(name => db.collection(name).get()));
  const logs = await audits();
  const batch = db.batch();
  for (const ref of [tenant, financeSource, financeDestination, actorRef,
    db.doc('users/legacy-test-profile'), db.doc('users/c02-test-profile')]) batch.delete(ref);
  for (const snapshot of [...snapshots, logs]) for (const doc of snapshot.docs) batch.delete(doc.ref);
  await batch.commit();
});
after(() => db.terminate());

test('isolamento histórico protege autorização no serviço e na Callable', async () => {
  const source = db.doc('isolationTestSources/a');
  await source.set({ type: 'leader' });
  for (const patch of [{ active: false }, { platformRole: 'tenant_admin' }, { role: 'leader' },
    { accessScope: 'territory_agenda' }]) {
    await actorRef.set({ ...actor, ...patch });
    await assert.rejects(migrate(), { code: 'permission-denied' });
  }
  await actorRef.set(actor);
  await assert.rejects(bootstrapTenantIsolation.run({
    auth: { uid: actorUid, token: { email: 'synthetic@example.invalid' } }, data: {},
  }), { code: 'permission-denied' });
  assert.equal((await tenant.get()).exists, false);
  assert.equal((await source.get()).get('tenantId'), undefined);
  assert.equal((await audits()).size, 0);
});

test('isolamento histórico preserva tenant, vínculos, perfis protegidos e finanças já existentes', async () => {
  const seeds = {
    'isolationTestSources/a': { type: 'leader' },
    'isolationTestSources/b': { tenantId: foreign },
    'isolationTestSources/c': { tenantId: ['ambiguous'] },
    'isolationTestSources/d': { tenantId: '   ' },
    'users/legacy-test-profile': { role: 'leader', tenantId: null },
    'users/c02-test-profile': { role: 'leader', policyVersion: 1, tenantId: null },
  };
  await actorRef.set(actor);
  await tenant.set({ status: 'paused', systemMode: 'mandate' });
  await financeSource.set({ label: 'Legacy fixture' });
  await financeDestination.set({ tenantId, label: 'Current fixture' });
  for (const [path, data] of Object.entries(seeds)) await db.doc(path).set(data);

  const first = await migrate();
  assert.deepEqual(first, { ok: true, tenantId, updated: 2, alreadyTagged: 1, skipped: 4 });
  assert.deepEqual((await tenant.get()).data(), { status: 'paused', systemMode: 'mandate' });
  assert.equal((await financeDestination.get()).get('label'), 'Current fixture');
  assert.equal((await actorRef.get()).get('tenantId'), undefined);
  for (const path of ['isolationTestSources/b', 'isolationTestSources/c', 'isolationTestSources/d', 'users/c02-test-profile'])
    assert.deepEqual((await db.doc(path).get()).data(), seeds[path]);
  for (const path of ['isolationTestSources/a', 'users/legacy-test-profile'])
    assert.equal((await db.doc(path).get()).get('tenantId'), tenantId);
  assert.equal((await migrate()).updated, 0);
  assert.equal((await audits()).size, 1);
});

test('isolamento histórico cria configuração ausente apenas a partir da origem compatível', async () => {
  await actorRef.set(actor);
  await financeSource.set({ tenantId: foreign, label: 'Foreign fixture' });
  await migrate({ collections: ['financeSettings'] });
  assert.equal((await tenant.get()).get('status'), 'active');
  assert.equal((await financeDestination.get()).exists, false);
  await financeSource.set({ label: 'Legacy fixture' });
  await migrate({ collections: ['financeSettings'] });
  assert.equal((await financeDestination.get()).get('label'), 'Legacy fixture');
  assert.equal((await financeDestination.get()).get('tenantId'), tenantId);
  assert.equal((await audits()).size, 2);
});

test('isolamento histórico pagina por ID e usa o vínculo atual no momento da leitura', async () => {
  await actorRef.set(actor);
  const batch = db.batch();
  for (let i = 0; i < 103; i++) batch.set(db.doc(`isolationTestSources/row-${String(i).padStart(3, '0')}`), {});
  await batch.commit();
  const changed = db.doc('isolationTestSources/row-102');
  const run = db.runTransaction;
  let calls = 0;
  db.runTransaction = async function(...args) {
    if (++calls === 3) await changed.update({ tenantId: foreign });
    return run.apply(db, args);
  };
  try {
    const result = await migrate();
    assert.equal(result.updated, 102);
    assert.equal(result.alreadyTagged, 1);
    assert.equal((await changed.get()).get('tenantId'), foreign);
    assert.equal((await db.collection('isolationTestSources').where('tenantId', '==', tenantId).get()).size, 102);
  } finally {
    db.runTransaction = run;
  }
});

test('isolamento histórico para após revogação e repetição preserva as páginas já confirmadas', async () => {
  await actorRef.set(actor);
  const first = db.doc('isolationTestSources/a');
  const second = db.doc('isolationTestPeople/a');
  await first.set({});
  await second.set({});
  const run = db.runTransaction;
  let calls = 0;
  db.runTransaction = async function(...args) {
    if (++calls === 3) await actorRef.update({ active: false });
    return run.apply(db, args);
  };
  const collections = ['isolationTestSources', 'isolationTestPeople'];
  try {
    await assert.rejects(migrate({ collections }), e =>
      e.code === 'unavailable' && e.details?.reason === 'LEGACY_ISOLATION_INCOMPLETE');
    assert.equal((await first.get()).get('tenantId'), tenantId);
    assert.equal((await second.get()).get('tenantId'), undefined);
    assert.equal((await audits()).size, 0);
  } finally {
    db.runTransaction = run;
  }
  const before = await first.get();
  await actorRef.set(actor);
  assert.equal((await migrate({ collections })).updated, 1);
  assert.ok((await first.get()).updateTime.isEqual(before.updateTime));
  assert.equal((await second.get()).get('tenantId'), tenantId);
});
