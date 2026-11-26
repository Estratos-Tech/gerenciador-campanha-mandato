const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const monitorLib = process.env.LEGISLATIVE_MONITOR_BUILD_DIR || path.join(__dirname, '../lib');
const { collectSpSource, collectScSource } = require(path.join(monitorLib, 'legislative-monitor-state-south'));
const { matchExpressions } = require(path.join(monitorLib, 'legislative-monitor-core'));
const now = '2026-11-26T15:00:00Z';
const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const html = body => new Response('<html><body>' + body + '</body></html>', { headers: { 'content-type': 'text/html' } });
const page = (content, number, count, size = 1) => ({ content, number, totalElements: count, totalPages: Math.ceil(count / size), size });
const spRow = id => ({ idProcesso: id, flPropositura: true, descricao: `PL ${id}/2026`, numeroTipo: id, anoTipo: 2026, dtPublicacao: '2026-11-23', flPossuiTramitacao: false });
const resume = (state, result) => ({ ...state, sourceCheckpoint: result.sourceCheckpoint || state.sourceCheckpoint });

test('SP inicia o feed desde a linha de base mesmo com checkpoint legado de publicação já avançado', async () => {
  let state = { baselineAt: '2026-11-22T12:00:00Z', sourceCheckpoint: '2026-11-26' };
  const days = new Set();
  const fetcher = async input => {
    const u = new URL(input);
    if (u.pathname.startsWith('/notificacao/tramitacoes/')) { days.add(u.pathname.split('/').at(-1)); return json([]); }
    return json(page([], 0, 0, 20));
  };
  for (let n = 0; n < 4; n++) {
    const r = await collectSpSource({ state, now }, fetcher, { maxMovementDays: 3 });
    state = resume(state, r);
  }
  assert.ok(days.has('2026-11-23'), 'a publicação já avançou, mas a descoberta de tramitações dessa data ainda faltava');
  assert.ok(days.has('2026-11-24'));
  assert.equal(JSON.parse(state.sourceCheckpoint).movementFeedInitialized, true);
});

test('SP recupera semana completa e páginas que excedem o lote sem reiniciar na primeira', async () => {
  let state = { baselineAt: '2026-11-22T23:00:00-03:00' };
  const visited = [], ids = new Set();
  const fetcher = async input => {
    const url = new URL(input), n = Number(url.searchParams.get('page') || 0);
    if (url.pathname === '/processo') {
      assert.equal(url.searchParams.get('dtInicio'), '2026-11-22');
      visited.push(n);
      return json(page([spRow(100 + n)], n, 3));
    }
    const id = Number(url.pathname.match(/(\d+)$/)[1]);
    if (url.pathname.includes('/detalhes/')) return json(spRow(id));
    return json(page([{ idDocumento: id, texto: 'Inteiro teor oficial.' }], 0, 1));
  };
  for (let attempt = 0; attempt < 6 && ids.size < 3; attempt++) {
    const result = await collectSpSource({ state, now }, fetcher, { pageSize: 1, maxListPages: 1 });
    for (const event of result.events) ids.add(event.subjectId);
    assert.ok(result.sourceCheckpoint, 'progresso parcial precisa ser persistido');
    state = resume(state, result);
  }
  assert.deepEqual([...ids].sort(), ['100', '101', '102']);
  assert.deepEqual(visited.slice(0, 3), [0, 1, 2]);
});

test('SP retoma páginas de documentos e encontra termo apenas na página posterior ao limite', async () => {
  let state = { baselineAt: '2026-11-22T23:00:00-03:00' };
  let matched = false;
  const visited = [];
  for (let attempt = 0; attempt < 15 && !matched; attempt++) {
    const result = await collectSpSource({ state, now }, async input => {
      const url = new URL(input), n = Number(url.searchParams.get('page') || 0);
      if (url.pathname === '/processo') return json(page([spRow(42)], 0, 1));
      if (url.pathname.includes('/detalhes/')) return json(spRow(42));
      visited.push(n);
      return json(page([{ idDocumento: 100 + n, texto: n === 10 ? 'saúde mental no documento tardio' : 'texto administrativo' }], n, 11));
    }, { maxDetailPages: 1 });
    matched ||= result.events.some(event => matchExpressions(['saúde mental'], [event.body]).length > 0);
    state = resume(state, result);
  }
  assert.equal(matched, true);
  assert.ok(visited.includes(10));
});

function scCard(id) {
  return `<div class="card card-alesc"><h4 class="card-title"><a href="/proposicoes/${id}">PL./0001/2026</a></h4><p>Resumo oficial</p><div class="row"><div>Entrada</div><div>23/11/2026</div></div></div>`;
}
function scDetail(body) { return `<head><meta name="title" content="PL./0001/2026"></head>${body}`; }

test('SC retoma a sexta página e o sexto documento, sem cortar a semana nos dois últimos dias', async () => {
  let state = { baselineAt: '2026-11-22T23:00:00-03:00' };
  const ids = new Set(), documents = new Set();
  let matched = false;
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('/processo-legislativo')) {
      assert.equal(url.searchParams.get('inicio'), '2026-11-22');
      const n = Number(url.searchParams.get('page'));
      return html(scCard('A000' + (n - 1)) + `<div>Exibindo ${n} - ${n} de 6</div>`);
    }
    if (url.pathname.endsWith('/tramitacoes')) return html(scDetail('<li class="timeline-item"><p class="fw-bold">Encaminhado</p><small>25/11/2026</small></li>'));
    if (url.pathname.endsWith('/documentos')) return html(scDetail(Array.from({ length: 6 }, (_, n) => `<li><a href="/documentos/D000${n}">Documento</a></li>`).join('')));
    documents.add(url.pathname);
    return new Response(url.pathname.includes('D0005') ? 'saúde mental no sexto documento' : 'texto administrativo', { headers: { 'content-type': 'text/plain' } });
  };
  for (let attempt = 0; attempt < 50 && (ids.size < 6 || !matched); attempt++) {
    const result = await collectScSource({ state, now }, fetcher, { maxListPages: 1, maxDocuments: 1 });
    for (const event of result.events) ids.add(event.subjectId);
    matched ||= result.events.some(event => matchExpressions(['saúde mental'], [event.body]).length > 0);
    state = resume(state, result);
  }
  assert.equal(ids.size, 6);
  assert.equal(matched, true);
  assert.ok(documents.has('/documentos/D0005/download'));
});

test('SC preserva falha de documento mesmo se a proposição sair da lista seguinte', async () => {
  let state = { baselineAt: '2026-11-22T23:00:00-03:00' }, fail = true, listed = true;
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('/processo-legislativo')) return html(listed ? scCard('A0001') + '<div>Exibindo 1 - 1 de 1</div>' : '<div>Exibindo 1 - 0 de 0</div>');
    if (url.pathname.endsWith('/tramitacoes')) return html(scDetail(''));
    if (url.pathname.endsWith('/documentos')) return html(scDetail('<a href="/documentos/D0001">Documento</a>'));
    if (fail) throw Error('Falha temporária');
    return new Response('saúde mental recuperada', { headers: { 'content-type': 'text/plain' } });
  };
  const first = await collectScSource({ state, now }, fetcher);
  state = resume(state, first); fail = false; listed = false;
  const second = await collectScSource({ state, now: '2026-11-27T15:00:00Z' }, fetcher);
  assert.ok(second.events.some(event => event.subjectId === 'A0001' && /saúde mental/.test(event.body || '')));
});

test('SP não encerra a tarefa quando a última página de documentos vem vazia com total positivo', async () => {
  const result = await collectSpSource({ state: { baselineAt: '2026-11-22T12:00:00Z' }, now }, async input => {
    const url = new URL(input);
    if (url.pathname === '/processo') return json(page([spRow(42)], 0, 1));
    if (url.pathname.includes('/detalhes/')) return json(spRow(42));
    return json(page([], 0, 1));
  });
  assert.ok(result.sourceCheckpoint.startsWith('{'));
  assert.equal(JSON.parse(result.sourceCheckpoint).pending[0].id, '42');
});

test('SC roda documentos falhos em ordem justa sem bloquear o sexto arquivo', async () => {
  let state = { baselineAt: '2026-11-22T12:00:00Z' }, matched = false;
  for (let attempt = 0; attempt < 3 && !matched; attempt++) {
    const result = await collectScSource({ state, now }, async input => {
      const url = new URL(input);
      if (url.pathname.includes('/processo-legislativo')) return html(scCard('A0001') + '<div>Exibindo 1 - 1 de 1</div>');
      if (url.pathname.endsWith('/tramitacoes')) return html(scDetail(''));
      if (url.pathname.endsWith('/documentos')) return html(scDetail(Array.from({ length: 6 }, (_, n) => `<a href="/documentos/D000${n}">Documento</a>`).join('')));
      if (!url.pathname.includes('D0005')) throw Error('Falha permanente nesta amostra');
      return new Response('saúde mental recuperada', { headers: { 'content-type': 'text/plain' } });
    });
    matched ||= result.events.some(event => /saúde mental/.test(event.body || ''));
    state = resume(state, result);
  }
  assert.equal(matched, true);
  assert.ok(state.sourceCheckpoint.startsWith('{'), 'as cinco falhas devem continuar pendentes');
});

test('SC encontra expressão após 80 mil caracteres sem truncar o texto consultável', async () => {
  const result = await collectScSource({ state: { baselineAt: '2026-11-22T12:00:00Z' }, now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('/processo-legislativo')) return html(scCard('A0001') + '<div>Exibindo 1 - 1 de 1</div>');
    if (url.pathname.endsWith('/tramitacoes')) return html(scDetail(''));
    if (url.pathname.endsWith('/documentos')) return html(scDetail('<a href="/documentos/D0001">Documento</a>'));
    return new Response('Texto administrativo. '.repeat(4500) + 'saúde mental no final', { headers: { 'content-type': 'text/plain' } });
  });
  assert.ok(result.events.some(event => matchExpressions(['saúde mental'], [event.body]).length > 0));
});

const spFeedEvent = (id, description) => ({
  idProcesso: 1000327379,
  tipoConteudo: 'PROCESSO',
  idConteudo: 1000327379,
  conteudo: {
    nome: 'Projeto de Lei 386/2020', sigla: 'PL', tipo: 'Projeto de Lei', numero: 386, ano: 2020,
    ementa: 'Assegura o sigilo dos dados das mulheres em situação de risco decorrente de violência doméstica.',
    flPropositura: true, urlFicha: 'https://www.al.sp.gov.br/propositura/1000327379',
  },
  evento: { id, tipo: 'TRAMITACAO', data: '2026-11-26', descricao: description },
});

test('SP descobre movimento antigo pelo feed diário, consulta detalhe/documentos e deduplica pelo id do evento', async () => {
  const requests = [];
  const firstDescription = 'Publicado o Requerimento nº 3645, de 2026, em 26/11/2026.';
  const secondDescription = 'Encaminhado para publicação em 26/11/2026.';
  const notifications = [
    spFeedEvent(1100014755, firstDescription),
    spFeedEvent(1100014755, firstDescription),
    spFeedEvent(1100014756, secondDescription),
  ];
  const fetcher = async input => {
    const url = new URL(input); requests.push(url);
    if (url.pathname === '/processo') return json(page([], 0, 0, 100));
    if (url.pathname.startsWith('/notificacao/tramitacoes/')) {
      return json(url.pathname.endsWith('/2026-11-26') ? notifications : []);
    }
    if (url.pathname === '/processo/detalhes/principais/1000327379') return json({
      idProcesso: 1000327379, flPropositura: true, descricao: 'Projeto de Lei 386/2020', resumo: 'Ementa oficial do projeto.',
      dtPublicacao: '2020-06-16', dtAutuacao: '2024-02-22', flPossuiTramitacao: true,
    });
    if (url.pathname === '/processo/documentos/1000327379') {
      assert.equal(url.searchParams.get('incluirCorpo'), 'true');
      return json(page([{ idDocumento: 1, descricao: 'Texto integral', texto: 'Conteúdo oficial do PL 386/2020 sobre saúde mental.' }], 0, 1, 20));
    }
    if (url.pathname === '/processo/tramitacoes/1000327379') return json(page([
      { data: '2026-11-26', descricao: firstDescription },
      { data: '2026-11-26', descricao: secondDescription },
    ], 0, 2, 100));
    throw new Error(`Rota inesperada ${url.href}`);
  };

  const result = await collectSpSource({ state: { sourceCheckpoint: '2026-11-23' }, now }, fetcher);
  const movements = result.events.filter(event => event.kind === 'movement');
  assert.equal(movements.length, 2);
  assert.deepEqual(movements.map(event => event.sourceEventId).sort(), [
    'movement:1000327379:1100014755', 'movement:1000327379:1100014756',
  ]);
  assert.match(result.warning, /identidade derivada.*não expõe chave comum.*equivalência/i);
  assert.ok(movements.every(event => event.body.includes('Conteúdo oficial do PL 386/2020')));
  assert.equal(movements[0].occurredOn, '2026-11-26');
  assert.ok(requests.some(url => url.pathname === '/processo/detalhes/principais/1000327379'));
  assert.ok(requests.some(url => url.pathname === '/processo/documentos/1000327379' && url.searchParams.get('incluirCorpo') === 'true'));
  assert.deepEqual(requests.filter(url => url.pathname.startsWith('/notificacao/tramitacoes/')).map(url => url.pathname).sort(), [
    '/notificacao/tramitacoes/2026-11-23', '/notificacao/tramitacoes/2026-11-24',
    '/notificacao/tramitacoes/2026-11-25', '/notificacao/tramitacoes/2026-11-26',
  ]);
  assert.ok(requests.filter(url => url.pathname === '/processo').every(url => url.searchParams.get('dtInicio') === '2026-11-23' && url.searchParams.get('dtFim') === '2026-11-26'));
});

test('SP mantém dia de feed falho no checkpoint e o reconsulta antes de concluir o intervalo', async () => {
  let failed = true;
  const requestedDays = [];
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname === '/processo') return json(page([], 0, 0, 100));
    if (url.pathname.startsWith('/notificacao/tramitacoes/')) {
      const day = url.pathname.slice('/notificacao/tramitacoes/'.length);
      requestedDays.push(day);
      if (day === '2026-11-24' && failed) throw new Error('indisponível');
      return json([]);
    }
    throw new Error(`Rota inesperada ${url.href}`);
  };

  const first = await collectSpSource({ state: { sourceCheckpoint: '2026-11-23' }, now }, fetcher);
  assert.notEqual(first.sourceCheckpoint, '2026-11-26');
  const pending = JSON.parse(first.sourceCheckpoint);
  assert.equal(pending.from, '2026-11-23');
  assert.ok(pending.pendingMovementDays.includes('2026-11-24'));
  assert.deepEqual(requestedDays, ['2026-11-26', '2026-11-25', '2026-11-23', '2026-11-24']);

  failed = false;
  requestedDays.length = 0;
  const second = await collectSpSource({ state: { sourceCheckpoint: first.sourceCheckpoint }, now }, fetcher);
  assert.ok(requestedDays.includes('2026-11-24'));
  assert.equal(JSON.parse(second.sourceCheckpoint).listingComplete, true);
});

test('SP reconsulta hoje na segunda execução enquanto a paginação de proposições continua pendente', async () => {
  let poll = 0;
  const callsByPoll = [[], []];
  const notice = spFeedEvent(1100014800, 'Publicado novo movimento no Diário Oficial.');
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.startsWith('/notificacao/tramitacoes/')) {
      callsByPoll[poll].push(url.pathname);
      return json(poll === 1 && url.pathname.endsWith('/2026-11-26') ? [notice] : []);
    }
    if (url.pathname === '/processo') {
      const pageNumber = Number(url.searchParams.get('page'));
      return json(page([spRow(1000000001 + pageNumber)], pageNumber, 2, 1));
    }
    const detail = url.pathname.match(/^\/processo\/detalhes\/principais\/(\d+)$/);
    if (detail) return json({ ...spRow(detail[1]), flPossuiTramitacao: false });
    if (url.pathname.startsWith('/processo/documentos/')) return json(page([], 0, 0, 20));
    if (url.pathname === '/processo/detalhes/principais/1000327379') return json({
      idProcesso: 1000327379, flPropositura: true, descricao: 'Projeto de Lei 386/2020', resumo: 'Ementa do projeto.',
      dtPublicacao: '2020-06-16', dtAutuacao: '2024-02-22', flPossuiTramitacao: false,
    });
    if (url.pathname === '/processo/documentos/1000327379') return json(page([], 0, 0, 20));
    throw new Error(`Rota inesperada ${url.href}`);
  };

  let state = { sourceCheckpoint: '2026-11-23' };
  const first = await collectSpSource({ state, now }, fetcher, { pageSize: 1, maxListPages: 1 });
  assert.notEqual(first.sourceCheckpoint, '2026-11-26');
  state = resume(state, first);
  poll = 1;
  const second = await collectSpSource({ state, now }, fetcher, { pageSize: 1, maxListPages: 1 });

  assert.ok(callsByPoll[0].some(path => path.endsWith('/2026-11-26')));
  assert.ok(callsByPoll[1].some(path => path.endsWith('/2026-11-26')));
  assert.ok(callsByPoll[1].some(path => path.endsWith('/2026-11-25')));
  assert.ok(second.events.some(event => event.sourceEventId === 'movement:1000327379:1100014800'));
});

test('SP prioriza hoje e alterna datas antigas pendentes que falharam', async () => {
  const calls = [];
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.startsWith('/notificacao/tramitacoes/')) {
      const day = url.pathname.slice('/notificacao/tramitacoes/'.length);
      calls.push(day);
      if (['2026-11-20', '2026-11-21', '2026-11-22'].includes(day)) throw new Error('indisponível');
      return json([]);
    }
    throw new Error(`Listagem não deveria ser refeita enquanto a fila está pendente: ${url.href}`);
  };
  const checkpoint = {
    version: 1, source: 'sp', from: '2026-11-20', through: '2026-11-26', page: 0,
    seen: [], expectedTotal: 0, expectedPages: 0, listingComplete: false, pending: [],
    pendingMovementDays: ['2026-11-20', '2026-11-21', '2026-11-22'],
    movementThrough: '2026-11-26', proposalListingComplete: true,
  };

  const first = await collectSpSource({ state: { sourceCheckpoint: JSON.stringify(checkpoint) }, now }, fetcher, { maxMovementDays: 3 });
  assert.ok(calls.includes('2026-11-26'));
  assert.ok(JSON.parse(first.sourceCheckpoint).pendingMovementDays.includes('2026-11-20'));
  calls.length = 0;

  const second = await collectSpSource({ state: { sourceCheckpoint: first.sourceCheckpoint }, now }, fetcher, { maxMovementDays: 3 });
  assert.ok(calls.includes('2026-11-21'), 'cursor alterna para o próximo dia antigo pendente');
  assert.ok(calls.includes('2026-11-26'), 'datas recentes continuam sendo consultadas');
});
