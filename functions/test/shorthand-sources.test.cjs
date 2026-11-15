const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const api = require('../lib/shorthand-sources.js');
const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });
test('HTTP timeout aborts the in-flight request and reports the limit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mock((_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  }));
  const pending = api.collectShorthandDay('camara', '2024-10-15');
  t.mock.timers.tick(30001);
  const r = await pending;
  assert.equal(r.status, 'error');
  assert.match(r.message, /Timeout HTTP\/dia/);
});
test('official empty plenary response omits Sessoes but retains v2 metadata', async () => {
  // HTTP 200: /plenario/agenda/mes/20241231?v=2 and /comissao/agenda/20241013?v=2.
  mock(url => response(url.pathname.includes('/plenario/') ? { AgendaPlenario: { Metadados: {
    Versao: '11/11/2026 21:16:38', VersaoServico: '2', DataVersaoServico: '2019-10-15',
    DescricaoDataSet: 'Retorna a Agenda do mês nos Plenários do Senado Federal e Congresso Nacional (a partir da data informada até o fim do mês.'
  } } } : { AgendaReuniao: { reunioes: { reuniao: [] } } }));
  const r = await api.collectShorthandDay('senado', '2024-12-31');
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.notes, []);
});
test('scheduled Senate session is not silently treated as a cancelled session', async () => {
  mock(url => {
    if (!url.pathname.includes('/plenario/agenda/')) return senateHandler(url);
    const p = copy(fixtures.senadoAgenda);
    const e = p.AgendaPlenario.Sessoes.Sessao[0];
    e.Realizada.Status = 'Não'; e.SituacaoSessao = 'Agendada';
    return response(p);
  });
  const r = await api.collectShorthandDay('senado', '2024-10-15');
  assert.equal(r.status, 'partial');
  assert.equal(r.notes.length, 2);
  assert.match(r.message, /realização não confirmada/);
});
const day = '2024-10-15';
const copy = value => structuredClone(value);
// Restore table context around the real excerpt: HTML5 drops isolated td elements.
const response = value => new Response(typeof value === 'string'
  ? (value.startsWith('<td ') ? `<table><tr>${value}</tr></table>` : value)
  : JSON.stringify(value));
function mock(handler) {
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push(String(url));
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal);
    assert.match(options.headers['User-Agent'], /^ShorthandCollector\//);
    return handler(new URL(url), options, calls);
  };
  return calls;
}
function senateHandler(url) {
  if (url.pathname.includes('/plenario/agenda/')) return response(fixtures.senadoAgenda);
  if (url.pathname.includes('/comissao/agenda/')) return response(fixtures.senadoComissao);
  if (url.pathname.endsWith('/sessao/418867')) return response(fixtures.senadoNotas);
  if (url.pathname.endsWith('/reuniao/12919')) return response(fixtures.senadoReuniao);
  throw new Error(`Unexpected URL: ${url}`);
}
test('real Senate fixtures: day filtering, all speakers, plenary and commission', async () => {
  const calls = mock(senateHandler);
  const result = await api.collectShorthandDay('senado', day);
  assert.equal(result.status, 'ok', result.message);
  assert.equal(result.notes.length, 2);
  assert.equal(calls.length, 4); // no notes for the other days in monthly agenda
  assert.ok(result.notes.some(n => n.text.includes('EDUARDO GIRÃO')));
  assert.ok(result.notes.some(n => n.text.includes('Nilto Tatto')));
  for (const n of result.notes) {
    assert.equal(n.date, day);
    assert.match(n.id, /^[a-f0-9]{64}$/);
    assert.ok(n.text.length <= 150000);
    assert.equal(n.source, 'senado');
  }
});
test('renamed Senate inner keys: plenary alone, committee alone and both', async () => {
  for (const broken of [['sessao'], ['reuniao'], ['sessao', 'reuniao']]) {
    mock(url => {
      if (url.pathname.includes('/plenario/agenda/') && broken.includes('sessao')) {
        return response({ AgendaPlenario: { Sessoes: { NovoSessao: [] } } });
      }
      if (url.pathname.includes('/comissao/agenda/') && broken.includes('reuniao')) {
        return response({ AgendaReuniao: { reunioes: { novaReuniao: [] } } });
      }
      return senateHandler(url);
    });
    const r = await api.collectShorthandDay('senado', day);
    assert.equal(r.status, broken.length === 2 ? 'error' : 'partial');
    assert.equal(r.notes.length, 2 - broken.length);
    for (const kind of broken) assert.match(r.message, new RegExp(`Agenda Senado ${kind}: Agenda sem lista de eventos`));
  }
});
test('Senate rejects ambiguous containers and event values, even with metadata', async () => {
  const containers = [null, {}, [], [{}], 0, false, 'unexpected'];
  const values = [undefined, null, '', 0, false, 'unexpected', {}, [null], [''], [[]]];
  for (const kind of ['sessao', 'reuniao']) {
    for (const container of [...containers, ...values.map(value => ({ [kind === 'sessao' ? 'Sessao' : 'reuniao']: value }))]) {
      mock(url => {
        if (url.pathname.includes(kind === 'sessao' ? '/plenario/agenda/' : '/comissao/agenda/')) {
          return response({ [kind === 'sessao' ? 'AgendaPlenario' : 'AgendaReuniao']: {
            Metadados: fixtures.senadoAgenda.AgendaPlenario.Metadados,
            [kind === 'sessao' ? 'Sessoes' : 'reunioes']: container,
          } });
        }
        return senateHandler(url);
      });
      const r = await api.collectShorthandDay('senado', day);
      assert.equal(r.status, 'partial', `${kind}: ${JSON.stringify(container)}`);
      assert.equal(r.notes.length, 1);
      assert.match(r.message, new RegExp(`Agenda Senado ${kind}:`));
    }
  }
});
test('Senate accepts singleton events and additive keys', async () => {
  mock(url => {
    if (url.pathname.includes('/plenario/agenda/')) return response({ AgendaPlenario: {
      extra: true, Sessoes: { extra: [], Sessao: { ...fixtures.senadoAgenda.AgendaPlenario.Sessoes.Sessao[0], extra: true } },
    } });
    if (url.pathname.includes('/comissao/agenda/')) return response({ AgendaReuniao: { extra: true,
      reunioes: { extra: [], reuniao: Array.isArray(fixtures.senadoComissao.AgendaReuniao.reunioes.reuniao)
        ? fixtures.senadoComissao.AgendaReuniao.reunioes.reuniao[0] : fixtures.senadoComissao.AgendaReuniao.reunioes.reuniao },
    } });
    return senateHandler(url);
  });
  const r = await api.collectShorthandDay('senado', day);
  assert.equal(r.status, 'ok', r.message);
  assert.equal(r.notes.length, 2);
});
test('Senate explicit empty arrays are complete; missing lists require accepted plenary metadata', async () => {
  for (const plenary of [{ Sessoes: { Sessao: [] } }, { Metadados: fixtures.senadoAgenda.AgendaPlenario.Metadados }]) {
    mock(url => response(url.pathname.includes('/plenario/') ? { AgendaPlenario: plenary }
      : { AgendaReuniao: { reunioes: { reuniao: [] } } }));
    const r = await api.collectShorthandDay('senado', day);
    assert.equal(r.status, 'ok');
    assert.deepEqual(r.notes, []);
  }
  for (const payload of [{}, { Metadados: {} }, { Metadados: { VersaoServico: '1', Versao: 'x', DescricaoDataSet: 'x' } }]) {
    mock(url => response(url.pathname.includes('/plenario/') ? { AgendaPlenario: payload } : { AgendaReuniao: payload }));
    assert.equal((await api.collectShorthandDay('senado', day)).status, 'error');
  }
});
test('real Camara agenda: skip cancellations, collect Escriba, never YouTube', async () => {
  const calls = mock(url => url.pathname.endsWith('/eventos') ? response(fixtures.camaraAgenda) : response(fixtures.camaraHtml));
  const result = await api.collectShorthandDay('camara', day);
  assert.equal(result.status, 'ok', result.message);
  assert.ok(result.events.every(event => event.complete));
  assert.equal(result.notes.length, 5);
  assert.ok(calls.every(u => !u.includes('youtube')));
  assert.ok(result.notes.every(n => n.text.length && !n.text.includes('<div')));
});
test('Camara pagination follows all pages and stable IDs deduplicate repeated event', async () => {
  const event = fixtures.camaraAgenda.dados.find(e => e.id === 74357);
  const calls = mock(url => {
    if (!url.pathname.endsWith('/eventos')) return response(fixtures.camaraHtml);
    const page = Number(url.searchParams.get('pagina'));
    return response({ dados: page === 1 ? [event] : [event, { ...event, id: 74358 }], links: page === 1 ? [
      { rel: 'next', href: `https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=${day}&dataFim=${day}&pagina=2` }
    ] : [] });
  });
  const first = await api.collectShorthandDay('camara', day);
  const second = await api.collectShorthandDay('camara', day);
  assert.equal(first.status, 'ok');
  assert.equal(first.notes.length, 2);
  assert.deepEqual(first.notes, second.notes);
  assert.equal(calls.length, 8);
});
test('unpublished transcript is partial, not an agenda masquerading as text', async () => {
  mock(url => url.pathname.endsWith('/eventos') ? response(fixtures.camaraAgenda) : response('<h1>Notas não disponíveis</h1>'));
  const result = await api.collectShorthandDay('camara', day);
  assert.equal(result.status, 'partial');
  assert.equal(result.notes.length, 0);
  assert.match(result.message, /Íntegra Escriba ausente/);
});
test('Senate one failed inventory preserves the other and reports partial', async () => {
  mock(url => url.pathname.includes('/comissao/agenda/') ? new Response('', { status: 503 }) : senateHandler(url));
  const result = await api.collectShorthandDay('senado', day);
  assert.equal(result.status, 'partial');
  assert.equal(result.notes.length, 1);
  assert.match(result.message, /HTTP 503/);
});
test('both inventories fail => error', async () => {
  mock(() => new Response('', { status: 500 }));
  assert.equal((await api.collectShorthandDay('senado', day)).status, 'error');
});
test('strict dates and source validation do not fetch', async () => {
  mock(() => { throw new Error('must not fetch'); });
  for (const value of ['2024-02-30', '2023-02-29', '2024-1-01', 'x', '2024-10-15T00:00:00Z']) {
    assert.equal((await api.collectShorthandDay('camara', value)).status, 'error');
  }
  assert.equal((await api.collectShorthandDay('other', day)).status, 'error');
});
test('exact host/HTTPS/credentials checks and redirect SSRF blocking', async () => {
  for (const u of ['http://legis.senado.leg.br/a', 'https://legis.senado.leg.br.evil.test/a', 'https://user@legis.senado.leg.br/a', 'https://127.0.0.1/a', 'https://legis.senado.leg.br:444/a']) {
    assert.throws(() => api.validateShorthandUrl(u));
  }
  const calls = mock(() => new Response('', { status: 302, headers: { location: 'https://127.0.0.1/private' } }));
  const result = await api.collectShorthandDay('camara', day);
  assert.equal(result.status, 'error');
  assert.equal(calls.length, 1);
  assert.match(result.message, /Link não permitido/);
});
test('bad next link, repeated page and missing next never silently succeed', async () => {
  const event = fixtures.camaraAgenda.dados.find(e => e.id === 74357);
  for (const mode of ['host', 'day', 'repeat', 'missing']) {
    mock(url => {
      if (!url.pathname.endsWith('/eventos')) return response(fixtures.camaraHtml);
      let href = `https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=${day}&dataFim=${day}&pagina=${Number(url.searchParams.get('pagina')) + 1}`;
      if (mode === 'host') href = 'https://evil.test/events';
      if (mode === 'day') href = href.replaceAll(day, '2024-10-16');
      return response({ dados: [event], links: mode === 'missing' ? [{ rel: 'last', href }] : [{ rel: 'next', href }] });
    });
    const r = await api.collectShorthandDay('camara', day);
    assert.equal(r.status, 'partial', mode);
    assert.match(r.message, /Avisos/);
  }
});
test('Senate parsers: singleton, ordering, missing text/date, draft status', () => {
  const p = copy(fixtures.senadoNotas);
  const q = p.notasTaquigraficas.quartos;
  p.notasTaquigraficas.quartos = [...q].reverse();
  assert.equal(api.parseSenadoTranscript(p, day).text, q.map(x => x.texto).join('\n\n'));
  p.notasTaquigraficas.quartos = { ...q[0], etapa: '1' };
  assert.equal(api.parseSenadoTranscript(p, day).warnings.length, 1);
  assert.throws(() => api.parseSenadoTranscript(p, '2024-10-16'), /Data/);
  p.notasTaquigraficas.quartos.texto = '';
  assert.throws(() => api.parseSenadoTranscript(p, day), /sem íntegra/);
  p.notasTaquigraficas.quartos = [q[0], q[0]];
  assert.throws(() => api.parseSenadoTranscript(p, day), /duplicada/);
});
test('split oversized text without losing characters, IDs stable and distinct', () => {
  const note = { source: 'senado', date: day, title: 'Sessão', url: 'https://legis.senado.leg.br/a', text: 'a'.repeat(149999) + '😀' + 'b'.repeat(200000) };
  const parts = api.splitShorthandNote(note, 'sessao-1');
  assert.equal(parts.length, 3);
  assert.equal(parts.map(p => p.text).join(''), note.text);
  assert.ok(parts.every(p => p.text.length <= 150000));
  assert.equal(new Set(parts.map(p => p.id)).size, 3);
  assert.deepEqual(parts, api.splitShorthandNote(note, 'sessao-1'));
});
test('split preserves keyword boundaries and crossing-name context without double counting', () => {
  const { countMentions } = require('../lib/shorthand-core');
  const text = 'x'.repeat(149988) + '. João Silva foi citado. João Silva respondeu.';
  const parts = api.splitShorthandNote({ source: 'camara', date: day, title: 'Sessão', url: 'https://escriba.camara.leg.br/', text }, '42');
  assert.equal(parts.map(p => p.text).join(''), text);
  assert.equal(parts[0].contextBefore, undefined);
  assert.ok(parts[1].contextBefore.length <= 500);
  const count = parts.reduce((sum, part) => sum + countMentions((part.contextBefore || '') + part.text, 'João Silva', part.contextBefore?.length || 0).count, 0);
  assert.equal(count, 2);
});

test('malformed inventories and wrong-day transcripts are reported', async () => {
  mock(() => response({ unexpected: [] }));
  assert.equal((await api.collectShorthandDay('senado', day)).status, 'error');
  mock(url => {
    if (url.pathname.includes('/taquigrafia/')) {
      const p = copy(fixtures.senadoNotas); p.notasTaquigraficas.data = '2024-10-16'; return response(p);
    }
    return senateHandler(url);
  });
  const r = await api.collectShorthandDay('senado', day);
  assert.equal(r.status, 'partial');
  assert.equal(r.notes.length, 0);
  assert.match(r.message, /Data das notas diverge/);
});
test('response byte limit, aborted HTTP and event limit are explicit', async () => {
  mock(() => response('a'.repeat(api.SHORTHAND_LIMITS.responseBytes + 1)));
  assert.match((await api.collectShorthandDay('camara', day)).message, /Limite de resposta/);
  mock(() => { throw new DOMException('aborted request', 'AbortError'); });
  assert.equal((await api.collectShorthandDay('camara', day)).status, 'error');
  const event = fixtures.camaraAgenda.dados.find(e => e.id === 74357);
  mock(url => url.pathname.endsWith('/eventos') ? response({ dados: Array.from({ length: 501 }, (_, i) => ({ ...event, id: i + 1 })), links: [] }) : response(fixtures.camaraHtml));
  const r = await api.collectShorthandDay('camara', day);
  assert.equal(r.status, 'partial');
  assert.match(r.message, /Limite de eventos/);
});
test('empty valid agendas are ok, not malformed-schema errors', async () => {
  mock(url => response(url.pathname.includes('/plenario/') ? { AgendaPlenario: { Sessoes: '' } } : { AgendaReuniao: { reunioes: '' } }));
  const r = await api.collectShorthandDay('senado', day);
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.notes, []);
});
test('event metadata overrides supplied metadata without changing legacy hashes', () => {
  const { createHash } = require('node:crypto');
  const parts = api.splitShorthandNote({ source: 'senado', date: day, title: 'x', url: 'x',
    text: 'x'.repeat(150001), eventId: 'wrong', part: 99 }, 'sessao-42');
  assert.deepEqual(parts.map(p => [p.eventId, p.part]), [['sessao-42', 1], ['sessao-42', 2]]);
  for (const p of parts) assert.equal(p.id, createHash('sha256').update(`senado:sessao-42:part:${p.part}`).digest('hex'));
});
test('event outcomes isolate transcript HTTP, date and byte failures', async () => {
  for (const failure of ['http', 'date', 'bytes']) {
    mock(url => {
      if (url.pathname.endsWith('/reuniao/12919')) {
        if (failure === 'http') return new Response('', { status: 503 });
        if (failure === 'bytes') return response('x'.repeat(api.SHORTHAND_LIMITS.responseBytes + 1));
        const p = copy(fixtures.senadoReuniao); p.notasTaquigraficas.data = '2024-10-16'; return response(p);
      }
      return senateHandler(url);
    });
    const r = await api.collectShorthandDay('senado', day);
    assert.equal(r.status, 'partial');
    assert.deepEqual(r.events, [{ id: 'sessao-418867', complete: true }, { id: 'reuniao-12919', complete: false }]);
    assert.equal(r.notes.length, 1);
    assert.equal(r.notes[0].eventId, 'sessao-418867');
    assert.equal(r.notes[0].part, 1);
  }
});
test('failed or partially parsed inventories preserve discovered complete events', async () => {
  for (const mode of ['failed', 'partial']) {
    mock(url => {
      if (url.pathname.includes('/comissao/agenda/')) return new Response('', { status: 503 });
      if (mode === 'partial' && url.pathname.includes('/plenario/agenda/')) {
        const p = copy(fixtures.senadoAgenda);
        p.AgendaPlenario.Sessoes.Sessao.push({ Data: day, CodigoSessao: 'invalid' });
        return response(p);
      }
      return senateHandler(url);
    });
    const r = await api.collectShorthandDay('senado', day);
    assert.equal(r.status, 'partial');
    assert.deepEqual(r.events, [{ id: 'sessao-418867', complete: true }]);
    assert.equal(r.notes.length, 1);
  }
});
test('draft, chain and unconfirmed duplicate discoveries never become complete', async () => {
  for (const mode of ['draft', 'chain', 'unconfirmed', 'duplicate-first', 'duplicate-last']) {
    mock(url => {
      if (url.pathname.includes('/plenario/agenda/') && !['draft', 'chain'].includes(mode)) {
        const p = copy(fixtures.senadoAgenda);
        const original = p.AgendaPlenario.Sessoes.Sessao[0];
        const uncertain = { ...original, Realizada: { Status: 'Não' } };
        p.AgendaPlenario.Sessoes.Sessao = mode === 'unconfirmed' ? [uncertain]
          : mode === 'duplicate-first' ? [uncertain, original] : [original, uncertain];
        return response(p);
      }
      if (url.pathname.endsWith('/sessao/418867')) {
        const p = copy(fixtures.senadoNotas);
        if (mode === 'draft') p.notasTaquigraficas.quartos[0].etapa = '1';
        if (mode === 'chain') p.notasTaquigraficas.dadosSessao = { codigoEncontroContinuacao: '123' };
        return response(p);
      }
      return senateHandler(url);
    });
    const r = await api.collectShorthandDay('senado', day);
    assert.equal(r.status, 'partial', mode);
    assert.equal(r.notes.length, 2, mode);
    assert.deepEqual(r.events, [{ id: 'sessao-418867', complete: false }, { id: 'reuniao-12919', complete: true }]);
  }
});
test('deadline leaves discovered but unattempted events incomplete', async t => {
  const now = Date.now();
  let expired = false;
  t.mock.method(Date, 'now', () => expired ? now + api.SHORTHAND_LIMITS.dayTimeoutMs : now);
  const calls = mock(url => {
    if (url.pathname.endsWith('/sessao/418867')) expired = true;
    return senateHandler(url);
  });
  const r = await api.collectShorthandDay('senado', day);
  assert.equal(r.status, 'partial');
  assert.deepEqual(r.events, [{ id: 'sessao-418867', complete: true }, { id: 'reuniao-12919', complete: false }]);
  assert.equal(calls.length, 3);
  assert.match(r.message, /Limite de duração/);
});
test('total text budget keeps completed events and marks current and remaining false', async () => {
  const event = fixtures.camaraAgenda.dados.find(e => e.id === 74357);
  const calls = mock(url => url.pathname.endsWith('/eventos')
    ? response({ dados: [1, 2, 3, 4].map(id => ({ ...event, id })), links: [] })
    : response(`<table><tr><td class="justificado">${'x'.repeat(10000001)}</td></tr></table>`));
  const r = await api.collectShorthandDay('camara', day);
  assert.equal(r.status, 'partial');
  assert.deepEqual(r.events, [true, false, false, false].map((complete, i) => ({ id: String(i + 1), complete })));
  assert.equal(r.notes.map(n => n.text).join('').length, 10000001);
  assert.ok(r.notes.every(n => n.eventId === '1'));
  assert.equal(calls.length, 3);
  assert.match(r.message, /Limite de texto/);
});
// HTTP 200 official responses verified 2026-11-11. Notes/HTML and commission agenda
// are explicit structural excerpts; the plenary and Camara agendas are complete.
// Provenance (fixtures are embedded so no other files are modified):
// camaraAgenda: https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=2024-10-15&dataFim=2024-10-15&itens=100
// senadoAgenda: https://legis.senado.leg.br/dadosabertos/plenario/agenda/mes/20241015
// senadoComissao: https://legis.senado.leg.br/dadosabertos/comissao/agenda/20241015
// senadoNotas: https://legis.senado.leg.br/dadosabertos/taquigrafia/notas/sessao/418867
// senadoReuniao: https://legis.senado.leg.br/dadosabertos/taquigrafia/notas/reuniao/12919
// camaraHtml: https://escriba.camara.leg.br/escriba-servicosweb/html/74357
const fixtures = {
  "camaraAgenda": {
    "dados": [
      {
        "id": 73446,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/73446",
        "dataHoraInicio": "2024-10-15T13:00",
        "dataHoraFim": null,
        "situacao": "Cancelada",
        "descricaoTipo": "Audiência Pública",
        "descricao": "Atividades fomentadoras do Paradesporto no Brasil realizada em 2023 pelo CBCP - Comitê Brasileiro de Clubes Paralímpicos\r\n 1) JOÃO BATISTA CARVALHO E SILVA (Confirmado)\r\n   Presidente\r\n   Comitê Brasileiro de Clubes Paralímpicos\r\n\r\n2) ROSEANE CAVALCANTE DE FREITAS ESTRELA (Confirmada)\r\n   Diretora de Relações Institucionais\r\n   Comitê Brasileiro de Clubes Paralímpicos\r\n\r\n3) PAULO CÉSAR DOS SANTOS (Confirmado)\r\n   Atleta\r\n   Seleção brasileira de basquete em cadeira de rodas\r\n\r\n4) NATANAEL PEREIRA BARROS (Confirmado)\r\n   Diretor-executivo e de projetos\r\n   APA - Associação Petrolinense de Atletismo\r\n\r\n\r\n(REQ. nº 31/2024-CPD, de autoria do deputado Márcio Jerry)",
        "localExterno": null,
        "orgaos": [
          {
            "id": 537480,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/537480",
            "sigla": "CPD",
            "nome": "Comissão de Defesa dos Direitos das Pessoas com Deficiência",
            "apelido": "Defesa dos Direitos das Pessoas com Deficiência",
            "codTipoOrgao": 2,
            "tipoOrgao": "Comissão Permanente",
            "nomePublicacao": "Comissão de Defesa dos Direitos das Pessoas com Deficiência",
            "nomeResumido": "Pessoas com Deficiência"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 13",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      },
      {
        "id": 74333,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74333",
        "dataHoraInicio": "2024-10-15T15:00",
        "dataHoraFim": null,
        "situacao": "Cancelada",
        "descricaoTipo": "Audiência Pública e Deliberação",
        "descricao": "Acidente Avião Voeppas Linhas Aéreas - voo 2283 - ATR - 72\r\n I- Audiência Pública\r\n\r\nConvidados: \r\n\r\n- TIAGO SOUSA PEREIRA - Diretor Presidente Substituto da Agência Nacional de Aviação Civil - ANAC - presença confirmada;\r\n- LUIZ RICARDO DE SOUZA NASCIMENTO - Diretor da Agência Nacional de Aviação Civil - ANAC - presença confirmada;\r\n- BRUNO DINIZ DEL BEL - Superintendenete de Padrões Operacionais da Agência Nacional de Aviação Civil - ANAC - presença confirmada. \r\n\r\nReq. 9/2024 - Autor: Dep. Pedro Aihara\r\n\r\nII - Deliberação de Requerimentos (estão sujeitos à pauta requerimentos apresentados com até 24 horas antes do horário marcado para a reunião);",
        "localExterno": null,
        "orgaos": [
          {
            "id": 539729,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/539729",
            "sigla": "CEXATR72",
            "nome": "Comissão Externa destinada a acompanhar o desastre envolvendo o avião da empresa VOEPASS Linhas Aéreas, ocorrido no dia 9 de agosto de 2024",
            "apelido": "Acidente Avião VOEPASS Linhas Aéreas - Voo 2283 - ATR-72",
            "codTipoOrgao": 5,
            "tipoOrgao": "Comissão Externa",
            "nomePublicacao": "Comissão Externa sobre Acidente Avião VOEPASS Linhas Aéreas - Voo 2283 - ATR-72",
            "nomeResumido": "Acidente VOEPASS"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 03",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      },
      {
        "id": 74357,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74357",
        "dataHoraInicio": "2024-10-15T16:01",
        "dataHoraFim": "2024-10-15T17:47",
        "situacao": "Encerrada",
        "descricaoTipo": "Audiência Pública",
        "descricao": "Autorização pela ANVISA do medicamento Elevidyzs no tratamento da doença Distrofia Muscular de Duchenn\r\n 1) RENATA MIRANDA (Confirmada)\r\n    Representante da  ANVISA\r\n\r\n2) JOAO GABRIEL DAHER (Confirmado)\r\n   Médico \r\n\r\n3) ERICK CAVALCANTI COSSA (Confirmado)\r\n   Médico\r\n    \r\n4) GABRIELA COTA SOARES (Confirmada)\r\n   Enfermeira e mãe do Théo José \ndiagnosticado com Distrofia Muscular de Duchenne\r\n\r\n5) LUIS FERNANDO GROSSKLAUSS (Confirmado)\r\n   Médico Neuropediatra  \r\n\r\n(REQ 44/2024 CPD, de autoria do deputado Max Lemos)",
        "localExterno": null,
        "orgaos": [
          {
            "id": 537480,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/537480",
            "sigla": "CPD",
            "nome": "Comissão de Defesa dos Direitos das Pessoas com Deficiência",
            "apelido": "Defesa dos Direitos das Pessoas com Deficiência",
            "codTipoOrgao": 2,
            "tipoOrgao": "Comissão Permanente",
            "nomePublicacao": "Comissão de Defesa dos Direitos das Pessoas com Deficiência",
            "nomeResumido": "Pessoas com Deficiência"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 13",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": "https://www.youtube.com/watch?v=VZVV4pxOOBA"
      },
      {
        "id": 74435,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74435",
        "dataHoraInicio": "2024-10-15T14:00",
        "dataHoraFim": null,
        "situacao": "Cancelada",
        "descricaoTipo": "Reunião Deliberativa",
        "descricao": "Discussão e votação de propostas legislativas",
        "localExterno": null,
        "orgaos": [
          {
            "id": 537480,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/537480",
            "sigla": "CPD",
            "nome": "Comissão de Defesa dos Direitos das Pessoas com Deficiência",
            "apelido": "Defesa dos Direitos das Pessoas com Deficiência",
            "codTipoOrgao": 2,
            "tipoOrgao": "Comissão Permanente",
            "nomePublicacao": "Comissão de Defesa dos Direitos das Pessoas com Deficiência",
            "nomeResumido": "Pessoas com Deficiência"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 13",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      },
      {
        "id": 74436,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74436",
        "dataHoraInicio": "2024-10-15T14:11",
        "dataHoraFim": "2024-10-15T16:01",
        "situacao": "Encerrada (Final)",
        "descricaoTipo": "Reunião Deliberativa",
        "descricao": "Discussão e votação de proposições",
        "localExterno": null,
        "orgaos": [
          {
            "id": 2001,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/2001",
            "sigla": "CAPADR",
            "nome": "Comissão de Agricultura, Pecuária, Abastecimento e Desenvolvimento Rural",
            "apelido": "Agricultura, Pecuária, Abastecimento e Desenvolvimento Rural",
            "codTipoOrgao": 2,
            "tipoOrgao": "Comissão Permanente",
            "nomePublicacao": "Comissão de Agricultura, Pecuária, Abastecimento e Desenvolvimento Rural",
            "nomeResumido": "Agropecuária"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 06",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": "https://www.youtube.com/watch?v=lLrx0rbC6A0"
      },
      {
        "id": 74438,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74438",
        "dataHoraInicio": "2024-10-15T15:00",
        "dataHoraFim": null,
        "situacao": "Cancelada",
        "descricaoTipo": "Reunião Deliberativa",
        "descricao": "Discussão e votação de propostas legislativas",
        "localExterno": null,
        "orgaos": [
          {
            "id": 539388,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/539388",
            "sigla": "CASP",
            "nome": "Comissão de Administração e Serviço Público",
            "apelido": "Administração e Serviço Público",
            "codTipoOrgao": 2,
            "tipoOrgao": "Comissão Permanente",
            "nomePublicacao": "Comissão de Administração e Serviço Público",
            "nomeResumido": "Serviço Público"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 08",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      },
      {
        "id": 74476,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74476",
        "dataHoraInicio": "2024-10-15T14:00",
        "dataHoraFim": null,
        "situacao": "Cancelada",
        "descricaoTipo": "Reunião Deliberativa",
        "descricao": "Discussão e votação de propostas legislativas",
        "localExterno": null,
        "orgaos": [
          {
            "id": 5503,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/5503",
            "sigla": "CSPCCO",
            "nome": "Comissão de Segurança Pública e Combate ao Crime Organizado",
            "apelido": "Segurança Pública e Combate ao Crime Organizado",
            "codTipoOrgao": 2,
            "tipoOrgao": "Comissão Permanente",
            "nomePublicacao": "Comissão de Segurança Pública e Combate ao Crime Organizado",
            "nomeResumido": "Segurança Pública"
          }
        ],
        "localCamara": {
          "nome": "Anexo II, Plenário 06",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      },
      {
        "id": 74485,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74485",
        "dataHoraInicio": "2024-10-15T09:00",
        "dataHoraFim": null,
        "situacao": "Convocada",
        "descricaoTipo": "Reunião Técnica",
        "descricao": "Seminário Contra a PEC 65/2023",
        "localExterno": null,
        "orgaos": [
          {
            "id": 100950,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/100950",
            "sigla": "EVENTOS",
            "nome": "Eventos",
            "apelido": "Outros Eventos",
            "codTipoOrgao": 12000,
            "tipoOrgao": "Órgão da Câmara dos Deputados",
            "nomePublicacao": "Câmara dos Deputados - Outros Eventos",
            "nomeResumido": null
          }
        ],
        "localCamara": {
          "nome": "Auditório Nereu Ramos",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      },
      {
        "id": 74487,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74487",
        "dataHoraInicio": "2024-10-15T15:07",
        "dataHoraFim": "2024-10-15T19:48",
        "situacao": "Encerrada",
        "descricaoTipo": "Sessão Deliberativa",
        "descricao": "Sessão Deliberativa Extraordinária (virtual)",
        "localExterno": null,
        "orgaos": [
          {
            "id": 180,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/180",
            "sigla": "PLEN",
            "nome": "Plenário",
            "apelido": "Plenário",
            "codTipoOrgao": 26,
            "tipoOrgao": "Plenário Virtual",
            "nomePublicacao": "Plenário",
            "nomeResumido": "Plenário"
          }
        ],
        "localCamara": {
          "nome": "Plenário da Câmara dos Deputados",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": "https://www.youtube.com/watch?v=-pFrzZyG5kU"
      },
      {
        "id": 74516,
        "uri": "https://dadosabertos.camara.leg.br/api/v2/eventos/74516",
        "dataHoraInicio": "2024-10-15T14:00",
        "dataHoraFim": null,
        "situacao": "Convocada",
        "descricaoTipo": "Reunião",
        "descricao": "Ato pela valorização do serviço público",
        "localExterno": null,
        "orgaos": [
          {
            "id": 100950,
            "uri": "https://dadosabertos.camara.leg.br/api/v2/orgaos/100950",
            "sigla": "EVENTOS",
            "nome": "Eventos",
            "apelido": "Outros Eventos",
            "codTipoOrgao": 12000,
            "tipoOrgao": "Órgão da Câmara dos Deputados",
            "nomePublicacao": "Câmara dos Deputados - Outros Eventos",
            "nomeResumido": null
          }
        ],
        "localCamara": {
          "nome": "Auditório Nereu Ramos",
          "predio": null,
          "sala": null,
          "andar": null
        },
        "urlRegistro": null
      }
    ],
    "links": [
      {
        "rel": "self",
        "href": "https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=2024-10-15&dataFim=2024-10-15&itens=100"
      },
      {
        "rel": "first",
        "href": "https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=2024-10-15&dataFim=2024-10-15&pagina=1&itens=100"
      },
      {
        "rel": "last",
        "href": "https://dadosabertos.camara.leg.br/api/v2/eventos?dataInicio=2024-10-15&dataFim=2024-10-15&pagina=1&itens=100"
      }
    ]
  },
  "senadoAgenda": {
    "AgendaPlenario": {
      "noNamespaceSchemaLocation": "https://legis.senado.leg.br/dadosabertos/dados/AgendaPlenariov2.xsd",
      "Metadados": {
        "Versao": "11/11/2026 21:06:28",
        "VersaoServico": "2",
        "DataVersaoServico": "2019-10-15",
        "DescricaoDataSet": "Retorna a Agenda do mês nos Plenários do Senado Federal e Congresso Nacional (a partir da data informada até o fim do mês."
      },
      "Sessoes": {
        "Sessao": [
          {
            "DiaUtil": "15",
            "Data": "2024-10-15",
            "DiaSemana": "terça-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "143ª SESSÃO ",
            "TipoSessao": "SESSÃO DELIBERATIVA ORDINÁRIA ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "418867",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Oradores": {
              "TipoOrador": [
                {
                  "DescricaoTipoOrador": "Oradores Inscritos",
                  "CodigoTipoOrador": "13",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "1",
                        "Parlamentar": "Senador Jorge Kajuru",
                        "IndicadorCancelado": "S"
                      },
                      {
                        "Ordem": "3",
                        "Parlamentar": "Senador Paulo Paim",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "5",
                        "Parlamentar": "Senador Esperidião Amin",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "6",
                        "Parlamentar": "Senador Sergio Moro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "7",
                        "Parlamentar": "Senador Confúcio Moura",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "8",
                        "Parlamentar": "Senador Lucas Barreto",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "9",
                        "Parlamentar": "Senadora Teresa Leitão",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "10",
                        "Parlamentar": "Senador Zequinha Marinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "11",
                        "Parlamentar": "Senador Marcio Bittar",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "12",
                        "Parlamentar": "Senador Izalci Lucas",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "14",
                        "Parlamentar": "Senadora Zenaide Maia",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "15",
                        "Parlamentar": "Senador Marcelo Castro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "16",
                        "Parlamentar": "Senador Jorge Kajuru",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "18",
                        "Parlamentar": "Senador Cleitinho",
                        "IndicadorCancelado": "N",
                        "TextoInformacao": " por permuta"
                      },
                      {
                        "Ordem": "19",
                        "Parlamentar": "Senador Jaime Bagattoli",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "20",
                        "Parlamentar": "Senador Magno Malta",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "21",
                        "Parlamentar": "Senador Alan Rick",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                }
              ]
            },
            "Materias": {
              "Materia": [
                {
                  "CodigoMateria": "160711",
                  "Identificacao": "PROJETO DE LEI Nº 6.120, DE 2019\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "06120",
                  "AnoMateria": "2019",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 6120/2019",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Estabelece o Inventário Nacional de Substâncias Químicas, a avaliação e o controle do risco das substâncias químicas utilizadas, produzidas ou importadas, no território nacional, com o objetivo de minimizar os impactos adversos à saúde e ao meio ambiente; e dá outras providências.",
                  "Parecer": "Pareceres:\n-nº 9, de 2024, da Comissão de Ciência, Tecnologia, Inovação e Informática, Relator: Senador Beto Faro, Relator \"ad hoc\": Senador Fernando Dueire, favorável ao Projeto, com a Emenda nº 1, que apresenta;\n- nº 30, de 2024, da Comissão de Meio Ambiente, Relator: Senador Beto Faro, Relator \"ad hoc\": Senador Fabiano Contarato; favorável ao Projeto e pela rejeição da Emenda nº 1; e\n-nº 49, de 2024, da Comissão de Assuntos Sociais, Relator: Senador Fabiano Contarato; favorável ao Projeto e à Emenda nº 1, na forma da Subemenda nº 1, que apresenta; e\n-nº 175, de 2024, de Plenário, Relator: Senador Fabiano Contarato, favorável à Emenda nº 2, de redação.\n",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Projeto de Lei nº 6.120, de 2019, do Deputado Flávio Nogueira, que",
                  "EmentaPapeleta": "estabelece o Inventário Nacional de Substâncias Químicas, a avaliação e o controle do risco das substâncias químicas utilizadas, produzidas ou importadas, no território nacional, com o objetivo de minimizar os impactos adversos à saúde e ao meio ambiente; e dá outras providências.",
                  "NomeAutor": "Flávio Nogueira",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "165635",
                  "Identificacao": "REQUERIMENTO Nº 677, DE 2024\n",
                  "SiglaMateria": "RQS",
                  "NumeroMateria": "00677",
                  "AnoMateria": "2024",
                  "DescricaoIdentificacaoMateria": "RQS 677/2024",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita a realização de Sessão Especial destinada a celebrar o Dia Mundial do Diabetes.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 677, de 2024, do Senador Jorge Kajuru e outros Senadores, que \n",
                  "EmentaPapeleta": "solicita a realização de Sessão Especial destinada a celebrar o Dia Mundial do Diabetes.",
                  "NomeAutor": "Jorge Kajuru",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "156602",
                  "Identificacao": "PROJETO DE LEI Nº 1.533, DE 2023\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "01533",
                  "AnoMateria": "2023",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 1533/2023",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Altera o art. 98 da Lei nº 8.171, de 17 de janeiro de 1991, para dispor sobre o uso das faixas de domínio ao longo das rodovias.",
                  "Parecer": "Pareceres do Relator: Senador Wilder Morais:\n- nº 21, de 2023, da Comissão de Agricultura e Reforma Agrária, favorável ao projeto, com a Emenda nº 1; e\n- nº 29, de 2024, da Comissão de Serviços de Infraestrutura, favorável ao projeto e às Emendas nºs 1 e 2.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 1.533, de 2023 (nº 7.392/2017, na Casa de origem), do Deputado Misael Varella, que",
                  "EmentaPapeleta": "altera o art. 98 da Lei nº 8.171, de 17 de janeiro de 1991, para dispor sobre o uso das faixas de domínio ao longo das rodovias.",
                  "NomeAutor": "Misael Varella",
                  "TipoPauta": "R",
                  "SequenciaOrdem": "2"
                },
                {
                  "CodigoMateria": "135091",
                  "Identificacao": "PROJETO DE LEI Nº 397, DE 2019\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "00397",
                  "AnoMateria": "2019",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 397/2019",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Institui o Dia Nacional do Maracatu.",
                  "Parecer": "Parecer favorável nº 1, de 2022, da Comissão de Educação, Cultura e Esporte, Relator: Senador Humberto Costa.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 397, de 2019 (nº 7.133/2017, na Casa de origem), da Deputada Luciana Santos, que",
                  "EmentaPapeleta": "institui o Dia Nacional do Maracatu.",
                  "NomeAutor": "Luciana Santos",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "3"
                }
              ]
            }
          },
          {
            "DiaUtil": "16",
            "Data": "2024-10-16",
            "DiaSemana": "quarta-feira",
            "Mes": "Outubro",
            "Horario": "10 horas ",
            "Hora": "10:00",
            "NumeroSessao": "144ª SESSÃO ",
            "TipoSessao": "SESSÃO ESPECIAL ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "430420",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Evento": {
              "DescricaoTipoEvento": "Sessão Especial",
              "Data": "16 de outubro de 2024",
              "DiaSemana": "quarta-feira",
              "Horario": "às 10 horas",
              "TipoSessao": "(SESSÃO ESPECIAL ) ",
              "DescricaoEvento": "Comemorar o Dia do Médico.\n",
              "OrigemAutor": {
                "Requerimento": {
                  "Origem": "Requerimento nº 49, de 2024",
                  "NomeAutor": "Senador Dr. Hiran",
                  "DataAprovacao": "2024-03-19",
                  "IndicadorTextoNegrito": "0"
                }
              },
              "FimInscricao": "(Até as 20h03min de 15.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          },
          {
            "DiaUtil": "16",
            "Data": "2024-10-16",
            "DiaSemana": "quarta-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "145ª SESSÃO ",
            "TipoSessao": "SESSÃO DELIBERATIVA ORDINÁRIA ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "418868",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Oradores": {
              "TipoOrador": [
                {
                  "DescricaoTipoOrador": "Oradores Inscritos",
                  "CodigoTipoOrador": "13",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "2",
                        "Parlamentar": "Senador Izalci Lucas",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "3",
                        "Parlamentar": "Senador Jorge Kajuru",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "4",
                        "Parlamentar": "Senador Esperidião Amin",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "5",
                        "Parlamentar": "Senador Sergio Moro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "6",
                        "Parlamentar": "Senador Zequinha Marinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "8",
                        "Parlamentar": "Senador Marcio Bittar",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "9",
                        "Parlamentar": "Senador Flávio Bolsonaro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "11",
                        "Parlamentar": "Senador Lucas Barreto",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "12",
                        "Parlamentar": "Senadora Zenaide Maia",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "13",
                        "Parlamentar": "Senador Cleitinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "15",
                        "Parlamentar": "Senador Marcelo Castro",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                },
                {
                  "DescricaoTipoOrador": "(Art. 17, § 1º)",
                  "CodigoTipoOrador": "17",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "2",
                        "Parlamentar": "Senador Paulo Paim",
                        "IndicadorCancelado": "N",
                        "TextoInformacao": "Redistribuído"
                      }
                    ]
                  }
                }
              ]
            },
            "Materias": {
              "Materia": [
                {
                  "CodigoMateria": "156596",
                  "Identificacao": "PROJETO DE LEI Nº 435, DE 2021\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "00435",
                  "AnoMateria": "2021",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 435/2021",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Dispõe sobre a aplicação das Leis nºs 4.950-A, de 22 de abril de 1966, 5.194, de 24 de dezembro de 1966, e 7.410, de 27 de novembro de 1985, aos diplomados em Geologia ou Engenharia Geológica.",
                  "Parecer": "Pareceres favoráveis:\n- nº 74, de 2024, da Comissão de Constituição, Justiça e Cidadania, Relator: Senador Rogério Carvalho; e \n- nº 50, de 2024, da Comissão de Assuntos Sociais, Relator: Senador Humberto Costa.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Projeto de Lei nº 435, de 2021, do Deputado Reinhold Stephanes, que",
                  "EmentaPapeleta": "dispõe sobre a aplicação das Leis nºs 4.950-A, de 22 de abril de 1966, 5.194, de 24 de dezembro de 1966, e 7.410, de 27 de novembro de 1985, aos diplomados em Geologia ou Engenharia Geológica.",
                  "NomeAutor": "Reinhold Stephanes",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "140328",
                  "Identificacao": "PROJETO DE LEI Nº 6.571, DE 2019\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "06571",
                  "AnoMateria": "2019",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 6571/2019",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Denomina Rodovia Dom Luciano Pedro Mendes de Almeida trecho da BR-356 no Estado de Minas Gerais.",
                  "Parecer": "Parecer favorável n° 62, de 2022, da Comissão de Educação, Cultura e Esporte, Relator: Senador Jean Paul Prates.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 6.571, de 2019 (nº 4.510/2008, na Casa de origem), do Deputado Reginaldo Lopes, que",
                  "EmentaPapeleta": "denomina Rodovia Dom Luciano Pedro Mendes de Almeida trecho da BR-356 no Estado de Minas Gerais.",
                  "NomeAutor": "Reginaldo Lopes",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "2"
                }
              ]
            }
          },
          {
            "DiaUtil": "18",
            "Data": "2024-10-18",
            "DiaSemana": "sexta-feira",
            "Mes": "Outubro",
            "Horario": "10 horas ",
            "Hora": "10:00",
            "TipoSessao": "SESSÃO NÃO DELIBERATIVA ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "418870",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "36",
            "SituacaoSessao": "Sessão não realizada",
            "Realizada": {
              "Status": "Não"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Oradores": {
              "TipoOrador": [
                {
                  "DescricaoTipoOrador": "(Art. 17, § 1º)",
                  "CodigoTipoOrador": "17",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "2",
                        "Parlamentar": "Senador Paulo Paim",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "3",
                        "Parlamentar": "Senadora Zenaide Maia",
                        "IndicadorCancelado": "N",
                        "TextoInformacao": "Redistribuído"
                      }
                    ]
                  }
                }
              ]
            }
          },
          {
            "DiaUtil": "18",
            "Data": "2024-10-18",
            "DiaSemana": "sexta-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "146ª SESSÃO ",
            "TipoSessao": "SESSÃO ESPECIAL ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "432678",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Oradores": {
              "TipoOrador": [
                {
                  "DescricaoTipoOrador": "Outras modalidades",
                  "CodigoTipoOrador": "34",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "6",
                        "Parlamentar": "Senador Flávio Arns",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                }
              ]
            },
            "Evento": {
              "DescricaoTipoEvento": "Sessão Especial",
              "Data": "18 de outubro de 2024",
              "DiaSemana": "sexta-feira",
              "Horario": "às 14 horas",
              "TipoSessao": "(SESSÃO ESPECIAL ) ",
              "DescricaoEvento": "Comemorar os 80 anos da Confederação Nacional dos Estabelecimentos de Ensino (Confenen).",
              "OrigemAutor": {
                "Requerimento": {
                  "Origem": "Requerimento nº 976, de 2023",
                  "NomeAutor": "Senador Flávio Arns",
                  "DataAprovacao": "2023-12-06",
                  "IndicadorTextoNegrito": "0"
                }
              },
              "FimInscricao": "(Até as 18h55min de 17.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          },
          {
            "DiaUtil": "21",
            "Data": "2024-10-21",
            "DiaSemana": "segunda-feira",
            "Mes": "Outubro",
            "Horario": "10 horas ",
            "Hora": "10:00",
            "NumeroSessao": "147ª SESSÃO ",
            "TipoSessao": "SESSÃO ESPECIAL ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "432781",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Evento": {
              "DescricaoTipoEvento": "Sessão Especial",
              "Data": "21 de outubro de 2024",
              "DiaSemana": "segunda-feira",
              "Horario": "às 10 horas",
              "TipoSessao": "(SESSÃO ESPECIAL ) ",
              "DescricaoEvento": "Comemorar o Outubro Rosa - Mês de Conscientização sobre o Câncer de Mama.",
              "OrigemAutor": {
                "Requerimento": {
                  "Origem": "Requerimento nº 678, de 2024",
                  "NomeAutor": "Senadora Leila Barros",
                  "DataAprovacao": "2024-10-08",
                  "IndicadorTextoNegrito": "0"
                }
              },
              "FimInscricao": "(Até as 15h26min de 20.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          },
          {
            "DiaUtil": "21",
            "Data": "2024-10-21",
            "DiaSemana": "segunda-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "TipoSessao": "SESSÃO NÃO DELIBERATIVA ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "432782",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "32",
            "SituacaoSessao": "Cancelada",
            "Realizada": {
              "Status": "Não"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial"
          },
          {
            "DiaUtil": "23",
            "Data": "2024-10-23",
            "DiaSemana": "quarta-feira",
            "Mes": "Outubro",
            "Horario": "10 horas ",
            "Hora": "10:00",
            "NumeroSessao": "15ª SESSÃO ",
            "TipoSessao": "SESSÃO SOLENE ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "418856",
            "Casa": "CN",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "P",
            "DescricaoTipoPresenca": "Presencial",
            "Evento": {
              "DescricaoTipoEvento": "Sessão do Congresso Nacional",
              "Data": "23 de outubro de 2024",
              "DiaSemana": "quarta-feira",
              "Horario": "às 10 horas",
              "TipoSessao": "(SESSÃO SOLENE ) ",
              "DescricaoEvento": "Sessão Solene destinada a celebrar os 70 anos da Confederação Nacional dos Transportes - CNT. Requerentes: Senador Laércio Oliveira; Senador Wellington Fagundes e Deputado Zé Trovão.",
              "FimInscricao": "(Até as 12h51min de 23.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          },
          {
            "DiaUtil": "25",
            "Data": "2024-10-25",
            "DiaSemana": "sexta-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "148ª SESSÃO ",
            "TipoSessao": "SESSÃO ESPECIAL ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "432998",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "S",
            "DescricaoTipoPresenca": "Semipresencial",
            "Evento": {
              "DescricaoTipoEvento": "Sessão Especial",
              "Data": "25 de outubro de 2024",
              "DiaSemana": "sexta-feira",
              "Horario": "às 14 horas",
              "TipoSessao": "(SESSÃO ESPECIAL ) ",
              "DescricaoEvento": "Comemorar os 25 anos de fundação da Associação Brasileira de Magistrados Espíritas (ABRAME).",
              "OrigemAutor": {
                "Requerimento": {
                  "Origem": "Requerimento nº 235, de 2024",
                  "NomeAutor": "Senador Eduardo Girão",
                  "DataAprovacao": "2024-04-10",
                  "IndicadorTextoNegrito": "0"
                }
              },
              "FimInscricao": "(Até as 18h50min de 24.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          },
          {
            "DiaUtil": "29",
            "Data": "2024-10-29",
            "DiaSemana": "terça-feira",
            "Mes": "Outubro",
            "Horario": "10 horas ",
            "Hora": "10:00",
            "NumeroSessao": "149ª SESSÃO ",
            "TipoSessao": "SESSÃO ESPECIAL ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "433126",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "P",
            "DescricaoTipoPresenca": "Presencial",
            "Evento": {
              "DescricaoTipoEvento": "Sessão Especial",
              "Data": "29 de outubro de 2024",
              "DiaSemana": "terça-feira",
              "Horario": "às 10 horas",
              "TipoSessao": "(SESSÃO ESPECIAL ) ",
              "DescricaoEvento": "Comemorar o Dia Nacional do Hematologista e do Hemoterapeuta.",
              "OrigemAutor": {
                "Requerimento": {
                  "Origem": "Requerimento nº 517, de 2024",
                  "NomeAutor": "Senador Izalci Lucas",
                  "DataAprovacao": "2024-09-18",
                  "IndicadorTextoNegrito": "0"
                }
              },
              "FimInscricao": "(Até as 17h56min de 28.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          },
          {
            "DiaUtil": "29",
            "Data": "2024-10-29",
            "DiaSemana": "terça-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "150ª SESSÃO ",
            "TipoSessao": "SESSÃO DELIBERATIVA ORDINÁRIA ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "433125",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "P",
            "DescricaoTipoPresenca": "Presencial",
            "Oradores": {
              "TipoOrador": [
                {
                  "DescricaoTipoOrador": "Oradores Inscritos",
                  "CodigoTipoOrador": "13",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "2",
                        "Parlamentar": "Senador Jorge Kajuru",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "3",
                        "Parlamentar": "Senador Lucas Barreto",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "4",
                        "Parlamentar": "Senador Paulo Paim",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "5",
                        "Parlamentar": "Senador Astronauta Marcos Pontes",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "6",
                        "Parlamentar": "Senadora Damares Alves",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "7",
                        "Parlamentar": "Senador Sergio Moro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "8",
                        "Parlamentar": "Senador Esperidião Amin",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "9",
                        "Parlamentar": "Senador Zequinha Marinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "10",
                        "Parlamentar": "Senador Plínio Valério",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "11",
                        "Parlamentar": "Senador Marcio Bittar",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "12",
                        "Parlamentar": "Senador Laércio Oliveira",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "13",
                        "Parlamentar": "Senadora Zenaide Maia",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "14",
                        "Parlamentar": "Senador Rogerio Marinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "15",
                        "Parlamentar": "Senador Chico Rodrigues",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "16",
                        "Parlamentar": "Senador Wellington Fagundes",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "17",
                        "Parlamentar": "Senador Izalci Lucas",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "19",
                        "Parlamentar": "Senador Cleitinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "21",
                        "Parlamentar": "Senador Marcos do Val",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "22",
                        "Parlamentar": "Senador Rogério Carvalho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "23",
                        "Parlamentar": "Senador Magno Malta",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                },
                {
                  "DescricaoTipoOrador": "Pela Liderança",
                  "CodigoTipoOrador": "32",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "1",
                        "Parlamentar": "Senador Wellington Fagundes",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "2",
                        "Parlamentar": "Senador Jayme Campos",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                }
              ]
            },
            "Evento": {
              "DescricaoTipoEvento": "Sessão Deliberativa Ordinária",
              "Data": "29 de outubro de 2024",
              "DiaSemana": "terça-feira",
              "Horario": "às 14 horas",
              "TipoSessao": "(SESSÃO DELIBERATIVA ORDINÁRIA ) ",
              "DescricaoEvento": "Destinada à deliberação da Medida Provisória nº 1.237, de 2024, e dos demais itens constantes da pauta publicada pela Secretaria-Geral da Mesa.",
              "FimInscricao": "(Até as 17h56min de 28.10.2024)",
              "IndicadorPublicaOrador": "0"
            },
            "Materias": {
              "Materia": [
                {
                  "CodigoMateria": "154449",
                  "Identificacao": "PROJETO DE LEI Nº 1.765, DE 2019\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "01765",
                  "AnoMateria": "2019",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 1765/2019",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Altera a Lei nº 11.482, de 31 de maio de 2007, para prorrogar o prazo de vigência da não incidência do Adicional ao Frete para Renovação da Marinha Mercante (AFRMM) previsto no art. 17 da Lei nº 9.432, de 8 de janeiro de 1997.",
                  "Parecer": "Pareceres: \n- nº 35, de 2023, da Comissão de Serviços de Infraestrutura, Relator: Senador Eduardo Braga, Relator \"ad hoc\": Senador Lucas Barreto, favorável ao projeto com a Emenda nº 1, e as Emendas nºs 2 e 3, de redação; e \n- nº 106, de 2024, da Comissão de Assuntos Econômicos, Relator: Senador Eduardo Braga, favorável com as Emendas nºs 4 e 5, e contrário às Emendas nºs 1 a 3-CI.\n\n",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 1.765, de 2019, do Deputado Júnior Ferrari, que",
                  "EmentaPapeleta": "altera a Lei nº 11.482, de 31 de maio de 2007, para prorrogar o prazo de vigência da não incidência do Adicional ao Frete para Renovação da Marinha Mercante (AFRMM) previsto no art. 17 da Lei nº 9.432, de 8 de janeiro de 1997.",
                  "NomeAutor": "Júnior Ferrari",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "164439",
                  "Identificacao": "MEDIDA PROVISÓRIA Nº 1237, DE 2024\n",
                  "SiglaMateria": "MPV",
                  "NumeroMateria": "01237",
                  "AnoMateria": "2024",
                  "DescricaoIdentificacaoMateria": "MPV 1237/2024",
                  "SiglaCasaIniciadora": "CN",
                  "Ementa": "Abre crédito extraordinário, em favor da Justiça Federal, da Defensoria Pública da União, do Ministério do Trabalho e Emprego, e de Encargos Financeiros da União, no valor de dois bilhões, trinta e seis milhões, seiscentos e noventa e quatro mil e sete reais, para os fins que especifica.\n",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, da Medida Provisória nº 1237, de 2024, que\n",
                  "EmentaPapeleta": "abre crédito extraordinário, em favor da Justiça Federal, da Defensoria Pública da União, do Ministério do Trabalho e Emprego, e de Encargos Financeiros da União, no valor de dois bilhões, trinta e seis milhões, seiscentos e noventa e quatro mil e sete reais, para os fins que especifica.\n",
                  "NomeAutor": "Presidência da República",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "165888",
                  "Identificacao": "REQ 644/2024 - CDIR\n",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00644",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 644/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 644, de 2024, de autoria do Senador Beto Faro, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Beto Faro",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "2"
                },
                {
                  "CodigoMateria": "154418",
                  "Identificacao": "PROJETO DE LEI Nº 2.241, DE 2022\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "02241",
                  "AnoMateria": "2022",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 2241/2022",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Acrescenta dispositivo ao art. 18-A da Lei nº 9.615, de 24 de março de 1998, para condicionar o recebimento de recursos públicos a compromisso de adoção de medidas para proteção de crianças e de adolescentes contra abuso sexual.",
                  "Parecer": "Pareceres: \n- nº 26, de 2024, da Comissão de Direitos Humanos e Legislação Participativa, Relatora: Senadora Zenaide Maia, favorável ao projeto; e \n- nº 104, de 2024, da Comissão de Assuntos Econômicos, Relatora: Senadora Damares Alves, favorável com a Emenda nº 1, de redação.\n\n",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 2.241, de 2022, da Deputada Erika Kokay, que",
                  "EmentaPapeleta": "acrescenta dispositivo ao art. 18-A da Lei nº 9.615, de 24 de março de 1998, para condicionar o recebimento de recursos públicos a compromisso de adoção de medidas para proteção de crianças e de adolescentes contra abuso sexual.",
                  "NomeAutor": "Erika Kokay",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "2"
                },
                {
                  "CodigoMateria": "165890",
                  "Identificacao": "REQ 646/2024 - CDIR",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00646",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 646/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 646, de 2024, de autoria do Senador Alessandro Vieira, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Alessandro Vieira",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "3"
                },
                {
                  "CodigoMateria": "165895",
                  "Identificacao": "REQ 647/2024 - CDIR\n",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00647",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 647/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 647, de 2024, de autoria da Senadora Eliziane Gama, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Eliziane Gama",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "4"
                },
                {
                  "CodigoMateria": "165896",
                  "Identificacao": "REQ 648/2024 - CDIR",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00648",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 648/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 648, de 2024, de autoria do Senador Sérgio Petecão, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Sérgio Petecão",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "5"
                },
                {
                  "CodigoMateria": "165898",
                  "Identificacao": "REQ 650/2024 - CDIR\n",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00650",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 650/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 650, de 2024, de autoria do Senador Efraim Filho, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Efraim Filho",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "6"
                },
                {
                  "CodigoMateria": "165899",
                  "Identificacao": "REQ 651/2024 - CDIR",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00651",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 651/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 651, de 2024, de autoria do Senador Chico Rodrigues, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Chico Rodrigues",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "7"
                },
                {
                  "CodigoMateria": "165903",
                  "Identificacao": "REQ 652/2024 - CDIR\n",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00652",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 652/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 652, de 2024, de autoria do Senador Humberto Costa, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Humberto Costa",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "8"
                },
                {
                  "CodigoMateria": "165914",
                  "Identificacao": "REQ 653/2024 - CDIR\n",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00653",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 653/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 653, de 2024, de autoria do Senador Jorge Seif, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Jorge Seif",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "9"
                },
                {
                  "CodigoMateria": "165924",
                  "Identificacao": "REQ 655/2024 - CDIR\n",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00655",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 655/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 655, de 2024, de autoria do Senador Irajá, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Irajá",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "10"
                },
                {
                  "CodigoMateria": "165929",
                  "Identificacao": "REQ 656/2024 - CDIR",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00656",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 656/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 656, de 2024, de autoria do Senador Weverton, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Weverton",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "11"
                },
                {
                  "CodigoMateria": "161928",
                  "Identificacao": "REQUERIMENTO Nº 39, DE 2024\n",
                  "SiglaMateria": "RQS",
                  "NumeroMateria": "00039",
                  "AnoMateria": "2024",
                  "DescricaoIdentificacaoMateria": "RQS 39/2024",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita a realização de Sessão Especial destinada a comemorar o Dia Nacional de Zumbi e da Consciência Negra.\n",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 39, de 2024, de autoria do Senador Paulo Paim e outros, que\n",
                  "EmentaPapeleta": "solicita a realização de Sessão Especial destinada a comemorar o Dia Nacional de Zumbi e da Consciência Negra.\n",
                  "NomeAutor": "Paulo Paim",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "12"
                },
                {
                  "CodigoMateria": "165908",
                  "Identificacao": "REQUERIMENTO Nº 721, DE 2024\n",
                  "SiglaMateria": "RQS",
                  "NumeroMateria": "00721",
                  "AnoMateria": "2024",
                  "DescricaoIdentificacaoMateria": "RQS 721/2024",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita a realização de Sessão de Debates Temáticos destinada a discutir a recente proibição imposta pela Anvisa à manipulação, comercialização, propaganda e uso de implantes hormonais manipulados, conhecidos popularmente como \"chip da beleza\".",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 721, de 2024, de autoria do Senador Jorge Seif e outros, que\n",
                  "EmentaPapeleta": "solicita a realização de Sessão de Debates Temáticos destinada a discutir a recente proibição imposta pela Anvisa à manipulação, comercialização, propaganda e uso de implantes hormonais manipulados, conhecidos popularmente como \"chip da beleza\".",
                  "NomeAutor": "Jorge Seif",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "13"
                },
                {
                  "CodigoMateria": "165957",
                  "Identificacao": "REQ 659/2024-CDIR",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00659",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 659/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missões oficiais, nos termos das autorizações da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 659, de 2024, de autoria do Senador Giordano, que",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missões oficiais, nos termos das autorizações da Presidência do Senado Federal.",
                  "NomeAutor": "Giordano",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "14"
                }
              ]
            }
          },
          {
            "DiaUtil": "30",
            "Data": "2024-10-30",
            "DiaSemana": "quarta-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "151ª SESSÃO ",
            "TipoSessao": "SESSÃO DELIBERATIVA ORDINÁRIA ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "418877",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "P",
            "DescricaoTipoPresenca": "Presencial",
            "Oradores": {
              "TipoOrador": [
                {
                  "DescricaoTipoOrador": "Oradores Inscritos",
                  "CodigoTipoOrador": "13",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "1",
                        "Parlamentar": "Senador Paulo Paim",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "3",
                        "Parlamentar": "Senador Jorge Kajuru",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "4",
                        "Parlamentar": "Senador Esperidião Amin",
                        "IndicadorCancelado": "S"
                      },
                      {
                        "Ordem": "5",
                        "Parlamentar": "Senador Plínio Valério",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "6",
                        "Parlamentar": "Senador Sergio Moro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "7",
                        "Parlamentar": "Senador Zequinha Marinho",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "8",
                        "Parlamentar": "Senador Marcio Bittar",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "9",
                        "Parlamentar": "Senador Confúcio Moura",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "10",
                        "Parlamentar": "Senador Laércio Oliveira",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "11",
                        "Parlamentar": "Senadora Zenaide Maia",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "12",
                        "Parlamentar": "Senador Chico Rodrigues",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "13",
                        "Parlamentar": "Senador Lucas Barreto",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "15",
                        "Parlamentar": "Senador Esperidião Amin",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "17",
                        "Parlamentar": "Senador Izalci Lucas",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "18",
                        "Parlamentar": "Senador Wellington Fagundes",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "19",
                        "Parlamentar": "Senador Marcelo Castro",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "21",
                        "Parlamentar": "Senador Jaime Bagattoli",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "22",
                        "Parlamentar": "Senador Cleitinho",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                },
                {
                  "DescricaoTipoOrador": "Pela Liderança",
                  "CodigoTipoOrador": "32",
                  "OradorSessao": {
                    "Orador": [
                      {
                        "Ordem": "1",
                        "Parlamentar": "Senador Jayme Campos",
                        "IndicadorCancelado": "N"
                      },
                      {
                        "Ordem": "2",
                        "Parlamentar": "Senadora Eliziane Gama",
                        "IndicadorCancelado": "N"
                      }
                    ]
                  }
                }
              ]
            },
            "Materias": {
              "Materia": [
                {
                  "CodigoMateria": "165669",
                  "Identificacao": "PROJETO DE LEI Nº 2.750, DE 2024\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "02750",
                  "AnoMateria": "2024",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 2750/2024",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Altera as Leis nºs 13.999, de 18 de maio de 2020, e 12.087, de 11 de novembro de 2009, para autorizar o aumento da participação da União no Fundo Garantidor de Operações (FGO), com o objetivo de garantir as operações contratadas no âmbito do Programa Nacional de Fortalecimento da Agricultura Familiar (Pronaf); e dá outras providências.",
                  "Parecer": "Parecer nº 107, de 2024, da Comissão de Assuntos Econômicos, Relatora: Senadora Tereza Leitão, favorável à matéria, com as Emendas nºs 5 a 7, de redação, que apresenta, e contrário às Emendas nºs 1 a 4.\n\nA matéria tramita em regime de urgência constitucional, nos termos do art. 64, § 1º, da Constituição e do art. 375, do Regimento Interno.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 2.750, de 2024, da Presidência da República, que",
                  "EmentaPapeleta": "altera as Leis nºs 13.999, de 18 de maio de 2020, e 12.087, de 11 de novembro de 2009, para autorizar o aumento da participação da União no Fundo Garantidor de Operações (FGO), com o objetivo de garantir as operações contratadas no âmbito do Programa Nacional de Fortalecimento da Agricultura Familiar (Pronaf); e dá outras providências.",
                  "NomeAutor": "Presidência da República",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "165985",
                  "Identificacao": "REQ 665/2024 - CDIR",
                  "SiglaMateria": "REQ",
                  "NumeroMateria": "00665",
                  "AnoMateria": "2024",
                  "SiglaComissaoRequerimento": "CDIR",
                  "DescricaoIdentificacaoMateria": "REQ 665/2024 - CDIR",
                  "SiglaCasaIniciadora": "SF",
                  "Ementa": "Solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos da autorização da Presidência do Senado Federal.",
                  "Apreciacao": "Votação, em turno único",
                  "ApreciacaoPapeleta": "Votação, em turno único, do Requerimento nº 665, de 2024, do Senador Veneziano Vital do Rêgo, que\n",
                  "EmentaPapeleta": "solicita, com fundamento no art. 40 do Regimento Interno, licença dos trabalhos da Casa para participar de missão oficial, nos termos da autorização da Presidência do Senado Federal.",
                  "NomeAutor": "Veneziano Vital do Rêgo",
                  "TipoPauta": "E",
                  "DescricaoTipoPauta": "Extrapauta",
                  "SequenciaOrdem": "1"
                },
                {
                  "CodigoMateria": "140556",
                  "Identificacao": "PROJETO DE LEI Nº 173, DE 2020\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "00173",
                  "AnoMateria": "2020",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 173/2020",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Autoriza transferência de capital, a título de contribuição, mediante celebração de convênios entre a União e as Associações de Proteção e Assistência aos Condenados (APACs), em atenção ao disposto no § 6º do art. 12 da Lei nº 4.320, de 17 de março de 1964.",
                  "Parecer": "Pareceres favoráveis, Relator: Senador Magno Malta:\n- nº 80, de 2023, da Comissão de Constituição, Justiça e Cidadania; e\n- nº 101, de 2024, da Comissão de Assuntos Econômicos.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 173, de 2020 (nº 1.685/2011, na Casa de origem), do Deputado Eros Biondini, que",
                  "EmentaPapeleta": "autoriza transferência de capital, a título de contribuição, mediante celebração de convênios entre a União e as Associações de Proteção e Assistência aos Condenados (APACs), em atenção ao disposto no § 6º do art. 12 da Lei nº 4.320, de 17 de março de 1964.",
                  "NomeAutor": "Eros Biondini",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "2"
                },
                {
                  "CodigoMateria": "160810",
                  "Identificacao": "PROJETO DE LEI Nº 5.332, DE 2023\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "05332",
                  "AnoMateria": "2023",
                  "DescricaoObjetivoProcesso": "Revisora",
                  "DescricaoIdentificacaoMateria": "PL 5332/2023",
                  "SiglaCasaIniciadora": "CD",
                  "Ementa": "Altera as Leis nºs 8.213, de 24 de julho de 1991, e 8.742, de 7 de dezembro de 1993, para dispensar o segurado do Regime Geral de Previdência Social e o beneficiário do benefício de prestação continuada da reavaliação periódica das condições da concessão do benefício quando a incapacidade for permanente, irreversível ou irrecuperável e para determinar a participação de especialista em infectologia na perícia médica de pessoa com síndrome da imunodeficiência adquirida.",
                  "Parecer": "Pareceres favoráveis ao projeto, com a Emenda nº 1, de redação: \n- nº 65, de 2024, da Comissão de Assuntos Econômicos, Relator: Senador Rogério Carvalho; e \n- nº 48, de 2024, da Comissão de Assuntos Sociais, Relator: Senador Fabiano Contarato.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 5.332, de 2023 (nº 8.949/2017, na Casa de origem), do Deputado Rôney Nemer, que",
                  "EmentaPapeleta": "altera as Leis nºs 8.213, de 24 de julho de 1991, e 8.742, de 7 de dezembro de 1993, para dispensar o segurado do Regime Geral de Previdência Social e o beneficiário do benefício de prestação continuada da reavaliação periódica das condições da concessão do benefício quando a incapacidade for permanente, irreversível ou irrecuperável e para determinar a participação de especialista em infectologia na perícia médica de pessoa com síndrome da imunodeficiência adquirida.",
                  "NomeAutor": "Rôney Nemer",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "3"
                },
                {
                  "CodigoMateria": "165769",
                  "Identificacao": "PROJETO DE LEI Nº 6.212, DE 2023 (SUBSTITUTIVO DA CÂMARA DOS DEPUTADOS)\n\n",
                  "SiglaMateria": "PL",
                  "NumeroMateria": "06212",
                  "AnoMateria": "2023",
                  "DescricaoObjetivoProcesso": "Substitutivo",
                  "DescricaoIdentificacaoMateria": "PL 6212/2023 (Substitutivo-CD)",
                  "SiglaCasaIniciadora": "CN",
                  "Ementa": "Altera o Decreto-Lei nº 2.848, de 7 de dezembro de 1940 (Código Penal), para permitir a consulta pública do nome completo e do número de inscrição no Cadastro de Pessoas Físicas (CPF) das pessoas condenadas por crimes contra a dignidade sexual, garantido o sigilo do processo e das informações relativas à vítima, e a Lei nº 14.069, de 1º de outubro de 2020, para determinar a criação do Cadastro Nacional de Pedófilos e Predadores Sexuais.",
                  "Parecer": "Parecer nº 181, 2024, de Plenário, Relator: Marcos Rogério, favorável ao substitutivo da Câmara dos Deputados.",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Discussão, em turno único, do Projeto de Lei nº 6.212, de 2023 (Substitutivo da Câmara dos Deputados), da Senadora Margareth Buzetti, que",
                  "EmentaPapeleta": "altera o Decreto-Lei nº 2.848, de 7 de dezembro de 1940 (Código Penal), para permitir a consulta pública do nome completo e do número de inscrição no Cadastro de Pessoas Físicas (CPF) das pessoas condenadas por crimes contra a dignidade sexual, garantido o sigilo do processo e das informações relativas à vítima, e a Lei nº 14.069, de 1º de outubro de 2020, para determinar a criação do Cadastro Nacional de Pedófilos e Predadores Sexuais.",
                  "NomeAutor": "Margareth Buzetti",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "4"
                },
                {
                  "CodigoMateria": "161116",
                  "Identificacao": "PROJETO DE RESOLUÇÃO Nº 111, DE 2023\n\n",
                  "SiglaMateria": "PRS",
                  "NumeroMateria": "00111",
                  "AnoMateria": "2023",
                  "DescricaoIdentificacaoMateria": "PRS 111/2023",
                  "SiglaCasaIniciadora": "CN",
                  "Ementa": "Institui a Frente Parlamentar em Defesa da Polícia Penal.",
                  "Parecer": "Pareceres: - nº 8, de 2024, da Comissão de Segurança Pública, Relatora: Senadora Ivete da Silveira, favorável ao projeto; e - nº 182, de 2024, de Plenário, Relator \"ad hoc\": Senador Esperidião Amin, favorável ao projeto de resolução.\n\n",
                  "Apreciacao": "Discussão, em turno único",
                  "ApreciacaoPapeleta": "Projeto de Resolução nº 111, de 2023, do Senador Sérgio Petecão, que",
                  "EmentaPapeleta": "institui a Frente Parlamentar em Defesa da Polícia Penal.",
                  "NomeAutor": "Sérgio Petecão",
                  "TipoPauta": "O",
                  "DescricaoTipoPauta": "Pauta",
                  "SequenciaOrdem": "5"
                }
              ]
            }
          },
          {
            "DiaUtil": "31",
            "Data": "2024-10-31",
            "DiaSemana": "quinta-feira",
            "Mes": "Outubro",
            "Horario": "14 horas ",
            "Hora": "14:00",
            "NumeroSessao": "152ª SESSÃO ",
            "TipoSessao": "SESSÃO ESPECIAL ",
            "LocalSessao": "Plenário do Senado Federal",
            "CodigoSessao": "430403",
            "Casa": "SF",
            "SessaoLegislativa": "2",
            "Legislatura": "57",
            "CodigoSituacaoSessao": "40",
            "SituacaoSessao": "Encerrada",
            "Realizada": {
              "Status": "Sim"
            },
            "PautaConfirmada": "Sim",
            "TipoPresenca": "P",
            "DescricaoTipoPresenca": "Presencial",
            "Evento": {
              "DescricaoTipoEvento": "Sessão Especial",
              "Data": "31 de outubro de 2024",
              "DiaSemana": "quinta-feira",
              "Horario": "às 14 horas",
              "TipoSessao": "(SESSÃO ESPECIAL ) ",
              "DescricaoEvento": "Celebrar os 214 anos da Fundação Biblioteca Nacional.",
              "OrigemAutor": {
                "Requerimento": {
                  "Origem": "Requerimento nº 633, de 2024",
                  "NomeAutor": "Presidente do Senado Federal: Rodrigo Pacheco",
                  "DataAprovacao": "2024-09-18",
                  "TextoRequerimento": "Deferido pelo Presidente",
                  "IndicadorTextoNegrito": "0"
                }
              },
              "FimInscricao": "(Até as 20h07min de 30.10.2024)",
              "IndicadorPublicaOrador": "0"
            }
          }
        ]
      }
    }
  },
  "senadoComissao": {
    "AgendaReuniao": {
      "Metadados": {
        "Versao": "11/11/2026 21:06:29",
        "VersaoServico": "2",
        "DataVersaoServico": "2020-08-07",
        "DescricaoDataSet": "Agenda das Reuniões das Comissões na data informada."
      },
      "reunioes": {
        "reuniao": [
          {
            "codigo": "12919",
            "versao": "2026-10-29T18:10:20.232",
            "descricao": "8ª, Reunião - Semipresencial",
            "titulo": "8ª Reunião Semipresencial",
            "colegiadoCriador": {
              "codigo": "1450",
              "sigla": "CMMC",
              "nome": "Comissão Mista Permanente sobre Mudanças Climáticas",
              "siglaCasa": "CN",
              "codigoTipo": "41",
              "descricaoTipo": "Comissão Permanente",
              "materiasOriginadoras": {
                "nomeFormatado": "PRN 5/2008",
                "sigla": "PRN",
                "numero": "00005",
                "ano": "2008",
                "idProcesso": "1328149",
                "codMateriaLegado": "88891"
              }
            },
            "dataInicio": "2024-10-15T14:30:00.000",
            "dataInicioFormatadaComObsHorario": "15/10/2024 às 14h30",
            "isExibirNoPortal": "true",
            "confirmada": "false",
            "realizada": "true",
            "foiAgendadaAposTerSidoSuspensa": "false",
            "codigoSituacao": "6",
            "situacao": "Realizada",
            "status": "Realizada",
            "secreta": "false",
            "local": "Anexo II, Ala Senador Nilo Coelho, Plenário nº 2",
            "numReuniao": "8",
            "linkECidadania": "https://www12.senado.leg.br/ecidadania/visualizacaoaudiencia?id=31560",
            "urlUltimaPautaSimplesPublicada": "https://legis.senado.leg.br/sdleg-getter/documento/download/715adf9e-07c5-4089-80e0-d8fbb1671b70",
            "urlUltimaPautaCheiaPublicada": "https://legis.senado.leg.br/sdleg-getter/documento/download/b7b77b5d-c582-4e10-b5b4-bbd32f004cf7",
            "urlUltimoResultadoPublicado": "https://legis.senado.leg.br/sdleg-getter/documento/download/324159f9-0f1c-4a31-bbe5-493a6fb82d39",
            "urlUltimaAtaPublicada": "https://legis.senado.leg.br/sdleg-getter/documento/download/881e26f2-d350-49c1-a688-f093027a111c?rendition_principal",
            "urlUltimaAtaPublicadaDiario": "http://legis.senado.leg.br/diarios/BuscaDiario?tipDiario=2&datDiario=06/02/2025&paginaDireta=114&indSuplemento=sim",
            "idUltimaPublicacaoPautaSimples": "715adf9e-07c5-4089-80e0-d8fbb1671b70",
            "idUltimaPublicacaoResultado": "324159f9-0f1c-4a31-bbe5-493a6fb82d39",
            "idUltimaPublicacaoAta": "881e26f2-d350-49c1-a688-f093027a111c",
            "tipoPresenca": "Semipresencial",
            "continuacaoCancelada": "false",
            "tipo": {
              "codigo": "5",
              "descricao": "Reunião",
              "sigla": "REU"
            },
            "sessaoLegislativa": {
              "codigo": "871",
              "numeroLegislatura": "57",
              "numero": "2",
              "descricao": "57a. Legislatura (2024) - 2a. Sessão Legislativa Ordinária",
              "inicio": "2024-02-02",
              "fim": "2024-12-23"
            },
            "permitePresencaApp": "true",
            "permiteVotacaoSemPresencaFisica": "true",
            "possuiVotacaoSecreta": "false",
            "presidente": {
              "codigo": "5820",
              "nome": "Nilto Ignacio Tatto",
              "nomeParlamentar": "Nilto Tatto",
              "sexo": "M",
              "cargo": "Deputado",
              "nomeComCargo": "Deputado Nilto Tatto",
              "nomeComCargoResumido": "Dep. Nilto Tatto",
              "casa": "CD",
              "ufPartido": "SP",
              "siglaPartido": "PT",
              "partido": "Partido dos Trabalhadores",
              "codigoDeputado": "178986",
              "urlFoto": "https://www.camara.leg.br/internet/deputado/bandep/178986.jpgmaior.jpg",
              "urlPagina": "https://www.camara.leg.br/deputados/178986",
              "isSenador": "false",
              "isDeputado": "true",
              "data": "2024-10-15T00:00:00.000",
              "liderancas": [
                {
                  "titulo": "Vice-líder da Câmara dos Deputados",
                  "bloco": "Federação Brasil da Esperança - Fe Brasil"
                },
                {
                  "titulo": "Vice-líder da Câmara dos Deputados",
                  "bloco": "Federação Brasil da Esperança - Fe Brasil"
                }
              ]
            },
            "dataReuniao": [
              {
                "codigo": "63508",
                "dataEvento": "2024-10-15T17:10:00.000",
                "codigoSituacao": "6",
                "descricaoSituacao": "Realizada",
                "realizada": "true"
              },
              {
                "codigo": "63505",
                "dataEvento": "2024-10-15T14:43:00.000",
                "codigoSituacao": "3",
                "descricaoSituacao": "Aberta",
                "realizada": "false"
              },
              {
                "codigo": "63161",
                "dataEvento": "2024-10-15T00:00:00.000",
                "codigoSituacao": "1",
                "descricaoSituacao": "Agendada",
                "realizada": "false"
              }
            ],
            "colegiados": {
              "codigo": "1450",
              "nome": "Comissão Mista Permanente sobre Mudanças Climáticas",
              "sigla": "CMMC",
              "siglaCasa": "CN",
              "codigoTipoColegiado": "41",
              "nomeTipoColegiado": "Comissão Permanente",
              "numeroReuniao": "8",
              "isSubcomissao": "false",
              "composicaoPublica": "true",
              "publicoPortal": "true"
            },
            "partes": {
              "codigo": "16657",
              "nome": "Audiência Pública Interativa",
              "codigoTipo": "1",
              "descricaoTipo": "Audiência Pública Interativa",
              "sequencial": "1",
              "sequencialFormatado": "1ª PARTE",
              "isDeliberativa": "false",
              "evento": {
                "codigo": "8969",
                "finalidade": "Audiência Pública preparatória para 29ª Conferência das Nações Unidas sobre as Mudanças Climáticas (COP29), de 2024.",
                "isPublicado": "true",
                "isRealizado": "true",
                "observacoes": "A reunião será interativa, transmitida ao vivo e aberta à participação dos interessados por meio do portal e-cidadania, na internet, em senado.leg.br/ecidadania ou pelo telefone da ouvidoria 0800 061 22 11.",
                "resultadoTexto": "Audiência Pública realizada.",
                "convidados": [
                  {
                    "codigo": "37353",
                    "ordem": "1",
                    "nome": "Ana Toni",
                    "sexo": "F",
                    "cargo": "Secretária de Mudança Climática do Ministério do Meio Ambiente",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37354",
                    "ordem": "2",
                    "nome": "Embaixadora Liliam Beatris",
                    "sexo": "F",
                    "cargo": "Diretora do Departamento do Clima do Ministério das Relações Exteriores",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37360",
                    "ordem": "3",
                    "nome": "Ceiça Pitaguary",
                    "sexo": "F",
                    "cargo": "Secretária Nacional de Gestão Ambiental e Territorial Indígena do Ministério dos Povos Indígenas",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37359",
                    "ordem": "4",
                    "nome": "Camila Moreno",
                    "sexo": "F",
                    "cargo": "Representante do Grupo Carta de Belém",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37361",
                    "ordem": "5",
                    "nome": "Sarah Darcie",
                    "sexo": "F",
                    "cargo": "Representante do Instituto Clima de Eleição",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37366",
                    "ordem": "6",
                    "nome": "Mariana Guimarães",
                    "sexo": "F",
                    "cargo": "Representante do Comitê COP30",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37357",
                    "ordem": "7",
                    "nome": "Stela Herschmann",
                    "sexo": "F",
                    "cargo": "Especialista em Política Climática do Observatório do Clima",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "4"
                  },
                  {
                    "codigo": "37355",
                    "ordem": "8",
                    "nome": "Kleber Karipuna",
                    "sexo": "M",
                    "cargo": "Diretor da Articulação dos Povos Indígenas do Brasil",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37362",
                    "ordem": "9",
                    "nome": "Jarê Aikyry",
                    "sexo": "M",
                    "cargo": "Representante do Engajamundo",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37363",
                    "ordem": "10",
                    "nome": "Marcele Oliveira",
                    "sexo": "F",
                    "cargo": "Representante da Coalizão Clima de Mudança",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37484",
                    "ordem": "11",
                    "nome": "Marcello Cabral",
                    "sexo": "M",
                    "cargo": "Diretor da Associação Brasileira de Energia Eólica",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "2"
                  },
                  {
                    "codigo": "37364",
                    "ordem": "12",
                    "nome": "Letícia Leobet",
                    "sexo": "F",
                    "cargo": "Representante do Geledés - Instituto da Mulher Negra",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "4"
                  },
                  {
                    "codigo": "37356",
                    "ordem": "13",
                    "nome": "Mário dos Santos",
                    "sexo": "M",
                    "cargo": "Coordenador Executivo da Coordenação Nacional de Articulação de Quilombos",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "4"
                  },
                  {
                    "codigo": "37358",
                    "ordem": "14",
                    "nome": "Thuane Nascimento",
                    "sexo": "F",
                    "cargo": "Representante da Coalização Negra por Direitos",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "4"
                  },
                  {
                    "codigo": "37365",
                    "ordem": "15",
                    "nome": "Lucely Pio",
                    "sexo": "F",
                    "cargo": "Representante da Rede dos Povos e Comunidades Tradicionais do Brasil",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false",
                    "codigoSituacao": "4"
                  }
                ],
                "participantes": [
                  {
                    "codigo": "29454",
                    "ordem": "1",
                    "nome": "Ana Toni",
                    "sexo": "F",
                    "cargo": "Secretária de Mudança Climática do Ministério do Meio Ambiente",
                    "codigoConvidado": "37353",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29455",
                    "ordem": "2",
                    "nome": "Liliam Beatris Chagas de Moura",
                    "sexo": "F",
                    "cargo": "Diretora do Departamento do Clima do Ministério das Relações Exteriores",
                    "apresentacoes": {
                      "idEcmSenado": "abb3a5ba-3460-40a8-b3db-30d6202856ea",
                      "descricao": "Apresentação",
                      "nome": "Liliam.pdf",
                      "mimeType": "application/pdf",
                      "linkDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/abb3a5ba-3460-40a8-b3db-30d6202856ea"
                    },
                    "codigoConvidado": "37354",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29450",
                    "ordem": "3",
                    "nome": "Ceiça Pitaguary",
                    "sexo": "F",
                    "cargo": "Secretária Nacional de Gestão Ambiental e Territorial Indígena do Ministério dos Povos Indígenas",
                    "codigoConvidado": "37360",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29453",
                    "ordem": "4",
                    "nome": "Camila Moreno",
                    "sexo": "F",
                    "cargo": "Representante do Grupo Carta de Belém",
                    "apresentacoes": {
                      "idEcmSenado": "ddb77d5b-cc83-4251-a96b-f5777b003b79",
                      "descricao": "Apresentação",
                      "nome": "Apresentação - Camila Moreno.pdf",
                      "mimeType": "application/pdf",
                      "linkDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/ddb77d5b-cc83-4251-a96b-f5777b003b79"
                    },
                    "codigoConvidado": "37359",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29448",
                    "ordem": "5",
                    "nome": "Sarah Darcie",
                    "sexo": "F",
                    "cargo": "Representante do Instituto Clima de Eleição",
                    "codigoConvidado": "37361",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29449",
                    "ordem": "6",
                    "nome": "Mariana Guimarães",
                    "sexo": "F",
                    "cargo": "Representante do Comitê COP30",
                    "codigoConvidado": "37366",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29458",
                    "ordem": "7",
                    "nome": "Stela Herschmann",
                    "sexo": "F",
                    "cargo": "Especialista em Política Climática do Observatório do Clima",
                    "codigoConvidado": "37357",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29456",
                    "ordem": "8",
                    "nome": "Jarê Aikyry",
                    "sexo": "M",
                    "cargo": "Representante do Engajamundo",
                    "codigoConvidado": "37362",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29459",
                    "ordem": "9",
                    "nome": "Marcele Oliveira",
                    "sexo": "F",
                    "cargo": "Representante da Coalizão Clima de Mudança",
                    "codigoConvidado": "37363",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29457",
                    "ordem": "10",
                    "nome": "Marcello Cabral",
                    "sexo": "M",
                    "cargo": "Diretor da Associação Brasileira de Energia Eólica",
                    "codigoConvidado": "37484",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29447",
                    "ordem": "11",
                    "nome": "Letícia Leobet",
                    "sexo": "F",
                    "cargo": "Representante do Geledés - Instituto da Mulher Negra",
                    "codigoConvidado": "37364",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  },
                  {
                    "codigo": "29451",
                    "ordem": "12",
                    "nome": "Thuane Nascimento",
                    "sexo": "F",
                    "cargo": "Representante da Coalização Negra por Direitos",
                    "codigoConvidado": "37358",
                    "isDepoentePresente": "false",
                    "isPorVideoConferencia": "false"
                  }
                ],
                "domasRelacionados": {
                  "finalidade": "C",
                  "descricaoFinalidade": "Solicitação de realização de Audiência Pública Interativa",
                  "ordem": "1",
                  "doma": {
                    "idDoma": "9607729",
                    "idProcesso": "8662632",
                    "autoria": "Deputado Federal Nilto Tatto (PT/SP)",
                    "idTipoDoma": "87",
                    "numeroSedol": "CD248918324600",
                    "descricaoTipoDoma": "Requerimento",
                    "siglaTipoDoma": "REQUERIMENTO",
                    "ementa": "Requer a realização de Audiência Pública preparatória para a 29ª Conferência das Nações Unidas sobre Mudanças Climáticas (COP29).",
                    "dataApresentacao": "2024-05-14T18:20:53.000",
                    "sigla": "REQ",
                    "numero": "00003",
                    "ano": "2024",
                    "identificacao": "REQ 3/2024 - CMMC",
                    "identificacaoPorExtenso": "Requerimento da Comissão Mista Permanente sobre Mudanças Climáticas n° 3, de 2024",
                    "idConteudoInformacional": "7568519",
                    "codigoMateria": "163596",
                    "siglaPorExtenso": "Requerimento",
                    "complementar": "false",
                    "consolidacao": "false",
                    "proposicao": "true",
                    "identificado": "true",
                    "textos": [
                      {
                        "idDoma": "9607729",
                        "idProcesso": "8662632",
                        "identificacao": "Requerimento",
                        "descricaoTipoDoma": "Requerimento",
                        "siglaTipoDoma": "REQUERIMENTO",
                        "dataAtualizacao": "2024-05-14",
                        "codigoColegiado": "1450",
                        "conteudoInformacional": "REQ 3/2024 - CMMC",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/4a71321f-85ee-4760-be7b-b4340cc49354",
                        "descricao": "Requer a realização de Audiência Pública preparatória para a 29ª Conferência das Nações Unidas sobre Mudanças Climáticas (COP29)."
                      },
                      {
                        "idDoma": "9609680",
                        "identificacao": "Listagem ou relatório descritivo",
                        "descricaoTipoDoma": "Listagem ou relatório descritivo",
                        "siglaTipoDoma": "LISTAGEM_RELATORIO",
                        "dataAtualizacao": "2024-05-15",
                        "codigoColegiado": "1450",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/e2d4f410-0b1a-4af8-af4e-b1c1bda5cede",
                        "descricao": "Lista de presença da 2ª Reunião da CMMC."
                      },
                      {
                        "idDoma": "9664618",
                        "identificacao": "Ata",
                        "descricaoTipoDoma": "Ata",
                        "siglaTipoDoma": "ATA",
                        "dataAtualizacao": "2024-06-27",
                        "codigoColegiado": "1450",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/45909355-3daf-48cb-b927-d3a304b1b518",
                        "descricao": "Ata-Conteúdo Legislativo referente ao registro de sessão plenária ou reunião de colegiado da reunião da 2ª Reunião CMMC"
                      },
                      {
                        "idDoma": "9827157",
                        "identificacao": "Listagem ou relatório descritivo",
                        "descricaoTipoDoma": "Listagem ou relatório descritivo",
                        "siglaTipoDoma": "LISTAGEM_RELATORIO",
                        "dataAtualizacao": "2024-10-15",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/4d58c444-6b1e-40c1-acff-820451f3fcc4",
                        "descricao": "Lista de presença da 8ª Reunião da CMMC"
                      },
                      {
                        "idDoma": "9827663",
                        "identificacao": "Ofício",
                        "descricaoTipoDoma": "Ofício",
                        "siglaTipoDoma": "OFICIO",
                        "dataAtualizacao": "2024-12-09",
                        "codigoColegiado": "1450",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/d3a6565b-dc01-4cea-a6c5-1a0d4b3f29e7",
                        "descricao": "oficios aos convidados para a 8ª Reuniao da CMMC"
                      },
                      {
                        "idDoma": "9868970",
                        "identificacao": "Ata",
                        "descricaoTipoDoma": "Ata",
                        "siglaTipoDoma": "ATA",
                        "dataAtualizacao": "2024-12-11",
                        "codigoColegiado": "1450",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/881e26f2-d350-49c1-a688-f093027a111c",
                        "descricao": "Ata-Conteúdo Legislativo referente ao registro de sessão plenária ou reunião de colegiado da reunião da 8ª Reunião CMMC"
                      },
                      {
                        "idDoma": "9869027",
                        "identificacao": "Listagem ou relatório descritivo",
                        "descricaoTipoDoma": "Listagem ou relatório descritivo",
                        "siglaTipoDoma": "LISTAGEM_RELATORIO",
                        "dataAtualizacao": "2024-12-11",
                        "urlDownload": "https://legis.senado.leg.br/sdleg-getter/documento/download/7f8223b5-9661-4e58-9680-ccd821993c03",
                        "descricao": "Relatório de eventos e documentos do processo REQ 3/2024 - CMMC"
                      }
                    ],
                    "autorias": {
                      "ordem": "1",
                      "siglaTipo": "DEPUTADO",
                      "descricaoTipo": "Deputado",
                      "isAutoriaComOutros": "false",
                      "nome": "Nilto Tatto",
                      "tratamento": "Deputado",
                      "parlamentar": {
                        "codigo": "5820",
                        "nome": "Nilto Ignacio Tatto",
                        "nomeParlamentar": "Nilto Tatto",
                        "sexo": "M",
                        "cargo": "Deputado",
                        "nomeComCargo": "Deputado Nilto Tatto",
                        "nomeComCargoResumido": "Dep. Nilto Tatto",
                        "casa": "CD",
                        "ufPartido": "SP",
                        "siglaPartido": "PT",
                        "partido": "Partido dos Trabalhadores",
                        "codigoDeputado": "178986",
                        "urlFoto": "https://www.camara.leg.br/internet/deputado/bandep/178986.jpgmaior.jpg",
                        "urlPagina": "https://www.camara.leg.br/deputados/178986",
                        "isSenador": "false",
                        "isDeputado": "true",
                        "data": "2024-05-14T00:00:00.000",
                        "liderancas": [
                          {
                            "titulo": "Vice-líder da Câmara dos Deputados",
                            "bloco": "Federação Brasil da Esperança - Fe Brasil"
                          },
                          {
                            "titulo": "Vice-líder da Câmara dos Deputados",
                            "bloco": "Federação Brasil da Esperança - Fe Brasil"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            },
            "videos": {
              "codigo": "6257",
              "ordem": "1",
              "url": "https://www.youtube.com/watch?v=hrEb8N6WmSk",
              "titulo": "Ao vivo: Comissão sobre Mudanças Climáticas debate preparativos para COP29 – 15/10/24",
              "dataHoraReuniao": "2024-10-15T14:30:00.000"
            },
            "localReuniao": {
              "codigo": "1",
              "descricao": "Anexo II, Ala Senador Nilo Coelho, Plenário nº 2",
              "ordem": "21",
              "suportaSve": "true"
            }
          }
        ]
      }
    }
  },
  "senadoNotas": {
    "notasTaquigraficas": {
      "dadosSessao": {
        "casa": "SENADO FEDERAL",
        "codigo": "418867",
        "codigoEncontroAnterior": "0",
        "codigoEncontroContinuacao": "0",
        "codigoSituacao": "40",
        "dataExtenso": "15 de outubro de 2024",
        "descricao": "Sessão Deliberativa Ordinária",
        "diaSemana": "terça-feira",
        "horaExtenso": "14 horas",
        "legislatura": "57ª LEGISLATURA",
        "numeroPlenario": "152",
        "sessaoLegislativa": "2ª SESSÃO LEGISLATIVA ORDINÁRIA",
        "siglaCasa": "SF",
        "siglaTipo": "DOR"
      },
      "data": "2024-10-15T14:00:00-03:00",
      "encontroHistorico": "false",
      "numero": "143",
      "quartos": [
        {
          "codigo": "3491163",
          "dataInicio": "2024-10-15T14:24:00-03:00",
          "dataFim": "2024-10-15T14:28:00-03:00",
          "sequencia": "7",
          "etapa": "3",
          "texto": "O SR. PRESIDENTE (Mecias de Jesus. Bloco Parlamentar Aliança/REPUBLICANOS - RR. Fala da Presidência.) – Há número regimental. Declaro aberta a sessão.\nSob a proteção de Deus, iniciamos nossos trabalhos.\nAs Senadoras e os Senadores poderão se inscrever para o uso da palavra por meio do aplicativo Senado Digital, por lista de inscrição que se encontra sobre a mesa ou por intermédio dos totens disponibilizados na Casa.\nOs Senadores presentes remotamente e inscritos para o uso da palavra poderão fazê-lo através do sistema de videoconferência. \nA presente sessão deliberativa ordinária semipresencial é destinada à apreciação das seguintes matérias, já disponibilizadas em avulsos eletrônicos e na Ordem do Dia eletrônica de hoje:\n- Projeto de Lei 6.120, de 2019, do Deputado Flávio Nogueira;\n- Projeto de Lei 1.533, de 2023, do Deputado Misael Varella; e\n- Projeto de Lei 397, de 2019, da Deputada Luciana Santos.\nPassamos a palavra aos oradores inscritos, que terão o prazo de dez minutos para o uso da palavra. \nCom a palavra o eminente Senador Jorge Kajuru, que se encontra remotamente. \n(Pausa.)\nNão se encontra?\n(Pausa.)\nSenador Eduardo Girão, remotamente. \nV. Exa. tem a palavra por dez minutos.\nO SR. EDUARDO GIRÃO (Bloco Parlamentar Vanguarda/NOVO - CE. Para discursar. Por videoconferência.) – Obrigado, Sr. Presidente. \nPaz e bem!\nEstá me ouvindo direitinho, Presidente?\nO SR. PRESIDENTE (Mecias de Jesus. Bloco Parlamentar Aliança/REPUBLICANOS - RR) – Estamos o ouvindo muito bem, Senador Girão.\nO SR. EDUARDO GIRÃO (Bloco Parlamentar Vanguarda/NOVO - CE. Por videoconferência.) – Perfeito, perfeito!\nPaz e bem! Muito boa tarde para o Sr. Presidente desta sessão, Senador Mecias de Jesus. Quero me congratular aqui com todos os demais colegas, Senadoras e Senadores, funcionários desta Casa, assessores, e brasileiras, brasileiros que estão nos acompanhando pelo trabalho justo, digno da equipe da TV Senado, da Rádio Senado e da Agência Senado.\nOlha, Sr. Presidente, eu trago um assunto muito grave, gravíssimo, aqui a esta sessão plenária. Baseado numa investigação jornalística, numa denúncia publicada pela Revista Oeste, estou encaminhando à Presidência desta Casa revisora da República um requerimento com uma série de questionamentos. O último pedido de impeachment do Ministro Alexandre de Moraes – uma peça robusta com mais de 50 laudas, assinada por 157 Deputados Federais e apoiada por 2 milhões de cidadãos brasileiros, com dois juristas assinando, o ex-Desembargador Sebastião Coelho e também Rodrigo Marinho – teve a sua admissão como os outros pedidos de impeachment rejeitados na época, não esse último, pelo Presidente do Senado.\nRodrigo Pacheco comunicou publicamente que a sua decisão de outros pedidos de impeachment, não esse ainda, estava sustentada pelo parecer da Advocacia geral do Senado, assinado na época por Thomaz Gomma de Azevedo, que pediu seu arquivamento pela falta de uma justa causa. \n\r\n",
          "linkAudio": "https://legis.senado.leg.br/escriba-servicosweb/sessao/audio?d=15&np=152&sc=SF&dt=20241015&hiq=142400",
          "itens": [
            {
              "codigo": "14268766",
              "sequencia": "1",
              "tipo": "Palavra",
              "codigoOrador": "1137580",
              "nomeOrador": "Mecias de Jesus",
              "papelPalavra": "Presidente",
              "codigoRegistroFala": "53636",
              "dataInicioFala": "2024-10-15T14:25:44-03:00",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "true",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR",
              "orador": {
                "codigo": "1137580",
                "codigoOriginal": "6027",
                "codigoTipo": "45",
                "nome": "Mecias de Jesus",
                "nomeBloco": "Bloco Parlamentar Aliança",
                "nomeTipo": "Senador",
                "sexo": "M",
                "siglaPartido": "REPUBLICANOS",
                "siglaUF": "RR",
                "tipoComposicao": "B"
              }
            },
            {
              "codigo": "14268768",
              "sequencia": "2",
              "tipo": "Intercorrência",
              "descricao": "(Pausa.)",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR"
            },
            {
              "codigo": "14268769",
              "sequencia": "3",
              "tipo": "Palavra",
              "codigoOrador": "1137580",
              "nomeOrador": "Mecias de Jesus",
              "papelPalavra": "Presidente",
              "codigoRegistroFala": "0",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "true",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR",
              "orador": {
                "codigo": "1137580",
                "codigoOriginal": "6027",
                "codigoTipo": "45",
                "nome": "Mecias de Jesus",
                "nomeBloco": "Bloco Parlamentar Aliança",
                "nomeTipo": "Senador",
                "sexo": "M",
                "siglaPartido": "REPUBLICANOS",
                "siglaUF": "RR",
                "tipoComposicao": "B"
              }
            },
            {
              "codigo": "14268772",
              "sequencia": "4",
              "tipo": "Intercorrência",
              "descricao": "(Pausa.)",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR"
            },
            {
              "codigo": "14268773",
              "sequencia": "5",
              "tipo": "Palavra",
              "codigoOrador": "1137580",
              "nomeOrador": "Mecias de Jesus",
              "papelPalavra": "Presidente",
              "codigoRegistroFala": "0",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR",
              "orador": {
                "codigo": "1137580",
                "codigoOriginal": "6027",
                "codigoTipo": "45",
                "nome": "Mecias de Jesus",
                "nomeBloco": "Bloco Parlamentar Aliança",
                "nomeTipo": "Senador",
                "sexo": "M",
                "siglaPartido": "REPUBLICANOS",
                "siglaUF": "RR",
                "tipoComposicao": "B"
              }
            },
            {
              "codigo": "14268767",
              "sequencia": "6",
              "tipo": "Palavra",
              "codigoOrador": "1136932",
              "nomeOrador": "Eduardo Girão",
              "papelPalavra": "Orador",
              "codigoTipoUsoPalavra": "2",
              "tipoUsoPalavra": "Para discursar",
              "codigoRegistroFala": "53637",
              "dataInicioFala": "2024-10-15T14:26:19-03:00",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR",
              "orador": {
                "codigo": "1136932",
                "codigoOriginal": "5976",
                "codigoTipo": "45",
                "nome": "Eduardo Girão",
                "nomeBloco": "Bloco Parlamentar Vanguarda",
                "nomeTipo": "Senador",
                "sexo": "M",
                "siglaPartido": "NOVO",
                "siglaUF": "CE",
                "tipoComposicao": "B"
              }
            },
            {
              "codigo": "14268770",
              "sequencia": "7",
              "tipo": "Palavra",
              "codigoOrador": "1137580",
              "nomeOrador": "Mecias de Jesus",
              "papelPalavra": "Presidente",
              "codigoRegistroFala": "0",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR",
              "orador": {
                "codigo": "1137580",
                "codigoOriginal": "6027",
                "codigoTipo": "45",
                "nome": "Mecias de Jesus",
                "nomeBloco": "Bloco Parlamentar Aliança",
                "nomeTipo": "Senador",
                "sexo": "M",
                "siglaPartido": "REPUBLICANOS",
                "siglaUF": "RR",
                "tipoComposicao": "B"
              }
            },
            {
              "codigo": "14268771",
              "sequencia": "8",
              "tipo": "Palavra",
              "codigoOrador": "1136932",
              "nomeOrador": "Eduardo Girão",
              "papelPalavra": "Orador",
              "codigoRegistroFala": "0",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "true",
              "codigoSessaoOrdia": "418867",
              "statusDiscurso": "MOSTRAR",
              "orador": {
                "codigo": "1136932",
                "codigoOriginal": "5976",
                "codigoTipo": "45",
                "nome": "Eduardo Girão",
                "nomeBloco": "Bloco Parlamentar Vanguarda",
                "nomeTipo": "Senador",
                "sexo": "M",
                "siglaPartido": "NOVO",
                "siglaUF": "CE",
                "tipoComposicao": "B"
              }
            }
          ],
          "codStatusGrupoItem": "3"
        },
        {
          "codigo": "3491164",
          "dataInicio": "2024-10-15T14:28:00-03:00",
          "dataFim": "2024-10-15T14:32:00-03:00",
          "sequencia": "8",
          "etapa": "3",
          "texto": "Atenção! Ocorre que esse servidor público, que é efetivo do Senado, é também sócio fundador do escritório de advocacia Lacerda, Azevedo, Villela & Fernandez Advogados, com a denominação de Lavif, prestando serviços jurídicos a empresas que possuem processos nos tribunais superiores, como STJ e, principalmente, o STF. Isso por si só já levanta várias dúvidas sobre a real independência e isenção da manifestação do ex-Advogado-Geral do Senado da República, afetando diretamente a transparência e a equidade esperada de qualquer instituição pública. O escritório Lavif foi fundado em 2016 e acumula mais de 120 processos no STF. Parte dessas ações tem como relator – acredite se quiser! – o próprio Ministro Alexandre de Moraes. Segundo a matéria da Revista Oeste, outros três advogados do Senado são também sócios do escritório, o que aumenta ainda mais a gravidade da denúncia. \nO art. 37 da Constituição Federal diz: \"A administração pública direta e indireta de qualquer dos Poderes da União, dos Estados, do Distrito Federal e dos Municípios obedecerá aos princípios de legalidade, impessoalidade, moralidade, publicidade e eficiência [...]\". Este caso se choca com o princípio da impessoalidade, que obriga qualquer agente público a atuar com objetividade, sem qualquer tipo de parcialidade, evitando preferência ou aversão pessoal ou profissional em suas decisões. Fere também a Lei 8.112, de 1990, em seu art. 117, que proíbe expressamente ao servidor público participar da gerência ou da administração de sociedades privadas. Segue, Sr. Presidente, na mesma linha, o Estatuto da OAB, em seus arts. 27 e 28, que impõem aos advogados isenção em seu ofício, evitando conflitos de interesse que possam afetar sua imparcialidade e integridade ética. \nNosso pedido de informações já protocolado hoje para o Presidente do Senado é para que sejam devidamente esclarecidas todas estas gravíssimas denúncias. Com isso, o parecer da Advocacia do Senado que deu sustentação à decisão do Presidente Rodrigo Pacheco deve ser questionado tanto do ponto de vista político quanto do ponto de vista legal. Foram muitos pedidos de impeachment engavetados com base no parecer da Advocacia do Senado. \nHá um clamor, Sr. Presidente – e todos os dias eu vou falar sobre isso, diariamente –, há um clamor da sociedade brasileira cada vez maior para que o Senado da República cumpra seu dever constitucional, interrompendo os flagrantes abusos de autoridade praticados por muitos Ministros do Supremo Tribunal Federal, admitindo finalmente a abertura de um pedido de impeachment.\nO campeão de pedidos de impeachment até hoje é o Ministro Alexandre de Moraes, seguido por Barroso, seguido por Gilmar Mendes. Já passou da hora! O clamor só aumenta em nossa nação. O Senado não pode ficar letárgico a isso.\n\r\nA sociedade clama, pede uma posição da Casa revisora da República. Só o Senado tem o poder, pela Carta Magna brasileira, para investigar, afastar Ministros do Supremo. Estamos nos 200 anos do Bicentenário desta Casa, e quis o destino que nós, 81 Senadores da República, estivéssemos neste momento da história para fazer o que tem que ser feito, o que nunca foi feito nesse período. Só assim, Sr. Presidente, com análise, sem pré-julgamento, apenas abrindo o processo, nós poderemos ter de volta o restabelecimento do Estado democrático de direito no Brasil. \"Água mole em pedra dura tanto bate até que fura\", nós vamos buscar essa vitória do Senado Federal em prol da democracia de verdade, em prol da volta do Estado democrático de direito, porque hoje nós temos uma ditadura da toga instalada no Brasil, com a conivência, com a omissão do Senado Federal.\n\r\n",
          "linkAudio": "https://legis.senado.leg.br/escriba-servicosweb/sessao/audio?d=15&np=152&sc=SF&dt=20241015&hiq=142800",
          "itens": {
            "codigo": "14269012",
            "sequencia": "1",
            "tipo": "Palavra",
            "codigoOrador": "1136932",
            "nomeOrador": "Eduardo Girão",
            "papelPalavra": "Orador",
            "codigoRegistroFala": "0",
            "inicioEncontro": "false",
            "removerParagrafoInicial": "true",
            "isParagrafoAdicionadoFim": "true",
            "codigoSessaoOrdia": "418867",
            "statusDiscurso": "MOSTRAR",
            "orador": {
              "codigo": "1136932",
              "codigoOriginal": "5976",
              "codigoTipo": "45",
              "nome": "Eduardo Girão",
              "nomeBloco": "Bloco Parlamentar Vanguarda",
              "nomeTipo": "Senador",
              "sexo": "M",
              "siglaPartido": "NOVO",
              "siglaUF": "CE",
              "tipoComposicao": "B"
            }
          },
          "codStatusGrupoItem": "3"
        }
      ]
    }
  },
  "senadoReuniao": {
    "notasTaquigraficas": {
      "dadosReuniao": {
        "nomesComissoes": "Comissão Mista Permanente sobre Mudanças Climáticas",
        "numeroCom": "611",
        "siglasComissoes": "CMMC"
      },
      "data": "2024-10-15T14:30:00-03:00",
      "encontroHistorico": "false",
      "numero": "8",
      "quartos": [
        {
          "codigo": "3494180",
          "dataInicio": "2024-10-15T14:42:04-03:00",
          "dataFim": "2024-10-15T14:46:04-03:00",
          "sequencia": "4",
          "etapa": "3",
          "texto": "O SR. PRESIDENTE (Nilto Tatto. PT - SP. Fala da Presidência.) – Havendo número regimental, declaro aberta a 8ª Reunião da Comissão Mista Permanente sobre Mudanças Climáticas da 2ª Sessão Legislativa Ordinária da 57ª Legislatura.\nA presente reunião destina-se à realização de audiência pública preparatória para a 29ª Conferência das Nações Unidas sobre Mudanças Climáticas (COP 29), em atenção ao Requerimento nº 3, de 2024, da Comissão Mista de Mudanças Climáticas, de minha autoria.\nDevido ao número de convidados para esta audiência pública, faremos três mesas de debates.\nComunico que esta reunião será interativa, transmitida ao vivo e aberta à participação dos interessados por meio do Portal e-Cidadania na internet, no endereço senado.leg.br/ecidadania, ou pelo telefone 0800 0612211.\nO relatório completo, com todas as manifestações, estará disponível no portal, assim como as apresentações que forem utilizadas pelos expositores.\nNa exposição inicial, cada convidado poderá fazer uso da palavra por até dez minutos. Ao fim das exposições, a palavra será concedida aos Parlamentares inscritos para fazerem suas perguntas ou comentários.\nEu já antecipo aqui que tem Parlamentares que vão entrar de forma online. Aqui isso é comum, nas audiências públicas, em função da própria agenda dos Parlamentares, que têm outras atividades. Então às vezes a gente não espera até o final para ceder a palavra e, assim, enriquecer o debate, também com a participação de Parlamentares.\nPara compor a primeira mesa, eu convido as seguintes expositoras, que representam órgãos do Poder Executivo.\nDeixem-me só, antes de chamar...\n",
          "linkAudio": "https://legis.senado.leg.br/escriba-servicosweb/reuniao/audio?c=CMMC&nc=0611&q=004&dt=20241015&hiq=144204",
          "itens": {
            "codigo": "14274588",
            "sequencia": "1",
            "tipo": "Palavra",
            "codigoOrador": "1141219",
            "nomeOrador": "Nilto Tatto",
            "papelPalavra": "Presidente",
            "inicioEncontro": "false",
            "removerParagrafoInicial": "false",
            "isParagrafoAdicionadoFim": "false",
            "codigoReuniaoComiss": "12919",
            "orador": null
          },
          "codStatusGrupoItem": "3"
        },
        {
          "codigo": "3494181",
          "dataInicio": "2024-10-15T14:46:04-03:00",
          "dataFim": "2024-10-15T14:50:04-03:00",
          "sequencia": "5",
          "etapa": "3",
          "texto": "Eu concordo. A própria mesa fez uma proposta, e eu vim até nesse sentido de trabalhar, porque, quando da apresentação do requerimento para fazer esta audiência pública, a gente fez, no intuito, justamente, de dar uma balizada no conjunto de informações, em especial para os Parlamentares que pretendem participar do processo da COP e também para a sociedade civil, e aí eu estou falando dos setores da sociedade, sejam ONGs, movimentos, setores empresariais, enfim... Então, a gente pretende, aqui, hoje, na verdade, no intuito, um pouco, de dar uma balizada nas informações.\nA gente tem até a oportunidade, e eu já de antemão peço, se for possível – a gente organizou inclusive a primeira mesa, para trazer pessoas do Governo, quem está à frente da responsabilidade de organizar – , se puder ficar até o final, porque é um jeito de a gente ir construindo... Evidentemente, os expositores vão estar colocando as suas visões, perspectivas e dúvidas, mas, às vezes, até para poder contribuir naquilo que é possível em termos de tirar dúvida, para a gente balizar bem todos aqueles que estão empenhados em participar e acompanhar de perto o processo da COP. Então, é um pouco isso, é dessa forma que foi pensada a própria montagem da mesa, está bom?\nPara o início, nesse sentido, para a primeira mesa, gostaria de convidar a Ana Toni, Secretária de Mudança Climática do Ministério do Meio Ambiente.\nObrigado, Ana Toni, por aceitar o convite.\n(Palmas.)\nLiliam Beatris, Embaixadora do Ministério das Relações Exteriores e Diretora do Departamento de Clima.\n(Palmas.)\nObrigado, Liliam.\nCeiça Pitaguary, Secretária Nacional de Gestão Ambiental e Territorial Indígena do Ministério dos Povos Indígenas.\n(Palmas.)\nObrigado, Ceiça.\nEntão, sem muitas delongas, já vamos começar. Podemos?\nCom a palavra, a Secretária Ana Toni, representante do Ministério do Meio Ambiente. São dez minutos, Ana Toni, mas, se precisar, no caso das pessoas que estão falando pelo Governo, como é importante o conjunto de informações, é sempre necessário ultrapassar. Os outros, depois, eu vou pedir para ficar dentro dos dez minutos, senão a gente vai sair só amanhã, pela quantidade de nomes que tem aqui, está bom?\nAna Toni.\nA SRA. ANA TONI (Para expor.) – Bom, primeiro gostaria de agradecer o Deputado Nilto Tatto. É um prazer estar aqui. É fundamental este debate para a preparação da COP 29. A Embaixadora Liliam e eu acabamos de voltar da pré-COP; então, tem muitas novidades – não é Liliam? –, que a gente acabou captando lá. Veio esta reunião em um momento muito importante, porque acabamos de voltar e estamos aí a menos de quatro semanas da COP 29.\nEu vou falar um pouquinho sobre os temas principais que foram discutidos na pré-COP e, obviamente, estão indo para a COP e, depois, gastar um pequeno tempo também para falar do pavilhão do Brasil, que o Ministério do Meio Ambiente, o Itamaraty e a Apex estão ali organizando com um grupo da sociedade civil, setor privado e outros.\n",
          "linkAudio": "https://legis.senado.leg.br/escriba-servicosweb/reuniao/audio?c=CMMC&nc=0611&q=005&dt=20241015&hiq=144604",
          "itens": [
            {
              "codigo": "14274589",
              "sequencia": "1",
              "tipo": "Palavra",
              "codigoOrador": "1141219",
              "nomeOrador": "Nilto Tatto",
              "papelPalavra": "Presidente",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "true",
              "codigoReuniaoComiss": "12919",
              "orador": null
            },
            {
              "codigo": "14274590",
              "sequencia": "2",
              "tipo": "Intercorrência",
              "descricao": "(Palmas.)",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoReuniaoComiss": "12919"
            },
            {
              "codigo": "14274591",
              "sequencia": "3",
              "tipo": "Palavra",
              "codigoOrador": "1141219",
              "nomeOrador": "Nilto Tatto",
              "papelPalavra": "Presidente",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "true",
              "codigoReuniaoComiss": "12919",
              "orador": null
            },
            {
              "codigo": "14274592",
              "sequencia": "4",
              "tipo": "Intercorrência",
              "descricao": "(Palmas.)",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoReuniaoComiss": "12919"
            },
            {
              "codigo": "14274593",
              "sequencia": "5",
              "tipo": "Palavra",
              "codigoOrador": "1141219",
              "nomeOrador": "Nilto Tatto",
              "papelPalavra": "Presidente",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "true",
              "codigoReuniaoComiss": "12919",
              "orador": null
            },
            {
              "codigo": "14274594",
              "sequencia": "6",
              "tipo": "Intercorrência",
              "descricao": "(Palmas.)",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoReuniaoComiss": "12919"
            },
            {
              "codigo": "14274595",
              "sequencia": "7",
              "tipo": "Palavra",
              "codigoOrador": "1141219",
              "nomeOrador": "Nilto Tatto",
              "papelPalavra": "Presidente",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoReuniaoComiss": "12919",
              "orador": null
            },
            {
              "codigo": "14274596",
              "sequencia": "8",
              "tipo": "Palavra",
              "codigoOrador": "1145780",
              "nomeOrador": "Ana Toni",
              "papelPalavra": "Orador",
              "inicioEncontro": "false",
              "removerParagrafoInicial": "false",
              "isParagrafoAdicionadoFim": "false",
              "codigoReuniaoComiss": "12919",
              "orador": null
            }
          ],
          "codStatusGrupoItem": "3"
        }
      ]
    }
  },
  "camaraHtml": "<td class=\"justificado\"><div><div class=\"principalStyle\"><a name=\"3942744\"></a><span><b><a href='http://www.camara.leg.br/Internet/Deputado/dep_Detalhe.asp?id=220607' target='_blank'>O SR. PRESIDENTE </a></b>(Max Lemos. Bloco/PDT - RJ) - Boa tarde a todos e todas. É um prazer recebê-los aqui na audiência pública. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Declaro aberta a presente audiência pública da Comissão de Defesa dos Direitos das Pessoas com Deficiência, atendendo ao Requerimento nº 44, de 2024, de minha autoria, para debater a autorização, pela ANVISA, do medicamento Elevidys para o tratamento da doença distrofia muscular de Duchenne. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Vou fazer uma autodescrição: tenho 1,75 metro, sou moreno e quase careca e uso terno azul, camisa branca quadriculada e gravata azul e rosa. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Só para fazer uns esclarecimentos, o plenário está equipado com tecnologia que confere acessibilidade aos usuários de aparelhos auditivos, tais como aro magnético, <i>bluetooth</i> e sistema FM. Além disso, contamos com serviço de interpretação em LIBRAS e legenda em tempo real, que pode ser acessado através do QR Code nas telas da entrada do plenário. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Esta audiência poderá ser acompanhada pela página da Comissão da Internet e pelo canal da Câmara de Deputados no Youtube, com janela de tradução em LIBRAS. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Informo ainda que este debate é interativo e que o público poderá enviar perguntas e votar nas perguntas já feitas. As perguntas mais votadas terão a chance de serem encaminhadas aos Parlamentares e aos convidados durante o evento e poderão ser respondidas. Esse serviço pode ser acessado pela página da Comissão no <i>site</i> da Câmara dos Deputados:<i> www.camara.leg.br/cpd</i>. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Esclareço que, salvo manifestação explícita em contrário, a participação dos palestrantes e demais pessoas do público deixa subentendida a autorização para publicação em qualquer meio e formato, bem como a transmissão ao vivo ou gravada, por tempo indeterminado, dos pronunciamentos e imagens referentes à participação nesta audiência pública, com base no art. 5º da Constituição Federal de 88 e na Lei nº 9.610, de 1998. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Como regra geral, peço que todos mantenham os microfones desligados e que os abram apenas quando forem usar a palavra. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Informo que a reunião está sendo gravada. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Gostaria, neste momento, de convidar para estar aqui conosco, à frente, a Dra. Renata Miranda, representante da Agência Nacional de Vigilância Sanitária — ANVISA. \n</span></div><div class=\"principalStyle\"><a name=\"3942744\"></a><span>Há participações virtuais dos seguintes convidados: Dr. João Gabriel Daher, médico especialista em doenças raras e Coordenador de Doenças Raras na Baixada Fluminense; Dr. Erick Cavalcanti Cossa, médico e genitor do Enrico Cossa, diagnosticado com a síndrome de distrofia muscular de Duchenne; \n</span><span class=\"semParagrafoStyle\">Gabriela Cota Soares, enfermeira e mãe do Théo José, diagnosticado também com distrofia muscular de Duchenne; e\tLuis Fernando Glossklauss, médico neuropediatra. \n</span></div></div>\n\t\t\t\t\t\t\t<div class=\"localPlayer\"></div>\n\t\t\t\t\t\t</td>"
};
