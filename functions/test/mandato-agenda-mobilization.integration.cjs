const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = getFirestore();
const { setupV2 } = require('./helpers/mandato-v2-fixture.cjs');
const { handleMandatoAgendaMobilization } = require('../lib/mandato-agenda-mobilization');
after(() => db.terminate());

test('mobilização separa elenco, contatos, escrita e revisão', async () => {
  const f = await setupV2(db);
  const read = 'politica.agenda.read', roster = 'politica.agenda.mobilizacao.read';
  const contacts = 'politica.agenda.contatos.read', write = 'politica.agenda.mobilizacao.write';
  const r = await f.user([await f.custom(`roster-${randomUUID()}`, [read, roster])]);
  const c = await f.user([await f.custom(`contact-${randomUUID()}`, [read, roster, contacts])]);
  const w = await f.user([await f.custom(`writer-${randomUUID()}`, [read, roster, write])]);
  const blocked = await f.user([]);
  const event = db.collection('events').doc(), foreign = db.collection('events').doc();
  await event.set({ tenantId: f.tenant, title: 'Encontro', address: 'Brasília', startsAt: Timestamp.now() });
  await foreign.set({ tenantId: 'other', title: 'Outro' });
  const leader = db.collection('sources').doc(), supporter = db.collection('people').doc(), other = db.collection('people').doc();
  await leader.set({ tenantId: f.tenant, type: 'leader', active: true, name: 'Líder', phone: '1111' });
  await supporter.set({ tenantId: f.tenant, participation: 'supporter', status: 'active', name: 'Apoiador', phone: '2222', rootLeaderId: leader.id });
  await other.set({ tenantId: 'other', participation: 'supporter', status: 'active', name: 'Segredo', phone: '9999' });
  const call = (uid, q, enabled = true) => handleMandatoAgendaMobilization(db, uid, { version: 1, ...q }, { enabled, cursorKey: f.key });
  const get = { action: 'getAssignments', eventId: event.id };
  await assert.rejects(call(r, get, false), { code: 'failed-precondition' });
  await assert.rejects(call(blocked, get), { code: 'permission-denied' });
  await assert.rejects(call(r, { ...get, eventId: foreign.id }), { code: 'not-found' });
  const page = await call(r, { action: 'rosterPage', eventId: event.id, limit: 1 });
  assert.equal(page.items.length, 1);
  assert.ok(page.nextCursor);
  assert.ok(!('phone' in page.items[0]));
  const next = await call(r, { action: 'rosterPage', eventId: event.id, limit: 1, cursor: page.nextCursor });
  assert.equal(next.items.length, 1);
  assert.equal(new Set([...page.items, ...next.items].map(p => p.personId)).size, 2);
  assert.ok(![...page.items, ...next.items].some(p => p.personId === other.id));
  await assert.rejects(call(c, { action: 'rosterPage', eventId: event.id, limit: 1, cursor: page.nextCursor }), { code: 'failed-precondition' });
  const contactPage = await call(c, { action: 'rosterPage', eventId: event.id, query: 'Apoiador' });
  assert.equal(contactPage.items[0].phone, '2222');
  const invalid = db.collection('sources').doc();
  await invalid.set({ tenantId: f.tenant, type: 'leader', active: true });
  const partial = await call(r, { action: 'rosterPage', eventId: event.id });
  assert.equal(partial.coverage, 'partial');
  assert.equal(partial.coverageReason, 'INVALID_LEGACY_ROW');
  await invalid.delete();
  const detail = await call(w, get);
  const operationId = randomUUID();
  const save = { action: 'saveAssignments', eventId: event.id, operationId, expectedRevision: detail.revision,
    assignments: [{ personType: 'supporter', personId: supporter.id, function: 'general' }] };
  await assert.rejects(call(r, save), { code: 'permission-denied' });
  const receipt = await call(w, save);
  assert.equal(receipt.assignmentCount, 1);
  assert.deepEqual(await call(w, save), receipt);
  assert.deepEqual(await call(w, { action: 'inspectOperation', operationId }), receipt);
  await assert.rejects(call(w, { ...save, assignments: [] }), { code: 'aborted' });
  const assigned = await call(r, get);
  assert.equal(assigned.assignments.length, 1);
  assert.ok(!('phone' in assigned.assignments[0]));
  assert.equal((await call(c, get)).assignments[0].phone, '2222');
  await supporter.update({ status: 'inactive' });
  const unavailable = await call(c, get);
  assert.equal(unavailable.assignments[0].phone, null);
  assert.equal(unavailable.assignments[0].name, 'Pessoa indisponível');
  await supporter.delete();
  const deleted = await call(c, get);
  assert.equal(deleted.assignments.length, 1);
  assert.equal(deleted.assignments[0].name, 'Pessoa indisponível');
  assert.equal(deleted.assignments[0].phone, null);
  await assert.rejects(call(w, { ...save, operationId: randomUUID(), expectedRevision: assigned.revision }), { code: 'failed-precondition' });
  await db.doc(`events/${event.id}`).update({ title: 'Writer legado' });
  await assert.rejects(call(w, { ...save, operationId: randomUUID() }), { code: 'aborted' });
  await assert.rejects(call(w, { ...save, operationId: randomUUID(), expectedRevision: (await call(w, get)).revision,
    assignments: [{ personType: 'supporter', personId: other.id, function: 'general' }] }), { code: 'failed-precondition' });
  await f.root.collection('profiles').doc((await db.doc(`users/${w}`).get()).get('profileIds')[0]).update({ permissionIds: [] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(call(w, { action: 'inspectOperation', operationId }), { code: 'permission-denied' });
});

test('mobilização retém elenco e atribuições se o grant cair durante a leitura', async () => {
  for (const action of ['getAssignments', 'rosterPage', 'suggest']) {
    const f = await setupV2(db);
    const read = 'politica.agenda.read', roster = 'politica.agenda.mobilizacao.read';
    const profileId = await f.custom(`roster-${randomUUID()}`, [read, roster]);
    const uid = await f.user([profileId]);
    const event = db.collection('events').doc();
    await event.set({ tenantId: f.tenant, mobilizationAssignments: [], churchCommunityId: 'arq-648',
      address: 'Av. Parque Águas Claras Quadra 103 Lote 865, Águas Claras, 71.906-500' });
    await db.collection('sources').doc().set({ tenantId: f.tenant, type: 'leader', active: true, name: 'Líder',
      churchCommunityId: 'arq-648', collaborationType: 'volunteer' });
    const call = () => handleMandatoAgendaMobilization(db, uid,
      { version: 1, action, eventId: event.id,
        ...(action === 'suggest' ? { quantity: 1, collaborationFilter: 'all' } : {}) },
      { enabled: true, cursorKey: f.key });
    const run = db.runTransaction;
    let reads = 0;
    db.runTransaction = function (work, options) {
      if (options?.readOnly && ++reads === 2) {
        return f.root.collection('profiles').doc(profileId).update({ permissionIds: [] })
          .then(() => f.root.update({ policyRevision: 2 }))
          .then(() => run.call(db, work, options));
      }
      return run.call(db, work, options);
    };
    try {
      let failure;
      await assert.rejects(call(), error => {
        failure = error;
        return ['permission-denied', 'failed-precondition'].includes(error.code);
      });
      assert.ok(reads >= 2, JSON.stringify({ action, reads, reason: failure.details }));
    } finally {
      db.runTransaction = run;
    }
  }
});

test('mobilização não grava nem recupera recibo após revogação durante a escrita', async () => {
  const f = await setupV2(db);
  const grants = ['politica.agenda.read', 'politica.agenda.mobilizacao.read', 'politica.agenda.mobilizacao.write'];
  const profileId = await f.custom(`writer-${randomUUID()}`, grants);
  const uid = await f.user([profileId]);
  const event = db.collection('events').doc();
  await event.set({ tenantId: f.tenant, mobilizationAssignments: [] });
  const call = value => handleMandatoAgendaMobilization(db, uid,
    { version: 1, ...value }, { enabled: true, cursorKey: f.key });
  const detail = await call({ action: 'getAssignments', eventId: event.id });
  const operationId = randomUUID();
  const run = db.runTransaction;
  db.runTransaction = function (work, options) {
    if (!options?.readOnly) {
      return f.root.collection('profiles').doc(profileId).update({ permissionIds: [] })
        .then(() => f.root.update({ policyRevision: 2 }))
        .then(() => run.call(db, work, options));
    }
    return run.call(db, work, options);
  };
  try {
    await assert.rejects(call({ action: 'saveAssignments', eventId: event.id, operationId,
      expectedRevision: detail.revision, assignments: [] }), { code: 'permission-denied' });
  } finally {
    db.runTransaction = run;
  }
  assert.deepEqual((await event.get()).get('mobilizationAssignments'), []);
  assert.equal((await db.collection('mandatoOfficialAgendaMobilizationOperations').get()).docs
    .filter(doc => doc.get('actorUid') === uid).length, 0);
  await assert.rejects(call({ action: 'inspectOperation', operationId }), { code: 'permission-denied' });
});

test('sugestão C02 limita tenant, contatos e cobertura sem alterar o compromisso', async () => {
  const f = await setupV2(db);
  const read = 'politica.agenda.read', roster = 'politica.agenda.mobilizacao.read';
  const uid = await f.user([await f.custom(`suggest-${randomUUID()}`, [read, roster])]);
  const contactsUid = await f.user([await f.custom(`suggest-contact-${randomUUID()}`,
    [read, roster, 'politica.agenda.contatos.read'])]);
  const event = db.collection('events').doc();
  await event.set({ tenantId: f.tenant, title: 'Encontro', churchCommunityId: 'arq-648',
    address: 'Av. Parque Águas Claras Quadra 103 Lote 865, Águas Claras, 71.906-500' });
  const leader = db.collection('sources').doc();
  await leader.set({ tenantId: f.tenant, type: 'leader', active: true, name: 'Líder', phone: '1111',
    churchCommunityId: 'arq-648', collaborationType: 'volunteer' });
  await db.collection('people').doc().set({ tenantId: 'other', participation: 'supporter', status: 'active',
    name: 'Segredo', phone: '9999', churchCommunityId: 'arq-648', collaborationType: 'volunteer' });
  const call = (actor, collaborationFilter = 'all') => handleMandatoAgendaMobilization(db, actor,
    { version: 1, action: 'suggest', eventId: event.id, quantity: 5, collaborationFilter },
    { enabled: true, cursorKey: f.key });
  const result = await call(uid);
  assert.equal(result.foundQuantity, 1);
  assert.equal(result.coverage, 'complete');
  assert.equal(result.communities[0].volunteers[0].personId, leader.id);
  assert.ok(!('phone' in result.communities[0].volunteers[0]));
  assert.equal((await call(contactsUid)).communities[0].volunteers[0].phone, '1111');
  assert.equal((await call(uid, 'paid')).foundQuantity, 0);
  assert.equal((await event.get()).get('latitude'), undefined);
  const invalid = db.collection('people').doc();
  await invalid.set({ tenantId: f.tenant, participation: 'supporter', status: 'active', name: 'Sem local',
    collaborationType: 'volunteer' });
  assert.equal((await call(uid)).coverage, 'partial');
  const missing = db.collection('events').doc();
  await missing.set({ tenantId: f.tenant, title: 'Sem endereço' });
  await assert.rejects(handleMandatoAgendaMobilization(db, uid,
    { version: 1, action: 'suggest', eventId: missing.id, quantity: 1, collaborationFilter: 'all' },
    { enabled: true, cursorKey: f.key }), { code: 'failed-precondition' });
  await event.update({ address: 'Outro local, Brasília' });
  await assert.rejects(call(uid), error => error.code === 'failed-precondition' &&
    error.details?.reason === 'EVENT_LOCATION_UNAVAILABLE');
  await event.update({ latitude: -15.8, longitude: -47.9 });
  assert.equal((await call(uid)).event.address, 'Outro local, Brasília');
});
