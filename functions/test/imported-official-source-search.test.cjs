const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createOfficialSourceSearch } = require('../lib/legislative-official/official-source-search');
const { UNCONFIRMED_ISSUER_WARNING } = require('../lib/legislative-official/legislative-monitor-core');
const now = '2026-12-01T16:00:00Z';
const input = { sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['SUS', 'orcamento'] };
const event = (id, body = 'SUS e orçamento') => ({ sourceEventId: id, subjectId: 'p1', kind: 'movement', title: 'Movimento oficial', body, occurredOn: '2026-11-30', url: 'https://www.camara.leg.br/propostas-legislativas/1' });
const source = collect => ({ id: 'camara', collect });

test('recursos de fase ficam isolados por consulta e são descartados ao concluir, cancelar e expirar', async () => {
  const { officialReadResources } = require('../lib/legislative-official/official-source-read-context');
  const maps = [];
  const service = createOfficialSourceSearch({ now: () => now, idleTimeoutMs: 25, sources: [source(async data => {
    const resources = officialReadResources();
    if (!data.state.sourceCheckpoint) { assert.equal(resources.size, 0); resources.set('phase', { synthetic: true }); maps.push(resources); }
    return { status: data.state.sourceCheckpoint ? 'ok' : 'partial', sourceCheckpoint: data.state.sourceCheckpoint ? '' : 'phase-pending', events: [] };
  })] });
  try {
    const first = await service.query('tenant:user', input);
    const other = await service.query('other:user', input);
    assert.notEqual(maps[0], maps[1]);
    await service.query('tenant:user', { ...input, cursor: first.cursor });
    assert.equal(maps[0].size, 0); assert.equal(maps[1].size, 1);
    await service.close('other:user', other.cursor); assert.equal(maps[1].size, 0);
    await service.query('tenant:user', input);
    await new Promise(resolve => setTimeout(resolve, 50)); assert.equal(maps[2].size, 0);
  } finally { service.dispose(); }
});

test('espera explícita de retentativa não é encerrada como checkpoint sem avanço', async () => {
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'waiting', retryAfterMs: 10, events: [] }))] });
  const first = await service.query('tenant:user', input);
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.canContinue, true); assert.equal(second.retryAfterMs, 10);
  await service.close('tenant:user', second.cursor);
});

test('prazo oficial de vários dias não é encurtado no relatório de espera', async () => {
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'waiting', retryAfterMs: 172800000, events: [] }))] });
  try { const result = await service.query('tenant:user', input); assert.equal(result.retryAfterMs, 172800000); }
  finally { service.dispose(); }
});

test('resultado distingue instante da consulta, captura documental e situação oficial sem inferir prioridade', async () => {
  const capturedAt = '2026-11-30T12:00:00Z';
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'ok', events: [
    { ...event('proposal'), kind: 'proposal', evidence: { capturedAt }, rawPayload: { detail: { id: 'p1', statusProposicao: { descricaoSituacao: 'Aguardando parecer', siglaOrgao: 'CCJ' } } } },
    { ...event('movement'), rawPayload: { proposal: { id: 'p1', statusProposicao: { descricaoSituacao: 'Situação atual diferente' } }, movement: { descricaoSituacao: 'Recebida na comissão', siglaOrgao: 'CSSF' } } },
    { ...event('mismatch'), rawPayload: { detail: { id: 'outro', statusProposicao: { descricaoSituacao: 'Não pertence ao registro' } } } },
  ] }))] });
  const result = await service.query('tenant:user', input);
  assert.equal(result.rows[0].observedAt, now); assert.equal(result.rows[0].capturedAt, capturedAt);
  assert.equal(result.rows[0].officialStatus, 'Aguardando parecer'); assert.equal(result.rows[0].officialOrgan, 'CCJ');
  assert.equal(result.rows[1].officialStatus, 'Recebida na comissão'); assert.equal(result.rows[1].officialOrgan, 'CSSF');
  assert.equal(result.rows[2].officialStatus, undefined); assert.equal(result.rows[0].priority, undefined);
});

test('alteração só de situação é entregue sem fingir avanço quando nada mudou', async () => {
  let count = 0, clock = now;
  const service = createOfficialSourceSearch({ now: () => clock, sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'same-page', events: [
    { ...event('m'), rawPayload: { proposal: { id: 'p1' }, movement: { descricaoSituacao: ++count === 1 ? 'Recebida' : 'Aprovada', siglaOrgao: 'CCJ' } } },
  ] }))] });
  const first = await service.query('tenant:user', input);
  clock = '2026-12-01T16:01:00Z';
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.rows[0].officialStatus, 'Aprovada'); assert.equal(second.rows[0].observedAt, clock);
  const third = await service.query('tenant:user', { ...input, cursor: second.cursor });
  assert.equal(third.rows.length, 0); assert.equal(third.queryEnded, true);
});

test('Senado preserva situação da proposição e órgão do informe, sem promover classificação de outra fonte', async () => {
  const events = [
    { ...event('p'), kind: 'proposal', rawPayload: { detail: { id: 'p1', situacaoAtual: 'Em comissão' } } },
    { ...event('m'), rawPayload: { processId: 'p1', informe: { colegiado: { sigla: 'CCJ' } }, priority: 'alta' }, evidence: { capturedAt: 'not-a-timestamp' } },
  ];
  const service = createOfficialSourceSearch({ now: () => now, sources: [{ id: 'senado', collect: async () => ({ status: 'ok', events }) }] });
  const result = await service.query('tenant:user', { ...input, sourceId: 'senado' });
  assert.equal(result.rows[0].officialStatus, 'Em comissão'); assert.equal(result.rows[1].officialOrgan, 'CCJ');
  assert.equal(result.rows[1].capturedAt, undefined); assert.equal(result.rows[1].priority, undefined);
});

const excerpt = (overrides = {}) => ({ sourceDocumentId: 'edition-216:page-2:excerpt-1', title: 'Trecho oficial sintético', publishedOn: '2026-11-30', url: 'https://www.sinj.df.gov.br/sinj/TextoArquivoDiario.aspx?id_file=synthetic', text: 'SUS e orçamento', contentSha256: 'a'.repeat(64), pages: [2, 3], pageKind: 'printed', capturedAt: now, warnings: ['Data do ato não confirmada.'], ...overrides });

test('trecho documental usa data de publicação e páginas, sem virar ato ou compartilhar identidade com evento', async () => {
  const document = excerpt();
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'ok', events: [event(document.sourceDocumentId)], documentExcerpts: [document, document] }))] });
  const result = await service.query('tenant:user', input);
  assert.equal(result.rows.length, 2);
  const row = result.rows.find(row => row.kind === 'document-excerpt');
  assert.ok(row); assert.equal(row.date, document.publishedOn); assert.deepEqual(row.pages, [2, 3]);
  assert.equal(row.contentSha256, document.contentSha256); assert.deepEqual(row.matchedTerms, ['SUS', 'orcamento']);
  assert.equal(result.observationsRead, 1); assert.equal(result.documentsRead, 2);
  assert.equal(result.status, 'partial'); assert.equal(result.queryEnded, true);
  assert.match(row.coverageWarnings.join(' '), /ato individual|individualizado/);
  assert.equal('occurredOn' in row, false);
});

test('trecho documental rejeita publicação, páginas, hash ou origem não verificáveis e mantém busca literal', async () => {
  const documents = [excerpt({ publishedOn: '2026-02-31' }), excerpt({ pages: [] }), excerpt({ pages: [0] }), excerpt({ pageKind: undefined }), excerpt({ capturedAt: '2026-12-01' }), excerpt({ url: 'https://example.com/one' }), excerpt({ contentSha256: 'invalid' }), excerpt({ sourceDocumentId: '' }), excerpt({ publishedOn: '2026-11-20' }), excerpt({ text: 'suscitado', title: 'Trecho sem termo' })];
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'ok', events: [], documentExcerpts: documents }))] });
  const result = await service.query('tenant:user', input);
  assert.equal(result.rows.length, 0); assert.equal(result.status, 'partial');
});

test('trecho documental atualizado reaparece como delta, deduplicado e restrito ao proprietário', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'partial', events: [], sourceCheckpoint: 'page-' + ++calls, documentExcerpts: [excerpt({ text: calls === 1 ? 'SUS' : 'SUS e orçamento' })] }))] });
  const first = await service.query('tenant:user', input);
  await assert.rejects(service.page('other:user', first.cursor, 1), { code: 'permission-denied' });
  const next = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(next.total, 1); assert.equal(next.rows.length, 1); assert.equal(next.rows[0].id, first.rows[0].id);
  assert.deepEqual(next.rows[0].matchedTerms, ['SUS', 'orcamento']);
  await service.close('tenant:user', next.cursor);
});

test('canal de trechos documentais não cria ocorrência ou evidência persistível no monitor legado', () => {
  const { evaluateSourceResponse } = require('../lib/legislative-official/legislative-monitor-core');
  const value = evaluateSourceResponse({ sourceId: 'executivo-df', expressions: ['SUS'], interestRevision: 'same', priorState: { baselineAt: '2026-11-20T00:00:00Z', interestRevision: 'same' }, result: { status: 'partial', events: [], documentExcerpts: [excerpt()] }, knownEventIds: new Set(), now });
  assert.deepEqual(value.observations, []); assert.deepEqual(value.occurrences, []);
  assert.equal(value.documents, undefined); assert.equal('documentExcerpts' in value, false);
});

test('mudança só no título sem correspondência marca a representação anterior de evento e trecho', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => {
    calls++;
    return { status: 'partial', sourceCheckpoint: 'title-' + calls,
      events: [{ ...event('title-only', 'Texto sem termo de busca.'), title: calls === 1 ? 'SUS' : 'Título corrigido' }],
      documentExcerpts: [excerpt({ title: calls === 1 ? 'SUS' : 'Título corrigido', text: 'Texto sem termo de busca.' })] };
  })] });
  const first = await service.query('tenant:user', input);
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.rows.length, 2);
  for (const row of second.rows) assert.equal(row.matchingRepresentation, 'previous');
  await service.close('tenant:user', second.cursor);
});

test('encerrar a consulta entrega todos os resultados do lote e elimina o cursor do servidor', async () => {
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'ok', events: Array.from({ length: 105 }, (_, i) => event('done-' + i)) }))] });
  const result = await service.query('tenant:user', input);
  assert.equal(result.rows.length, 105); assert.equal(result.queryEnded, true); assert.equal(result.cursor, null);
  await assert.rejects(service.page('tenant:user', result.queryId, 1), { code: 'failed-precondition' });
});

test('continuação envia só eventos novos e encerra sem guardar uma consulta sem avanço', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'unchanged', events: ++calls === 1 ? [event('m1')] : [event('m1'), event('m2')] }))] });
  const first = await service.query('tenant:user', input);
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.total, 2); assert.deepEqual(second.rows.map(x => x.title), ['Movimento oficial']);
  const last = await service.query('tenant:user', { ...input, cursor: second.cursor });
  assert.equal(last.rows.length, 0); assert.equal(last.queryEnded, true); assert.equal(last.cursor, null);
});

test('cancelamento valida proprietário, aborta a leitura e remove o estado privado', { timeout: 2000 }, async () => {
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async ({ signal }) => {
    entered(); await new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('synthetic abort')), { once: true })); return { status: 'ok', events: [] };
  })] });
  const queryId = '11111111-1111-4111-8111-111111111111';
  const pending = service.query('tenant:user', { ...input, queryId });
  await ready;
  await assert.rejects(service.close('other:user', queryId), { code: 'permission-denied' });
  await service.close('tenant:user', queryId);
  await assert.rejects(pending, { code: 'cancelled' });
  await assert.rejects(service.page('tenant:user', queryId, 1), { code: 'failed-precondition' });
});

test('consulta entrega ao coletor as datas civis inclusivas sem alterar o relógio de captura', async () => {
  let received;
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async value => { received = value; return { status: 'ok', events: [] }; })] });
  await service.query('tenant:user', { ...input, start: '2026-11-23', end: '2026-11-23' });
  assert.equal(received.queryFromDay, '2026-11-23'); assert.equal(received.queryThroughDay, '2026-11-23'); assert.equal(received.now, now);
  assert.ok(Date.parse(received.state.baselineAt) < Date.parse('2026-11-23T00:00:00-03:00'));
});
test('consulta valida antes da rede, não aceita origem arbitrária ou datas/termos inválidos', async () => {
  let calls = 0; const service = createOfficialSourceSearch({ sources: [source(async () => { calls++; return { status: 'ok', events: [] }; })], now: () => now });
  for (const data of [{ ...input, sourceId: 'https://localhost' }, { ...input, start: '2026-02-31' }, { ...input, end: '2026-12-02' }, { ...input, terms: [] }, { ...input, terms: ['x'.repeat(101)] }]) await assert.rejects(service.query('tenant:user', data), { code: 'invalid-argument' });
  assert.equal(calls, 0);
});
test('OR sem acentos, SUS palavra inteira, datas do período e deduplicação de movimento', async () => {
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'partial', events: [event('m1'), event('m1'), event('m2', 'suscitado'), { ...event('m3'), occurredOn: '2026-11-20' }], warning: 'Outra página pendente.' }))], now: () => now });
  const result = await service.query('tenant:user', input);
  assert.equal(result.total, 1); assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].kind, 'movement');
  assert.deepEqual(result.rows[0].matchedTerms, ['SUS', 'orcamento']);
  assert.equal(result.status, 'partial'); assert.equal(result.coverageCertified, false);
  assert.match(result.warning, /pendente/);
});
test('retoma em memória sem expor checkpoint; outro usuário não lê o cursor', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ sources: [source(async ({ state }) => { calls++; if (calls === 2) assert.equal(state.sourceCheckpoint, 'next-page'); return { status: 'partial', events: [event('m' + calls)], sourceCheckpoint: 'next-page' }; })], now: () => now });
  const first = await service.query('tenant-a:user', input);
  assert.equal('sourceCheckpoint' in first, false);
  await assert.rejects(service.query('tenant-b:user', { ...input, cursor: first.cursor }), { code: 'permission-denied' });
  await assert.rejects(service.query('tenant-a:other', { ...input, cursor: first.cursor }), { code: 'permission-denied' });
  const second = await service.query('tenant-a:user', { ...input, cursor: first.cursor });
  assert.equal(second.total, 2); assert.equal(calls, 2);
  await assert.rejects(service.query('tenant-a:user', { ...input, terms: ['educação'], cursor: first.cursor }), { code: 'invalid-argument' });
});
test('falha encerra o servidor sem apagar os positivos já entregues ao navegador', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ sources: [source(async () => { calls++; if (calls === 2) return { status: 'error', events: [], error: 'Fonte fora do ar.' }; return { status: 'partial', events: [event('m1')], sourceCheckpoint: 'retomar' }; })], now: () => now });
  const first = await service.query('tenant:user', input);
  const failed = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(first.rows.length, 1); assert.equal(failed.rows.length, 0); assert.equal(failed.total, 1); assert.equal(failed.status, 'partial'); assert.match(failed.error, /fora do ar/);
  assert.equal(failed.queryEnded, true);
  await assert.rejects(service.query('tenant:user', { ...input, cursor: first.cursor }), { code: 'failed-precondition' });
  const retried = await service.query('tenant:user', input); assert.equal(retried.rows.length, 1);
});
test('paginação não consulta rede e separa expiração de resultado vazio', async () => {
  let clock = now, calls = 0;
  const service = createOfficialSourceSearch({ sources: [source(async () => { calls++; return { status: 'partial', sourceCheckpoint: 'more', events: Array.from({ length: 105 }, (_, i) => event('m' + i)) }; })], now: () => clock });
  const first = await service.query('tenant:user', input); assert.equal(first.rows.length, 105); assert.equal(first.total, 105);
  const page = await service.page('tenant:user', first.cursor, 2); assert.equal(page.rows.length, 5); assert.equal(calls, 1);
  clock = '2026-12-01T16:16:00Z'; await assert.rejects(service.page('tenant:user', first.cursor, 1), { code: 'failed-precondition' });
});

test('expiração libera consultas ociosas sem depender de uma próxima leitura de resultado', async () => {
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'partial', events: [], sourceCheckpoint: 'more' }))], now: () => now, idleTimeoutMs: 75 });
  for (let i = 0; i < 6; i++) await service.query('tenant:user', input);
  await new Promise(resolve => setTimeout(resolve, 120));
  const fresh = await service.query('tenant:user', input); assert.equal(fresh.canContinue, true);
  await service.close('tenant:user', fresh.queryId);
});

test('um cliente não sobrescreve uma consulta de outro escolhendo o mesmo identificador', async () => {
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'partial', events: [], sourceCheckpoint: 'more' }))], now: () => now });
  const queryId = '22222222-2222-4222-8222-222222222222';
  await service.query('a:user', { ...input, queryId });
  await assert.rejects(service.query('b:user', { ...input, queryId }), { code: 'invalid-argument' });
  await service.close('a:user', queryId);
});

test('cancelar antes do início impede uma requisição atrasada de iniciar a coleta', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ now: () => now, sources: [source(async () => { calls++; return { status: 'ok', events: [] }; })] });
  const queryId = '33333333-3333-4333-8333-333333333333';
  await service.close('tenant:user', queryId);
  await assert.rejects(service.query('tenant:user', { ...input, queryId }), { code: 'cancelled' });
  assert.equal(calls, 0);
});
test('consulta concorrente do mesmo usuário é recusada e libera a reserva após erro', async () => {
  let release; const wait = new Promise(resolve => { release = resolve; });
  const service = createOfficialSourceSearch({ sources: [source(async () => { await wait; throw Error('network'); })], now: () => now });
  const first = service.query('tenant:user', input);
  await assert.rejects(service.query('tenant:user', input), { code: 'resource-exhausted' }); release();
  const result = await first; assert.equal(result.status, 'error'); assert.equal(result.rows.length, 0);
});

test('evento sem data ou vínculo oficial seguro não permite declarar cobertura completa', async () => {
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'ok', events: [event('m1'), { ...event('m2'), occurredOn: undefined }, { ...event('m3'), url: 'https://www.camara.leg.br:444/ato' }] }))], now: () => now });
  const result = await service.query('tenant:user', input);
  assert.equal(result.rows.length, 1); assert.equal(result.status, 'partial');
  assert.match(result.warning, /data|identidade|origem/i);
});

test('camada interativa preserva todas as representações repetidas sem perder correspondência tardia', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'more', events: [event('m1', ++calls === 1 ? 'SUS' : 'orçamento')] }))], now: () => now });
  const first = await service.query('tenant:user', input);
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.rows.length, 1); assert.deepEqual(second.rows[0].matchedTerms.sort(), ['SUS', 'orcamento']);
  assert.match(second.rows[0].text, /orçamento/);
});

test('uma representação atual sem termos identifica a correspondência anterior sem fingir que é atual', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'batch-' + ++calls, events: [event('m1', calls === 1 ? 'SUS' : 'educação')] }))], now: () => now });
  const first = await service.query('tenant:user', input);
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.rows.length, 1); assert.equal(second.rows[0].matchingRepresentation, 'previous');
  assert.equal(second.rows[0].text, 'SUS');
});

test('atos de órgão não confirmado chegam identificados e uma confirmação posterior atualiza o mesmo resultado', async () => {
  let calls = 0;
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'partial', sourceCheckpoint: 'batch-' + ++calls,
    events: [{ ...event('m1'), ...(calls === 1 ? { issuerConfirmation: 'unconfirmed', coverageWarnings: [UNCONFIRMED_ISSUER_WARNING] } : {}) }] }))], now: () => now });
  const first = await service.query('tenant:user', input);
  assert.equal(first.rows[0].issuerConfirmation, 'unconfirmed');
  const second = await service.query('tenant:user', { ...input, cursor: first.cursor });
  assert.equal(second.rows.length, 1); assert.equal(second.rows[0].issuerConfirmation, undefined);
  assert.equal(second.total, 1); assert.equal(second.rows[0].id, first.rows[0].id);
  assert.ok(!second.rows[0].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
});

test('metadado de órgão incerto impede cobertura completa mesmo se a fonte retornar ok', async () => {
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'ok', events: [{ ...event('m1'), issuerConfirmation: 'unconfirmed' }] }))], now: () => now });
  const value = await service.query('tenant:user', input);
  assert.equal(value.status, 'partial'); assert.ok(value.rows[0].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
});
test('catálogo distingue o recorte federal e a UF estadual para filtros do candidato', () => {
  const service = createOfficialSourceSearch({ sources: [source(async () => ({ status: 'ok', events: [] })), { id: 'alesp-sp', collect: async () => ({ status: 'ok', events: [] }) }], sourceUfs: { 'alesp-sp': 'SP' }, now: () => now });
  assert.equal(service.list().details.find(item => item.id === 'camara').label, 'Câmara dos Deputados');
  assert.equal(service.list().details.find(item => item.id === 'alesp-sp').uf, 'SP');
});
test('limite global de duas coletas simultâneas conserva o orçamento da instância', async () => {
  let release; const held = new Promise(resolve => { release = resolve; });
  const service = createOfficialSourceSearch({ sources: [source(async () => { await held; return { status: 'ok', events: [] }; })], now: () => now });
  const a = service.query('a:user', input), b = service.query('b:user', input);
  const blocked = assert.rejects(service.query('c:user', input), { code: 'resource-exhausted' });
  release(); await blocked; await Promise.all([a, b]);
});
test('a data final delimita a janela do coletor sem alterar o instante verdadeiro de captura', async () => {
  let received;
  const service = createOfficialSourceSearch({ sources: [source(async input => { received = input; return { status: 'ok', events: [] }; })], now: () => now });
  await service.query('tenant:user', { ...input, end: '2026-11-26' });
  assert.equal(received.queryThroughDay, '2026-11-26'); assert.equal(received.now, now);
});

test('início histórico considera o fuso civil de São Paulo inclusive durante horário de verão', async () => {
  let received;
  const service = createOfficialSourceSearch({ sources: [source(async input => { received = input; return { status: 'ok', events: [] }; })], now: () => now });
  await service.query('tenant:user', { ...input, start: '2018-11-10', end: '2018-11-11' });
  assert.equal(received.state.baselineAt, '2018-11-10T01:59:59.999Z');
});
test('conclusão parcial pode limpar o checkpoint e encerrar a continuação', async () => {
  let calls = 0;
  const search = createOfficialSourceSearch({ now: () => '2026-12-01T16:00:00Z', sources: [{ id: 'dou', collect: async () => (++calls === 1
    ? { status: 'partial', events: [], sourceCheckpoint: 'pending' }
    : { status: 'partial', events: [], sourceCheckpoint: '' }) }] });
  const input = { sourceId: 'dou', start: '2026-11-23', end: '2026-11-23', terms: ['SUS'] };
  const first = await search.query('tenant:user', input); assert.equal(first.canContinue, true);
  const second = await search.query('tenant:user', { ...input, cursor: first.cursor }); assert.equal(second.status, 'partial'); assert.equal(second.canContinue, false);
});
