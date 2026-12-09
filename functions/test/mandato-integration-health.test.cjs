const { test } = require('node:test');
const assert = require('node:assert/strict');
const { projectMandatoSourceHealth, recordMandatoSourceObservation } = require('../lib/mandato-integration-health');

const scope = { tenantId: 'synthetic-gabinete', year: 2026, authorCode: '0000' };
const checkedAt = '2026-12-03T12:00:00.000Z';
const successAt = '2026-12-02T12:00:00.000Z';
const find = (health, id) => health.sources.find(source => source.source === id);

test('C03: falha mais recente conserva sucesso e data publicada da fonte verificável', () => {
  const row = { ...scope, source: 'siop_graphql', attempt: { status: 'error', checkedAt, raw: 'diagnóstico sintético' },
    lastGood: { successAt, sourcePublishedAt: '2026-12-01', payload: 'evidência sintética' } };
  const observed = find(projectMandatoSourceHealth(scope, [row], 'unavailable'), 'siop_graphql');
  assert.deepEqual(observed, {
    source: 'siop_graphql', credential: 'unavailable',
    lastAttempt: { status: 'error', checkedAt },
    lastGoodSnapshot: { successAt, sourcePublishedAt: '2026-12-01' },
  });
});

test('C03: rejeita evidência fora do gabinete, exercício ou autoria e separa SOAP de GraphQL', () => {
  const row = { ...scope, source: 'siop_graphql', attempt: { status: 'ok', checkedAt },
    lastGood: { successAt, sourcePublishedAt: checkedAt } };
  const sources = [
    { ...row, tenantId: 'another' },
    { ...row, year: 2025 },
    { ...row, authorCode: '9999' },
    { ...row, source: 'siop_soap' },
  ];
  const projected = projectMandatoSourceHealth(scope, sources, 'configured');
  assert.deepEqual(find(projected, 'siop_graphql'), {
    source: 'siop_graphql', credential: 'configured', lastAttempt: null, lastGoodSnapshot: null,
  });
  assert.deepEqual(find(projected, 'siop_soap'), {
    source: 'siop_soap', credential: 'not_supported', lastAttempt: null, lastGoodSnapshot: null,
  });
});

test('C03: ausência, datas inválidas e registros ambíguos não recebem sucesso artificial', () => {
  const row = { ...scope, source: 'transparencia', attempt: { status: 'partial', checkedAt },
    lastGood: { successAt, sourcePublishedAt: '2026-02-31' } };
  const single = find(projectMandatoSourceHealth(scope, [row], 'unknown'), 'transparencia');
  assert.deepEqual(single, {
    source: 'transparencia', credential: 'not_required', lastAttempt: { status: 'partial', checkedAt },
    lastGoodSnapshot: { successAt, sourcePublishedAt: null },
  });
  const projected = find(projectMandatoSourceHealth(scope, [row, row], 'unknown'), 'transparencia');
  assert.equal(projected.lastAttempt, null);
  assert.equal(projected.lastGoodSnapshot, null);
  const graphql = find(projectMandatoSourceHealth(scope, [], { message: 'diagnóstico sintético' }), 'siop_graphql');
  assert.equal(graphql.credential, 'unknown');
});

test('C03: coleta mantém os dois metadados do último sucesso durante falha, parcial e desconexão', () => {
  const good = recordMandatoSourceObservation('scope-a', 'owner-a', 'ok', successAt, undefined, '2026-12-01');
  const previous = { scope: 'scope-a', mandatoHealth: good };
  for (const status of ['partial', 'error', 'not_linked']) {
    const observed = recordMandatoSourceObservation('scope-a', 'owner-a', status, checkedAt, previous, '2026-12-03');
    assert.deepEqual(observed.lastAttempt, { status, checkedAt });
    assert.deepEqual(observed.lastGoodSnapshot, { successAt, sourcePublishedAt: '2026-12-01' });
  }
  assert.equal(recordMandatoSourceObservation('scope-a', 'owner-b', 'error', checkedAt, previous).lastGoodSnapshot, null);
  assert.equal(recordMandatoSourceObservation('scope-b', 'owner-a', 'partial', checkedAt, previous).lastGoodSnapshot, null);
  assert.deepEqual(recordMandatoSourceObservation('scope-a', 'owner-a', 'ok', checkedAt, previous).lastGoodSnapshot,
    { successAt: checkedAt, sourcePublishedAt: null });
});

test('C03: publicação utiliza somente data válida ou instante com fuso declarado pela fonte', () => {
  const item = sourcePublishedAt => find(projectMandatoSourceHealth(scope, [
    { ...scope, source: 'transferegov', lastGood: { successAt, sourcePublishedAt } },
  ], 'unknown'), 'transferegov').lastGoodSnapshot.sourcePublishedAt;
  assert.equal(item('2026-12-01T09:00:00-03:00'), '2026-12-01T12:00:00.000Z');
  assert.equal(item('2026-12-01T09:00:00'), null);
  assert.equal(item('2026-02-31T09:00:00-03:00'), null);
});
