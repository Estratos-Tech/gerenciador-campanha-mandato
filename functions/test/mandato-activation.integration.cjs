const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const endpoint = process.env.FIRESTORE_EMULATOR_HOST || '';
const projectId = 'demo-mandato-governance';
if (!/^127\.0\.0\.1:\d+$/.test(endpoint) || process.env.GCLOUD_PROJECT !== projectId)
  throw Error('Somente emulador demo em loopback.');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { handleMandatoActivation } = require('../lib/mandato-activation');
const { handleMandatoOnboarding } = require('../lib/mandato-onboarding');
const db = getFirestore(initializeApp({ projectId }));
const root = 'mandatoActivation/v1';
const key = randomBytes(32);
let next = 0;
const deny = (code, reason) => error => error.code === code && error.details?.reason === reason;

async function fixture() {
  const serial = ++next;
  const admin = { uid: `activation-platform-${serial}` };
  const recipient = { uid: `activation-recipient-${serial}`, email: 'synthetic@example.invalid', emailVerified: true };
  const adminRef = db.doc(`users/${admin.uid}`);
  await adminRef.set({ active: true, role: 'admin', platformRole: 'platform_admin' });
  let time = Date.parse('2026-12-03T12:00:00Z');
  let calls = 0;
  const options = { enabled: true, recipientKey: key, now: () => time,
    resolveIdentity: async (source, id) => {
      calls++;
      return { source, id, name: 'Autor sintético', uf: 'DF', party: 'FIX' };
    } };
  const creation = { action: 'createActivation', operationId: randomUUID(),
    identity: { source: 'camara', id: String(900000 + serial) }, recipient: recipient.email, expiresInHours: 1 };
  const call = (actor, request, extra = {}) => handleMandatoActivation(db, actor, { version: 1, ...request }, { ...options, ...extra });
  return { admin, adminRef, recipient, creation, call, calls: () => calls, advance: ms => { time += ms; } };
}
after(() => db.terminate());

test('ativação: criação, consulta e repetição não persistem ou devolvem de novo o token', async () => {
  const f = await fixture();
  const first = await f.call(f.admin, f.creation);
  const repeat = await f.call(f.admin, f.creation);
  const inspected = await f.call(f.admin, { action: 'inspectOperation', operationId: f.creation.operationId });
  assert.equal(f.calls(), 1);
  assert.equal(first.resourceId, repeat.resourceId);
  assert.equal(first.invitationId, repeat.invitationId);
  assert.equal(repeat.token, undefined);
  assert.equal(inspected.token, undefined);
  assert.equal(inspected.invitationState, 'pending');
  const saved = (await db.doc(`${root}/invitations/${first.invitationId}`).get()).data();
  assert.equal(saved.tokenHash, createHash('sha256').update(first.token).digest('hex'));
  assert.equal(JSON.stringify(saved).includes(first.token), false);
  assert.equal(JSON.stringify(saved).includes(f.recipient.email), false);
  assert.equal((await db.doc(`tenants/${first.resourceId}`).get()).get('status'), 'onboarding');
  await assert.rejects(f.call(f.admin, { ...f.creation, expiresInHours: 2 }), deny('aborted', 'IDEMPOTENCY_CONFLICT'));
});

test('ativação: negativa global é anterior ao catálogo, duplicidade concorrente confirma um gabinete', async () => {
  const f = await fixture();
  await f.adminRef.update({ platformRole: 'tenant_admin' });
  await assert.rejects(f.call(f.admin, f.creation), deny('permission-denied', 'ACTION_FORBIDDEN'));
  assert.equal(f.calls(), 0);
  await f.adminRef.update({ platformRole: 'platform_admin' });
  const results = await Promise.allSettled([
    f.call(f.admin, f.creation), f.call(f.admin, { ...f.creation, operationId: randomUUID() }),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok(deny('already-exists', 'OFFICIAL_IDENTITY_ALREADY_BOUND')(results.find(r => r.status === 'rejected').reason));
  const legacyId = String(Number(f.creation.identity.id) + 9000);
  await db.collection('tenants').add({ parliamentarian: { source: 'camara', id: Number(legacyId) } });
  await assert.rejects(f.call(f.admin, { ...f.creation, operationId: randomUUID(),
    identity: { source: 'camara', id: legacyId } }), deny('already-exists', 'OFFICIAL_IDENTITY_ALREADY_BOUND'));
});

test('ativação: aceite exige identidade verificada, reserva um único vínculo e preserva onboarding', async () => {
  const f = await fixture();
  const created = await f.call(f.admin, f.creation);
  const input = { action: 'accept', token: created.token, operationId: randomUUID() };
  assert.equal((await f.call(undefined, { action: 'inspect', token: created.token })).state, 'available');
  for (const patch of [{ emailVerified: false }, { email: 'foreign@example.invalid' }])
    await assert.rejects(f.call({ ...f.recipient, ...patch }, input), deny('permission-denied', 'INVITATION_IDENTITY_MISMATCH'));
  const results = await Promise.allSettled([
    f.call(f.recipient, input), f.call({ ...f.recipient, uid: f.recipient.uid + '-other' }, { ...input, operationId: randomUUID() }),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const tenant = (await db.doc(`tenants/${created.resourceId}`).get()).data();
  const winner = tenant.ownerUserId === f.recipient.uid ? f.recipient : { ...f.recipient, uid: f.recipient.uid + '-other' };
  assert.equal(tenant.status, 'onboarding');
  assert.equal((await db.doc(`users/${winner.uid}`).get()).exists, false);
  assert.equal((await db.doc(`${root}/bindings/${winner.uid}`).get()).get('tenantId'), created.resourceId);
  assert.equal((await f.call(undefined, { action: 'inspect', token: created.token })).state, 'unavailable');
  if (winner.uid === f.recipient.uid) assert.deepEqual(await f.call(winner, input), results[0].value);
  const second = await f.call(f.admin, { ...f.creation, operationId: randomUUID(),
    identity: { source: 'senado', id: f.creation.identity.id } });
  await assert.rejects(f.call(winner, { ...input, token: second.token, operationId: randomUUID() }),
    deny('failed-precondition', 'IDENTITY_ALREADY_BOUND'));
});

test('ativação: expiração e revogação são indistinguíveis na inspeção pública', async () => {
  const f = await fixture();
  const created = await f.call(f.admin, f.creation);
  const revoke = { action: 'revokeInvitation', invitationId: created.invitationId, expectedRevision: 0, operationId: randomUUID() };
  await assert.rejects(f.call(f.admin, { ...revoke, expectedRevision: 2 }), deny('aborted', 'REVISION_CONFLICT'));
  const receipt = await f.call(f.admin, revoke);
  assert.deepEqual(await f.call(f.admin, revoke), receipt);
  await assert.rejects(f.call(f.recipient, { action: 'accept', token: created.token, operationId: randomUUID() }),
    deny('failed-precondition', 'INVITATION_UNAVAILABLE'));
  const expires = await f.call(f.admin, { ...f.creation, operationId: randomUUID(),
    identity: { source: 'senado', id: f.creation.identity.id } });
  f.advance(3_600_000);
  for (const token of [created.token, expires.token, randomBytes(32).toString('base64url')]) {
    assert.deepEqual(await f.call(undefined, { action: 'inspect', token }), { kind: 'activation', state: 'unavailable' });
  }
});

test('onboarding: aceite permite rascunho restrito, revisões e operação repetível', async () => {
  const f = await fixture();
  const created = await f.call(f.admin, f.creation);
  const owner = (input, uid = f.recipient.uid) => handleMandatoOnboarding(db, uid, { version: 1, ...input }, true);
  const get = { action: 'get' };
  await assert.rejects(owner(get), deny('permission-denied', 'ACTION_FORBIDDEN'));
  await f.call(f.recipient, { action: 'accept', token: created.token, operationId: randomUUID() });
  const initial = await owner(get);
  assert.equal(initial.status, 'onboarding');
  assert.equal(initial.revision, 1);
  assert.equal(initial.step, 'exercise');
  await assert.rejects(owner({ ...get, tenantId: created.resourceId }), deny('permission-denied', 'ACTION_FORBIDDEN'));
  assert.deepEqual(await owner({ ...get, tenantId: created.resourceId }, f.admin.uid), initial);
  const exercise = { action: 'save', operationId: randomUUID(), expectedRevision: 1, step: 'exercise',
    data: { baseYear: 2026 } };
  await assert.rejects(owner({ ...exercise, data: { ...exercise.data, clientName: 'Injeção sintética' } }),
    deny('invalid-argument', 'INVALID_REQUEST'));
  const saved = await owner(exercise);
  assert.deepEqual(await owner(exercise), saved);
  await assert.rejects(owner({ ...exercise, data: { baseYear: 2027 } }), deny('aborted', 'IDEMPOTENCY_CONFLICT'));
  await assert.rejects(owner({ ...exercise, operationId: randomUUID() }), deny('aborted', 'REVISION_CONFLICT'));
  assert.equal((await owner(get)).data.baseYear, 2026);
});

test('ativação: reemissão renova um único convite e revoga o token anterior', async () => {
  const f = await fixture();
  const original = await f.call(f.admin, f.creation);
  const input = { action: 'reissueActivation', invitationId: original.invitationId,
    expectedRevision: 0, operationId: randomUUID() };
  const renewed = await f.call(f.admin, input);
  assert.equal(renewed.resourceId, original.resourceId);
  assert.notEqual(renewed.invitationId, original.invitationId);
  assert.equal((await f.call(undefined, { action: 'inspect', token: original.token })).state, 'unavailable');
  assert.equal((await f.call(undefined, { action: 'inspect', token: renewed.token })).state, 'available');
  const detail = await f.call(f.admin, { action: 'getTenantActivation', tenantId: renewed.resourceId });
  assert.deepEqual(detail, { tenantId: renewed.resourceId, invitation: {
    id: renewed.invitationId, state: 'pending', expiresAt: renewed.expiresAt, revision: 0,
  } });
  await assert.rejects(f.call(f.recipient, { action: 'getTenantActivation', tenantId: renewed.resourceId }),
    deny('permission-denied', 'ACTION_FORBIDDEN'));
  assert.equal((await f.call(f.admin, input)).token, undefined);
  await assert.rejects(f.call(f.admin, { ...input, operationId: randomUUID() }),
    deny('failed-precondition', 'INVITATION_UNAVAILABLE'));
});

test('onboarding: completa uma vez com gestor provisionado e guard pronto, inclusive para fontes públicas', async () => {
  const f = await fixture();
  const created = await f.call(f.admin, f.creation);
  await f.call(f.recipient, { action: 'accept', token: created.token, operationId: randomUUID() });
  const owner = input => handleMandatoOnboarding(db, f.recipient.uid, { version: 1, ...input }, true);
  await owner({ action: 'save', operationId: randomUUID(), expectedRevision: 1, step: 'exercise', data: { baseYear: 2026 } });
  await owner({ action: 'save', operationId: randomUUID(), expectedRevision: 2, step: 'integration', data: { sourceMode: 'public' } });
  const invitation = { action: 'complete', operationId: randomUUID(), expectedRevision: 3 };
  await assert.rejects(owner(invitation), deny('failed-precondition', 'ONBOARDING_INCOMPLETE'));
  const tenantId = created.resourceId;
  await db.doc(`users/${f.recipient.uid}`).set({ tenantId, active: true, policyVersion: 1, profileIds: ['gestor_gabinete'], revision: 0 });
  await db.doc(`mandatoGovernance/${tenantId}`).set({ state: 'ready', policyVersion: 1, managerCount: 1, revision: 0 });
  const results = await Promise.allSettled([owner(invitation), owner({ ...invitation, operationId: randomUUID() })]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await owner({ action: 'get' })).status, 'active');
  assert.equal((await owner({ action: 'get' })).revision, 4);
  await db.doc(`users/${f.recipient.uid}`).update({ active: false });
  await assert.rejects(owner({ action: 'get' }), deny('permission-denied', 'ACTION_FORBIDDEN'));
});

test('ativação: regras impedem acesso direto a convite e recibo até pela plataforma', async () => {
  const f = await fixture();
  const created = await f.call(f.admin, f.creation);
  const { initializeApp: initializeClient, deleteApp } = require('../../node_modules/firebase/app');
  const { getFirestore: clientDb, connectFirestoreEmulator, doc, getDoc, setDoc } =
    require('../../node_modules/firebase/firestore');
  const app = initializeClient({ projectId }, 'activation-rules');
  try {
    const client = clientDb(app);
    connectFirestoreEmulator(client, '127.0.0.1', Number(endpoint.split(':')[1]), { mockUserToken: { sub: f.admin.uid } });
    const invitation = doc(client, `${root}/invitations/${created.invitationId}`);
    await assert.rejects(getDoc(invitation), { code: 'permission-denied' });
    await assert.rejects(setDoc(invitation, { state: 'accepted' }), { code: 'permission-denied' });
  } finally {
    await deleteApp(app);
  }
});
