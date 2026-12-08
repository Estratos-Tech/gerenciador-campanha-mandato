const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { createOfficialSourceSearch } = require('../lib/official-source-search');
const { UNCONFIRMED_ISSUER_WARNING } = require('../lib/legislative-monitor-core');
const { handleOfficialSourceResearch } = require('../lib/official-source-handler');
const { handleLegislativeResearch } = require('../lib/legislative-research');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore(), prefix = 'official-' + Date.now();
const tenant = prefix + '-a', otherTenant = prefix + '-b', uid = prefix + '-u', leader = prefix + '-leader';
const data = { tenantId: tenant, researchAction: 'officialSearch', sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['SUS'] };
const req = (values = {}, user = uid) => ({ auth: { uid: user, token: {} }, data: { ...data, ...values } });
let reads = 0;
const service = createOfficialSourceSearch({ now: () => '2026-12-01T16:00:00Z', sources: [{ id: 'camara', collect: async () => {
  reads++; return { status: 'partial', sourceCheckpoint: 'next', events: [{ sourceEventId: 'm1', subjectId: 'p1', kind: 'movement', title: 'Ato oficial de teste', body: 'SUS', occurredOn: '2026-11-30', url: 'https://www.camara.leg.br/propostas-legislativas/1' }] };
} }] });

test('consulta autenticada preserva aviso e classificação de órgão não confirmado sem confirmar Executivo', async () => {
  const search = createOfficialSourceSearch({ sources: [{ id: 'executivo-sp', collect: async () => ({ status: 'ok', events: [{
    sourceEventId: 'synthetic-unconfirmed', subjectId: 'synthetic-unconfirmed', kind: 'publication', issuerConfirmation: 'unconfirmed',
    title: 'Ato sintético', body: 'SUS', occurredOn: '2026-11-30', url: 'https://www.doe.sp.gov.br/publicacao/synthetic',
  }] }) }] });
  const result = await handleOfficialSourceResearch(req({ sourceId: 'executivo-sp' }), search);
  assert.equal(result.status, 'partial'); assert.equal(result.queryEnded, true);
  assert.equal(result.rows[0].issuerConfirmation, 'unconfirmed');
  assert.ok(result.rows[0].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
  await assert.rejects(handleOfficialSourceResearch(req({ sourceId: 'executivo-sp', tenantId: otherTenant }), search), { code: 'permission-denied' });
});

test('trecho documental atravessa a consulta autenticada sem criar ato, histórico ou entrega no banco', async () => {
  const search = createOfficialSourceSearch({ sources: [{ id: 'executivo-df', collect: async () => ({ status: 'partial', events: [], documentExcerpts: [{
    sourceDocumentId: 'synthetic-edition:20:excerpt-1', title: 'Trecho oficial sintético', publishedOn: '2026-11-30', pages: [20], pageKind: 'printed', capturedAt: '2026-12-01T16:00:00Z',
    text: 'SUS', contentSha256: 'a'.repeat(64), url: 'https://www.sinj.df.gov.br/sinj/TextoArquivoDiario.aspx?id_file=synthetic', warnings: ['Data do ato não comprovada.'],
  }] }) }] });
  const result = await handleOfficialSourceResearch(req({ sourceId: 'executivo-df' }), search);
  assert.equal(result.rows.length, 1); assert.equal(result.rows[0].kind, 'document-excerpt'); assert.equal(result.observationsRead, 0);
  assert.equal(result.rows[0].date, '2026-11-30'); assert.equal(result.queryEnded, true);
  assert.equal((await db.collection('legislativeResearchClients').doc(tenant).get()).exists, false);
  assert.equal((await db.collection('legislativeMonitors').doc(tenant).get()).exists, false);
  assert.equal((await db.collection('mandateBulletinDeliveries').where('tenantId', '==', tenant).get()).empty, true);
  await assert.rejects(handleOfficialSourceResearch(req({ sourceId: 'executivo-df', tenantId: otherTenant }), search), { code: 'permission-denied' });
});
before(async () => { for (const id of [tenant, otherTenant]) await db.collection('tenants').doc(id).set({ status: 'active', systemMode: 'campaign' }); await db.collection('users').doc(uid).set({ tenantId: tenant, active: true, role: 'admin' }); await db.collection('users').doc(leader).set({ tenantId: tenant, active: true, role: 'leader' }); });
after(() => db.terminate());
test('área do candidato acessa leitura real sem criar documentos, configurações ou entregas', async () => {
  const before = (await db.collection('tenants').doc(tenant).get()).data();
  const result = await handleOfficialSourceResearch(req(), service);
  assert.equal(result.total, 1); assert.equal(result.status, 'partial');
  assert.deepEqual((await db.collection('tenants').doc(tenant).get()).data(), before);
  assert.equal((await db.collection('legislativeResearchClients').doc(tenant).get()).exists, false);
  assert.equal((await db.collection('tenants').doc(tenant).collection('legislativeMonitor').get()).empty, true);
  assert.equal((await db.collection('legislativeMonitors').doc(tenant).get()).exists, false);
  assert.equal((await db.collection('mandateBulletinDeliveries').where('tenantId', '==', tenant).get()).empty, true);
  const listed = await handleOfficialSourceResearch(req({ researchAction: 'officialSources' }), service); assert.deepEqual(listed.sources, ['camara']);
});
test('sem login, líder ou outro tenant não consulta nem lê cursor alheio', async () => {
  await assert.rejects(handleOfficialSourceResearch({ data }, service), { code: 'unauthenticated' });
  await assert.rejects(handleOfficialSourceResearch(req({}, leader), service), { code: 'permission-denied' });
  await assert.rejects(handleOfficialSourceResearch(req({ tenantId: otherTenant }), service), { code: 'permission-denied' });
  const first = await handleOfficialSourceResearch(req(), service);
  await db.collection('users').doc(prefix + '-other').set({ tenantId: otherTenant, active: true, role: 'admin' });
  await assert.rejects(handleOfficialSourceResearch(req({ tenantId: otherTenant, cursor: first.cursor }, prefix + '-other'), service), { code: 'permission-denied' });
});
test('tenant pausado bloqueia leitura e não chama coletor', async () => {
  await db.collection('tenants').doc(tenant).update({ status: 'paused' }); const previous = reads;
  await assert.rejects(handleOfficialSourceResearch(req(), service), { code: 'permission-denied' }); assert.equal(reads, previous);
  await db.collection('tenants').doc(tenant).update({ status: 'active' });
});
test('roteador canônico da pesquisa entrega catálogo sem criar histórico ou rate limit no banco', async () => {
  const result = await handleLegislativeResearch(req({ researchAction: 'officialSources' }));
  assert.ok(result.sources.includes('dou')); assert.ok(result.sources.includes('executivo-df'));
  assert.equal(result.details.find(source => source.id === 'executivo-sp').uf, 'SP');
  assert.equal((await db.collection('legislativeResearchClients').doc(tenant).get()).exists, false);
});
test('revogação durante a consulta impede devolver resultado coletado', async () => {
  let entered, release; const reached = new Promise(resolve => { entered = resolve; }), hold = new Promise(resolve => { release = resolve; });
  const queryId = '44444444-4444-4444-8444-444444444444';
  const pendingService = createOfficialSourceSearch({ now: () => '2026-12-01T16:00:00Z', sources: [{ id: 'camara', collect: async () => { entered(); await hold; return { status: 'partial', sourceCheckpoint: 'more', events: [] }; } }] });
  const pending = handleOfficialSourceResearch(req({ queryId }), pendingService);
  await reached; await db.collection('users').doc(uid).update({ active: false }); release();
  try { await assert.rejects(pending, { code: 'permission-denied' }); await assert.rejects(pendingService.page(`${tenant}:${uid}`, queryId, 1), { code: 'failed-precondition' }); } finally { await db.collection('users').doc(uid).update({ active: true }); }
});

test('o proprietário consegue descartar sua consulta após revogação, sem receber dados nem cancelar outro cliente', async () => {
  const queryId = '55555555-5555-4555-8555-555555555555';
  await handleOfficialSourceResearch(req({ queryId }), service);
  const close = req({ researchAction: 'officialClose', cursor: queryId });
  await assert.rejects(handleOfficialSourceResearch({ ...close, auth: { uid: leader } }, service), { code: 'permission-denied' });
  await db.collection('users').doc(uid).update({ active: false });
  try {
    assert.deepEqual(await handleOfficialSourceResearch(close, service), { closed: true });
    await assert.rejects(service.page(`${tenant}:${uid}`, queryId, 1), { code: 'failed-precondition' });
  } finally { await db.collection('users').doc(uid).update({ active: true }); }
});
test('notícias por tema escolhido usam leitor real sem identidade livre de outro gabinete ou cache persistente', async () => {
  let received;
  const result = await handleOfficialSourceResearch(req({ researchAction: 'topicNews', topic: 'mobilidade urbana', identity: { name: 'não deve ser usado' } }), service, async input => { received = input; return { rows: [], source: 'Google News RSS', checkedAt: '2026-12-01T16:00:00Z' }; });
  assert.deepEqual(received.identity, { name: 'mobilidade urbana' }); assert.equal(result.fromCache, false);
  assert.equal((await db.collection('legislativeResearchClients').doc(tenant).get()).exists, false);
  await assert.rejects(handleOfficialSourceResearch(req({ researchAction: 'topicNews', topic: 'x', start: 'invalid' }), service), { code: 'invalid-argument' });
});

test('tramitação oficial exige próprio tenant e retorna leitura sem criar pesquisa salva', async () => {
  let calls = 0;
  const tracking = { search: async input => { calls++; assert.equal(input.house, 'camara'); return { rows: [], status: 'partial' }; }, detail: async () => ({}) };
  const result = await handleOfficialSourceResearch(req({ researchAction: 'propositionSearch', house: 'camara', year: 2026 }), service, undefined, tracking);
  assert.equal(result.status, 'partial'); assert.equal(calls, 1);
  await assert.rejects(handleOfficialSourceResearch(req({ researchAction: 'propositionSearch', house: 'camara', tenantId: otherTenant }), service, undefined, tracking), { code: 'permission-denied' });
  assert.equal(calls, 1); assert.equal((await db.collection('legislativeResearchClients').doc(tenant).get()).exists, false);
});
test('tramitação oficial revalida acesso após leitura e libera a concorrência', async () => {
  let entered, release;
  const reached = new Promise(resolve => { entered = resolve; }), hold = new Promise(resolve => { release = resolve; });
  const tracking = { search: async () => ({}), detail: async () => { entered(); await hold; return { proposition: { id: '123' }, movements: [] }; } };
  const input = req({ researchAction: 'propositionDetail', house: 'camara', id: '123' });
  const pending = handleOfficialSourceResearch(input, service, undefined, tracking);
  await Promise.race([reached, pending]);
  await assert.rejects(handleOfficialSourceResearch(input, service, undefined, tracking), { code: 'resource-exhausted' });
  await db.collection('users').doc(uid).update({ active: false }); release();
  try { await assert.rejects(pending, { code: 'permission-denied' }); }
  finally { await db.collection('users').doc(uid).update({ active: true }); }
  const result = await handleOfficialSourceResearch(input, service, undefined, { ...tracking, detail: async () => ({ movements: [] }) });
  assert.deepEqual(result, { movements: [] });
});
