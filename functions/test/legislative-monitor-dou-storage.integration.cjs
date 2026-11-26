const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' || process.env.FIREBASE_STORAGE_EMULATOR_HOST !== '127.0.0.1:9199') throw Error('Somente emuladores locais de Firestore e Storage.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { initializeApp, deleteApp } = require('firebase-admin/app');
const app = initializeApp({ projectId: 'demo-campanha-bb', storageBucket: 'demo-campanha-bb.appspot.com' });
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { legislativeMonitorStore, recordOccurrenceDeliveryResult } = require('../lib/legislative-monitor');
const { collectDouSource } = require('../lib/legislative-monitor-sources');
const { collectTenantSources, deliveryIdFor } = require('../lib/legislative-monitor-core');
const { collectExecutiveSpSource } = require('../lib/legislative-monitor-executive-sp');
const { collectRnSource } = require('../lib/legislative-monitor-rn');
const db = getFirestore();
after(async () => { await db.terminate(); await deleteApp(app); });

test('RN anexo tardio enriquece evento original e persiste duas provas sem duplicar alertas entre gabinetes',async()=>{
 const tenant=`rn-documents-${randomUUID()}`,other=`rn-other-${randomUUID()}`,uid=`rn-user-${randomUUID()}`;
 const root=db.collection('legislativeMonitors').doc(tenant),otherRoot=db.collection('legislativeMonitors').doc(other);
 await db.collection('users').doc(uid).set({tenantId:tenant,active:true,role:'admin',accessScope:'full'});
 for(const ref of [root,otherRoot])await ref.collection('sources').doc('rn').set({baselineAt:'2026-11-23T10:00:00Z',interestRevision:'r',status:'partial'});
 const bodies={11:'<html><body>Saúde mental no primeiro documento oficial fictício.</body></html>',12:'<html><body>Orçamento no segundo documento oficial fictício.</body></html>'};
 const fetcher=async input=>{
  const u=new URL(input);assert.equal(u.origin,'https://api-transparencialegislativa.al.rn.leg.br');
  const path=u.pathname.replace('/elegis-api-transp-legislativa','');
  if(path==='/processo')return Response.json({dados:[{id:1}],total:1});
  if(path==='/processo/1')return Response.json({id:1,dataEntrada:'2026-11-25T13:00:00Z',ementa:'Ementa de controle',propositura:{tipo:{sigla:'PL'},numero:1,ano:2026}});
  if(path==='/processo/1/tramitacao')return Response.json([{id:7,origem:{data:'2026-11-25T14:00:00Z'},observacao:'Recebido para análise'}]);
  if(path==='/processo/1/documentos')return Response.json({dados:[11,12].map(id=>({documento:{id,publico:true,sigiloso:false}})),total:2});
  const doc=path.match(/^\/documento\/(11|12)\/conteudo$/)?.[1];assert.ok(doc,path);
  return new Response(bodies[doc],{headers:{'content-type':'text/html; charset=utf-8'}});
 };
 const failures=[],cycles=[];
 const store={...legislativeMonitorStore,async commitSourceEvaluation(...args){try{return await legislativeMonitorStore.commitSourceEvaluation(...args);}catch(error){failures.push(error.message);throw error;}}};
 const run=async()=>{const report=await collectTenantSources({tenantId:tenant,expressions:['saúde mental','orçamento'],interestRevision:'r',now:'2026-11-26T15:00:00Z',store,sources:[{id:'rn',collect:input=>collectRnSource(input,fetcher)}]});cycles.push(report.sources.rn);return report;};
 for(let n=0;n<6;n++)await run();
 const occurrences=await root.collection('occurrences').get();assert.equal(occurrences.size,2,JSON.stringify({failures,cycles,checkpoint:(await root.collection('sources').doc('rn').get()).get('sourceCheckpoint')}));
 for(const event of occurrences.docs){assert.match(event.get('sourceEventId'),/^(proposal:1|movement:7)$/);assert.deepEqual(event.get('matchedTerms'),['saúde mental','orçamento']);assert.match(event.get('body'),/primeiro documento/);assert.match(event.get('body'),/segundo documento/);assert.equal(event.get('rawPayload.relatedDocuments').length,2);}
 const proofs=await root.collection('sources').doc('rn').collection('documentEvidence').get();assert.equal(proofs.size,2);
 for(const proof of proofs.docs){assert.equal(proof.get('kind'),'act-attachment');assert.equal(proof.get('capturedAt'),'2026-11-26T15:00:00.000Z');const bytes=(await getStorage().bucket().file(proof.get('storagePath')).download())[0];assert.equal(createHash('sha256').update(bytes).digest('hex'),proof.get('contentSha256'));}
 assert.equal((await root.collection('deliveries').get()).size,2);
 assert.equal((await otherRoot.collection('occurrences').get()).size,0);assert.equal((await otherRoot.collection('sources').doc('rn').collection('documentEvidence').get()).size,0);
 await run();assert.equal((await root.collection('occurrences').get()).size,2);assert.equal((await root.collection('deliveries').get()).size,2);
});

test('retomada do DOU persiste checkpoint, recupera falha e preserva evidência e entregas entre gabinetes', async () => {
  const prefix = `dou-recovery-${randomUUID()}`;
  const tenantA = `${prefix}-a`, tenantB = `${prefix}-b`, uidA = `${prefix}-ua`, uidB = `${prefix}-ub`;
  const sourceRef = tenant => db.collection('legislativeMonitors').doc(tenant).collection('sources').doc('dou');
  for (const [tenant, uid] of [[tenantA, uidA], [tenantB, uidB]]) {
    await db.collection('tenants').doc(tenant).set({ status: 'active', systemMode: 'mandate' });
    await db.collection('users').doc(uid).set({ tenantId: tenant, active: true, role: 'admin', accessScope: 'full' });
    await sourceRef(tenant).set({ status: 'partial', baselineAt: '2026-11-20T12:00:00Z', interestRevision: 'v1' });
  }
  let failDay = true;
  const raw = '<div class="texto-dou"><p class="identifica">Medida provisória fictícia</p><p>Saúde mental no conteúdo de teste.</p></div>';
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname !== '/leiturajornal') return new Response(raw, { headers: { 'content-type': 'text/html' } });
    const date = parsed.searchParams.get('data'), extra = parsed.searchParams.get('secao') === 'do1e';
    if (failDay && date === '21-11-2026') return new Response('', { status: 503 });
    const params = { dateUrl: date, section: extra ? 'DO1E' : 'DO1', typeNormDay: { DO1E: false }, jsonArray: extra ? [] : [{
      urlTitle: `ato-ficticio-${date.split('-').reverse().join('')}`, pubName: 'DO1', pubDate: date.replaceAll('-', '/'), editionNumber: '222', numberPage: '1', artType: 'Medida Provisória', hierarchyList: ['Atos do Poder Executivo'],
    }] };
    return new Response(`<script id="params">${JSON.stringify(params)}</script>`, { headers: { 'content-type': 'text/html' } });
  };
  const run = tenantId => collectTenantSources({ tenantId, expressions: ['saude mental'], interestRevision: 'v1',
    now: '2026-11-25T14:00:00Z', store: legislativeMonitorStore, sources: [{ id: 'dou', collect: input => collectDouSource(input, fetcher) }] });
  await run(tenantA);
  const occurrenceCollection = tenant => db.collection('legislativeMonitors').doc(tenant).collection('occurrences');
  const first = await occurrenceCollection(tenantA).get();
  const notified = first.docs.find(document => document.get('occurredOn') === '2026-11-24');
  assert.ok(notified);
  await recordOccurrenceDeliveryResult(tenantA, uidA, { eventIds: [notified.id], outcome: 'sent', providerMessageId: 'simulated-provider' });
  for (let attempt = 0; attempt < 7; attempt++) await run(tenantA);
  assert.deepEqual(JSON.parse((await sourceRef(tenantA).get()).get('sourceCheckpoint')).recovery.retryDays, ['2026-11-21']);
  assert.equal((await sourceRef(tenantB).get()).get('sourceCheckpoint'), undefined);
  failDay = false;
  await run(tenantA);
  await run(tenantA);
  assert.equal((await occurrenceCollection(tenantA).get()).size, 5);
  const savedDelivery = await db.collection('legislativeMonitors').doc(tenantA).collection('deliveries').doc(deliveryIdFor(uidA, notified.id)).get();
  assert.equal(savedDelivery.get('status'), 'sent');
  const evidence = notified.get('evidence');
  const bytes = (await getStorage().bucket().file(evidence.storagePath).download())[0];
  assert.equal(bytes.toString('utf8'), raw);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), evidence.contentSha256);
  await run(tenantB);
  const other = (await occurrenceCollection(tenantB).get()).docs.find(document => document.id === notified.id);
  assert.ok(other);
  assert.notEqual(other.get('evidence.storagePath'), evidence.storagePath);
  assert.ok(other.get('evidence.storagePath').startsWith(`legislative-monitors/${tenantB}/`));
});

test('piloto SP percorre conector, evidência privada, isolamento e boletim simulado sem repetir novidade', async () => {
  const { handleLegislativeMonitor, listPendingOccurrences } = require('../lib/legislative-monitor');
  const { expectedLegislativeSourceIds } = require('../lib/legislative-monitor-sources');
  const { createFirestoreBulletinStore, createStep4OccurrenceSource, runBulletinWindow } = require('../lib/mandate-bulletins');
  const { Timestamp } = require('firebase-admin/firestore');
  const prefix = `exec-sp-${randomUUID()}`, sent = [];
  const id = '00000000-0000-4000-8000-000000000001', journal = 'ca96256b-6ca1-407f-866e-567ef9430123';
  const tenants = [`${prefix}-a`, `${prefix}-b`], configs = [];
  const row = { id, date: '2026-11-23', title: 'Portaria fictícia para teste', slug: 'executivo/saude/ato-ficticio' };
  const article = { ...row, journalId: journal, journal: 'Executivo', section: 'Secretaria da Saúde', content: '<p>Programa SUS no texto integral fictício.</p>', attachments: [], editionPages: [] };
  const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  const fetcher = async input => {
    const url = new URL(input);
    if (!url.pathname.includes('advanced-search')) return json(article);
    const selected = url.searchParams.get('JournalId') === journal;
    return json({ items: selected ? [row] : [], currentPage: 1, pageSize: 100, totalItems: selected ? 1 : 0, totalPages: selected ? 1 : 0, hasNextPage: false });
  };
  const root = tenant => db.collection('legislativeMonitors').doc(tenant);
  for (let index = 0; index < tenants.length; index++) {
    const tenant = tenants[index], uid = `${tenant}-admin`;
    await db.collection('tenants').doc(tenant).set({ status: 'active', systemMode: 'mandate' });
    await db.collection('users').doc(uid).set({ tenantId: tenant, role: 'admin', active: true, accessScope: 'full' });
    const config = await handleLegislativeMonitor({ auth: { uid, token: {} }, data: { action: 'saveInterests', stateUfs: ['SP'], expressions: index ? ['educação'] : ['SUS'] } });
    configs.push(config);
    await root(tenant).collection('sources').doc('executivo-sp').set({ baselineAt: '2026-11-22T23:00:00-03:00', interestRevision: config.interestRevision });
    const collect = () => collectTenantSources({ tenantId: tenant, expressions: config.expressions, interestRevision: config.interestRevision, now: new Date().toISOString(), store: legislativeMonitorStore, sources: [{ id: 'executivo-sp', collect: input => collectExecutiveSpSource(input, fetcher) }] });
    await collect(); await collect();
    const sources = Object.fromEntries(expectedLegislativeSourceIds(['SP']).map(sourceId => [sourceId, { status: sourceId === 'executivo-sp' ? 'partial' : 'ok', observations: 0, occurrences: 0 }]));
    await root(tenant).collection('runs').add({ status: 'partial', interestRevision: config.interestRevision, completedAt: Timestamp.now(), startedAt: Timestamp.now(), sources });
  }
  const a = await root(tenants[0]).collection('occurrences').get(), b = await root(tenants[1]).collection('occurrences').get();
  assert.equal(a.size, 1); assert.equal(b.size, 0);
  const evidence = a.docs[0].get('evidence');
  const raw = (await getStorage().bucket().file(evidence.storagePath).download())[0];
  assert.equal(JSON.parse(raw.toString()).id, id);
  assert.equal(createHash('sha256').update(raw).digest('hex'), evidence.contentSha256);
  assert.ok(evidence.storagePath.startsWith(`legislative-monitors/${tenants[0]}/executivo-sp/`));
  const dependencies = { now: () => Date.now(), store: createFirestoreBulletinStore(db), source: createStep4OccurrenceSource({ listPendingOccurrences, recordOccurrenceDeliveryResult }), transport: { send: async message => { sent.push(message); return { status: 'accepted', providerMessageId: 'simulated-exec-sp' }; } } };
  const recipient = { uid: `${tenants[0]}-admin`, address: 'executivo-ficticio@example.invalid' };
  const run = windowKey => runBulletinWindow({ tenantId: tenants[0], windowKey, recipients: [recipient] }, dependencies);
  assert.equal((await run('2026-11-26@07')).status, 'sent');
  assert.equal((await run('2026-11-26@07')).status, 'skipped');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /cobertura parcial/i);
  assert.match(sent[0].text, /Programa SUS|Portaria fictícia/i);
  assert.ok(sent[0].text.includes('https://doe.sp.gov.br/executivo/saude/ato-ficticio'));
  assert.equal((await listPendingOccurrences(tenants[0], recipient.uid)).items.length, 0);
});

test('piloto DF persiste edição bruta uma vez, ato segmentado e identidade isolada sem repetição', async () => {
  const { collectExecutiveDfSource } = require('../lib/legislative-monitor-executive-df');
  const { handleLegislativeMonitor } = require('../lib/legislative-monitor');
  const prefix = `exec-df-${randomUUID()}`, fileId = '00000000-0000-4000-8000-000000000002';
  const original = '<div id="div_texto">\fPÁGINA 1\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE\nPORTARIA Nº 1, DE 23 DE NOVEMBRO DE 2026 O SECRETÁRIO resolve: Programa SUS fictício.\nPODER LEGISLATIVO\nDECRETO LEGISLATIVO Nº 2\nSUS somente no ato legislativo fictício.</div>';
  const fetcher = async (input, init) => {
    if (!new URL(input).pathname.endsWith('.ashx')) return new Response(original, { headers: { 'content-type': 'text/html' } });
    const form = new URLSearchParams(init.body);
    const rows = form.get('dt_assinatura') === '23/11/2026' ? [{ _source: { nm_tipo_fonte: 'DODF', nm_tipo_edicao: 'Normal', nr_diario: '1', dt_assinatura: '23/11/2026', arquivos: [{ arquivo_diario: { id_file: fileId, filename: 'Edicao ficticia.pdf' } }] }, _metadata: { id_doc: 1 } }] : [];
    return new Response(JSON.stringify({ aaData: rows, offset: 0, sEcho: form.get('sEcho'), iTotalDisplayRecords: rows.length, iTotalRecords: rows.length }), { headers: { 'content-type': 'application/json' } });
  };
  const saved = [];
  for (const suffix of ['a', 'b']) {
    const tenantId = `${prefix}-${suffix}`, uid = `${tenantId}-admin`;
    await db.collection('tenants').doc(tenantId).set({ status: 'active', systemMode: 'mandate' });
    await db.collection('users').doc(uid).set({ tenantId, role: 'admin', active: true, accessScope: 'full' });
    const config = await handleLegislativeMonitor({ auth: { uid, token: {} }, data: { action: 'saveInterests', expressions: ['SUS'], stateUfs: ['DF'] } });
    const root = db.collection('legislativeMonitors').doc(tenantId);
    await root.collection('sources').doc('executivo-df').set({ baselineAt: '2026-11-22T12:00:00Z', interestRevision: config.interestRevision });
    const run = () => collectTenantSources({ tenantId, expressions: config.expressions, interestRevision: config.interestRevision, now: '2026-11-26T15:00:00Z', store: legislativeMonitorStore, sources: [{ id: 'executivo-df', collect: input => collectExecutiveDfSource(input, fetcher) }] });
    await run(); await run();
    const occurrences = await root.collection('occurrences').get();
    assert.equal(occurrences.size, 1);
    const event = occurrences.docs[0];
    assert.match(event.get('sourceEventId'), /^derived:df:/);
    assert.equal(event.get('body').includes('ato legislativo'), false);
    const evidence = event.get('evidence');
    const raw = (await getStorage().bucket().file(evidence.storagePath).download())[0];
    assert.equal(raw.toString(), original);
    assert.equal(createHash('sha256').update(raw).digest('hex'), evidence.contentSha256);
    saved.push({ id: event.id, path: evidence.storagePath });
  }
  assert.equal(saved[0].id, saved[1].id);
  assert.notEqual(saved[0].path, saved[1].path);
});

for (const kind of ['edition-page','act-attachment']) test(`documento-fonte ${kind} fica privado, isolado por gabinete e idempotente sem gerar ocorrência`, async () => {
  const tenants = [`source-document-${randomUUID()}-a`, `source-document-${randomUUID()}-b`];
  const sourceId = 'executivo-sp';
  const bytes = Buffer.from('<html><body>edição pública de teste</body></html>');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const document = {
    id: digest,
    kind,
    sourceUrl: 'https://doe.sp.gov.br/acervo/edicao-de-teste',
    capturedAt: '2026-11-26T12:00:00.000Z',
    contentType: 'text/html; charset=utf-8',
    contentSha256: digest,
    rawContentBase64: bytes.toString('base64'),
    metadata: { editionDate: '2026-11-26', page: 1 },
  };
  const refs = tenants.map(tenantId => db.collection('legislativeMonitors').doc(tenantId));
  const evaluation = {
    state: { status: 'ok', sourceCheckpoint: 'checkpoint-after' },
    observations: [],
    occurrences: [],
    baselineEstablished: false,
    documents: [document],
  };

  for (let index = 0; index < tenants.length; index += 1) {
    await refs[index].collection('sources').doc(sourceId).set({ sourceCheckpoint: 'checkpoint-before' });
    await legislativeMonitorStore.commitSourceEvaluation(tenants[index], sourceId, evaluation);
    await legislativeMonitorStore.commitSourceEvaluation(tenants[index], sourceId, evaluation);
  }

  const evidence = [];
  for (const tenantId of tenants) {
    const tenantRoot = db.collection('legislativeMonitors').doc(tenantId);
    const snapshot = await tenantRoot.collection('sources').doc(sourceId).collection('documentEvidence').get();
    assert.equal(snapshot.size, 1);
    const saved = snapshot.docs[0].data();
    assert.equal(snapshot.docs[0].id, digest);
    assert.equal(saved.contentSha256, digest);
    assert.equal(saved.byteLength, bytes.byteLength);
    assert.equal(saved.tenantId, tenantId);
    assert.equal(saved.sourceId, sourceId);
    assert.deepEqual(saved.metadata, document.metadata);
    const storedBytes = (await getStorage().bucket().file(saved.storagePath).download())[0];
    assert.deepEqual(storedBytes, bytes);
    assert.equal(createHash('sha256').update(storedBytes).digest('hex'), digest);
    assert.ok(saved.storagePath.startsWith(`legislative-monitors/${tenantId}/${sourceId}/`));
    assert.equal((await tenantRoot.collection('occurrences').get()).size, 0);
    assert.equal((await tenantRoot.collection('deliveries').get()).size, 0);
    assert.equal((await tenantRoot.collection('sources').doc(sourceId).get()).get('sourceCheckpoint'), 'checkpoint-after');
    evidence.push(saved);
  }
  assert.notEqual(evidence[0].storagePath, evidence[1].storagePath);
});

test('documento inválido ou falha no Storage impede checkpoint e metadados de evidência', async () => {
  const tenantId = `source-document-failure-${randomUUID()}`;
  const sourceId = 'executivo-sp';
  const source = db.collection('legislativeMonitors').doc(tenantId).collection('sources').doc(sourceId);
  await source.set({ sourceCheckpoint: 'checkpoint-before' });
  const bytes = Buffer.from('conteúdo de teste');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const document = {
    id: digest,
    kind: 'edition-catalog',
    sourceUrl: 'https://doe.sp.gov.br/acervo',
    capturedAt: '2026-11-26T12:00:00.000Z',
    contentType: 'application/json',
    contentSha256: digest,
    rawContentBase64: bytes.toString('base64'),
    metadata: { editionDate: '2026-11-26' },
  };
  const evaluation = {
    state: { status: 'ok', sourceCheckpoint: 'checkpoint-after' },
    observations: [],
    occurrences: [],
    baselineEstablished: false,
    documents: [{ ...document, contentSha256: '0'.repeat(64) }],
  };
  await assert.rejects(legislativeMonitorStore.commitSourceEvaluation(tenantId, sourceId, evaluation));
  for(const capturedAt of ['2026-02-30T12:00:00Z','2026-11-26T25:00:00Z','2026-11-26T12:00:00']){
    await assert.rejects(legislativeMonitorStore.commitSourceEvaluation(tenantId,sourceId,{...evaluation,documents:[{...document,capturedAt}]}),/captura/i);
  }
  assert.equal((await source.get()).get('sourceCheckpoint'), 'checkpoint-before');
  assert.equal((await source.collection('documentEvidence').get()).size, 0);

  evaluation.documents = [document];
  const candidate = { sourceId, eventId: 'f'.repeat(64), subjectId: 'test-act', sourceEventId: 'test-act', kind: 'publication', title: 'Ato fictício', url: document.sourceUrl, body: 'SUS', occurredOn: '2026-11-26', matchedTerms: ['SUS'], observedAt: document.capturedAt, coverageWarnings: [] };
  evaluation.observations = [candidate];
  evaluation.occurrences = [candidate];
  const storage = getStorage();
  const originalBucket = storage.bucket.bind(storage);
  storage.bucket = () => ({
    file: () => ({
      exists: async () => [false],
      save: async () => { throw new Error('falha de Storage simulada'); },
    }),
  });
  try {
    await assert.rejects(legislativeMonitorStore.commitSourceEvaluation(tenantId, sourceId, evaluation), /falha de Storage simulada/);
  } finally {
    storage.bucket = originalBucket;
  }
  assert.equal((await source.get()).get('sourceCheckpoint'), 'checkpoint-before');
  assert.equal((await source.collection('documentEvidence').get()).size, 0);
  assert.equal((await source.parent.parent.collection('occurrences').get()).size, 0, 'nenhum alerta pode preceder a evidência bruta referenciada');
  assert.equal((await source.parent.parent.collection('observations').get()).size, 0);
});
