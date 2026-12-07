const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const endpoint = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || process.env.GCLOUD_PROJECT !== 'demo-mandato-governance')
  throw Error('Somente emulador demo em loopback.');

const { bootstrapAdmin } = require('../lib/index');
const { initializeLegacyPlatformAdmin } = require('../lib/legacy-platform-bootstrap');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore();
const first = {
  uid: 'bootstrap-test-first',
  name: 'Synthetic administrator',
  email: 'bootstrap@example.invalid',
  tenantId: 'bootstrap-test-tenant',
};
const second = { ...first, uid: 'bootstrap-test-second' };
const firstRef = db.collection('users').doc(first.uid);
const secondRef = db.collection('users').doc(second.uid);
const marker = db.doc('platformBootstrap/initialAdmin');

afterEach(async () => {
  const batch = db.batch();
  for (const ref of [firstRef, secondRef, marker]) batch.delete(ref);
  await batch.commit();
});
after(() => db.terminate());

function rejectReason(reason) {
  return error => error.code === 'failed-precondition' && error.details?.reason === reason;
}

test('bootstrap: cria primeiro perfil e marcador em uma única confirmação, com repetição sem escrita', async () => {
  assert.deepEqual(await initializeLegacyPlatformAdmin(db, first), { ok: true });
  const original = await firstRef.get();
  const established = await marker.get();
  assert.equal(original.get('platformRole'), 'platform_admin');
  assert.equal(original.get('active'), true);
  assert.equal(established.get('uid'), first.uid);
  assert.equal(established.get('origin'), 'created');
  assert.equal(established.get('email'), undefined);
  assert.ok(original.get('createdAt').isEqual(established.get('establishedAt')));
  assert.deepEqual(await initializeLegacyPlatformAdmin(db, first), { ok: true });
  assert.ok((await firstRef.get()).updateTime.isEqual(original.updateTime));
  assert.ok((await marker.get()).updateTime.isEqual(established.updateTime));
});

test('bootstrap: reconhece administrador anterior preservando todo o perfil existente', async () => {
  const existing = { role: 'admin', platformRole: 'platform_admin', active: true,
    accessScope: 'full', tenantId: 'existing-tenant', policyVersion: 1 };
  await firstRef.set(existing);
  const before = await firstRef.get();
  assert.deepEqual(await initializeLegacyPlatformAdmin(db, first), { ok: true });
  assert.deepEqual((await firstRef.get()).data(), existing);
  assert.ok((await firstRef.get()).updateTime.isEqual(before.updateTime));
  assert.equal((await marker.get()).get('origin'), 'existing');
});

test('bootstrap: recusa reativação, promoção e ampliação de escopo de perfil existente', async () => {
  const allowed = { role: 'admin', platformRole: 'platform_admin', active: true, accessScope: 'full' };
  for (const patch of [{ active: false }, { platformRole: 'tenant_admin' }, { role: 'leader' }, { accessScope: 'territory_agenda' }]) {
    const profile = { ...allowed, ...patch };
    await firstRef.set(profile);
    await assert.rejects(initializeLegacyPlatformAdmin(db, first), rejectReason('BOOTSTRAP_PROFILE_REQUIRES_REVIEW'));
    assert.deepEqual((await firstRef.get()).data(), profile);
    assert.equal((await marker.get()).exists, false);
  }
});

test('bootstrap: exige base de perfis vazia para iniciar e marcador impede recriar perfil removido', async () => {
  await secondRef.set({ active: true, role: 'leader' });
  await assert.rejects(initializeLegacyPlatformAdmin(db, first), rejectReason('BOOTSTRAP_ALREADY_INITIALIZED'));
  assert.equal((await firstRef.get()).exists, false);
  await secondRef.delete();
  await initializeLegacyPlatformAdmin(db, first);
  await firstRef.delete();
  await assert.rejects(initializeLegacyPlatformAdmin(db, first), rejectReason('BOOTSTRAP_PROFILE_REQUIRES_REVIEW'));
  await assert.rejects(initializeLegacyPlatformAdmin(db, second), rejectReason('BOOTSTRAP_ALREADY_INITIALIZED'));
  assert.equal((await firstRef.get()).exists, false);
  assert.equal((await secondRef.get()).exists, false);
});

test('bootstrap: duas iniciações concorrentes confirmam um único UID', async () => {
  const outcomes = await Promise.allSettled([
    initializeLegacyPlatformAdmin(db, first),
    initializeLegacyPlatformAdmin(db, second),
  ]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.ok(rejectReason('BOOTSTRAP_ALREADY_INITIALIZED')(outcomes.find(result => result.status === 'rejected').reason));
  const profiles = await db.getAll(firstRef, secondRef);
  const saved = profiles.filter(profile => profile.exists);
  assert.equal(saved.length, 1);
  assert.equal((await marker.get()).get('uid'), saved[0].id);
});

test('bootstrap: Callable continua recusando identidade fora da autorização legada', async () => {
  await assert.rejects(bootstrapAdmin.run({ auth: { uid: first.uid, token: { email: first.email } }, data: {} }),
    { code: 'permission-denied' });
  assert.equal((await marker.get()).exists, false);
  assert.equal((await firstRef.get()).exists, false);
});

test('bootstrap: marcador é privado até para administrador de plataforma', async () => {
  await initializeLegacyPlatformAdmin(db, first);
  const { initializeApp, deleteApp } = require('../../node_modules/firebase/app');
  const { getFirestore: clientFirestore, connectFirestoreEmulator, doc, getDoc, setDoc } =
    require('../../node_modules/firebase/firestore');
  const app = initializeApp({ projectId: 'demo-mandato-governance' }, 'bootstrap-rules-client');
  try {
    const client = clientFirestore(app);
    connectFirestoreEmulator(client, '127.0.0.1', Number(endpoint.split(':')[1]), {
      mockUserToken: { sub: first.uid, email: first.email },
    });
    const ref = doc(client, marker.path);
    await assert.rejects(getDoc(ref), { code: 'permission-denied' });
    await assert.rejects(setDoc(ref, { uid: second.uid }), { code: 'permission-denied' });
  } finally {
    await deleteApp(app);
  }
});
