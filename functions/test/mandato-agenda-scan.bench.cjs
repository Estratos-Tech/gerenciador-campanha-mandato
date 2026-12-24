const { randomUUID, randomBytes } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = getFirestore();
const { setupV2 } = require('./helpers/mandato-v2-fixture.cjs');
const { handleMandatoOfficialAgenda } = require('../lib/mandato-official-agenda');
const { handleMandatoAgendaMobilization } = require('../lib/mandato-agenda-mobilization');
const count = (key, fallback) => {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > 10000) throw Error(`Invalid ${key}`);
  return value;
};
async function main() {
  const events = count('BENCH_EVENTS', 5000), people = count('BENCH_PEOPLE', 1000), sources = count('BENCH_SOURCES', 1000);
  const f = await setupV2(db), key = randomBytes(32);
  const profile = await f.custom(`bench-${randomUUID()}`, ['politica.agenda.read', 'politica.agenda.mobilizacao.read']);
  const uid = await f.user([profile]);
  const begin = performance.now();
  const documents = [];
  for (let i = 0; i < events; i++) documents.push(['events', {
    tenantId: f.tenant, title: `Compromisso ${i}`, startsAt: Timestamp.fromDate(new Date('2026-12-08T14:00:00.000Z')),
    address: 'Brasília', status: 'scheduled' }]);
  for (let i = 0; i < people; i++) documents.push(['people', {
    tenantId: f.tenant, participation: 'supporter', status: 'active', name: `Pessoa ${i}` }]);
  for (let i = 0; i < sources; i++) documents.push(['sources', {
    tenantId: f.tenant, type: 'leader', active: true, name: `Líder ${i}` }]);
  for (let offset = 0; offset < documents.length; offset += 400) {
    const batch = db.batch();
    for (const [collection, row] of documents.slice(offset, offset + 400)) batch.set(db.collection(collection).doc(), row);
    await batch.commit();
  }
  const seededMs = Math.round(performance.now() - begin);
  const firstEvent = await db.collection('events').where('tenantId', '==', f.tenant).limit(1).get();
  const eventId = firstEvent.docs[0].id;
  const startedAgenda = performance.now();
  const agenda = await handleMandatoOfficialAgenda(db, uid, {
    version: 1, action: 'listCommitments', start: '2026-12-08', end: '2026-12-08', limit: 50,
  }, { enabled: true, cursorKey: key });
  const agendaMs = Math.round(performance.now() - startedAgenda);
  const startedAgendaNext = performance.now();
  const agendaNext = agenda.nextCursor ? await handleMandatoOfficialAgenda(db, uid, {
    version: 1, action: 'listCommitments', start: '2026-12-08', end: '2026-12-08',
    limit: 50, cursor: agenda.nextCursor,
  }, { enabled: true, cursorKey: key }) : null;
  const agendaNextMs = agendaNext ? Math.round(performance.now() - startedAgendaNext) : null;
  const startedRoster = performance.now();
  const roster = await handleMandatoAgendaMobilization(db, uid, {
    version: 1, action: 'rosterPage', eventId, limit: 50,
  }, { enabled: true, cursorKey: key });
  const rosterMs = Math.round(performance.now() - startedRoster);
  console.log(JSON.stringify({ events, people, sources, seededMs, agendaMs, agendaNextMs, rosterMs,
    agendaCoverage: agenda.coverage, agendaItems: agenda.items.length,
    agendaNextItems: agendaNext?.items.length ?? 0,
    rosterCoverage: roster.coverage, rosterItems: roster.items.length,
    agendaResultDocumentReadUpperBoundFirst: Math.min(events, 51),
    agendaResultDocumentReadUpperBoundNext: agendaNext ? Math.min(events, 52) : 0,
    estimatedRosterReadsPerPage: people + sources }));
  await db.terminate();
}
main().catch(async error => { console.error(error); await db.terminate(); process.exitCode = 1; });
