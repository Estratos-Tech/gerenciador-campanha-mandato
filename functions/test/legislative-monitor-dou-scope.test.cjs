const { test } = require('node:test');
const assert = require('node:assert/strict');
const { douFederalCandidate, confirmsFederalScope } = require('../lib/legislative-monitor-dou-scope');

test('DOU classifica o recorte federal usando o órgão e o tipo oficiais', () => {
  const executive = ['Atos do Poder Executivo'];
  const health = ['Ministério da Saúde', 'Secretaria de Atenção Especializada à Saúde'];
  const budget = ['Ministério do Planejamento e Orçamento', 'Secretaria de Orçamento Federal'];
  assert.equal(douFederalCandidate({ artType: 'Decreto numerado', hierarchyList: executive }), 'decree');
  assert.equal(douFederalCandidate({ artType: 'Medida Provisória', hierarchyList: executive }), 'provisional-measure');
  assert.equal(douFederalCandidate({ artType: 'Portaria', hierarchyList: health }), 'sus-ordinance');
  assert.equal(douFederalCandidate({ artType: 'Portaria', hierarchyList: budget }), 'budget-ordinance');
  assert.equal(douFederalCandidate({
    artType: 'Portaria', hierarchyList: ['Ministério dos Transportes', 'Secretaria Nacional de Trânsito'],
  }), null);
  assert.equal(douFederalCandidate({
    artType: 'Mensagem', hierarchyList: ['Presidência da República'],
  }), null);
  assert.equal(douFederalCandidate({ artType: 'Portaria' }), undefined);
});

test('DOU exige texto pertinente antes de publicar decreto ou portaria no recorte', () => {
  assert.equal(confirmsFederalScope('provisional-measure', '', 'Art. 1º'), true);
  assert.equal(confirmsFederalScope('decree', 'Regulamenta a Lei nº 15.211.', ''), true);
  assert.equal(confirmsFederalScope('decree', 'Dispõe sobre a Medalha Marechal Sampaio.', 'A União institui outra medalha.'), false);
  assert.equal(confirmsFederalScope('sus-ordinance',
    'Inclui no Cadastro Nacional de Estabelecimentos de Saúde a Equipe de Telessaúde em Saúde Mental.',
    'Medicamentos e Materiais Especiais do Sistema Único de Saúde.'), true);
  assert.equal(confirmsFederalScope('sus-ordinance',
    'Autoriza afastamento de servidor.', 'Servidor do Ministério da Saúde em unidade do SUS.'), false);
  assert.equal(confirmsFederalScope('budget-ordinance',
    'Altera a Portaria SOF/MPO nº 28 que estabelece procedimentos e prazos para alterações orçamentárias.', ''), true);
  assert.equal(confirmsFederalScope('budget-ordinance', 'Dispõe sobre classificações orçamentárias das receitas.', ''), false);
});

test('DOU retém extra do mesmo dia sem hora oficial, mesmo após ausência registrada', async () => {
  const { collectDouSource } = require('../lib/legislative-monitor-sources');
  const { evaluateSourceResponse } = require('../lib/legislative-monitor-core');
  const now = '2026-11-25T13:00:00.000Z';
  const newAttempt = '2026-11-25T14:00:00.000Z';
  let extraPresent = false;
  const fakeFetch = async (url) => {
    const resource = new URL(url);
    if (resource.pathname === '/leiturajornal') {
      const extra = resource.searchParams.get('secao') === 'do1e';
      const row = {
        artType: extra ? 'Medida Provisória' : 'Mensagem',
        hierarchyList: [extra ? 'Atos do Poder Executivo' : 'Presidência da República'],
        urlTitle: extra ? 'publicacao-da-medida-provisoria-123456789' : 'despacho-987654321',
        pubName: extra ? 'DO1_EXTRA_A' : 'DO1', pubDate: '25/11/2026',
        editionNumber: extra ? '221-A' : '221', numberPage: '1',
      };
      const index = {
        dateUrl: '25-11-2026', section: extra ? 'DO1E,DO1_EXTRA_A' : 'DO1',
        typeNormDay: { DO1E: extraPresent }, jsonArray: extra && !extraPresent ? [] : [row],
      };
      return new Response(`<script id="params">${JSON.stringify(index)}</script>`, {
        headers: { 'content-type': 'text/html' },
      });
    }
    assert.equal(resource.pathname, '/web/dou/-/publicacao-da-medida-provisoria-123456789');
    return new Response('<div class="texto-dou"><p class="identifica">Medida Provisória</p><p class="ementa">Dispõe sobre orçamento.</p><p>Art. 1º</p></div>', {
      headers: { 'content-type': 'text/html' },
    });
  };
  const base = { sourceId: 'dou', expressions: ['orcamento'], interestRevision: 'revision-1', knownEventIds: new Set() };
  const first = evaluateSourceResponse({ ...base, now, result: await collectDouSource({ now }, fakeFetch) });
  assert.equal(first.occurrences.length, 0);

  extraPresent = true;
  const result = await collectDouSource({ now: newAttempt, state: first.state }, fakeFetch);
  const confirmed = evaluateSourceResponse({ ...base, priorState: first.state, now: newAttempt, result });
  assert.equal(confirmed.occurrences.length, 0);
  assert.equal(confirmed.observations[0].occurredOn, '2026-11-25');
  assert.equal(confirmed.observations[0].occurredAt, undefined);
  assert.equal(confirmed.observations[0].publishedAfter, undefined);

  const noAbsenceProof = await collectDouSource({ now: newAttempt, state: { ...first.state, sourceCheckpoint: undefined } }, fakeFetch);
  const held = evaluateSourceResponse({ ...base, priorState: first.state, now: newAttempt, result: noAbsenceProof });
  assert.equal(held.occurrences.length, 0);
  assert.equal(held.observations.length, 1);
  assert.match(noAbsenceProof.warning, /não informa a hora oficial/i);

  const withOfficialTime = {
    ...noAbsenceProof,
    events: noAbsenceProof.events.map((event) => ({ ...event, occurredAt: '2026-11-25T13:15:00.000Z' })),
  };
  assert.equal(evaluateSourceResponse({ ...base, priorState: held.state, now: newAttempt, result: withOfficialTime }).occurrences.length, 1);
});

test('DOU revisita a data anterior após meia-noite e retém atos válidos de índice parcial', async () => {
  const { collectDouSource } = require('../lib/legislative-monitor-sources');
  const { evaluateSourceResponse } = require('../lib/legislative-monitor-core');
  const now = '2026-11-26T03:20:00.000Z';
  const baselineAt = '2026-11-25T23:00:00.000Z';
  const priorState = {
    baselineAt, lastAttemptAt: baselineAt, interestRevision: 'rev',
    sourceCheckpoint: JSON.stringify({ occurredOn: '2026-11-25', extraAbsentAt: baselineAt }),
  };
  const officialBody = '<div class="texto-dou"><p class="identifica">Medida Provisória</p><p class="ementa">Orçamento.</p></div>';
  const seen = [];
  const fakeFetch = async (url) => {
    const route = new URL(url);
    if (route.pathname !== '/leiturajornal') return new Response(officialBody);
    const date = route.searchParams.get('data');
    const extra = route.searchParams.get('secao') === 'do1e';
    seen.push(date);
    const previousExtra = extra && date === '25-11-2026';
    const rows = previousExtra ? [null, {
      artType: 'Medida Provisória', hierarchyList: ['Atos do Poder Executivo'],
      urlTitle: 'ato-numero-52/ato-anterior-123456789', pubName: 'DO1_EXTRA_A',
      pubDate: '25/11/2026', editionNumber: '221-A', numberPage: '1',
    }] : [];
    return new Response(`<script id="params">${JSON.stringify({
      dateUrl: date, section: extra ? 'DO1E,DO1_EXTRA_A' : 'DO1',
      typeNormDay: { DO1E: previousExtra }, jsonArray: rows,
    })}</script>`);
  };
  const collected = await collectDouSource({ now, state: priorState }, fakeFetch);
  assert.deepEqual([...new Set(seen)].sort(), ['25-11-2026', '26-11-2026']);
  assert.equal(collected.status, 'partial');
  assert.match(collected.warning, /metadados/i);
  const evaluated = evaluateSourceResponse({
    sourceId: 'dou', priorState, expressions: ['orcamento'], interestRevision: 'rev',
    result: collected, knownEventIds: new Set(), now,
  });
  assert.equal(evaluated.occurrences.length, 0);
  assert.equal(evaluated.observations[0].occurredOn, '2026-11-25');
  assert.equal(evaluated.observations[0].sourceEventId, 'do1e:123456789');
  assert.equal(evaluated.observations[0].publishedAfter, undefined);
});
