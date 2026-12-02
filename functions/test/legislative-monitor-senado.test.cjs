const test = require('node:test');
const assert = require('node:assert/strict');

const { collectSenadoSource } = require(process.env.SENADO_MONITOR_MODULE || '../lib/legislative-monitor-senado');

const processId = 9136256;
const reportId = 2330873;
const documentUrl = 'https://legis.senado.gov.br/sdleg-getter/dadosabertos/documento/a47feaba-500a-4011-af0e-3f9f16968aad';
const ementa = 'Confere ao Município de Itapiranga, no Estado de Santa Catarina, o título de Berço Nacional da Oktoberfest.';
const detail = {
  id: processId,
  codigoMateria: 176536,
  identificacao: 'PL 5948/2026',
  sigla: 'PL',
  numero: '5948',
  ano: 2026,
  conteudo: { ementa },
  documento: { url: documentUrl, dataApresentacao: '2026-11-24' },
  autuacoes: [{
    informesLegislativos: [{
      id: reportId,
      data: '2026-11-24 10:38:29',
      descricao: 'Autuado o Projeto de Lei nº 5948/2026. O projeto vai à publicação.',
      colegiado: { codigo: 1998, sigla: 'PLEN', nome: 'Plenário do Senado Federal' },
    }, {
      id: 2330874,
      data: '2026-11-25 11:00:00',
      descricao: 'Distribuído à Comissão Temporária para análise.',
      colegiado: { codigo: 2629, sigla: 'CTIA', nome: 'Comissão Temporária Interna sobre Inteligência Artificial no Brasil' },
    }],
  }],
};
const listingItem = {
  id: processId,
  identificacao: 'PL 5948/2026',
  dataApresentacao: '2026-11-24',
  dataUltimaAtualizacao: '2026-11-25T14:30:00-03:00',
};

function jsonResponse(value) {
  return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
}

function senateFetch({ failLists = false, failDetail = false, failDocument = false, noText = false } = {}) {
  const calls = [];
  const fetcher = async (input, options = {}) => {
    const url = new URL(input);
    calls.push({ url, options });
    assert.equal(url.protocol, 'https:');
    if (url.hostname === 'legis.senado.leg.br' && url.pathname === '/dadosabertos/processo') {
      if (failLists) return new Response('unavailable', { status: 503 });
      return jsonResponse([listingItem]);
    }
    if (url.hostname === 'legis.senado.leg.br' && url.pathname === `/dadosabertos/processo/${processId}`) {
      if (failDetail) return new Response('unavailable', { status: 503 });
      return jsonResponse(detail);
    }
    if (url.hostname === 'legis.senado.gov.br' && url.href === documentUrl) {
      if (failDocument) return new Response('unavailable', { status: 503 });
      const html = noText ? '<html><body><p></p></body></html>' : '<html><body><main>Termo demonstrativo consta somente no corpo do projeto.</main></body></html>';
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    throw new Error(`Unexpected URL ${url.href}`);
  };
  return { calls, fetcher };
}

function withDocument(response) {
  const original = senateFetch().fetcher;
  return (url, options) => new URL(url).href === documentUrl ? response() : original(url, options);
}

const input = {
  now: '2026-11-25T15:00:00-03:00',
  state: {
    baselineAt: '2026-11-24T10:00:00-03:00',
    lastSuccessAt: '2026-11-24T10:00:00-03:00',
    lastAttemptAt: '2026-11-25T14:00:00-03:00',
  },
};

test('lote superior a 100 retoma os processos restantes e mantém uma falha mesmo se ela sair da listagem', async () => {
  let failFirst = true, listStage = 0;
  const detailed = [];
  const rows = Array.from({ length: 101 }, (_, index) => ({ ...listingItem, id: index + 1 }));
  const fetcher = async value => {
    const url = new URL(value);
    if (url.pathname === '/dadosabertos/processo') return jsonResponse(listStage === 0 ? rows : listStage === 1 ? rows.slice(1).map(row => row.id === 2 ? { ...row, dataUltimaAtualizacao: '2026-11-25T16:00:00-03:00' } : row) : []);
    if (url.pathname.startsWith('/dadosabertos/processo/')) {
      const id = Number(url.pathname.split('/').pop()); detailed.push(id);
      if (id === 1 && failFirst) return new Response('', { status: 503 });
      return jsonResponse({ ...detail, id });
    }
    return new Response('<html><body>Texto integral fictício.</body></html>', { headers: { 'content-type': 'text/html' } });
  };
  const first = await collectSenadoSource(input, fetcher);
  assert.equal(JSON.parse(first.sourceCheckpoint).pending.length, 2);
  listStage = 1; detailed.length = 0;
  const second = await collectSenadoSource({ ...input, now: '2026-11-25T16:00:00-03:00', state: { ...input.state, sourceCheckpoint: first.sourceCheckpoint } }, fetcher);
  assert.deepEqual(detailed.sort((a, b) => a - b), [1, 2, 101]);
  listStage = 2; failFirst = false; detailed.length = 0;
  const third = await collectSenadoSource({ ...input, now: '2026-11-25T17:00:00-03:00', state: { ...input.state, sourceCheckpoint: second.sourceCheckpoint } }, fetcher);
  assert.deepEqual(detailed, [1]);
  assert.ok(third.events.some(event => event.subjectId === '1' && event.kind === 'proposal'));
  assert.equal(third.sourceCheckpoint, new Date(input.now).toISOString());
});

test('coleta apresentação, informe de tramitação e colegiado com IDs oficiais', async () => {
  const { calls, fetcher } = senateFetch();
  const result = await collectSenadoSource(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(result.sourceCheckpoint, new Date(input.now).toISOString());
  assert.match(result.warning, /paginação/i);
  assert.match(result.warning, /agenda.*independente|pauta.*independente/i);
  assert.equal(result.events.length, 3);

  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.equal(proposal.sourceEventId, `proposal:${processId}`);
  assert.equal(proposal.subjectId, String(processId));
  assert.equal(proposal.title, 'PL 5948/2026');
  assert.equal(proposal.summary, ementa);
  assert.equal(proposal.occurredOn, '2026-11-24');
  assert.equal(proposal.occurredAt, undefined);
  assert.match(proposal.body, /Termo demonstrativo consta somente no corpo/);
  assert.equal(proposal.evidence.sourceUrl, documentUrl);
  assert.match(proposal.evidence.contentSha256, /^[a-f0-9]{64}$/);

  const movement = result.events.find(event => event.kind === 'movement');
  assert.equal(movement.sourceEventId, `movement:${reportId}`);
  assert.equal(movement.subjectId, String(processId));
  assert.match(movement.summary, /PLEN.*Plenário do Senado Federal/);
  assert.equal(movement.occurredAt, '2026-11-24T13:38:29.000Z');
  assert.equal(movement.rawPayload.informe.id, reportId);
  const commissionMovement = result.events.find(event => event.sourceEventId === 'movement:2330874');
  assert.equal(commissionMovement.kind, 'movement');
  assert.match(commissionMovement.summary, /CTIA.*Comissão Temporária/);

  const listCalls = calls.filter(call => call.url.pathname === '/dadosabertos/processo');
  assert.equal(listCalls.length, 2);
  assert.deepEqual(
    [listCalls[0].url.searchParams.get('dataInicioApresentacao'), listCalls[0].url.searchParams.get('dataFimApresentacao')],
    ['2026-11-24', '2026-11-25'],
  );
  assert.equal(listCalls[1].url.searchParams.get('numdias'), '30');
  assert.ok(calls.every(call => call.options.redirect === 'error'));
});

test('mantém eventos confirmados e sinaliza falha de detalhe ou documento', async t => {
  await t.test('documento indisponível', async () => {
    const { fetcher } = senateFetch({ failDocument: true });
    const result = await collectSenadoSource(input, fetcher);
    assert.equal(result.status, 'partial');
    assert.equal(result.sourceCheckpoint, new Date(input.state.lastAttemptAt).toISOString());
    assert.equal(result.events.length, 3);
    assert.match(result.warning, /inteiro teor|documento/i);
  });

  await t.test('detalhe indisponível depois de listas válidas', async () => {
    const { fetcher } = senateFetch({ failDetail: true });
    const result = await collectSenadoSource(input, fetcher);
    assert.equal(result.status, 'partial');
    assert.equal(result.sourceCheckpoint, new Date(input.state.lastAttemptAt).toISOString());
    assert.deepEqual(result.events, []);
    assert.match(result.warning, /detalhe/i);
  });

  await t.test('documento legível sem texto extraível', async () => {
    const { fetcher } = senateFetch({ noText: true });
    const result = await collectSenadoSource(input, fetcher);
    assert.equal(result.status, 'partial');
    assert.equal(result.sourceCheckpoint, new Date(input.state.lastAttemptAt).toISOString());
    assert.equal(result.events[0].body, ementa);
    assert.match(result.warning, /texto/i);
  });
});

test('não transforma duas listas vazias e sem paginação comprovada em cobertura completa', async () => {
  const fetcher = async inputUrl => {
    const url = new URL(inputUrl);
    assert.equal(url.pathname, '/dadosabertos/processo');
    return jsonResponse([]);
  };
  const result = await collectSenadoSource(input, fetcher);
  assert.equal(result.status, 'partial');
  assert.equal(result.sourceCheckpoint, new Date(input.now).toISOString());
  assert.deepEqual(result.events, []);
  assert.match(result.warning, /paginação/i);
});

test('primeira coleta não devolve movimentações anteriores à linha de base', async () => {
  const { fetcher } = senateFetch();
  const result = await collectSenadoSource({ now: '2026-11-25T15:00:00-03:00' }, fetcher);
  assert.deepEqual(result.events.filter(event => event.kind === 'movement'), []);
});

test('ignora processos do recorte de 30 dias atualizados antes da tentativa anterior', async () => {
  let detailCalls = 0;
  const stale = { ...listingItem, id: 777, dataUltimaAtualizacao: '2026-11-25T13:00:00-03:00' };
  const fetcher = async inputUrl => {
    const url = new URL(inputUrl);
    if (url.pathname === '/dadosabertos/processo') {
      return jsonResponse(url.searchParams.has('numdias') ? [stale] : []);
    }
    detailCalls += 1;
    return jsonResponse({ ...detail, id: 777 });
  };
  const result = await collectSenadoSource(input, fetcher);
  assert.equal(detailCalls, 0);
  assert.deepEqual(result.events, []);
});

test('retorna erro quando ambas as consultas de listagem falham', async () => {
  const { fetcher } = senateFetch({ failLists: true });
  const result = await collectSenadoSource(input, fetcher);
  assert.equal(result.status, 'error');
  assert.deepEqual(result.events, []);
  assert.ok(result.error);
});

test('Senado recupera informes posteriores ao baseline quando o texto chega após uma coleta bem-sucedida', async () => {
  const result = await collectSenadoSource({
    ...input, state: { ...input.state, lastSuccessAt: '2026-11-25T14:00:00-03:00' },
  }, senateFetch().fetcher);
  assert.ok(result.events.some(event => event.sourceEventId === 'movement:2330874'));
  assert.ok(result.events.some(event => event.sourceEventId === 'movement:' + reportId));
});

test('Senado pesquisa expressão após 80 mil caracteres do inteiro teor sem corte', async () => {
  const marker = 'expressao literal somente depois do antigo limite';
  const html = `<html><body>${'x'.repeat(2_000_000 - marker.length - 1)} ${marker}</body></html>`;
  const result = await collectSenadoSource(input, withDocument(() => new Response(html, { headers: { 'content-type': 'text/html' } })));
  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.ok(proposal.body.includes(marker));
  assert.equal(result.sourceCheckpoint, new Date(input.now).toISOString());
  assert.doesNotMatch(result.warning, /truncado/i);
});

test('Senado marca inteiro teor acima de 2 milhões de caracteres como pendente', async () => {
  const html = `<html><body>${'x'.repeat(2_000_001)}</body></html>`;
  const result = await collectSenadoSource(input, withDocument(() => new Response(html, { headers: { 'content-type': 'text/html' } })));
  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.equal(proposal.body, ementa);
  assert.match(result.warning, /excede.*2.000.000|2.000.000.*excede/i);
  assert.equal(result.sourceCheckpoint, new Date(input.state.lastAttemptAt).toISOString());
  assert.match(proposal.evidence.contentSha256, /^[a-f0-9]{64}$/);
});

test('Senado interrompe leitura acima do limite de bytes e conserva retomada', async () => {
  let pulls = 0;
  let arrayBufferCalled = false;
  const response = new Response(new ReadableStream({
    pull(controller) {
      pulls += 1;
      if (pulls === 1) controller.enqueue(new Uint8Array(15_000_000));
      else if (pulls === 2) controller.enqueue(new Uint8Array(1));
      else controller.close();
    },
  }), { headers: { 'content-type': 'text/plain' } });
  response.arrayBuffer = async () => { arrayBufferCalled = true; return new ArrayBuffer(0); };
  const result = await collectSenadoSource(input, withDocument(() => response));
  assert.equal(arrayBufferCalled, false);
  assert.ok(pulls >= 2);
  assert.equal(result.sourceCheckpoint, new Date(input.state.lastAttemptAt).toISOString());
  assert.match(result.warning, /inteiro teor|documento/i);
  assert.equal(result.events.find(event => event.kind === 'proposal').evidence, undefined);
});

test('consulta histórica do Senado limita apresentação e atualização ao dia final', async () => {
  const historical = { ...input, state: { baselineAt: input.state.baselineAt }, now: '2026-12-01T15:00:00-03:00', queryThroughDay: '2026-11-25' };
  const calls = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.pathname === '/dadosabertos/processo') return jsonResponse(parsed.searchParams.has('numdias')
      ? [{ ...listingItem, dataUltimaAtualizacao: '2026-11-26T10:00:00-03:00' }]
      : []);
    throw new Error(`Detalhe fora do recorte: ${parsed.href}`);
  };
  const result = await collectSenadoSource(historical, fetcher);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get('dataInicioApresentacao'), '2026-11-23');
  assert.equal(calls[0].searchParams.get('dataFimApresentacao'), '2026-11-25');
  assert.deepEqual(result.events, []);
  assert.equal(result.sourceCheckpoint, '2026-11-26T02:59:59.999Z');
  assert.match(result.warning, /30 dias|históric/i);
});
