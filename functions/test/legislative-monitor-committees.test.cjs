const test = require('node:test');
const assert = require('node:assert/strict');

const {
  collectCamaraCommitteeSource,
  collectSenadoCommitteeSource,
} = require(process.env.COMMITTEES_MONITOR_MODULE || '../lib/legislative-monitor-committees');

const documentUrl = 'https://legis.senado.leg.br/sdleg-getter/documento/download/0fb0159e-7f77-425d-9bd8-02825bf02cca';
const irrelevantDocumentUrl = 'https://legis.senado.leg.br/sdleg-getter/documento/download/11111111-1111-4111-8111-111111111111';
const committeeReportUrl = 'https://legis.senado.leg.br/sdleg-getter/documento/download/22222222-2222-4222-8222-222222222222';
const input = {
  now: '2026-11-25T15:00:00-03:00',
  state: {
    baselineAt: '2026-11-24T10:00:00-03:00',
    lastSuccessAt: '2026-11-24T10:00:00-03:00',
  },
};

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

function camaraEvent(id, type, description, timestamp) {
  return {
    id,
    uri: `https://dadosabertos.camara.leg.br/api/v2/eventos/${id}`,
    dataHoraInicio: timestamp,
    descricaoTipo: type,
    descricao: description,
    orgaos: [{
      id: 539822,
      sigla: 'PL308020',
      nome: 'Comissão Especial da Política Nacional para Pessoas com Autismo',
      codTipoOrgao: 3,
      tipoOrgao: 'Comissão Especial',
    }],
  };
}

function camaraFetch({ failSecondPage = false } = {}) {
  const calls = [];
  const fetcher = async (inputUrl, options = {}) => {
    const url = new URL(inputUrl);
    calls.push({ url, options });
    if (url.hostname !== 'dadosabertos.camara.leg.br') throw new Error(`Unexpected URL ${url.href}`);
    if (url.pathname === '/api/v2/referencias/tiposOrgao') {
      return jsonResponse({ dados: [
        { cod: 3, nome: 'Comissão Especial' },
        { cod: 4, nome: 'Comissão Parlamentar de Inquérito' },
        { cod: 1, nome: 'Plenário' },
      ] });
    }
    if (url.pathname === '/api/v2/eventos') {
      if (url.searchParams.get('pagina') === '2') {
        if (failSecondPage) return jsonResponse({ erro: 'indisponível' }, 503);
        return jsonResponse({ dados: [camaraEvent(83012, 'Audiência Pública', 'Debate sobre PL 3080/2020', '2026-11-25T14:00')] });
      }
      return jsonResponse({
        dados: [camaraEvent(83235, 'Reunião Deliberativa', 'Discussão e votação do parecer do relator', '2026-11-24T15:33')],
        links: [{ rel: 'next', href: 'https://dadosabertos.camara.leg.br/api/v2/eventos?pagina=2' }],
      });
    }
    if (url.pathname === '/api/v2/eventos/83235/pauta') {
      return jsonResponse({ dados: [{
        ordem: 1,
        titulo: 'PL 3080/2020',
        topico: 'Tramitação Ordinária',
        textoParecer: 'Parecer pela aprovação do Projeto de Lei.',
        proposicao_: {
          id: 2658880,
          siglaTipo: 'PL',
          numero: 3080,
          ano: 2020,
          ementa: 'Institui a política nacional para pessoas com autismo.',
        },
      }] });
    }
    throw new Error(`Unexpected URL ${url.href}`);
  };
  return { calls, fetcher };
}

function senateMeeting({
  id,
  version,
  title,
  date,
  committeeCode,
  committeeSigla,
  committeeName,
  realized,
  parts,
}) {
  return {
    codigo: String(id),
    versao: version,
    titulo: title,
    descricao: title,
    dataInicio: date,
    confirmada: 'true',
    realizada: String(realized),
    situacao: realized ? 'Realizada' : 'Agendada',
    colegiadoCriador: { codigo: String(committeeCode), sigla: committeeSigla, nome: committeeName },
    partes: parts,
  };
}

function senateFetch({ unavailable = false, empty = false } = {}) {
  const calls = [];
  const fetcher = async (inputUrl, options = {}) => {
    const url = new URL(inputUrl);
    calls.push({ url, options });
    if (url.hostname === 'legis.senado.leg.br' && url.pathname.startsWith('/dadosabertos/comissao/agenda/')) {
      if (unavailable) return new Response('unavailable', { status: 503 });
      return jsonResponse({ AgendaReuniao: { reunioes: { reuniao: empty ? [] : [
        senateMeeting({
          id: 15095,
          version: '2026-11-25T11:16:12.823',
          title: '9ª Reunião de Subcomissão Semipresencial',
          date: '2026-11-25T11:00:00',
          committeeCode: 2815,
          committeeSigla: 'CDHYANOM',
          committeeName: 'Subcomissão Permanente dos povos indígenas Yanomami',
          realized: true,
          parts: {
            codigo: '19453',
            nome: 'Deliberativa',
            isDeliberativa: 'true',
            itens: {
              codigo: '113293',
              tipo: 'MATE',
              ordem: '1',
              nome: 'Relatório Legislativo da diligência',
              descricao: 'Relatório Legislativo da diligência',
              descricaoResultado: 'Relatório aprovado',
              dataResultado: '2026-11-25T11:15:56',
              doma: {
                idDoma: '10367109',
                ementa: 'Relatório da diligência realizada em São Gabriel/AM.',
                textos: { urlDownload: documentUrl },
              },
            },
          },
        }),
        senateMeeting({
          id: 15092,
          version: '2026-11-25T09:29:28.765',
          title: '25ª Reunião Extraordinária Semipresencial',
          date: '2026-11-25T14:10:00',
          committeeCode: 1307,
          committeeSigla: 'CRA',
          committeeName: 'Comissão de Agricultura e Reforma Agrária',
          realized: false,
          parts: [{
            codigo: '19450',
            nome: 'Deliberativa',
              itens: [{
                codigo: '113234',
                tipo: 'MATE',
                ordem: '1',
                nome: 'PL 2143/2025 (Substitutivo-CD)',
                doma: {
                  idProcesso: '9081532',
                  ementa: 'Altera a Lei nº 9.456 sobre proteção de cultivares.',
                  textos: [
                    { codigoColegiado: '7777', dataAtualizacao: '2026-11-24', identificacao: 'Avulso inicial', urlDownload: irrelevantDocumentUrl },
                    { codigoColegiado: '1307', dataAtualizacao: '2026-11-23', identificacao: 'Relatório Legislativo', descricao: 'PARECER PL 2143', urlDownload: committeeReportUrl },
                  ],
                },
              }],
          }],
        }),
      ] } } });
    }
    if (url.href === documentUrl) {
      return new Response('<html><body><p>Expressão localizada no relatório oficial da comissão.</p></body></html>', {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    if (url.href === committeeReportUrl) {
      return new Response('<html><body><p>Texto do parecer produzido para a Comissão de Agricultura.</p></body></html>', {
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    if (url.href === irrelevantDocumentUrl) throw new Error('Document from another committee should not be selected.');
    throw new Error(`Unexpected URL ${url.href}`);
  };
  return { calls, fetcher };
}

function withAgendaDocument(response) {
  const original = senateFetch().fetcher;
  return (url, options) => new URL(url).href === documentUrl ? response() : original(url, options);
}

test('Câmara coleta reuniões de comissão e pauta deliberativa com paginação e IDs oficiais', async () => {
  const { calls, fetcher } = camaraFetch();
  const result = await collectCamaraCommitteeSource(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.match(result.warning, /timestamp de alteração/i);
  assert.equal(result.sourceCheckpoint, new Date(input.now).toISOString());
  assert.equal(result.events.length, 3);
  const meeting = result.events.find(event => event.sourceEventId.startsWith('meeting:83235:'));
  assert.equal(meeting.subjectId, 'committee:539822');
  assert.equal(meeting.title, 'Reunião Deliberativa');
  assert.match(meeting.summary, /Discussão e votação/);
  const agendaItem = result.events.find(event => event.subjectId === '2658880');
  assert.match(agendaItem.sourceEventId, /^agenda:83235:item:2658880:/);
  assert.match(agendaItem.body, /Institui a política nacional/);
  assert.match(agendaItem.body, /Parecer pela aprovação/);
  assert.equal(agendaItem.rawPayload.agendaItem.proposicao_.id, 2658880);
  assert.equal(result.events.find(event => event.sourceEventId.startsWith('meeting:83012:')).kind, 'movement');

  const listCalls = calls.filter(call => call.url.pathname === '/api/v2/eventos');
  assert.equal(listCalls.length, 2);
  assert.equal(listCalls[0].url.searchParams.get('codTipoOrgao'), '3,4');
  assert.equal(listCalls[0].url.searchParams.get('dataInicio'), '2026-11-23');
  assert.equal(listCalls[0].url.searchParams.get('dataFim'), '2026-12-25');
  assert.equal(listCalls[0].url.searchParams.get('itens'), '100');
  assert.ok(calls.some(call => call.url.pathname === '/api/v2/eventos/83235/pauta'));
  assert.ok(calls.every(call => call.options.redirect === 'error'));
});

test('Câmara preserva eventos confirmados quando uma página posterior falha', async () => {
  const { fetcher } = camaraFetch({ failSecondPage: true });
  const result = await collectCamaraCommitteeSource(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 2);
  assert.match(result.warning, /página|paginação/i);
  assert.equal(result.sourceCheckpoint, new Date(input.state.lastSuccessAt).toISOString());
});

test('Senado coleta reuniões, itens e resultados com documentos oficiais e marca a paginação não comprovada', async () => {
  const { calls, fetcher } = senateFetch();
  const result = await collectSenadoCommitteeSource(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(result.sourceCheckpoint, new Date(input.now).toISOString());
  assert.match(result.warning, /paginação/i);
  const meeting = result.events.find(event => event.sourceEventId.startsWith('meeting:15095:'));
  assert.equal(meeting.subjectId, 'committee:2815');
  assert.equal(meeting.occurredAt, '2026-11-25T14:00:00.000Z');
  assert.equal(meeting.rawPayload.meeting.versao, '2026-11-25T11:16:12.823');

  const activity = result.events.find(event => event.subjectId === '113293');
  assert.match(activity.sourceEventId, /^agenda:15095:item:113293:/);
  assert.match(activity.summary, /Relatório aprovado/);
  assert.match(activity.body, /Expressão localizada no relatório oficial/);
  assert.equal(activity.evidence.sourceUrl, documentUrl);
  assert.match(activity.evidence.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(activity.rawPayload.agendaItem.codigo, '113293');
  assert.ok(result.events.some(event => event.sourceEventId.startsWith('meeting:15092:')));
  const linkedProposalActivity = result.events.find(event => event.subjectId === '9081532');
  assert.ok(linkedProposalActivity);
  assert.equal(linkedProposalActivity.occurredAt, '2026-11-25T12:29:28.765Z');
  assert.match(linkedProposalActivity.body, /Texto do parecer produzido para a Comissão de Agricultura/);
  assert.match(linkedProposalActivity.evidence.sourceUrl, /22222222-2222-4222-8222-222222222222/);
  assert.ok(calls.some(call => call.url.pathname === '/dadosabertos/comissao/agenda/20261123/20261225'));
  assert.ok(calls.some(call => call.url.href === documentUrl));
  assert.ok(calls.some(call => call.url.href === committeeReportUrl));
  assert.ok(!calls.some(call => call.url.href === irrelevantDocumentUrl));
  assert.ok(calls.every(call => call.options.redirect === 'error'));
});

test('Senado distingue agenda vazia consultada de indisponibilidade da fonte', async t => {
  await t.test('agenda vazia sem paginação documentada permanece parcial', async () => {
    const { fetcher } = senateFetch({ empty: true });
    const result = await collectSenadoCommitteeSource(input, fetcher);
    assert.equal(result.status, 'partial');
    assert.deepEqual(result.events, []);
    assert.match(result.warning, /paginação/i);
  });

  await t.test('falha HTTP da agenda retorna erro', async () => {
    const { fetcher } = senateFetch({ unavailable: true });
    const result = await collectSenadoCommitteeSource(input, fetcher);
    assert.equal(result.status, 'error');
    assert.deepEqual(result.events, []);
    assert.match(result.error, /Senado|agenda/i);
  });
});

test('comissão do Senado pesquisa expressão após 80 mil caracteres do documento', async () => {
  const marker = 'expressao literal no fim do parecer de comissao';
  const html = `<html><body>${'x'.repeat(80_100)} ${marker}</body></html>`;
  const result = await collectSenadoCommitteeSource(input, withAgendaDocument(() => new Response(html, { headers: { 'content-type': 'text/html' } })));
  const item = result.events.find(event => event.subjectId === '113293');
  assert.ok(item.body.includes(marker));
  assert.equal(result.sourceCheckpoint, new Date(input.now).toISOString());
  assert.doesNotMatch(result.warning, /truncado/i);
});

test('comissão do Senado mantém documento acima de 2 milhões de caracteres pendente', async () => {
  const html = `<html><body>${'x'.repeat(2_000_001)}</body></html>`;
  const result = await collectSenadoCommitteeSource(input, withAgendaDocument(() => new Response(html, { headers: { 'content-type': 'text/html' } })));
  const item = result.events.find(event => event.subjectId === '113293');
  assert.equal(item.body.includes('x'.repeat(80_000)), false);
  assert.match(result.warning, /excede.*2.000.000|2.000.000.*excede/i);
  assert.equal(result.sourceCheckpoint, new Date(input.state.lastSuccessAt).toISOString());
  assert.match(item.evidence.contentSha256, /^[a-f0-9]{64}$/);
});

test('comissão do Senado mantém documento ilegível pendente', async () => {
  const result = await collectSenadoCommitteeSource(input, withAgendaDocument(() => new Response('<html><body><script>oculto</script></body></html>', { headers: { 'content-type': 'text/html' } })));
  assert.equal(result.sourceCheckpoint, new Date(input.state.lastSuccessAt).toISOString());
  assert.match(result.warning, /sem texto extraível/i);
});

test('comissão do Senado interrompe stream acima do limite de bytes', async () => {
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
  const result = await collectSenadoCommitteeSource(input, withAgendaDocument(() => response));
  assert.equal(arrayBufferCalled, false);
  assert.ok(pulls >= 2);
  assert.equal(result.sourceCheckpoint, new Date(input.state.lastSuccessAt).toISOString());
  assert.equal(result.events.find(event => event.subjectId === '113293').evidence, undefined);
});

test('consulta interativa de comissões encerra ambas as agendas no dia solicitado', async () => {
  const historical = { ...input, now: '2026-12-01T15:00:00-03:00', queryThroughDay: '2026-11-25' };
  const camara = camaraFetch();
  const senate = senateFetch({ empty: true });
  const camaraResult = await collectCamaraCommitteeSource(historical, camara.fetcher);
  const senateResult = await collectSenadoCommitteeSource(historical, senate.fetcher);
  const camaraQuery = camara.calls.find(call => call.url.pathname === '/api/v2/eventos').url;
  assert.equal(camaraQuery.searchParams.get('dataInicio'), '2026-11-23');
  assert.equal(camaraQuery.searchParams.get('dataFim'), '2026-11-25');
  assert.ok(senate.calls.some(call => call.url.pathname === '/dadosabertos/comissao/agenda/20261123/20261125'));
  assert.equal(camaraResult.sourceCheckpoint, '2026-11-26T02:59:59.999Z');
  assert.equal(senateResult.sourceCheckpoint, '2026-11-26T02:59:59.999Z');
});
