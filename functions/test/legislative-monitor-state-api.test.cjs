const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const stateApi = process.env.LEGISLATIVE_MONITOR_BUILD_DIR
  ? require(path.join(process.env.LEGISLATIVE_MONITOR_BUILD_DIR, 'legislative-monitor-state-api.js'))
  : require('../lib/legislative-monitor-state-api');
const { collectAlesEsSource, collectAlmgSource, collectClDfSource } = stateApi;

test('queryThroughDay limita todas as datas da listagem sem alterar o horário de captura', async () => {
  const now = '2026-11-28T13:45:12.000Z';
  const requests = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname.includes('/api/publico/')) {
      const through = parsed.searchParams.get('dataFinal');
      return through === '2026-11-26'
        ? json({ total: 1, Data: [alesRow(888, { data: '26/11/2026', texto: 'Texto oficial inline.' })] })
        : json({ total: 0, Data: [] });
    }
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectAlesEsSource({ now, queryThroughDay: '2026-11-26' }, fetcher);
  assert.ok(requests.length > 0);
  assert.ok(requests.every(url => url.searchParams.get('dataFinal') <= '2026-11-26'));
  assert.equal(JSON.parse(result.sourceCheckpoint).recentWindow.through, '2026-11-26');
  assert.equal(result.events.find(event => event.kind === 'proposal').evidence.capturedAt, now);
});

test('família estadual não usa tentativa falha para cortar o intervalo ainda não recuperado', async () => {
  let start;
  await collectAlesEsSource({ now: '2026-11-26T15:00:00Z', state: { baselineAt: '2026-11-23T12:00:00Z', lastAttemptAt: '2026-11-26T12:00:00Z', status: 'error' } }, async input => {
    start = new URL(input).searchParams.get('dataInicio');
    return new Response(JSON.stringify({ total: 0, Data: [] }), { headers: { 'content-type': 'application/json' } });
  });
  assert.equal(start, '2026-11-23');
});

test('checkpoint estadual ilegível não reinicia silenciosamente em ontem', async () => {
  await assert.rejects(collectAlesEsSource({ now: '2026-11-26T15:00:00Z', state: { sourceCheckpoint: 'corrompido' } }, async () => new Response(JSON.stringify({ total: 0, Data: [] }), { headers: { 'content-type': 'application/json' } })), /checkpoint/i);
});

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function pdfWithText(value) {
  const escaped = value.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let content = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(content, 'binary'));
    content += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(content, 'binary');
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) content += `${String(offset).padStart(10, '0')} 00000 n \n`;
  content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(content, 'binary');
}

function alesRow(id, extra = {}) {
  return {
    id,
    sigla: 'PL',
    tipo: 'Projeto de Lei',
    numero: String(id),
    ano: '2026',
    assunto: `Ementa ${id}`,
    data: '25/11/2026',
    texto: `Texto ${id}`,
    Tramitacoes: [],
    ...extra,
  };
}

test('página repetida com número de página diferente não conclui a janela estadual',async()=>{
 const r=await collectAlesEsSource({now:'2026-11-26T15:00:00Z'},async()=>json({total:2,Data:[alesRow(123)]}),{pageSize:1});
 const cp=JSON.parse(r.sourceCheckpoint);assert.equal(cp.recentWindow.listingComplete,false);assert.equal(cp.recentWindow.page,1);
 assert.match(r.warning,/repetida/i);
});

test('documentos persistentemente falhos não impedem o restante da fila estadual',async()=>{
 const now='2026-11-26T15:00:00Z';
 const pending=Array.from({length:110},(_,n)=>({id:'task-'+n,seed:{row:alesRow(n+1,{texto:'',arquivo:`https://www3.al.es.gov.br/Publico/${n}.pdf`})},progress:{}}));
 const cp={version:1,source:'ales-es',from:'2026-11-25',through:'2026-11-25',page:0,seen:[],listingComplete:false,pending};
 const attempted=[];
 const f=async url=>{const u=new URL(url);if(u.pathname.includes('/api/publico/'))return json({total:0,Data:[]});attempted.push(u.pathname);return new Response('',{status:503});};
 const first=await collectAlesEsSource({now,state:{sourceCheckpoint:JSON.stringify(cp)}},f,{maxRequests:20});
 attempted.length=0;
 await collectAlesEsSource({now,state:{sourceCheckpoint:first.sourceCheckpoint}},f,{maxRequests:20});
 assert.ok(attempted.includes('/Publico/109.pdf'),'o final da fila precisa receber tentativa antes de repetir indefinidamente o começo');
});

test('mil documentos antigos falhos não bloqueiam a enumeração e o ato novo do dia',async()=>{
 const pending=Array.from({length:1000},(_,n)=>({id:'old-'+n,seed:{row:alesRow(n+1,{texto:'',arquivo:`https://www3.al.es.gov.br/Publico/${n}.pdf`})},progress:{}}));
 const cp={version:1,source:'ales-es',from:'2026-11-25',through:'2026-11-25',page:0,seen:[],listingComplete:false,pending};
 const r=await collectAlesEsSource({now:'2026-11-26T15:00:00Z',state:{sourceCheckpoint:JSON.stringify(cp)}},async url=>{const u=new URL(url);if(u.pathname.includes('/api/publico/'))return json(u.searchParams.get('dataInicio')==='2026-11-26'?{total:1,Data:[alesRow(50001)]}:{total:0,Data:[]});return new Response('',{status:503});},{maxRequests:20});
 assert.ok(r.events.some(e=>e.subjectId==='50001'));assert.ok(JSON.parse(r.sourceCheckpoint).pending.length>=1000);
});

test('catálogo estadual longo reserva requisições para o corpo em vez de consumir todo o ciclo na lista',async()=>{
 let bodies=0;const r=await collectAlesEsSource({now:'2026-11-26T15:00:00Z'},async url=>{const u=new URL(url);if(u.pathname.includes('/api/publico/')){const p=Number(u.searchParams.get('pag'));return json({total:500,Data:[alesRow(p,{texto:'',arquivo:`https://www3.al.es.gov.br/Publico/${p}.htm`})]});}bodies++;return new Response('<html><body>Texto integral do SUS</body></html>',{headers:{'content-type':'text/html'}});},{pageSize:1});
 assert.ok(bodies>0);assert.ok(r.events.some(e=>e.body.includes('Texto integral do SUS')));assert.equal(JSON.parse(r.sourceCheckpoint).recentWindow.listingComplete,false);
});

test('ALES, ALMG e CLDF percorrem página 51 sem teto nem truncamento', async () => {
  const alesPages = [];
  const ales = await collectAlesEsSource({ now: '2026-11-26T15:00:00Z' }, async url => {
    const parsed = new URL(url);
    const page = Number(parsed.searchParams.get('pag'));
    if (parsed.searchParams.get('dataInicio') !== '2026-11-26') return json({ total: 0, Data: [] });
    alesPages.push(page);
    return json({ total: 51, Data: [alesRow(80000 + page)] });
  }, { pageSize: 1 });
  assert.deepEqual(alesPages, Array.from({ length: 51 }, (_, index) => index + 1));
  assert.equal(ales.events.length, 51);
  assert.doesNotMatch(ales.warning, /limitada a 50 páginas/i);

  const almgPages = [];
  const almg = await collectAlmgSource({ now: '2026-11-26T15:00:00Z' }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/pesquisa/direcionada')) {
      const page = Number(parsed.searchParams.get('p'));
      if (parsed.searchParams.get('ini') !== '20261126') return json({ resultado: { erro: false, noOcorrencias: 0, tamanhoPagina: 1, numPagina: page, listaItem: [] } });
      almgPages.push(page);
      return json({ resultado: { erro: false, noOcorrencias: 51, tamanhoPagina: 1, numPagina: page,
        listaItem: [{ siglaTipoProjeto: 'RQC', numero: String(90000 + page), ano: '2026', dataPublicacao: '2026-11-25', ementa: `Ementa ${page}` }] } });
    }
    const match = parsed.pathname.match(/^\/api\/v2\/proposicoes\/RQC\/(\d+)\/2026(\/textos)?$/);
    assert.ok(match, parsed.href);
    const [, number, isText] = match;
    return isText
      ? json({ textos: { textoOriginal: { texto: `<html><body>Texto ${number}</body></html>` } } })
      : json({ resultado: { listaItem: [{ siglaTipoProjeto: 'RQC', numero, ano: '2026', codigo: `RQC.2026${number}`,
          dataPublicacao: '2026-11-25', ementa: `Ementa ${number}`, listaHistoricoTramitacoes: [] }] } });
  }, { pageSize: 1 });
  assert.deepEqual(almgPages, Array.from({ length: 51 }, (_, index) => index + 1));
  assert.equal(almg.events.filter(event => event.kind === 'proposal').length, 51);

  const cldfPages = [];
  const cldf = await collectClDfSource({ now: '2026-11-26T15:00:00Z' }, async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/proposicao/filter')) {
      const page = Number(parsed.searchParams.get('page'));
      const filter = JSON.parse(init.body);
      if (filter.dataInicio !== '2026-11-26') return json({ content: [], totalElements: 0, totalPages: 0, size: 1, number: page });
      cldfPages.push(page);
      return json({ content: [{ id: 91000 + page, siglaNumeroAno: `PL ${page + 1}/2026`, ementa: `Ementa ${page}`,
        dataLeitura: '2026-11-25' }], totalElements: 51, totalPages: 51, size: 1, number: page });
    }
    if (/\/proposicao\/\d+$/.test(parsed.pathname)) return json({ detalhe: true });
    if (parsed.pathname.endsWith('/tramitacoes')) return json({ items: [{ id: 1 }] });
    if (parsed.pathname.endsWith('/documentos')) return json({ items: [{ id: 1 }] });
    throw new Error(`Rota inesperada ${parsed.href}`);
  }, { pageSize: 1 });
  assert.deepEqual(cldfPages, Array.from({ length: 51 }, (_, index) => index));
  assert.equal(cldf.events.length, 51);
});

test('ALES retoma da página interrompida sem reiniciar a página 1', async () => {
  let failPage51 = true;
  const requested = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    const page = Number(parsed.searchParams.get('pag'));
    if (parsed.searchParams.get('dataInicio') !== '2026-11-26') return json({ total: 0, Data: [] });
    requested.push(page);
    if (page === 51 && failPage51) {
      failPage51 = false;
      return json({ error: 'temporariamente indisponível' }, 503);
    }
    return json({ total: 52, Data: [alesRow(82000 + page)] });
  };
  const first = await collectAlesEsSource({ now: '2026-11-26T15:00:00Z' }, fetcher, { pageSize: 1 });
  assert.equal(first.events.length, 50);
  assert.match(first.warning, /página 51/i);
  assert.ok(first.sourceCheckpoint);
  assert.deepEqual(requested, Array.from({ length: 51 }, (_, index) => index + 1));

  requested.length = 0;
  const resumed = await collectAlesEsSource({ now: '2026-11-26T16:00:00Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, fetcher, { pageSize: 1 });
  assert.deepEqual(requested, [51, 52]);
  assert.equal(resumed.events.length, 2);
});

test('ALES conserva eventos e pausa a paginação quando o total muda entre páginas', async () => {
  const requested = [];
  const result = await collectAlesEsSource({ now: '2026-11-26T15:00:00Z' }, async url => {
    const parsed = new URL(url);
    const page = Number(parsed.searchParams.get('pag'));
    if (parsed.searchParams.get('dataInicio') !== '2026-11-26') return json({ total: 0, Data: [] });
    requested.push(page);
    return json({ total: page === 1 ? 3 : 2, Data: [alesRow(82500 + page)] });
  }, { pageSize: 1 });
  assert.deepEqual(requested, [1, 2]);
  assert.equal(result.events.length, 2);
  assert.match(result.warning, /total.*mudou|mudança.*total/i);
  assert.ok(result.sourceCheckpoint);
});

test('ALES consulta o dia recente enquanto retoma uma janela histórica congelada', async () => {
  const requests = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    const page = Number(parsed.searchParams.get('pag'));
    const start = parsed.searchParams.get('dataInicio');
    const end = parsed.searchParams.get('dataFinal');
    requests.push({ start, end, page });
    return start === end
      ? json({ total: 1, Data: [alesRow(85000 + Number(start.slice(-2)))] })
      : json({ total: 52, Data: [alesRow(84000 + page)] });
  };
  const state = { baselineAt: '2026-11-01T12:00:00-03:00' };
  const first = await collectAlesEsSource({ now: '2026-11-26T15:00:00Z', state }, fetcher, { pageSize: 1, maxRequests: 3 });
  assert.ok(first.sourceCheckpoint);
  assert.ok(requests.some(request => request.start === '2026-11-26' && request.end === '2026-11-26'));
  assert.ok(requests.some(request => request.start === '2026-11-01' && request.end === '2026-11-25'));
  assert.ok(requests.some(request => request.start === '2026-11-01' && request.page === 1));
  assert.ok(requests.some(request => request.start === '2026-11-01' && request.page === 2));

  requests.length = 0;
  const nextDay = await collectAlesEsSource({ now: '2026-11-28T15:00:00Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, fetcher, { pageSize: 1, maxRequests: 3 });
  assert.ok(nextDay.events.some(event => event.subjectId === '85028'));
  assert.ok(nextDay.events.some(event => event.subjectId === '85027'));
  assert.ok(requests.some(request => request.start === '2026-11-28' && request.end === '2026-11-28'));
  assert.ok(requests.some(request => request.start === '2026-11-27' && request.end === '2026-11-27'));
  assert.ok(requests.some(request => request.start === '2026-11-01' && request.end === '2026-11-25' && request.page === 3));
  assert.ok(!requests.some(request => request.start === '2026-11-01' && request.end === '2026-11-25' && request.page === 1));
});

test('ALES mantém PDF falho na retomada depois que a proposição sai da lista', async () => {
  const row = alesRow(83001, { texto: '', arquivo: 'https://www3.al.es.gov.br/Arquivo/Documents/2026/11/25/PL/83001.pdf' });
  let collection = 1;
  let pdfCalls = 0;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/publico/proposicao/') {
      return json(collection === 1 ? { total: 1, Data: [row] } : { total: 0, Data: [] });
    }
    if (parsed.pathname.endsWith('/83001.pdf')) {
      pdfCalls++;
      return pdfCalls === 1
        ? json({ error: 'temporariamente indisponível' }, 503)
        : new Response(pdfWithText('Recovered full text after failure.'), { headers: { 'content-type': 'application/pdf' } });
    }
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const first = await collectAlesEsSource({ now: '2026-11-26T15:00:00Z' }, fetcher, { pageSize: 1 });
  collection = 2;
  assert.ok(first.sourceCheckpoint);
  assert.equal(first.events.length, 1);

  const resumed = await collectAlesEsSource({ now: '2026-11-26T16:00:00Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, fetcher, { pageSize: 1 });
  const recovered = resumed.events.find(event => event.sourceEventId === 'proposal:83001');
  assert.ok(recovered);
  assert.match(recovered.body, /Recovered full text after failure/);
  assert.equal(pdfCalls, 2);
});

test('ALES consulta por dataInicial/dataFinal, pagina, preserva tramitação e extrai o PDF oficial', async () => {
  const requests = [];
  const listRows = [
    {
      id: 499505,
      processo: '23410',
      sigla: 'PDL',
      tipo: 'Projeto de Decreto Legislativo',
      numero: '142',
      ano: '2026',
      assunto: 'Concede título de cidadania.',
      data: '24/11/2026 15:54:31',
      arquivo: 'https://www3.al.es.gov.br/Arquivo/Documents/2026/11/24/PDL/499505.pdf',
      texto: null,
      Tramitacoes: [{
        id: 3999442,
        fase: 'Verificar proposições similares',
        setor: 'Diretoria de Documentação e Informação',
        acao: 'Verificação concluída',
        dataRecebimento: '25/11/2026 09:16:33',
        dataAcaoSaida: '25/11/2026 09:32:08',
        dataAssinatura: '25/11/2026 09:45:45',
      }],
    },
    {
      id: 499506,
      processo: '23411',
      sigla: 'PL',
      tipo: 'Projeto de Lei',
      numero: '100',
      ano: '2026',
      assunto: 'Dispõe sobre atendimento público.',
      data: '24/11/2026 16:00:00',
      arquivo: 'https://www3.al.es.gov.br/Arquivo/Documents/2026/11/24/PL/499506.pdf',
      texto: 'Texto integral publicado no cadastro.',
      Tramitacoes: [],
    },
  ];
  const fetcher = async (url) => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname === '/api/publico/proposicao/') {
      const page = Number(parsed.searchParams.get('pag'));
      return json({ total: 2, Data: [listRows[page - 1]] });
    }
    if (parsed.pathname.endsWith('/499505.pdf')) {
      return new Response(pdfWithText('Texto integral oficial.'), {
        headers: { 'content-type': 'application/pdf' },
      });
    }
    throw new Error(`Rota inesperada ${parsed.href}`);
  };

  const result = await collectAlesEsSource({
    now: '2026-11-25T13:00:00.000Z',
    state: { baselineAt: '2026-11-24T13:00:00.000Z' },
  }, fetcher, { pageSize: 1 });

  assert.equal(result.status, 'partial');
  assert.match(result.warning, /filtro ALES.*data do protocolo.*movimentos/i);
  assert.equal(requests.filter(url => url.pathname === '/api/publico/proposicao/').length, 4);
  assert.deepEqual(requests.filter(url => url.pathname === '/api/publico/proposicao/').map(url => [
    url.searchParams.get('dataInicio'),
    url.searchParams.get('dataFinal'),
    url.searchParams.get('pag'),
    url.searchParams.get('qtd'),
  ]), [
    ['2026-11-25', '2026-11-25', '1', '1'],
    ['2026-11-25', '2026-11-25', '2', '1'],
    ['2026-11-24', '2026-11-24', '1', '1'],
    ['2026-11-24', '2026-11-24', '2', '1'],
  ]);
  assert.equal(result.events.length, 3);
  const proposal = result.events.find(event => event.subjectId === '499505' && event.kind === 'proposal');
  assert.ok(proposal);
  assert.match(proposal.body, /Texto integral oficial/);
  assert.equal(proposal.occurredAt, '2026-11-24T18:54:31.000Z');
  assert.equal(proposal.occurredOn, undefined);
  assert.equal(proposal.evidence.sourceUrl, listRows[0].arquivo);
  const movement = result.events.find(event => event.sourceEventId === 'movement:3999442');
  assert.ok(movement);
  assert.equal(movement.subjectId, '499505');
  assert.equal(movement.occurredAt, '2026-11-25T12:45:45.000Z');
});

test('ALES mantém eventos já lidos e sinaliza paginação interrompida', async () => {
  const fetcher = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/publico/proposicao/') {
      if (parsed.searchParams.get('pag') === '1') {
        return json({ total: 2, Data: [{
          id: 499510,
          sigla: 'PL',
          tipo: 'Projeto de Lei',
          numero: '101',
          ano: '2026',
          assunto: 'Ementa pública.',
          data: '25/11/2026 09:00:00',
          texto: 'Texto integral público.',
          Tramitacoes: [],
        }] });
      }
      return json({ message: 'indisponível' }, 503);
    }
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectAlesEsSource({ now: '2026-11-25T13:00:00.000Z' }, fetcher, { pageSize: 1 });
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /paginação/i);
  assert.equal(result.events.length, 1);
});

test('ALMG pagina por ini/fim de publicação, retorna texto integral e movimentos do detalhe', async () => {
  const requests = [];
  const rows = [
    { siglaTipoProjeto: 'RQC', numero: '24048', ano: '2026', dataPublicacao: '2026-11-24', ementa: 'Pede informação à Secretaria de Estado.' },
    { siglaTipoProjeto: 'RQC', numero: '24047', ano: '2026', dataPublicacao: '2026-11-24', ementa: 'Pede providências administrativas.' },
  ];
  const fetcher = async (url) => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname === '/api/v2/proposicoes/pesquisa/direcionada') {
      const page = Number(parsed.searchParams.get('p'));
      const item = rows[page - 1];
      return json({ resultado: {
        erro: false,
        noOcorrencias: 2,
        tamanhoPagina: 1,
        numPagina: page,
        listaItem: [item],
      } });
    }
    const match = parsed.pathname.match(/^\/api\/v2\/proposicoes\/(RQC)\/(2404[78])\/(2026)(\/textos)?$/);
    if (!match) throw new Error(`Rota inesperada ${parsed.href}`);
    const [, type, number, year, texts] = match;
    if (texts) {
      if (number === '24048') return json({ textos: null });
      return json({ textos: { textoOriginal: {
        codigo: 'RQC.20262404701',
        dataPublicacao: '2026-11-24',
        formatoTexto: 'text/html',
        texto: '<html><body><p>Inteiro teor com termo vacinação.</p></body></html>',
      } } });
    }
    return json({ resultado: { listaItem: [{
      siglaTipoProjeto: type,
      numero: number,
      ano: year,
      codigo: `RQC.2026${number}01`,
      ementa: rows.find(row => row.numero === number).ementa,
      dataPublicacao: '2026-11-24',
      listaHistoricoTramitacoes: [{
        passo: 2,
        data: '2026-11-17',
        local: 'Comissão de Educação, Ciência e Tecnologia',
        historico: 'Proposição recebida para análise.',
      }],
    }] } });
  };

  const result = await collectAlmgSource({ now: '2026-11-25T13:00:00.000Z' }, fetcher, { pageSize: 1 });
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /data de publicação.*movimentos/i);
  assert.match(result.warning, /texto integral/i);
  const listRequests = requests.filter(url => url.pathname.endsWith('/pesquisa/direcionada'));
  assert.deepEqual(listRequests.map(url => [
    url.searchParams.get('ini'),
    url.searchParams.get('fim'),
    url.searchParams.get('p'),
    url.searchParams.get('tp'),
    url.searchParams.get('formato'),
  ]), [
    ['20261125', '20261125', '1', '1', 'json'],
    ['20261125', '20261125', '2', '1', 'json'],
    ['20261124', '20261124', '1', '1', 'json'],
    ['20261124', '20261124', '2', '1', 'json'],
  ]);
  assert.equal(result.events.length, 4);
  const movement = result.events.find(event => event.sourceEventId === 'movement:2:2026-11-17');
  assert.ok(movement);
  assert.equal(movement.occurredOn, '2026-11-17');
  assert.equal(movement.occurredAt, undefined);
  assert.ok(result.events.some(event => event.kind === 'proposal' && /Inteiro teor com termo vacinação/.test(event.body)));
  assert.ok(requests.some(url => url.pathname === '/api/v2/proposicoes/RQC/24048/2026'));
  assert.ok(requests.some(url => url.pathname === '/api/v2/proposicoes/RQC/24048/2026/textos'));
});

test('ALMG revisita proposição publicada antes da janela e emite somente movimentos posteriores ao baseline', async () => {
  const requests = [];
  const row = { siglaTipoProjeto: 'PL', numero: '5868', ano: '2026', dataPublicacao: '2026-11-24', ementa: 'Institui programa de atendimento.' };
  let movementHistory = [{ passo: 1, data: '2026-11-24', local: 'Comissão A', historico: 'Recebida para análise.' }];
  let listed = true;
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname.endsWith('/pesquisa/direcionada')) return json({ resultado: {
      erro: false, noOcorrencias: listed ? 1 : 0, tamanhoPagina: 20,
      numPagina: Number(parsed.searchParams.get('p')),
      listaItem: listed && parsed.searchParams.get('ini') === '20261124' ? [row] : [],
    } });
    if (parsed.pathname === '/api/v2/proposicoes/PL/5868/2026') return json({ resultado: { listaItem: [{
      ...row, codigo: 'PL.5868/2026', listaHistoricoTramitacoes: movementHistory,
    }] } });
    if (parsed.pathname === '/api/v2/proposicoes/PL/5868/2026/textos') return json({ textos: null });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const first = await collectAlmgSource({ now: '2026-11-25T13:00:00.000Z' }, fetcher);
  assert.ok(first.events.some(event => event.sourceEventId === 'movement:1:2026-11-24'));
  listed = false;
  const unavailableFetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/pesquisa/direcionada')) return json({ resultado: { erro: false, noOcorrencias: 0, tamanhoPagina: 20, numPagina: Number(parsed.searchParams.get('p')), listaItem: [] } });
    if (parsed.pathname === '/api/v2/proposicoes/PL/5868/2026') throw new Error('Fonte temporariamente indisponível');
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const unavailable = await collectAlmgSource({ now: '2026-11-26T13:00:00.000Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, unavailableFetcher);
  assert.match(unavailable.warning, /baseline preservado/i);
  movementHistory = [
    ...movementHistory,
    { passo: 2, data: '2026-11-26', local: 'Comissão B', historico: 'Parecer recebido.' },
    { passo: 3, data: '2026-11-27', local: 'Comissão C', historico: 'Parecer aprovado.' },
  ];
  const second = await collectAlmgSource({ now: '2026-11-28T13:00:00.000Z', state: { sourceCheckpoint: unavailable.sourceCheckpoint } }, fetcher);
  assert.ok(requests.some(url => url.pathname === '/api/v2/proposicoes/PL/5868/2026'));
  assert.deepEqual(second.events.map(event => event.sourceEventId), ['movement:2:2026-11-26', 'movement:3:2026-11-27']);
  assert.deepEqual(second.events.map(event => event.subjectId), ['PL.5868/2026', 'PL.5868/2026']);
  assert.deepEqual(second.events.map(event => event.occurredOn), ['2026-11-26', '2026-11-27']);
  const quiet = await collectAlmgSource({ now: '2026-11-29T13:00:00.000Z', state: { sourceCheckpoint: second.sourceCheckpoint } }, fetcher);
  assert.deepEqual(quiet.events, []);
});

test('ALMG reproduz PL 5868/2026 e mantém datas históricas sem horário inventado', async () => {
  const requests = [];
  const ementa = 'Institui a política estadual de comunicação humanizada da suspeita e da confirmação do diagnóstico de condições genéticas.';
  const history = [
    { passo: 1, data: '2026-06-30', local: 'Plenário', historico: 'Proposição recebida em Plenário.' },
    { passo: 2, data: '2026-07-02', local: 'Comissão de Constituição e Justiça', historico: 'Proposição recebida na comissão.' },
    { passo: 3, data: '2026-08-18', local: 'Comissão de Constituição e Justiça', historico: 'Primeiro turno.' },
  ];
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname.endsWith('/pesquisa/direcionada')) {
      return json({ resultado: {
        erro: false,
        noOcorrencias: 1,
        tamanhoPagina: 20,
        numPagina: 1,
        listaItem: [{ siglaTipoProjeto: 'PL', numero: '5868', ano: '2026', dataPublicacao: '2026-07-02', ementa }],
      } });
    }
    if (parsed.pathname === '/api/v2/proposicoes/PL/5868/2026') {
      return json({ resultado: { listaItem: [{
        siglaTipoProjeto: 'PL',
        numero: '5868',
        ano: '2026',
        codigo: 'PL.20260586801',
        dataPublicacao: '2026-07-02',
        dataUltimaAcao: '2026-08-18',
        ementa,
        listaHistoricoTramitacoes: history,
      }] } });
    }
    if (parsed.pathname === '/api/v2/proposicoes/PL/5868/2026/textos') {
      return json({ textos: { textoOriginal: {
        codigo: 'PL.20260586801',
        dataPublicacao: '2026-07-02',
        formatoTexto: 'text/html',
        texto: '<!DOCTYPE html><html><body><p>Projeto de Lei nº 5.868/2026. Institui a Política Estadual de Comunicação Humanizada da suspeita e da confirmação do diagnóstico.</p></body></html>',
      } } });
    }
    throw new Error(`Rota inesperada ${parsed.href}`);
  };

  const result = await collectAlmgSource({
    now: '2026-11-25T13:00:00.000Z',
    state: { baselineAt: '2026-07-02T08:00:00.000Z' },
  }, fetcher);

  assert.equal(result.status, 'partial');
  const listUrls = requests.filter(url => url.pathname.endsWith('/pesquisa/direcionada'));
  assert.ok(listUrls.some(url => url.searchParams.get('ini') === '20260702' && url.searchParams.get('fim') === '20261124'));
  assert.ok(listUrls.some(url => url.searchParams.get('ini') === '20261125' && url.searchParams.get('fim') === '20261125'));
  const proposal = result.events.find(event => event.sourceEventId === 'proposal:PL.20260586801');
  assert.ok(proposal);
  assert.match(proposal.body, /comunicação humanizada/i);
  assert.equal(proposal.occurredOn, '2026-07-02');
  assert.equal(proposal.occurredAt, undefined);
  const movement = result.events.find(event => event.sourceEventId === 'movement:3:2026-08-18');
  assert.ok(movement);
  assert.equal(movement.occurredOn, '2026-08-18');
  assert.equal(movement.occurredAt, undefined);
});

test('CLDF preserva a lista paginada como parcial quando detalhe, tramitações e documentos faltam', async () => {
  const requests = [];
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(url);
    requests.push({ url: parsed, init });
    if (parsed.pathname.endsWith('/proposicao/filter')) {
      assert.equal(init.method, 'POST');
      const filter = JSON.parse(init.body);
      assert.equal(filter.dataInicio, '2021-03-30');
      assert.equal(filter.dataFim, '2021-03-30');
      const page = Number(parsed.searchParams.get('page'));
      return json({
        content: [page === 0 ? {
          id: 1621,
          tipoProposicao: 'Projeto de Lei',
          siglaNumeroAno: 'PL 1843/2021',
          descricaoProposicao: '1843/2021 - Projeto de Lei',
          ementa: 'Institui memorial em tributo às vítimas da COVID-19.',
          dataLeitura: '2021-03-30',
        } : {
          id: 1622,
          tipoProposicao: 'Projeto de Lei',
          siglaNumeroAno: 'PL 1844/2021',
          descricaoProposicao: '1844/2021 - Projeto de Lei',
          ementa: 'Dispõe sobre serviço público.',
          dataLeitura: '2021-03-30',
        }],
        totalElements: 2,
        totalPages: 2,
        size: 1,
        number: page,
      });
    }
    if (/\/proposicao\/162[12]$/.test(parsed.pathname)) return json([]);
    return json({ error: 'Not Found' }, 404);
  };
  const result = await collectClDfSource({
    now: '2021-03-30T13:00:00.000Z',
    state: { baselineAt: '2021-03-30T08:00:00.000Z' },
  }, fetcher, { pageSize: 1 });
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /CLDF.*detalhe.*tramitaç/i);
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].subjectId, '1621');
  assert.match(result.events[0].body, /memorial em tributo/);
  assert.equal(result.events[0].occurredOn, '2021-03-30');
  assert.equal(result.events[0].occurredAt, undefined);
  assert.ok(requests.some(({ url }) => url.pathname.endsWith('/proposicao/1621/tramitacoes')));
  assert.ok(requests.some(({ url }) => url.pathname.endsWith('/proposicao/1621/documentos')));
  assert.deepEqual(requests.filter(({ url }) => url.pathname.endsWith('/proposicao/filter')).map(({ url }) => url.searchParams.get('page')), ['0', '1']);
});
