const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  collectTenantSources,
  deliveryIdFor,
  matchExpressions,
  evaluateSourceResponse,
  occurrenceIdFor,
} = require('../lib/legislative-monitor-core');

const baseEvent = (sourceEventId, overrides = {}) => ({
  sourceEventId,
  subjectId: 'pl-2042',
  kind: 'movement',
  title: 'Proposição de teste',
  url: 'https://example.gov.br/official/2042',
  summary: 'Ementa sem os termos procurados',
  body: '',
  content: '',
  occurredAt: '2026-11-25T12:30:00.000Z',
  rawPayload: { sourceEventId },
  ...overrides,
});

test('SUS exige palavra inteira sem alterar OU, acentos ou a busca literal dos demais termos', () => {
  for (const text of ['suscitado', 'sustentar', 'suspensão', 'SUS2', '_SUS', 'œSUS']) {
    assert.deepEqual(matchExpressions(['SUS'], [text]), [], text);
  }
  for (const text of ['SUS', '(sus)', 'SÚS,', 'financiamento do SUS.', 'SUS/Saúde']) {
    assert.deepEqual(matchExpressions(['SUS'], [text]), ['SUS'], text);
  }
  assert.deepEqual(matchExpressions(['SUS', 'orcamento'], ['suspensão do orçamento']), ['orcamento']);
  assert.deepEqual(matchExpressions(['orça'], ['orçamento']), ['orça']);
});

class MemoryStore {
  states = new Map();
  observations = new Map();
  occurrences = new Map();
  key(tenantId, sourceId) { return tenantId + '|' + sourceId; }
  async getSourceState(tenantId, sourceId) {
    return this.states.get(this.key(tenantId, sourceId));
  }
  async getKnownEventIds(tenantId, eventIds) {
    const known = new Set();
    for (const eventId of eventIds) {
      if (this.observations.has(tenantId + '|' + eventId)) known.add(eventId);
    }
    return known;
  }
  async commitSourceEvaluation(tenantId, sourceId, evaluation) {
    for (const observation of evaluation.observations) {
      this.observations.set(tenantId + '|' + observation.eventId, observation);
    }
    for (const occurrence of evaluation.occurrences) {
      this.occurrences.set(tenantId + '|' + occurrence.eventId, occurrence);
    }
    this.states.set(this.key(tenantId, sourceId), evaluation.state);
  }
}

test('matching textual uses OU, ignora acentos e caixa e preserva os termos originais', () => {
  const initial = evaluateSourceResponse({
    sourceId: 'camara',
    expressions: ['Saúde mental', 'ORCAMENTO'],
    interestRevision: 'v1',
    result: { status: 'ok', events: [], nextCursor: 'start' },
    knownEventIds: new Set(),
    now: '2026-11-25T12:00:00.000Z',
  });
  const result = evaluateSourceResponse({
    sourceId: 'camara',
    priorState: initial.state,
    expressions: ['Saúde mental', 'ORCAMENTO'],
    interestRevision: 'v1',
    result: { status: 'ok', events: [baseEvent('move-1', {
      body: 'TEXTO INTEGRAL: orçamento e saúde mental.',
    })], nextCursor: 'next' },
    knownEventIds: new Set(),
    now: '2026-11-25T13:00:00.000Z',
  });
  assert.equal(result.occurrences.length, 1);
  assert.deepEqual(result.occurrences[0].matchedTerms, ['Saúde mental', 'ORCAMENTO']);
  assert.equal(result.observations[0].body, 'TEXTO INTEGRAL: orçamento e saúde mental.');
});

test('baseline por fonte não gera ocorrências históricas', () => {
  const result = evaluateSourceResponse({
    sourceId: 'senado',
    expressions: ['Orçamento'],
    interestRevision: 'v1',
    result: { status: 'ok', events: [baseEvent('old-1', { body: 'orçamento passado' })], nextCursor: 'cursor-1' },
    knownEventIds: new Set(),
    now: '2026-11-25T12:00:00.000Z',
  });
  assert.equal(result.baselineEstablished, true);
  assert.equal(result.observations.length, 1);
  assert.deepEqual(result.occurrences, []);
  assert.equal(result.state.cursor, 'cursor-1');
});

test('duas movimentações da mesma proposição permanecem ocorrências distintas', () => {
  const baseline = evaluateSourceResponse({
    sourceId: 'sapl-ac', expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'ok', events: [], nextCursor: 'start' },
    knownEventIds: new Set(), now: '2026-11-25T12:00:00.000Z',
  });
  const result = evaluateSourceResponse({
    sourceId: 'sapl-ac', priorState: baseline.state,
    expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'ok', events: [
      baseEvent('tramitacao-1', { sourceId: undefined, content: 'Parecer de saúde aprovado' }),
      baseEvent('tramitacao-2', { content: 'Projeto de saúde encaminhado' }),
    ], nextCursor: 'next' },
    knownEventIds: new Set(), now: '2026-11-25T13:00:00.000Z',
  });
  assert.equal(result.occurrences.length, 2);
  assert.notEqual(result.occurrences[0].eventId, result.occurrences[1].eventId);
  assert.notEqual(
    occurrenceIdFor({ sourceId: 'sapl-ac', subjectId: 'pl-2042', sourceEventId: 'tramitacao-1' }),
    occurrenceIdFor({ sourceId: 'sapl-ac', subjectId: 'pl-2042', sourceEventId: 'tramitacao-2' }),
  );
});

test('uma ocorrência repetida em ciclos mantém uma única entrada para boletim', () => {
  const baseline = evaluateSourceResponse({
    sourceId: 'camara', expressions: ['clima'], interestRevision: 'v1',
    result: { status: 'ok', events: [], nextCursor: 'start' },
    knownEventIds: new Set(), now: '2026-11-25T12:00:00.000Z',
  });
  const event = baseEvent('move-9', { content: 'Política de clima' });
  const first = evaluateSourceResponse({
    sourceId: 'camara', priorState: baseline.state, expressions: ['clima'], interestRevision: 'v1',
    result: { status: 'ok', events: [event], nextCursor: 'next' }, knownEventIds: new Set(),
    now: '2026-11-25T13:00:00.000Z',
  });
  const second = evaluateSourceResponse({
    sourceId: 'camara', priorState: first.state, expressions: ['clima'], interestRevision: 'v1',
    result: { status: 'ok', events: [event], nextCursor: 'next' },
    knownEventIds: new Set([first.occurrences[0].eventId]), now: '2026-11-25T14:00:00.000Z',
  });
  assert.equal(first.occurrences.length, 1);
  assert.equal(second.occurrences.length, 0);
});

test('falha de fonte preserva cursor e sucesso vazio o avança', () => {
  const priorState = {
    status: 'ok', cursor: 'cursor-1', baselineAt: '2026-11-25T12:00:00.000Z',
    interestRevision: 'v1', lastSuccessAt: '2026-11-25T12:00:00.000Z',
  };
  const failed = evaluateSourceResponse({
    sourceId: 'senado', priorState, expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'error', events: [], error: 'HTTP 503' }, knownEventIds: new Set(),
    now: '2026-11-25T13:00:00.000Z',
  });
  assert.equal(failed.state.status, 'error');
  assert.equal(failed.state.cursor, 'cursor-1');
  assert.equal(failed.state.lastSuccessAt, priorState.lastSuccessAt);
  const empty = evaluateSourceResponse({
    sourceId: 'senado', priorState, expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'ok', events: [], nextCursor: 'cursor-2' }, knownEventIds: new Set(),
    now: '2026-11-25T14:00:00.000Z',
  });
  assert.equal(empty.state.status, 'ok');
  assert.equal(empty.state.cursor, 'cursor-2');
  assert.deepEqual(empty.occurrences, []);
});

test('fonte parcial conserva positivos com aviso e não avança o último cursor bem-sucedido', () => {
  const priorState = {
    status: 'ok', cursor: 'cursor-1', baselineAt: '2026-11-25T12:00:00.000Z',
    interestRevision: 'v1', lastSuccessAt: '2026-11-25T12:00:00.000Z',
  };
  const result = evaluateSourceResponse({
    sourceId: 'dou-do1', priorState, expressions: ['orçamento'], interestRevision: 'v1',
    result: { status: 'partial', events: [baseEvent('publication-1', { content: 'Orçamento anual' })], nextCursor: 'cursor-2', warning: 'Paginação pendente' },
    knownEventIds: new Set(), now: '2026-11-25T13:00:00.000Z',
  });
  assert.equal(result.state.status, 'partial');
  assert.equal(result.state.cursor, 'cursor-1');
  assert.equal(result.state.lastSuccessAt, priorState.lastSuccessAt);
  assert.equal(result.occurrences.length, 1);
  assert.deepEqual(result.occurrences[0].coverageWarnings, ['Paginação pendente']);
});

test('primeira resposta parcial estabelece baseline sem criar alertas históricos', () => {
  const result = evaluateSourceResponse({
    sourceId: 'dou', expressions: ['Orçamento'], interestRevision: 'v1',
    result: { status: 'partial', events: [baseEvent('old-publication', { content: 'Orçamento anterior' })], nextCursor: 'unconfirmed', warning: 'Índice parcial' },
    knownEventIds: new Set(), now: '2026-11-25T12:00:00.000Z',
  });
  assert.equal(result.baselineEstablished, true);
  assert.equal(result.state.baselineAt, '2026-11-25T12:00:00.000Z');
  assert.equal(result.state.cursor, undefined);
  assert.deepEqual(result.occurrences, []);
});

test('baseline parcial não transforma histórico perdido em novidade e aceita publicação nova observada com atraso', () => {
  const initial = evaluateSourceResponse({
    sourceId: 'senado', expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'partial', events: [baseEvent('old-id', { occurredAt: '2026-11-25T11:00:00.000Z', body: 'Saúde histórica' })], warning: 'Paginação parcial' },
    knownEventIds: new Set(), now: '2026-11-25T12:00:00.000Z',
  });
  const later = evaluateSourceResponse({
    sourceId: 'senado', priorState: initial.state, expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'partial', events: [
      baseEvent('old-id', { occurredAt: '2026-11-25T11:00:00.000Z', body: 'Saúde histórica' }),
      baseEvent('late-new-id', { occurredAt: '2026-11-25T12:30:00.000Z', body: 'Saúde publicada após o baseline' }),
    ], warning: 'Paginação parcial' },
    knownEventIds: new Set([occurrenceIdFor({ sourceId: 'senado', subjectId: 'pl-2042', sourceEventId: 'old-id' })]),
    now: '2026-11-25T13:00:00.000Z',
  });
  assert.deepEqual(later.occurrences.map(event => event.sourceEventId), ['late-new-id']);
});

test('data oficial sem horário só confirma novidade após o dia da baseline', () => {
  const priorState = { baselineAt: '2026-11-25T12:00:00.000Z', interestRevision: 'v1' };
  const sameDay = evaluateSourceResponse({
    sourceId: 'dou', priorState, expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'partial', events: [baseEvent('same-day', { occurredAt: undefined, occurredOn: '2026-11-25', content: 'Saúde no DOU' })] },
    knownEventIds: new Set(), now: '2026-11-25T14:00:00.000Z',
  });
  const nextDay = evaluateSourceResponse({
    sourceId: 'dou', priorState, expressions: ['saúde'], interestRevision: 'v1',
    result: { status: 'partial', events: [baseEvent('next-day', { occurredAt: undefined, occurredOn: '2026-11-26', content: 'Saúde no DOU' })] },
    knownEventIds: new Set(), now: '2026-11-26T14:00:00.000Z',
  });
  assert.equal(sameDay.occurrences.length, 0);
  assert.deepEqual(nextDay.occurrences.map(event => event.sourceEventId), ['next-day']);
});

test('baseline parcial da nova revisão prevalece sobre o último sucesso da revisão anterior', () => {
  const initial = evaluateSourceResponse({
    sourceId: 'camara',
    priorState: { status: 'ok', interestRevision: 'old', baselineAt: '2026-11-24T12:00:00.000Z', lastSuccessAt: '2026-11-24T12:00:00.000Z' },
    expressions: ['saúde'], interestRevision: 'new',
    result: { status: 'partial', events: [], warning: 'página parcial' },
    knownEventIds: new Set(), now: '2026-11-25T12:00:00.000Z',
  });
  const next = evaluateSourceResponse({
    sourceId: 'camara', priorState: initial.state, expressions: ['saúde'], interestRevision: 'new',
    result: { status: 'partial', events: [
      baseEvent('old-revision', { occurredAt: '2026-11-25T11:00:00.000Z', body: 'Saúde histórica anterior ao novo baseline' }),
      baseEvent('new-revision', { occurredAt: '2026-11-25T12:30:00.000Z', body: 'Saúde após o novo baseline' }),
    ], warning: 'página parcial' },
    knownEventIds: new Set(), now: '2026-11-25T13:00:00.000Z',
  });
  assert.deepEqual(next.occurrences.map(event => event.sourceEventId), ['new-revision']);
});

test('fontes indisponível e sem novidades têm estados diferentes', async () => {
  const store = new MemoryStore();
  const report = await collectTenantSources({
    tenantId: 'cabinet-a', expressions: ['mineração'], interestRevision: 'v1',
    now: '2026-11-25T12:00:00.000Z', store,
    sources: [
      { id: 'offline', collect: async () => { throw new Error('network'); } },
      { id: 'quiet', collect: async () => ({ status: 'ok', events: [], nextCursor: 'cursor-quiet' }) },
    ],
  });
  assert.equal(report.sources.offline.status, 'error');
  assert.equal(report.sources.quiet.status, 'ok');
  assert.equal((await store.getSourceState('cabinet-a', 'offline')).cursor, undefined);
  assert.equal((await store.getSourceState('cabinet-a', 'quiet')).cursor, 'cursor-quiet');
});

test('dois gabinetes não compartilham estado ou ocorrências e ciclos repetidos são idempotentes', async () => {
  const store = new MemoryStore();
  const source = { id: 'camara', collect: async ({ state }) => state?.baselineAt
    ? { status: 'ok', nextCursor: 'next', events: [baseEvent('move-a', { body: 'Proteção ambiental' })] }
    : { status: 'ok', nextCursor: 'start', events: [] } };
  const baselineA = await collectTenantSources({
    tenantId: 'cabinet-a', expressions: ['ambiental'], interestRevision: 'v1',
    now: '2026-11-25T12:00:00.000Z', sources: [source], store,
  });
  const baselineB = await collectTenantSources({
    tenantId: 'cabinet-b', expressions: ['orçamento'], interestRevision: 'v1',
    now: '2026-11-25T12:00:00.000Z', sources: [source], store,
  });
  const newA = await collectTenantSources({
    tenantId: 'cabinet-a', expressions: ['ambiental'], interestRevision: 'v1',
    now: '2026-11-25T13:00:00.000Z', sources: [source], store,
  });
  const newB = await collectTenantSources({
    tenantId: 'cabinet-b', expressions: ['orçamento'], interestRevision: 'v1',
    now: '2026-11-25T13:00:00.000Z', sources: [source], store,
  });
  const repeatA = await collectTenantSources({
    tenantId: 'cabinet-a', expressions: ['ambiental'], interestRevision: 'v1',
    now: '2026-11-25T14:00:00.000Z', sources: [source], store,
  });
  assert.equal(baselineA.sources.camara.occurrences, 0);
  assert.equal(baselineB.sources.camara.occurrences, 0);
  assert.equal(newA.sources.camara.occurrences, 1);
  assert.equal(newB.sources.camara.occurrences, 0);
  assert.equal(repeatA.sources.camara.occurrences, 0);
  assert.equal(store.occurrences.size, 1);
  const eventId = occurrenceIdFor({ sourceId: 'camara', subjectId: 'pl-2042', sourceEventId: 'move-a' });
  assert.equal(store.occurrences.has('cabinet-a|' + eventId), true);
  assert.equal(store.occurrences.has('cabinet-b|' + eventId), false);
  assert.notEqual(deliveryIdFor('recipient-a', eventId), deliveryIdFor('recipient-b', eventId));
});

test('coleta casas independentes em paralelo com limite e registra a cobertura na ordem configurada', async () => {
  let active = 0;
  let peak = 0;
  const sourceIds = ['dou', 'camara', 'senado', 'sp', 'pa', 'pr', 'rs'];
  const sources = sourceIds.map(id => ({
    id,
    collect: async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setImmediate(resolve));
      active -= 1;
      if (id === 'camara') throw Error('Fonte indisponível');
      return { status: 'ok', events: [] };
    },
  }));
  const report = await collectTenantSources({
    tenantId: 'cabinet-a', expressions: ['saúde'], interestRevision: 'v1',
    now: '2026-11-25T12:00:00.000Z', store: new MemoryStore(), sources,
  });

  assert.equal(peak, 3);
  assert.deepEqual(Object.keys(report.sources), sourceIds);
  assert.equal(report.status, 'partial');
  assert.equal(report.sources.camara.status, 'error');
  assert.equal(report.sources.rs.status, 'ok');
});

test('evento posterior à linha de base é recuperado quando o corpo só fica disponível após outro sucesso', () => {
  const baselineAt = '2026-11-25T10:00:00.000Z';
  const now = '2026-11-25T14:00:00.000Z';
  const recovered = baseEvent('delayed-body', { occurredAt: '2026-11-25T11:00:00.000Z', body: 'Saúde mental' });
  const input = {
    sourceId: 'camara', priorState: { baselineAt, lastSuccessAt: '2026-11-25T13:00:00.000Z', interestRevision: 'v1' },
    expressions: ['saúde mental'], interestRevision: 'v1', result: { status: 'ok', events: [recovered] },
    knownEventIds: new Set(), now,
  };
  const result = evaluateSourceResponse(input);
  assert.deepEqual(result.occurrences.map(event => event.sourceEventId), ['delayed-body']);
  const repeated = evaluateSourceResponse({
    ...input, priorState: result.state, knownEventIds: new Set(result.occurrences.map(event => event.eventId)),
    now: '2026-11-25T15:00:00.000Z',
  });
  assert.deepEqual(repeated.occurrences, []);
});

test('expressões encontram quebra de linha de PDF dentro de um campo e respeitam campos separados', () => {
  const { matchExpressions } = require('../lib/legislative-monitor-core');
  assert.deepEqual(matchExpressions(['saúde mental'], ['Política de SAÚDE\n\tMENTAL para todos.']), ['saúde mental']);
  assert.deepEqual(matchExpressions(['saúde mental'], ['saúde', 'mental']), []);
});
