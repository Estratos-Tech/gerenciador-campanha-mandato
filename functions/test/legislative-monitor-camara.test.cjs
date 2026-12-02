const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectCamaraSource } = require(process.env.MANDATO_CAMARA_TEST_MODULE || '../lib/legislative-monitor-camara');

const API = 'https://dadosabertos.camara.leg.br/api/v2';
const BASELINE = { baselineAt: '2026-11-25T12:00:00.000Z', lastSuccessAt: '2026-11-25T16:00:00.000Z' };
const NOW = '2026-11-25T17:00:00.000Z';
const LATER_NOW = '2026-11-26T03:00:00.000Z';

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function list(dados = [], next) {
  return response({ dados, links: next ? [{ rel: 'next', href: next }] : [] });
}

function proposal(id, presentation = '2014-10-28T17:31') {
  return {
    id,
    siglaTipo: 'PL',
    numero: 8035,
    ano: 2014,
    dataApresentacao: presentation,
    ementa: 'Ementa sem a expressão de corpo inteiro',
    texto: 'Inteiro teor oficial contém a expressão somente no corpo: segurança alimentar.',
  };
}

function movement(sequencia, dataHora, descricaoTramitacao = 'Despacho administrativo') {
  return { sequencia, dataHora, descricaoTramitacao };
}

function routeId(path, pattern) {
  return path.match(pattern)?.[1];
}

test('consulta inclusiva conserva proposta com data civil no primeiro dia escolhido', async () => {
  const result = await collectCamaraSource({ now: '2026-12-01T20:00:00Z', queryFromDay: '2026-11-23', queryThroughDay: '2026-11-23', state: { baselineAt: '2026-11-23T02:59:59.999Z' } }, async input => {
    const url = new URL(input);
    if (url.pathname === '/api/v2/proposicoes') {
      assert.equal(url.searchParams.get('dataInicio'), '2026-11-23');
      return list([{ id: 1 }]);
    }
    if (url.pathname === '/api/v2/proposicoes/1') return response({ dados: proposal(1, '2026-11-23') });
    if (url.pathname === '/api/v2/proposicoes/1/tramitacoes') return list([]);
    throw Error('Rota sintética inesperada');
  });
  assert.ok(result.events.some(event => event.kind === 'proposal' && event.occurredOn === '2026-11-23'));
});

test('consulta histórica limita a busca à data escolhida sem usar o relógio como cursor', async () => {
  const calls = [];
  const result = await collectCamaraSource({ state: BASELINE, now: '2026-12-01T18:00:00Z', queryThroughDay: '2026-11-26' }, async url => {
    calls.push(new URL(url)); return list([]);
  });
  assert.equal(calls[0].searchParams.get('dataFim'), '2026-11-26');
  assert.equal(result.nextCursor, '2026-11-27T02:59:59.999Z');
});

test('coleta movimentos recentes de proposição antiga e preserva duas ocorrências distintas e o inteiro teor', async () => {
  const calls = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.pathname === '/api/v2/proposicoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      assert.equal(parsed.searchParams.get('itens'), '100');
      return list([{ id: 623793, siglaTipo: 'PL', numero: 8035, ano: 2014 }]);
    }
    if (parsed.pathname === '/api/v2/proposicoes/623793') return response({ dados: proposal(623793) });
    if (parsed.pathname === '/api/v2/proposicoes/623793/tramitacoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return list([
        movement(101, '2026-11-25T15:20', 'Encaminhado à comissão'),
        movement(102, '2026-11-25T15:40', 'Designado relator'),
      ]);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(result.status, 'ok');
  assert.equal(result.events.length, 2);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['movement:101', 'movement:102']);
  assert.ok(result.events.every(event => event.subjectId === '623793'));
  assert.ok(result.events.every(event => event.title === 'PL 8035/2014'), 'número e ano numéricos da API devem compor o título');
  assert.ok(result.events.every(event => event.summary !== 'segurança alimentar'));
  assert.ok(result.events.every(event => event.body.includes('segurança alimentar')));
  assert.equal(calls.filter(url => url.pathname === '/api/v2/proposicoes/623793/tramitacoes').length, 1);
});

test('não apresenta ano zero como ano oficial de documento acessório', async () => {
  const document = { ...proposal(42, '2026-11-25T14:00'), siglaTipo: 'PRLP', numero: 2, ano: 0 };
  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([document]);
    if (parsed.pathname === '/api/v2/proposicoes/42') return response({ dados: document });
    if (parsed.pathname === '/api/v2/proposicoes/42/tramitacoes') return list([]);
    throw new Error('Rota inesperada');
  });
  assert.equal(result.events[0].title, 'PRLP 2');
  assert.equal(result.events[0].rawPayload.detail.ano, 0);
  assert.equal(result.events[0].subjectId, '42');
});

test('retoma a próxima página da listagem, deduplica IDs e não reinicia no link repetido', async () => {
  const pageTwo = API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=2';
  const pageCalls = [];
  const detailCalls = new Map();
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      const page = parsed.searchParams.get('pagina') || '1';
      pageCalls.push(page);
      if (page === '1') return list([{ id: 41 }, { id: 41 }], pageTwo);
      return list([{ id: 41 }, { id: 42 }], pageTwo);
    }
    const id = routeId(parsed.pathname, /^\/api\/v2\/proposicoes\/(\d+)$/);
    if (id) {
      detailCalls.set(id, (detailCalls.get(id) || 0) + 1);
      return response({ dados: proposal(Number(id), '2026-11-25T14:00') });
    }
    if (/\/tramitacoes$/.test(parsed.pathname)) return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  const firstCursor = new URL(JSON.parse(first.sourceCheckpoint).window.nextUrl);
  assert.equal(firstCursor.searchParams.get('pagina'), '2');
  assert.equal(firstCursor.searchParams.get('dataInicio'), '2026-11-24');
  assert.equal(firstCursor.searchParams.get('dataFim'), '2026-11-25');

  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, fetcher);

  assert.equal(result.status, 'partial');
  assert.match(result.warning, /página repetida/i);
  assert.deepEqual(pageCalls, ['1', '2']);
  assert.equal(detailCalls.get('41'), 2, 'a mesma proposição pode reaparecer entre páginas, mas mantém o mesmo ID de evento');
  assert.equal(detailCalls.get('42'), 1);
  assert.deepEqual(result.events.filter(event => event.kind === 'proposal').map(event => event.subjectId).sort(), ['41', '42']);
});

test('retoma a listagem após o limite de uma página por execução', async () => {
  const pageCalls = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname !== '/api/v2/proposicoes') throw new Error('Rota inesperada: ' + parsed.href);
    const page = Number(parsed.searchParams.get('pagina') || 1);
    pageCalls.push(page);
    return list(page === 2 ? [{ id: 501 }] : [], API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=' + (page + 1));
  };
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  assert.equal(pageCalls.length, 1);
  const firstCursor = new URL(JSON.parse(first.sourceCheckpoint).window.nextUrl);
  assert.equal(firstCursor.searchParams.get('pagina'), '2');
  assert.equal(firstCursor.searchParams.get('dataInicio'), '2026-11-24');
  assert.equal(firstCursor.searchParams.get('dataFim'), '2026-11-25');

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      const page = Number(parsed.searchParams.get('pagina') || 1);
      pageCalls.push(page);
      if (page === 2) return list([{ id: 501 }], API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=3');
      if (page === 3) return list([]);
    }
    if (parsed.pathname === '/api/v2/proposicoes/501') return response({ dados: proposal(501, '2026-11-25T14:00') });
    if (parsed.pathname === '/api/v2/proposicoes/501/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  const result = second;
  assert.equal(result.status, 'partial');
  assert.deepEqual(pageCalls, [1, 2]);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['proposal:501']);
});

test('repete uma página que retornou 429 sem reiniciar a listagem', async () => {
  const pageCalls = [];
  const pageTwo = API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=2';
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname !== '/api/v2/proposicoes') throw new Error('Rota inesperada: ' + parsed.href);
    pageCalls.push(Number(parsed.searchParams.get('pagina') || 1));
    return list([], pageTwo);
  });
  const throttled = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    pageCalls.push(Number(parsed.searchParams.get('pagina') || 1));
    return response({}, 429);
  });
  assert.equal(throttled.status, 'partial');
  const throttledCursor = new URL(JSON.parse(throttled.sourceCheckpoint).window.nextUrl);
  assert.equal(throttledCursor.searchParams.get('pagina'), '2');
  assert.equal(throttledCursor.searchParams.get('dataInicio'), '2026-11-24');
  assert.equal(throttledCursor.searchParams.get('dataFim'), '2026-11-25');

  const resumed = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: throttled.sourceCheckpoint, interestRevision: 'nova-revisao' }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      pageCalls.push(Number(parsed.searchParams.get('pagina') || 1));
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return list([{ id: 504 }]);
    }
    if (parsed.pathname === '/api/v2/proposicoes/504') return response({ dados: proposal(504, '2026-11-25T14:00') });
    if (parsed.pathname === '/api/v2/proposicoes/504/tramitacoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return list([]);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  });

  assert.equal(resumed.status, 'ok');
  assert.deepEqual(pageCalls, [1, 2, 2]);
  assert.deepEqual(resumed.events.map(event => event.sourceEventId), ['proposal:504']);
});

test('persiste a primeira página após HTTP 429 para a próxima coleta', async () => {
  const calls = [];
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    calls.push(new URL(url).href);
    return response({}, 429);
  });
  assert.equal(first.status, 'partial');
  const checkpoint = JSON.parse(first.sourceCheckpoint);
  assert.ok(checkpoint.window.nextUrl.includes('/api/v2/proposicoes?'));

  const resumed = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, async url => {
    calls.push(new URL(url).href);
    return list([]);
  });
  assert.equal(resumed.status, 'ok');
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
});

test('processa uma página em lotes de até 50 proposições', async () => {
  let listCalls = 0;
  let detailCalls = 0;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      listCalls += 1;
      return list(Array.from({ length: 51 }, (_, index) => ({ id: 600 + index })));
    }
    const id = routeId(parsed.pathname, /^\/api\/v2\/proposicoes\/(\d+)$/);
    if (id) { detailCalls += 1; return response({ dados: proposal(Number(id)) }); }
    if (/\/tramitacoes$/.test(parsed.pathname)) return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  };
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  assert.equal(detailCalls, 50);
  assert.deepEqual(JSON.parse(first.sourceCheckpoint).window.queue, ['650']);

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, fetcher);
  assert.equal(second.status, 'ok');
  assert.equal(detailCalls, 51);
  assert.equal(listCalls, 1, 'o segundo lote usa IDs persistidos, sem consultar novamente a página');
});

test('retém toda a fila de retry acima de 100 itens e processa somente o lote desta execução', async () => {
  const retry = Array.from({ length: 101 }, (_, index) => ({ id: String(1_000 + index), start: '2026-11-24', end: '2026-11-25' }));
  const sourceCheckpoint = JSON.stringify({ version: 1, retry });
  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    const id = routeId(parsed.pathname, /^\/api\/v2\/proposicoes\/(\d+)$/);
    if (id) return response({ dados: proposal(Number(id)) });
    if (/\/tramitacoes$/.test(parsed.pathname)) return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });

  assert.equal(result.status, 'partial');
  const remaining = JSON.parse(result.sourceCheckpoint).retry.map(item => item.id);
  assert.equal(remaining.length, 91);
  assert.deepEqual(remaining, retry.slice(10).map(item => item.id));
});

test('devolve observações de todos os lotes para o core aplicar a linha de base', async () => {
  const pageTwo = API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=2';
  const first = await collectCamaraSource({ now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 701 }], pageTwo);
    if (parsed.pathname === '/api/v2/proposicoes/701') return response({ dados: proposal(701, '2026-11-25T14:00') });
    if (parsed.pathname === '/api/v2/proposicoes/701/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(first.status, 'partial');
  assert.equal(first.events.some(event => event.sourceEventId === 'proposal:701'), true);

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 702 }]);
    if (parsed.pathname === '/api/v2/proposicoes/702') return response({ dados: proposal(702, '2026-11-25T14:30') });
    if (parsed.pathname === '/api/v2/proposicoes/702/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(second.status, 'ok');
  assert.deepEqual(second.events.map(event => event.sourceEventId), ['proposal:702']);
});

test('repete detalhe que falhou mesmo depois de a proposição sair da listagem', async () => {
  let detailAttempts = 0;
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 502 }]);
    if (parsed.pathname === '/api/v2/proposicoes/502') {
      detailAttempts += 1;
      return detailAttempts === 1 ? response({}, 503) : response({ dados: proposal(502, '2026-11-25T14:00') });
    }
    if (parsed.pathname === '/api/v2/proposicoes/502/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(first.status, 'partial');
  assert.deepEqual(JSON.parse(first.sourceCheckpoint).retry.map(item => item.id), ['502']);

  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    if (parsed.pathname === '/api/v2/proposicoes/502') {
      detailAttempts += 1;
      return response({ dados: proposal(502, '2026-11-25T14:00') });
    }
    if (parsed.pathname === '/api/v2/proposicoes/502/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(result.status, 'ok');
  assert.equal(detailAttempts, 2);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['proposal:502']);
  assert.equal(result.sourceCheckpoint, '');
});

test('repete a extração do inteiro teor depois de falha transitória', async () => {
  let pdfAttempts = 0;
  let detailAttempts = 0;
  const collect = (state, omitFromList) => collectCamaraSource({ state, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list(omitFromList ? [] : [{ id: 503 }]);
    if (parsed.pathname === '/api/v2/proposicoes/503') {
      detailAttempts += 1;
      return response({ dados: { ...proposal(503, '2026-11-25T14:00'), texto: '', urlInteiroTeor: 'https://www.camara.leg.br/arquivo.pdf' } });
    }
    if (parsed.pathname === '/api/v2/proposicoes/503/tramitacoes') return list([]);
    if (parsed.pathname === '/arquivo.pdf') {
      pdfAttempts += 1;
      return pdfAttempts === 1
        ? response({}, 503)
        : new Response('texto oficial com segurança alimentar', { headers: { 'content-type': 'text/plain' } });
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  });

  const first = await collect(BASELINE, false);
  assert.equal(first.status, 'partial');
  assert.deepEqual(JSON.parse(first.sourceCheckpoint).retry.map(item => item.id), ['503']);
  const result = await collect({ ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, true);

  assert.equal(result.status, 'ok');
  assert.equal(detailAttempts, 2);
  assert.equal(pdfAttempts, 2);
  assert.ok(result.events.some(event => event.body.includes('segurança alimentar')));
});

test('segue páginas de movimentos, deduplica sequência repetida e preserva movimentos distintos', async () => {
  const movementPageTwo = API + '/proposicoes/77/tramitacoes?pagina=2';
  let movementPageCalls = 0;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 77 }]);
    if (parsed.pathname === '/api/v2/proposicoes/77') return response({ dados: proposal(77) });
    if (parsed.pathname === '/api/v2/proposicoes/77/tramitacoes') {
      movementPageCalls += 1;
      if (parsed.searchParams.get('pagina') === '2') {
        return list([
          movement(9, '2026-11-25T15:30', 'Mesmo evento repetido'),
          movement(10, '2026-11-25T15:45', 'Outro movimento'),
        ], movementPageTwo);
      }
      return list([movement(9, '2026-11-25T15:30', 'Mesmo evento repetido')], movementPageTwo);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(movementPageCalls, 2);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['movement:9', 'movement:10']);
  assert.match(result.warning, /página repetida/i);
});

test('retoma o histórico de movimentos depois do limite por proposição', async () => {
  const pages = [];
  let listCalls = 0;
  const nextMovementPage = page => API + '/proposicoes/805/tramitacoes?pagina=' + page;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list(listCalls++ === 0 ? [{ id: 805 }] : []);
    if (parsed.pathname === '/api/v2/proposicoes/805') return response({ dados: proposal(805) });
    if (parsed.pathname === '/api/v2/proposicoes/805/tramitacoes') {
      const page = Number(parsed.searchParams.get('pagina') || 1);
      pages.push(page);
      return list([movement(200 + page, `2026-11-25T15:${String(page).padStart(2, '0')}`)],
        page < 4 ? nextMovementPage(page + 1) : undefined);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  assert.deepEqual(first.events.map(event => event.sourceEventId), ['movement:201', 'movement:202', 'movement:203']);
  assert.equal(JSON.parse(first.sourceCheckpoint).retry[0].movementNextUrl.includes('pagina=4'), true);

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, fetcher);
  assert.equal(second.status, 'ok');
  assert.deepEqual(pages, [1, 2, 3, 4]);
  assert.deepEqual(second.events.map(event => event.sourceEventId), ['movement:204']);
});

test('mantém movimentos já lidos quando a página seguinte falha', async () => {
  let movementPageCalls = 0;
  let detailAttempts = 0;
  const movementPages = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 78 }]);
    if (parsed.pathname === '/api/v2/proposicoes/78') { detailAttempts += 1; return response({ dados: proposal(78) }); }
    if (parsed.pathname === '/api/v2/proposicoes/78/tramitacoes') {
      movementPageCalls += 1;
      movementPages.push(parsed.searchParams.get('pagina') || '1');
      if (parsed.searchParams.get('pagina') === '2') return response({ message: 'offline' }, 503);
      return list([movement(11, '2026-11-25T15:30')], API + '/proposicoes/78/tramitacoes?pagina=2');
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(first.status, 'partial');
  assert.equal(movementPageCalls, 2);
  assert.deepEqual(first.events.map(event => event.sourceEventId), ['movement:11']);
  assert.match(first.warning, /página da fonte ficou indisponível/i);

  const detailFailure = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    if (parsed.pathname === '/api/v2/proposicoes/78') { detailAttempts += 1; return response({}, 503); }
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(detailFailure.status, 'partial');
  assert.equal(JSON.parse(detailFailure.sourceCheckpoint).retry[0].movementNextUrl.includes('pagina=2'), true);

  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: detailFailure.sourceCheckpoint }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    if (parsed.pathname === '/api/v2/proposicoes/78') { detailAttempts += 1; return response({ dados: proposal(78) }); }
    if (parsed.pathname === '/api/v2/proposicoes/78/tramitacoes') {
      movementPages.push(parsed.searchParams.get('pagina') || '1');
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return parsed.searchParams.get('pagina') === '2'
        ? list([movement(12, '2026-11-25T15:40')])
        : list([movement(11, '2026-11-25T15:30')], API + '/proposicoes/78/tramitacoes?pagina=2');
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(result.status, 'ok');
  assert.equal(detailAttempts, 3);
  assert.deepEqual(movementPages, ['1', '2', '2'], 'retoma da página que falhou');
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['movement:12']);
});

test('não presume truncamento quando o endpoint sem paginação documentada retorna mais de 15 movimentos', async () => {
  const movements = Array.from({ length: 75 }, (_, index) =>
    movement(index + 1, '2026-11-25T15:30', 'Movimento ' + (index + 1)));
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 79 }]);
    if (parsed.pathname === '/api/v2/proposicoes/79') return response({ dados: proposal(79) });
    if (parsed.pathname === '/api/v2/proposicoes/79/tramitacoes') return list(movements);
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(result.status, 'ok');
  assert.equal(result.events.length, 75);
  assert.equal(result.events.at(-1).sourceEventId, 'movement:75');
});

test('distingue fonte indisponível de consulta bem-sucedida sem novidades', async () => {
  const unavailable = await collectCamaraSource({ state: BASELINE, now: NOW }, async () => response({}, 503));
  assert.equal(unavailable.status, 'error');
  assert.deepEqual(unavailable.events, []);

  const empty = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    assert.equal(new URL(url).pathname, '/api/v2/proposicoes');
    return list([]);
  });
  assert.equal(empty.status, 'ok');
  assert.deepEqual(empty.events, []);
});


test('rejeita corpo acima de 15 MB antes de materializá-lo', async () => {
  let arrayBufferCalled = false;
  let bodyCancelled = false;
  const oversized = {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-length': '15000001' }),
    body: { cancel: async () => { bodyCancelled = true; } },
    arrayBuffer: async () => {
      arrayBufferCalled = true;
      return Buffer.alloc(15_000_001);
    },
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async () => oversized);

  assert.equal(result.status, 'error');
  assert.equal(arrayBufferCalled, false);
  assert.equal(bodyCancelled, true);
});

test('cancela o stream assim que os bytes lidos ultrapassam 15 MB sem Content-Length', async () => {
  let arrayBufferCalled = false;
  let bodyCancelled = false;
  const oversized = {
    ok: true,
    status: 200,
    headers: new Headers(),
    body: {
      getReader: () => ({
        read: async () => ({ done: false, value: new Uint8Array(15_000_001) }),
        cancel: async () => { bodyCancelled = true; },
      }),
    },
    arrayBuffer: async () => {
      arrayBufferCalled = true;
      return Buffer.alloc(15_000_001);
    },
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async () => oversized);

  assert.equal(result.status, 'error');
  assert.equal(arrayBufferCalled, false);
  assert.equal(bodyCancelled, true);
});
