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
const { handleMandatoOfficialAgenda } = require('../lib/mandato-official-agenda');
after(() => db.terminate());

const fields = { title: 'Reunião de teste', startsAt: '2026-12-08T14:00:00.000Z', endsAt: null,
  allDay: false, address: 'Gabinete', calendarType: 'ulissis', status: 'scheduled',
  churchCommunityId: null, churchType: null, churchName: null, churchAddress: null,
  churchRegion: null, notes: 'Nota privada', needsFilmmaker: false, needsCoverageTeam: false };
const list = { version: 1, action: 'listCommitments', start: '2026-12-01', end: '2026-12-31', limit: 1 };

test('agenda separa tenant, grants, paginação, detalhe e revisão de writer legado', async () => {
  const f = await setupV2(db);
  const readerProfile = await f.custom('agenda-read-'+randomUUID(), ['politica.agenda.read']);
  const writerProfile = await f.custom('agenda-write-'+randomUUID(), ['politica.agenda.read','politica.agenda.write']);
  const reader = await f.user([readerProfile]);
  const writer = await f.user([writerProfile]);
  const blocked = await f.user([]);
  const call = (uid, q, enabled = true) => handleMandatoOfficialAgenda(db, uid, q, { enabled, cursorKey: f.key });
  await assert.rejects(call(writer, list, false), { code: 'failed-precondition' });
  await assert.rejects(call(blocked, list), { code: 'permission-denied' });
  await assert.rejects(call(reader, { version: 1, action: 'saveCommitment', operationId: randomUUID(), expectedRevision: null, fields }), { code: 'permission-denied' });
  const foreign = db.collection('events').doc();
  await foreign.set({ ...fields, tenantId: 'other', startsAt: Timestamp.fromDate(new Date(fields.startsAt)), notes: 'Segredo alheio' });
  await assert.rejects(call(reader, { version: 1, action: 'getCommitment', id: foreign.id }), { code: 'not-found' });
  const crossing = db.collection('events').doc();
  await crossing.set({ ...fields, tenantId: f.tenant, title: 'Compromisso que atravessa o início',
    startsAt: Timestamp.fromDate(new Date('2026-11-30T23:00:00.000Z')),
    endsAt: Timestamp.fromDate(new Date('2026-12-01T13:00:00.000Z')) });
  const first = await call(writer, { version: 1, action: 'saveCommitment', operationId: randomUUID(), expectedRevision: null, fields });
  assert.equal(first.status, 'confirmed');
  const page = await call(reader, list);
  assert.equal(page.coverage, 'partial');
  assert.equal(page.coverageReason, 'UNINDEXED_LEGACY_ROWS');
  assert.equal(page.items.length, 1);
  assert.ok(page.nextCursor);
  const next = await call(reader, { ...list, cursor: page.nextCursor });
  assert.equal(next.items.length, 1);
  assert.equal(new Set([...page.items, ...next.items].map(item => item.id)).size, 2);
  assert.ok([...page.items, ...next.items].some(item => item.id === crossing.id));
  assert.ok(!('notes' in page.items[0]));
  await assert.rejects(call(reader, { ...list, start: '2026-12-02', cursor: page.nextCursor }), { code: 'failed-precondition' });
  const detail = await call(reader, { version: 1, action: 'getCommitment', id: first.id });
  assert.equal(detail.item.notes, fields.notes);
  assert.ok(!('mobilizationAssignments' in detail.item));
  await db.doc(`events/${first.id}`).update({ address: 'Alteração legada' });
  await assert.rejects(call(writer, { version: 1, action: 'saveCommitment', id: first.id,
    operationId: randomUUID(), expectedRevision: detail.item.revision, fields }), { code: 'aborted' });
  await db.collection('events').doc().set({ tenantId: f.tenant, title: 'Linha sem data' });
  const incomplete = await call(reader, list);
  assert.equal(incomplete.coverage, 'partial');
  assert.equal(incomplete.coverageReason, 'UNINDEXED_LEGACY_ROWS');
  await f.root.collection('profiles').doc(readerProfile).update({ permissionIds: [] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(call(reader, list), { code: 'permission-denied' });
});

test('escrita repetida mantém um recibo; colisão e revogação não revelam resultado', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('agenda-writer-'+randomUUID(), ['politica.agenda.read','politica.agenda.write']);
  const uid = await f.user([profile]);
  const call = q => handleMandatoOfficialAgenda(db, uid, q, { enabled: true, cursorKey: f.key });
  const operationId = randomUUID();
  const save = { version: 1, action: 'saveCommitment', operationId, expectedRevision: null, fields };
  const first = await call(save);
  assert.deepEqual(await call(save), first);
  assert.deepEqual(await call({ version: 1, action: 'inspectOperation', operationId }), first);
  await assert.rejects(call({ ...save, fields: { ...fields, title: 'Outro título' } }), { code: 'aborted' });
  const receipt = await db.collection('mandatoOfficialAgendaOperations').where('tenantId','==',f.tenant).get();
  assert.equal(receipt.size, 1);
  await f.root.collection('profiles').doc(profile).update({ permissionIds: ['politica.agenda.read'] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(call({ version: 1, action: 'inspectOperation', operationId }), { code: 'permission-denied' });
});

test('edição de local invalida coordenadas legadas sem alterar as demais', async () => {
  const f = await setupV2(db);
  const uid = await f.user([await f.custom('agenda-location-'+randomUUID(),
    ['politica.agenda.read', 'politica.agenda.write'])]);
  const call = q => handleMandatoOfficialAgenda(db, uid, q, { enabled: true, cursorKey: f.key });
  const event = db.collection('events').doc();
  await event.set({ ...fields, tenantId: f.tenant, startsAt: Timestamp.fromDate(new Date(fields.startsAt)),
    latitude: -15.8, longitude: -47.9, mobilizationAssignments: [{ personId: 'legacy' }] });
  const detail = await call({ version: 1, action: 'getCommitment', id: event.id });
  await call({ version: 1, action: 'saveCommitment', id: event.id, operationId: randomUUID(),
    expectedRevision: detail.item.revision, fields: { ...fields, title: 'Mesmo local' } });
  assert.equal((await event.get()).get('latitude'), -15.8);
  const changed = await call({ version: 1, action: 'getCommitment', id: event.id });
  await call({ version: 1, action: 'saveCommitment', id: event.id, operationId: randomUUID(),
    expectedRevision: changed.item.revision, fields: { ...fields, address: 'Outro local' } });
  const current = await event.get();
  assert.equal(current.get('latitude'), undefined);
  assert.equal(current.get('longitude'), undefined);
  assert.deepEqual(current.get('mobilizationAssignments'), [{ personId: 'legacy' }]);
});

test('fontes públicas distinguem resultado parcial e falha total, com grant atual', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('agenda-source-'+randomUUID(), ['politica.agenda.read']);
  const uid = await f.user([profile]);
  const input = { version: 1, action: 'publicAgenda', source: 'senado', date: '2026-12-08', days: 1 };
  const call = publicQuery => handleMandatoOfficialAgenda(db, uid, input, { enabled: true, cursorKey: f.key, publicQuery });
  const partial = await call(async () => ({ rows: [{ id: '1', start: '2026-12-08T14:00:00Z', title: 'Sessão', url: 'https://example.test/1' }], warnings: ['Comissões indisponíveis.'] }));
  assert.equal(partial.coverage, 'partial');
  assert.equal(partial.rows.length, 1);
  await assert.rejects(call(async () => { throw Error('Falha de fonte'); }), { code: 'unavailable' });
  await f.root.collection('profiles').doc(profile).update({ permissionIds: [] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(call(async () => ({ rows: [] })), { code: 'permission-denied' });
});

test('listagem cobre compromissos além de mil documentos do tenant', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('agenda-large-'+randomUUID(), ['politica.agenda.read']);
  const uid = await f.user([profile]);
  for (let offset = 0; offset < 1001; offset += 400) {
    const batch = db.batch();
    for (let index = offset; index < Math.min(offset + 400, 1001); index++) {
      batch.set(db.collection('events').doc(`a-${String(index).padStart(4, '0')}-${randomUUID()}`), {
        tenantId: f.tenant, title: 'Anterior', startsAt: Timestamp.fromDate(new Date('2026-10-01T14:00:00.000Z')),
      });
    }
    await batch.commit();
  }
  await db.collection('events').doc(`z-${randomUUID()}`).set({ tenantId: f.tenant,
    title: 'Compromisso encontrado', startsAt: Timestamp.fromDate(new Date(fields.startsAt)) });
  const result = await handleMandatoOfficialAgenda(db, uid, list,
    { enabled: true, cursorKey: f.key });
  assert.equal(result.coverage, 'partial');
  assert.equal(result.coverageReason, 'UNINDEXED_LEGACY_ROWS');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, 'Compromisso encontrado');
});

test('paginação indexada percorre eventos do mesmo dia sem repetir IDs', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('agenda-pages-'+randomUUID(), ['politica.agenda.read']);
  const uid = await f.user([profile]);
  const batch = db.batch();
  for (let index = 0; index < 121; index++) {
    batch.set(db.collection('events').doc(), { tenantId: f.tenant, title: `Evento ${index}`,
      startsAt: Timestamp.fromDate(new Date(fields.startsAt)) });
  }
  await batch.commit();
  const call = cursor => handleMandatoOfficialAgenda(db, uid,
    { ...list, limit: 50, ...(cursor ? { cursor } : {}) }, { enabled: true, cursorKey: f.key });
  const first = await call();
  const second = await call(first.nextCursor);
  const third = await call(second.nextCursor);
  const ids = [...first.items, ...second.items, ...third.items].map(item => item.id);
  assert.deepEqual([first.items.length, second.items.length, third.items.length], [50, 50, 21]);
  assert.equal(new Set(ids).size, 121);
  assert.equal(third.nextCursor, null);
});

test('paginação atravessa a fronteira entre eventos anteriores e eventos da janela', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('agenda-overlap-'+randomUUID(), ['politica.agenda.read']);
  const uid = await f.user([profile]);
  const batch = db.batch();
  for (let index = 0; index < 60; index++) {
    batch.set(db.collection('events').doc(), { tenantId: f.tenant, title: `Travessia ${index}`,
      startsAt: Timestamp.fromDate(new Date('2026-11-30T23:00:00.000Z')),
      endsAt: Timestamp.fromDate(new Date(`2026-12-01T${String(4 + index % 10).padStart(2, '0')}:00:00.000Z`)) });
  }
  batch.set(db.collection('events').doc(), { tenantId: f.tenant, title: 'Dentro',
    startsAt: Timestamp.fromDate(new Date(fields.startsAt)) });
  await batch.commit();
  const call = cursor => handleMandatoOfficialAgenda(db, uid,
    { ...list, limit: 50, ...(cursor ? { cursor } : {}) }, { enabled: true, cursorKey: f.key });
  const first = await call(), second = await call(first.nextCursor);
  const all = [...first.items, ...second.items];
  assert.deepEqual([first.items.length, second.items.length], [50, 11]);
  assert.equal(new Set(all.map(item => item.id)).size, 61);
  assert.equal(all.at(-1).title, 'Dentro');
  assert.equal(second.nextCursor, null);
});
