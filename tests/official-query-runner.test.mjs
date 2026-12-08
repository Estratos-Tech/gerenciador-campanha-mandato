import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOfficialQueryRunner } from '../lib/official-query-runner.mjs';

test('cancelamento no recebimento do lote não inicia uma espera nova', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const runner = createOfficialQueryRunner({ uuid: () => 'query', api: async data => data.researchAction === 'officialClose'
    ? { closed: true } : { rows: [], canContinue: true, cursor: 'query', retryAfterMs: 1000 } });
  let settled = false;
  const pending = runner.run({ tenantId: 't', sourceIds: ['camara'], themes: 'SUS', onBatch: () => { void runner.cancel(); } }).then(value => { settled = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  try { assert.equal(settled, true); }
  finally { await runner.cancel(); await pending; }
});

test('aguarda retentativa da fonte e cancelar a espera não dispara outra leitura', async () => {
  let reads = 0, received;
  const ready = new Promise(resolve => { received = resolve; });
  const runner = createOfficialQueryRunner({ uuid: () => 'query', api: async data => {
    if (data.researchAction === 'officialClose') return { closed: true };
    reads++; return { rows: [], canContinue: true, cursor: 'query', retryAfterMs: 1000 };
  } });
  const pending = runner.run({ tenantId: 't', sourceIds: ['camara'], themes: 'SUS', onBatch: () => received() });
  await ready; await new Promise(resolve => setTimeout(resolve, 20)); await runner.cancel(); await pending;
  assert.equal(reads, 1);
});

test('lê lotes e fontes em sequência, preserva resultados anteriores e atualiza a mesma identidade', async () => {
  const calls = [], updates = [];
  let serial = 0;
  const runner = createOfficialQueryRunner({ uuid: () => `query-${++serial}`, api: async data => {
    calls.push(data);
    if (data.sourceId === 'df') return { sourceId: 'df', rows: [{ id: 'b', title: 'DF' }], canContinue: false };
    return data.cursor ? { sourceId: 'sp', rows: [{ id: 'a', title: 'texto completo' }], canContinue: false }
      : { sourceId: 'sp', rows: [{ id: 'a', title: 'trecho' }], cursor: data.queryId, canContinue: true };
  } });
  const result = await runner.run({ tenantId: 'tenant-a', sourceIds: ['sp', 'df'], start: '2026-11-23', end: '2026-11-26', themes: 'SUS', onBatch: value => updates.push(value) });
  assert.equal(calls.length, 3); assert.equal(calls[1].cursor, calls[0].queryId);
  assert.notEqual(calls[2].queryId, calls[0].queryId);
  assert.deepEqual(result.rows.map(row => row.title), ['texto completo', 'DF']);
  assert.equal(updates[1].rows.length, 1); assert.equal(result.reports.length, 2);
});

test('cancelar a primeira chamada fecha seu identificador e ignora o retorno tardio sem consultar a próxima fonte', async () => {
  let deliver, started;
  const ready = new Promise(resolve => { started = resolve; }), calls = [], updates = [];
  const runner = createOfficialQueryRunner({ uuid: () => 'first-query', api: async data => {
    calls.push(data);
    if (data.researchAction === 'officialClose') return { closed: true };
    started(); return new Promise(resolve => { deliver = resolve; });
  } });
  const run = runner.run({ tenantId: 't', sourceIds: ['sp', 'df'], themes: 'SUS', onBatch: x => updates.push(x) });
  await ready; await runner.cancel();
  deliver({ rows: [{ id: 'late', text: 'late-result' }], canContinue: false });
  assert.equal((await run).cancelled, true); assert.equal(updates.length, 0);
  assert.equal(calls.length, 3); // Close immediately and again after the late response.
  assert.equal(calls[1].cursor, 'first-query');
  assert.equal(calls.filter(x => x.researchAction === 'officialSearch').length, 1);
});

test('falha de uma fonte não descarta as confirmadas; limite de leitura fecha a consulta ativa', async () => {
  const calls = [];
  const runner = createOfficialQueryRunner({ maxBatches: 2, uuid: () => 'query', api: async data => {
    calls.push(data); if (data.researchAction === 'officialClose') return { closed: true };
    if (data.sourceId === 'df') throw Error('Fonte temporariamente indisponível.');
    return { sourceId: 'sp', rows: [{ id: 'one', title: 'confirmado' }], canContinue: true, cursor: 'query' };
  } });
  const value = await runner.run({ tenantId: 't', sourceIds: ['df', 'sp'], themes: 'SUS' });
  assert.equal(value.rows.length, 1); assert.equal(value.reports[0].status, 'error');
  assert.match(value.warning, /limite/i); assert.equal(calls.at(-1).researchAction, 'officialClose');
});

test('cancelamento descarta também os lotes já acumulados pela promessa do runner', async () => {
  let deliver, started, calls = 0;
  const ready = new Promise(resolve => { started = resolve; });
  const runner = createOfficialQueryRunner({ uuid: () => 'query', api: async data => {
    if (data.researchAction === 'officialClose') return { closed: true };
    if (!calls++) return { rows: [{ id: 'one' }], canContinue: true, cursor: 'query' };
    started(); return new Promise(resolve => { deliver = resolve; });
  } });
  const pending = runner.run({ tenantId: 't', sourceIds: ['df'], themes: 'SUS' });
  await ready; await runner.cancel(); deliver({ rows: [], canContinue: false });
  const value = await pending;
  assert.equal(value.cancelled, true); assert.equal(value.rows.length, 0); assert.equal(value.reports.length, 0);
});
