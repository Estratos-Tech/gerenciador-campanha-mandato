const { test } = require('node:test');
const assert = require('node:assert/strict');

test('consulta delimitada conserva o catálogo concluído e a janela original enquanto recupera documentos', () => {
  const { openSourceRecovery } = require('../lib/legislative-monitor-recovery');
  const query = { now: '2026-12-02T15:00:00Z', queryFromDay: '2026-11-23', queryThroughDay: '2026-11-26' };
  const saved = { ...openSourceRecovery('sp', query), listingComplete: true, seen: ['synthetic-completed'], pending: [{ id: 'synthetic-pending', seed: {}, progress: {} }] };
  const resumed = openSourceRecovery('sp', { ...query, state: { sourceCheckpoint: JSON.stringify(saved) } });
  assert.equal(resumed.from, '2026-11-23'); assert.equal(resumed.through, '2026-11-26');
  assert.equal(resumed.listingComplete, true); assert.deepEqual(resumed.seen, ['synthetic-completed']);
  assert.equal(resumed.pending.length, 1);
});

test('consulta de um dia não cria pendência no domingo anterior à data inicial', () => {
  const { openSourceDays } = require('../lib/legislative-monitor-recovery');
  const plan = openSourceDays('dou', { now: '2026-12-01T20:00:00Z', queryFromDay: '2026-11-23', queryThroughDay: '2026-11-23', state: { baselineAt: '2026-11-23T02:59:59.999Z' } });
  assert.equal(plan.recovery.from, '2026-11-23');
  assert.deepEqual(plan.days, ['2026-11-23']);
});

test('janela interativa termina no dia solicitado, preservando captura atual e calendário de São Paulo', () => {
  const { collectionWindowEnd, openSourceDays } = require('../lib/legislative-monitor-recovery');
  const now = '2026-12-01T16:00:00Z';
  assert.equal(collectionWindowEnd({ now }), now);
  assert.equal(collectionWindowEnd({ now, queryThroughDay: '2026-12-01' }), now);
  const end = collectionWindowEnd({ now, queryThroughDay: '2026-11-26' });
  assert.equal(end, '2026-11-27T02:59:59.999Z');
  assert.throws(() => collectionWindowEnd({ now, queryThroughDay: '2026-02-31' }));
  assert.throws(() => collectionWindowEnd({ now, queryThroughDay: '2026-12-02' }));
  const planned = openSourceDays('diario-teste', { now, queryThroughDay: '2026-11-26', state: { baselineAt: '2026-11-24T00:00:00-03:00' } });
  assert.equal(planned.recovery.through, '2026-11-26'); assert.ok(planned.days.every(day => day <= '2026-11-26'));
});

test('dias de diário recuperam o intervalo e alternam falhas sem bloquear hoje',()=>{
 const {openSourceDays}=require('../lib/legislative-monitor-recovery');
 const first=openSourceDays('diario-teste',{now:'2026-11-26T15:00:00Z',state:{baselineAt:'2026-11-20T12:00:00Z'}});
 assert.deepEqual(first.days,['2026-11-26','2026-11-25','2026-11-20','2026-11-21','2026-11-22']);
 first.finish(new Set(first.days.filter(d=>d!=='2026-11-21')));
 assert.equal(first.recovery.calendar.nextDay,'2026-11-23');assert.deepEqual(first.recovery.calendar.failedDays,['2026-11-21']);assert.equal(first.recovery.listingComplete,false);
 const next=openSourceDays('diario-teste',{now:'2026-11-26T16:00:00Z',state:{sourceCheckpoint:JSON.stringify(first.recovery)}});
 assert.ok(next.days.includes('2026-11-21'));assert.ok(next.days.includes('2026-11-23'));assert.equal(next.days[0],'2026-11-26');
});

test('finalização não grava uma fila que o leitor recusaria por exceder cinquenta mil tarefas',()=>{
 const state=openSourceRecovery('fila',{now:'2026-11-26T15:00:00Z'});
 state.pending=Array(50_001).fill({id:'work',seed:{},progress:{}});
 assert.throws(()=>finishSourceRecovery(state,true),/fila|tarefas|orçamento/i);
});
const { openSourceRecovery, finishSourceRecovery, encodeSourceCheckpoint, decodeSourceCheckpoint, boundedSourceFetch, readSourceBytes } = require('../lib/legislative-monitor-recovery');

test('finalização pode conservar metadados de migração mesmo após drenar a fila', () => {
  const state = { ...openSourceRecovery('sp', { now: '2026-11-26T15:00:00Z' }), listingComplete: true, movementFeedInitialized: true };
  assert.equal(JSON.parse(finishSourceRecovery(state, true)).movementFeedInitialized, true);
  assert.equal(finishSourceRecovery(state), '2026-11-26');
});

test('retomada conserva a linha de base antiga, paginação e tarefa que saiu da listagem', () => {
  const state = openSourceRecovery('sp', { state: { baselineAt: '2026-11-03T15:00:00Z' }, now: '2026-11-26T15:00:00Z' });
  assert.equal(state.from, '2026-11-03');
  assert.equal(state.through, '2026-11-26');
  state.page = 2;
  state.pending.push({ id: '42', seed: { description: 'Documento fictício' }, progress: { docPage: 10 } });
  const resumed = openSourceRecovery('sp', { state: { sourceCheckpoint: finishSourceRecovery(state) }, now: '2026-11-27T15:00:00Z' });
  assert.equal(resumed.from, '2026-11-03');
  assert.equal(resumed.through, '2026-11-26');
  assert.equal(resumed.page, 2);
  assert.equal(resumed.pending[0].progress.docPage, 10);
});

test('nova janela avança a enumeração sem descartar documentos ainda pendentes', () => {
  const state = openSourceRecovery('sc', { now: '2026-11-25T15:00:00Z' });
  state.listingComplete = true;
  state.pending.push({ id: 'A0001', seed: { title: 'PL 1/2026' }, progress: { doneDocuments: ['D0001'] } });
  const resumed = openSourceRecovery('sc', { state: { sourceCheckpoint: finishSourceRecovery(state) }, now: '2026-11-26T15:00:00Z' });
  assert.equal(resumed.from, '2026-11-25');
  assert.equal(resumed.through, '2026-11-26');
  assert.equal(resumed.page, 0);
  assert.equal(resumed.pending[0].id, 'A0001');
});

test('checkpoint incompleto ou de outra fonte falha sem abandonar pendências', () => {
  for (const sourceCheckpoint of ['{', 'corrompido', '2026-02-30', '[]', JSON.stringify({ version: 1, source: 'sp' }), JSON.stringify({ version: 1, source: 'sc', from: '2026-02-30' })]) {
    assert.throws(() => openSourceRecovery('sp', { state: { sourceCheckpoint }, now: '2026-11-26T15:00:00Z' }), /checkpoint/i);
  }
});

test('fila após interrupção prolongada conserva mais de 500 tarefas sem ultrapassar documento Firestore', () => {
  const state = openSourceRecovery('sp', { now: '2026-11-26T15:00:00Z' });
  state.pending = Array.from({ length: 1500 }, (_, n) => ({ id: String(n + 1), seed: { description: 'Documento fictício ainda não disponível. '.repeat(40) }, progress: { docPage: n % 12 } }));
  const checkpoint = finishSourceRecovery(state);
  assert.ok(Buffer.byteLength(checkpoint) > 700_000);
  const stored = encodeSourceCheckpoint(checkpoint);
  assert.ok(Buffer.byteLength(stored) < 700_000);
  const restored = openSourceRecovery('sp', { state: { sourceCheckpoint: decodeSourceCheckpoint(stored) }, now: '2026-11-26T16:00:00Z' });
  assert.deepEqual(restored.pending, state.pending);
});

test('compressão é transparente para checkpoint pequeno e recusa conteúdo corrompido', () => {
  assert.equal(decodeSourceCheckpoint(encodeSourceCheckpoint('2026-11-26')), '2026-11-26');
  assert.throws(() => decodeSourceCheckpoint('gzip-v1:corrompido'), /checkpoint/i);
});

test('HTTP429 interrompe novas requisições no mesmo ciclo em vez de multiplicar falhas', async () => {
  let calls = 0;
  const fetcher = boundedSourceFetch(async () => { calls++; return new Response('', { status: 429 }); });
  assert.equal((await fetcher('https://fonte-oficial.example.invalid')).status, 429);
  await assert.rejects(fetcher('https://fonte-oficial.example.invalid'), /429|limite|orçamento/i);
  assert.equal(calls, 1);
});

test('leitor limitado cancela o stream sem Content-Length antes de materializar corpo excessivo', async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(16)); }, cancel() { cancelled = true; } }));
  await assert.rejects(readSourceBytes(response, 8), /limite/);
  assert.equal(cancelled, true);
});
