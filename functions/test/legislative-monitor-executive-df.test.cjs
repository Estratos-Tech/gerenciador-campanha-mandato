const { test } = require('node:test');
const assert = require('node:assert/strict');
const modulePath = process.env.MANDATO_EXEC_DF_TEST_MODULE || '../lib/legislative-monitor-executive-df';
const { collectExecutiveDfSource } = require(modulePath);

test('SINJ separa título datado do corpo concatenado na mesma linha e não herda órgão com preposição DA', async () => {
  const source = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE JUSTIÇA E CIDADANIA\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026 O SECRETÁRIO resolve: programa de Saúde Mental.\nSECRETARIA DE ESTADO DA AGRICULTURA\nPORTARIA Nº 2, DE 24 DE NOVEMBRO DE 2026 A SECRETÁRIA resolve: orçamento agrícola.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input, init) => new URL(input).pathname.endsWith('.ashx') ? json(table([row()], 0, 1, new URLSearchParams(init.body).get('sEcho'))) : new Response(source, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].title, 'PORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026');
  assert.match(result.events[0].body, /Saúde Mental/);
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DA AGRICULTURA');
});

test('SINJ emissor explícito na abertura do ato recupera identificação após cabeçalho desconhecido', async () => {
  const source = html('\fPÁGINA 43\nPODER EXECUTIVO\nCONSELHO NÃO CATALOGADO\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026 O SECRETÁRIO-EXECUTIVO, DA SECRETARIA DE ESTADO DE JUSTIÇA E CIDADANIA DO DISTRITO FEDERAL, no uso das atribuições, resolve: programa de Saúde Mental.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input, init) => new URL(input).pathname.endsWith('.ashx') ? json(table([row()], 0, 1, new URLSearchParams(init.body).get('sEcho'))) : new Response(source, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DE JUSTIÇA E CIDADANIA DO DISTRITO FEDERAL');
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length, 'o restante da edição continua parcial');
});

const now = '2026-11-26T16:00:00-03:00';
const FILE_A = 'a4969467-f6a0-3198-a01e-d0ee71c3b023';
const FILE_B = 'b4969467-f6a0-3198-a01e-d0ee71c3b024';
const html = (body) => `<html><body><div id="div_texto">${body}</div></body></html>`;
const row = (file = FILE_A, id = 40962, date = '26/11/2026', edition = 'Normal', number = 217) => ({
  _source: {
    ch_diario: `diario-${number}`,
    nm_tipo_fonte: 'DODF',
    nm_tipo_edicao: edition,
    nr_diario: number,
    secao_diario: '1, 2 e 3',
    dt_assinatura: date,
    arquivos: [{ arquivo_diario: { id_file: file, filename: `DODF ${number} ${date} INTEGRA.pdf` }, ds_arquivo: '' }],
    _metadata: { id_doc: id },
  },
});
const json = (value) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json; charset=utf-8' } });
const table = (rows, offset = 0, total = rows.length, echo = 1) => ({
  aaData: rows,
  sEcho: echo,
  offset,
  iTotalRecords: total,
  iTotalDisplayRecords: total,
  aggregations: {},
});
const issueText = () => html([
  '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026\nA SECRETÁRIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL resolve: Institui diretrizes de Saúde Mental.\nPORTARIA Nº 1.120, DE 23 DE NOVEMBRO DE 2026\nInstitui diretrizes complementares de Saúde Mental.\n',
  '\fPÁGINA 44\nPODER LEGISLATIVO\nCÂMARA LEGISLATIVA DO DISTRITO FEDERAL\nDECRETO LEGISLATIVO Nº 1, DE 2026\nSaúde Mental no Legislativo.\n',
].join(''));
const baseState = () => ({ baselineAt: '2026-11-26T00:00:00-03:00' });

test('referência mista a Portaria no corpo não interrompe ato nem troca de poder por menção institucional', async () => {
  const body = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nInstitui programa.\nPortaria anterior será considerada no programa de saúde mental.\nMinistério Público do Distrito Federal e Territórios será comunicado.\nPrevê orçamento para execução.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].body, /saúde mental/);
  assert.match(result.events[0].body, /orçamento/);
});

test('título numerado e datado em caixa mista é separável, sem usar referências do corpo como títulos', async () => {
  const body = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPortaria nº 1, de 26 de novembro de 2026\nInstitui programa de saúde mental.\nPortaria anterior será considerada.\nPortaria nº 2, de 26 de novembro de 2026\nDispõe sobre orçamento.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 2);
  assert.match(result.events[0].body, /Portaria anterior/);
  assert.doesNotMatch(result.events[0].body, /orçamento/);
});

test('preâmbulo fornece somente contexto institucional, sem inventar página ou emitir atos anteriores ao marcador', async () => {
  const body = html('PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 9, DE 26 DE NOVEMBRO DE 2026\nTexto sem página.\n\fPÁGINA 2\nPORTARIA Nº 10, DE 26 DE NOVEMBRO DE 2026\nInstitui programa de saúde mental.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].title, /10,/);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 2);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length, 'preâmbulo sem página impede completude');
});

test('cabeçalhos formais comprovados de FHB e UnDF não herdam emissor anterior nem admitem fundação desconhecida', async () => {
  const body = html('\fPÁGINA 2\nPODER EXECUTIVO\nFUNDAÇÃO HEMOCENTRO DE BRASÍLIA\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nDispõe sobre SUS.\nUNIVERSIDADE DO DISTRITO FEDERAL PROFESSOR JORGE AMAURY MAIA NUNES\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nDispõe sobre orçamento.\nFUNDAÇÃO NÃO CATALOGADA\nPORTARIA Nº 3, DE 26 DE NOVEMBRO DE 2026\nTrecho sem emissor confirmado.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'FUNDAÇÃO HEMOCENTRO DE BRASÍLIA');
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, 'UNIVERSIDADE DO DISTRITO FEDERAL PROFESSOR JORGE AMAURY MAIA NUNES');
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length);
});

test('consulta oficial sem palavra-chave, usa paginação DataTables e emite apenas ato executivo segmentado', async () => {
  const requests = [];
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input, init = {}) => {
    const url = new URL(input);
    requests.push({ url, init });
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      assert.equal(url.origin, 'https://www.sinj.df.gov.br');
      assert.equal(url.search, '', 'filtros oficiais seguem no POST, conforme a interface');
      assert.equal(form.get('ch_tipo_fonte'), '1');
      assert.equal(form.get('tipo_pesquisa'), 'diario');
      assert.equal(form.get('nm_tipo_fonte'), 'DODF');
      assert.equal(form.get('op_dt_assinatura'), 'igual');
      assert.equal(form.get('dt_assinatura'), '26/11/2026');
      assert.equal(form.get('bbusca'), 'sinj_diario');
      assert.equal(form.get('iDisplayStart'), '0');
      assert.equal(form.get('iDisplayLength'), '100');
      assert.equal(form.has('filetext'), false, 'o catálogo não pode excluir atos sem termo');
      assert.match(init.headers['Content-Type'], /application\/x-www-form-urlencoded/i);
      return json(table([row()]));
    }
    assert.equal(url.pathname, '/sinj/TextoArquivoDiario.aspx');
    assert.equal(url.searchParams.get('id_file'), FILE_A);
    return new Response(issueText(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }, { maxListPages: 2, maxItems: 10 });

  assert.equal(result.status, 'partial', result.error || result.warning || 'o parse textual da edição não prova cobertura total de todos os atos');
  assert.equal(result.events.length, 2, 'a edição inteira e a seção legislativa não são atos executivos');
  const event = result.events[0];
  assert.equal(event.kind, 'publication');
  assert.equal(event.occurredOn, '2026-11-26');
  assert.equal(event.occurredAt, undefined, 'data de assinatura não fornece hora de publicação');
  assert.match(event.title, /PORTARIA Nº 1\.119/);
  assert.match(event.body, /Saúde Mental/);
  assert.doesNotMatch(event.body, /DECRETO LEGISLATIVO/);
  assert.equal(event.rawPayload.official.editionDocumentId, '40962');
  assert.equal(event.rawPayload.official.fileId, FILE_A);
  assert.equal(event.rawPayload.derivedIdentity.method, 'edition-organ-page-anchor-ordinal-sha256');
  assert.equal(event.rawPayload.derivedIdentity.page, 43);
  assert.equal(event.rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL');
  assert.equal(event.rawPayload.derivedIdentity.ordinal, 1);
  assert.match(event.rawPayload.derivedIdentity.hash, /^[a-f0-9]{64}$/);
  assert.match(event.sourceEventId, /^derived:df:/);
  assert.equal(event.subjectId, event.sourceEventId);
  assert.match(event.evidence.sourceUrl, /TextoArquivoDiario\.aspx\?id_file=/);
  assert.match(event.evidence.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(event.evidence.contentType, 'text/html; charset=utf-8');
  assert.ok(Buffer.from(event.evidence.rawContentBase64, 'base64').toString('utf8').includes('PORTARIA Nº 1.119'), 'original issue HTML is stored once on the first act');
  assert.equal(result.events[1].evidence.contentType, 'text/plain; charset=utf-8', 'subsequent acts retain only their exact segment');
  assert.equal(result.events[1].rawPayload.issueSource.htmlSha256, event.rawPayload.issueSource.htmlSha256);
  assert.equal(requests.length, 2);
});

test('retoma offset do catálogo e mantém cada edição pendente com limite de lote', async () => {
  let state = baseState();
  const startOffsets = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await collectExecutiveDfSource({ state, now }, async (input, init = {}) => {
      const url = new URL(input);
      if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
        const form = new URLSearchParams(init.body);
        const offset = Number(form.get('iDisplayStart'));
        startOffsets.push(offset);
        return json(table(offset === 0 ? [row(FILE_A, 40962, '26/11/2026', 'Normal', 217)] : [row(FILE_B, 40968, '26/11/2026', 'Extra', 131)], offset, 2, 1));
      }
      const file = new URL(input).searchParams.get('id_file');
      return new Response(file === FILE_A ? issueText() : issueText(131), { headers: { 'content-type': 'text/html' } });
    }, { pageSize: 1, maxListPages: 1, maxItems: 1 });
    state = { ...state, sourceCheckpoint: result.sourceCheckpoint };
  }
  assert.deepEqual(startOffsets, [0, 1]);
  const checkpoint = JSON.parse(state.sourceCheckpoint);
  assert.equal(checkpoint.source, 'executivo-df');
  assert.equal(checkpoint.scanDay, '2026-11-27');
  assert.ok(checkpoint.pending.some(task => task.id === FILE_B));
});

test('não classifica trecho sem poder e órgão explícitos e conserva a edição para retomada', async () => {
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html('\fPÁGINA 43\nATO Nº 3, DE 2026\nTexto sem poder ou emissor identificável.\n'), { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 0);
  assert.match(result.warning, /segment|classifica|identifica/i);
  assert.match(result.sourceCheckpoint, new RegExp(FILE_A));
});

test('HTML sem marcador de página válido não cria identidade presumida e segue pendente', async () => {
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html('PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 2026\nTexto.\n'), { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 0);
  assert.match(result.warning, /página|segmentação/i);
  assert.match(result.sourceCheckpoint, new RegExp(FILE_A));
});

test('edição com mais de um arquivo fica explicitamente pendente em vez de desaparecer do total', async () => {
  const ambiguous = row();
  ambiguous._source.arquivos.push({ arquivo_diario: { id_file: FILE_B, filename: 'arquivo alternativo.pdf' }, ds_arquivo: '' });
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([ambiguous]));
    throw new Error('identidade de arquivo ambígua não pode ser baixada');
  });
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /arquivo ou identidade ambígua/i);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === 'pending:40962'));
});

test('edição Extra no dia da linha de base permanece pendente mesmo depois da mudança do dia', async () => {
  const state = baseState();
  let issueTextReads = 0;
  const fetcher = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      const rows = form.get('dt_assinatura') === '26/11/2026' ? [row(FILE_B, 40968, '26/11/2026', 'Extra', 131)] : [];
      return json(table(rows, 0, rows.length, Number(form.get('sEcho'))));
    }
    issueTextReads++;
    throw new Error('edição Extra do dia da linha de base não deve ser lida sem horário oficial');
  };
  const first = await collectExecutiveDfSource({ state, now }, fetcher);
  assert.equal(first.events.length, 0);
  assert.match(first.warning, /Extra.*retida|sem hora oficial/i);
  assert.ok(JSON.parse(first.sourceCheckpoint).pending.some(task => task.id === FILE_B));

  const nextDay = await collectExecutiveDfSource({
    state: { ...state, sourceCheckpoint: first.sourceCheckpoint },
    now: '2026-11-27T12:00:00-03:00',
  }, fetcher);
  assert.equal(issueTextReads, 0);
  assert.equal(nextDay.events.length, 0);
  assert.ok(JSON.parse(nextDay.sourceCheckpoint).pending.some(task => task.id === FILE_B));
});

test('SINJ lê edição Extra de hoje quando sua data é posterior à linha de base, sem inventar hora', async () => {
  const state = { baselineAt: '2026-11-25T00:00:00-03:00' };
  const text = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nA SECRETÁRIA resolve: Programa SUS para Saúde Mental.\n');
  let issueTextReads = 0;
  const result = await collectExecutiveDfSource({ state, now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row(FILE_B, 40968, '26/11/2026', 'Extra', 131)]));
    issueTextReads++;
    return new Response(text, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(issueTextReads, 1);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].occurredOn, '2026-11-26');
  assert.equal(result.events[0].occurredAt, undefined);
});

test('correção no conteúdo preserva identidade derivada e não cria publicação duplicada', async () => {
  const collect = body => collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html(`\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026\n${body}\n`), { headers: { 'content-type': 'text/html' } });
  });
  const first = await collect('Texto inicial Saúde Mental.');
  const corrected = await collect('Texto corrigido Saúde Mental.');
  assert.equal(first.events[0].sourceEventId, corrected.events[0].sourceEventId);
  assert.notEqual(first.events[0].rawPayload.derivedIdentity.textSha256, corrected.events[0].rawPayload.derivedIdentity.textSha256);
  assert.equal(corrected.events[0].evidence.contentType, 'text/html; charset=utf-8');
});

test('órgão desconhecido e poderes externos não herdam a secretaria anterior', async () => {
  const sample = html([
    '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026\nAto comprovado.\n',
    'INSTITUTO DE PESQUISA EXEMPLO DO DISTRITO FEDERAL\nPORTARIA Nº 7, DE 2026\nAto de órgão não catalogado.\n',
    'DEFENSORIA PÚBLICA DO DISTRITO FEDERAL\nPORTARIA Nº 8, DE 2026\nAto de outro poder.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(sample, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].title, /1\.119/);
  assert.match(result.warning, /órgão não catalogado|órgão anterior/i);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A), 'a edição com atos não classificados permanece na retomada');
});

test('SINJ consulta e enfileira o dia corrente enquanto a enumeração histórica ainda está atrasada', async () => {
  const sourceCheckpoint = JSON.stringify({
    version: 1, source: 'executivo-df', from: '2026-11-22', through: '2026-11-26', page: 0,
    seen: [], listingComplete: false, pending: [], scanDay: '2026-11-25', dayIds: [], dayHashes: [],
  });
  const queried = [];
  const result = await collectExecutiveDfSource({ state: { baselineAt: '2026-11-22T00:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      const day = form.get('dt_assinatura');
      queried.push(day);
      return json(day === '27/11/2026'
        ? table([row(FILE_A, 9001, day, 'Normal', 218)], 0, 1, Number(form.get('sEcho')))
        : table([], 0, 0, Number(form.get('sEcho'))));
    }
    return new Response(html('\fPÁGINA 1\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DA SAÚDE\nPORTARIA Nº 1, DE 27 DE NOVEMBRO DE 2026 A SECRETÁRIA resolve: Saúde Mental.\n'), { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(queried.includes('27/11/2026'));
  assert.ok(result.events.some(event => event.occurredOn === '2026-11-27'));
  assert.equal(result.status, 'partial');
});

test('SINJ não duplica a consulta do dia quando o cursor histórico já alcançou hoje', async () => {
  let listings = 0;
  await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    if (new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      listings++;
      return json(table([row()]));
    }
    return new Response(issueText(), { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(listings, 1);
});

test('SINJ processa uma edição de hoje antes da fila de edições históricas', async () => {
  const oldRow = row(FILE_B, 40968, '26/11/2026', 'Normal', 131);
  const sourceCheckpoint = JSON.stringify({
    version: 1, source: 'executivo-df', from: '2026-11-26', through: '2026-11-26', page: 0,
    seen: [], listingComplete: false, pending: [{ id: FILE_B, seed: { docId: '40968', fileId: FILE_B, issueNumber: '131', issueDate: '2026-11-26', edition: 'Normal', row: oldRow._source }, progress: {} }],
    scanDay: '2026-11-26', dayIds: [], dayHashes: [],
  });
  const result = await collectExecutiveDfSource({ state: { baselineAt: '2026-11-26T00:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const day = new URLSearchParams(init.body).get('dt_assinatura');
      return json(day === '27/11/2026' ? table([row(FILE_A, 9001, day, 'Normal', 218)]) : table([]));
    }
    return new Response(issueText(), { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(result.events.some(event => event.rawPayload.official.fileId === FILE_A));
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_B));
});
