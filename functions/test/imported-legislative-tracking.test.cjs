const { test } = require('node:test');
const assert = require('node:assert/strict');
const { searchLegislativePropositions, readLegislativeProposition } = require('../lib/legislative-official/legislative-tracking');
const now = '2026-12-08T16:00:00Z';
const json = value => Response.json(value);
const proposal = { id: 123, siglaTipo: 'PL', numero: 12, ano: 2026, ementa: 'Texto sintético SUS', statusProposicao: { descricaoSituacao: 'Em tramitação', siglaOrgao: 'CSSF' } };
const movement = { sequencia: 1, dataHora: '2026-11-20T14:30', descricaoTramitacao: 'Distribuição sintética', despacho: 'Encaminhado à comissão', siglaOrgao: 'CSSF' };

test('Câmara recupera falha transitória de detalhe e histórico sem repetir fases bem-sucedidas', async () => {
 const counts={detail:0,history:0,authors:0};
 const fetcher=async input=>{
  const phase=String(input).endsWith('/tramitacoes')?'history':String(input).endsWith('/autores')?'authors':'detail';
  counts[phase]++;
  if(phase!=='authors' && counts[phase]===1) return new Response('{}',{status:503});
  return json({dados:phase==='detail'?proposal:phase==='history'?[movement]:[]});
 };
 const result=await readLegislativeProposition({house:'camara',id:'123'},fetcher,now);
 assert.equal(result.proposition.id,'123'); assert.equal(result.movements.length,1);
 assert.deepEqual(counts,{detail:2,history:2,authors:1});
});

test('Câmara não contorna Retry-After acima do prazo da consulta e informa o HTTP', async ()=>{
 let histories=0;
 const result=await readLegislativeProposition({house:'camara',id:'123'},async input=>{
  if(String(input).endsWith('/tramitacoes')) { histories++; return new Response('{}',{status:429,headers:{'retry-after':'60'}}); }
  return json({dados:String(input).endsWith('/autores')?[]:proposal});
 },now);
 assert.equal(histories,1); assert.equal(result.status,'partial');
 assert.match(result.warnings.join(' '),/HTTP 429/); assert.match(result.warnings.join(' '),/60 segundos/);
});


test('última etapa usa o campo oficial de tramitação, sem deduzir fase ou prioridade', async () => {
  const result = await readLegislativeProposition({ house: 'camara', id: '123' }, async input => json({ dados: String(input).endsWith('/autores') || String(input).endsWith('/tramitacoes') ? [] : { ...proposal, statusProposicao: { descricaoSituacao: 'Aguardando parecer', descricaoTramitacao: 'Distribuição às comissões' } } }), now);
  assert.equal(result.proposition.lastMovement, 'Distribuição às comissões');
  assert.equal(result.proposition.phase, undefined); assert.equal(result.proposition.priority, undefined);
});

test('Câmara pesquisa filtros oficiais, paginação e proveniência sem baixar inteiro teor', async () => {
  const calls = [];
  const result = await searchLegislativePropositions({ house: 'camara', type: 'PL', number: '00012', year: '2026', query: 'SUS' }, async (input, init) => {
    const url = new URL(input); calls.push(url);
    assert.equal(url.hostname, 'dadosabertos.camara.leg.br'); assert.equal(init.method, 'GET');
    assert.equal(url.searchParams.get('numero'), '12'); assert.equal(url.searchParams.get('keywords'), 'SUS');
    return json({ dados: [proposal], links: [{ rel: 'next', href: 'https://dadosabertos.camara.leg.br/api/v2/proposicoes?pagina=2' }] });
  }, now);
  assert.equal(calls.length, 1); assert.equal(result.nextPage, 2);
  assert.equal(result.rows[0].id, '123'); assert.equal(result.rows[0].title, 'PL 12/2026');
  assert.equal(result.rows[0].url, 'https://www.camara.leg.br/propostas-legislativas/123');
  assert.match(result.contentSha256, /^[a-f0-9]{64}$/); assert.equal(result.capturedAt, now);
});
test('retorno de paginação externo ou que salta páginas não é seguido nem tratado como completo', async () => {
  for (const href of ['https://attacker.test/?pagina=2', 'https://dadosabertos.camara.leg.br/api/v2/proposicoes?pagina=4']) {
    let calls = 0;
    const result = await searchLegislativePropositions({ house: 'camara', year: 2026 }, async () => { calls++; return json({ dados: [proposal], links: [{ rel: 'next', href }] }); }, now);
    assert.equal(calls, 1); assert.equal(result.nextPage, undefined); assert.equal(result.status, 'partial');
    assert.ok(result.warnings.some(text => /pagina/i.test(text)));
  }
});
test('filtros, identidade e casa inválidos são recusados antes da rede', async () => {
  const blocked = async () => { throw Error('Network must not run'); };
  for (const input of [{ house: 'https://attacker.test', year: 2026 }, { house: 'camara' }, { house: 'camara', year: 2026, page: 0 }, { house: 'camara', year: '2026&evil=1' }]) {
    await assert.rejects(searchLegislativePropositions(input, blocked, now), { code: 'invalid-argument' });
  }
  await assert.rejects(readLegislativeProposition({ house: 'senado', id: '../secret' }, blocked, now), { code: 'invalid-argument' });
});
test('Senado usa os filtros documentados e declara a ausência de paginação/total oficiais', async () => {
  const result = await searchLegislativePropositions({ house: 'senado', type: 'PL', number: '12', year: '2026', query: 'SUS' }, async input => {
    const url = new URL(input); assert.equal(url.searchParams.get('sigla'), 'PL'); assert.equal(url.searchParams.get('termo'), 'SUS');
    assert.equal(url.searchParams.has('pagina'), false);
    return json([{ id: 44, identificacao: 'PL 12/2026', sigla: 'PL', numero: '12', ano: 2026, ementa: 'Ementa sintética', situacaoAtual: 'Em comissão' }]);
  }, now);
  assert.equal(result.rows[0].id, '44'); assert.equal(result.status, 'partial'); assert.equal(result.nextPage, undefined);
  assert.ok(result.warnings.some(text => /paginação|total/i.test(text)));
  await assert.rejects(searchLegislativePropositions({ house: 'senado', year: 2026, page: 2 }, async () => { throw Error(); }, now), { code: 'invalid-argument' });
});
test('detalhe Câmara preserva movimentos oficiais, deduplica sequências e mantém lacuna de data explícita', async () => {
  const paths = [];
  const result = await readLegislativeProposition({ house: 'camara', id: '123' }, async input => {
    const url = new URL(input); paths.push(url.pathname);
    if (url.pathname.endsWith('/autores')) return json({ dados: [{ nome: 'Autoria de teste' }] });
    if (url.pathname.endsWith('/tramitacoes')) return json({ dados: [movement, movement, { sequencia: 2, descricaoTramitacao: 'Data não fornecida' }], links: [{ rel: 'self', href: input }] });
    return json({ dados: proposal });
  }, now);
  assert.equal(result.proposition.authors[0], 'Autoria de teste'); assert.equal(result.movements.length, 2);
  assert.equal(result.movements[0].date, '2026-11-20T14:30'); assert.equal(result.movements[1].date, undefined);
  assert.equal(result.status, 'partial'); assert.ok(result.warnings.some(text => /data/i.test(text)));
  assert.equal(paths.some(path => /inteiro|pdf/i.test(path)), false);
  assert.equal(result.evidence.length, 3);
});
test('falha na tramitação não apaga os metadados nem inventa ausência de movimentos', async () => {
  const result = await readLegislativeProposition({ house: 'camara', id: '123' }, async input => {
    if (String(input).endsWith('/tramitacoes')) return new Response('not-json-private-fixture', { headers: { 'content-type': 'text/html' } });
    return json({ dados: String(input).endsWith('/autores') ? [] : proposal });
  }, now);
  assert.equal(result.proposition.id, '123'); assert.equal(result.movements.length, 0); assert.equal(result.status, 'partial');
  assert.ok(result.warnings.some(text => /indispon|falh/i.test(text))); assert.doesNotMatch(JSON.stringify(result), /not-json-private/);
});
test('Senado distingue informes e transferências oficiais, preservando data recebida e sem criar etapa interna', async () => {
  const report = { id: 8, data: '2026-11-21', descricao: 'Informe sintético', colegiado: { sigla: 'CCJ', nome: 'Comissão de teste' } };
  const result = await readLegislativeProposition({ house: 'senado', id: '44' }, async () => json({
    id: 44, codigoMateria: 444, identificacao: 'PL 12/2026', sigla: 'PL', numero: '12', ano: 2026,
    conteudo: { ementa: 'Texto de teste' }, documento: { dataApresentacao: '2026-11-10', resumoAutoria: 'Autoria sintética' }, situacaoAtual: 'Em comissão',
    autuacoes: [{ nomeEnteControleAtual: 'Comissão de teste', informesLegislativos: [report, report], movimentacoes: [{ id: 8, dataEnvio: '2026-11-22T10:00', dataRecebimento: '2026-11-23T09:00', enteOrigem: { sigla: 'PLEN' }, enteDestino: { sigla: 'CCJ' } }] }],
  }), now);
  assert.equal(result.movements.length, 2); assert.equal(new Set(result.movements.map(row => row.id)).size, 2);
  assert.equal(result.movements[0].kind, 'transfer'); assert.equal(result.movements[0].receivedAt, '2026-11-23T09:00');
  assert.equal(result.proposition.url, 'https://www25.senado.leg.br/web/atividade/materias/-/materia/444');
  assert.doesNotMatch(JSON.stringify(result), /Etapa interna/);
});
test('identidade divergente, HTML ou resposta excessiva falham sem expor o corpo oficial', async () => {
  await assert.rejects(readLegislativeProposition({ house: 'camara', id: '123' }, async () => json({ dados: { ...proposal, id: 124 } }), now), { code: 'unavailable' });
  for (const response of [new Response('private-fixture', { headers: { 'content-type': 'text/html' } }), new Response('private-fixture', { headers: { 'content-type': 'application/json', 'content-length': '90000000' } })]) {
    await assert.rejects(searchLegislativePropositions({ house: 'camara', year: 2026 }, async () => response, now), error => error.code === 'unavailable' && !error.message.includes('private-fixture'));
  }
});
test('limites da lista Senado e informes sem identificador ficam explícitos como cobertura parcial', async () => {
  const result = await searchLegislativePropositions({ house: 'senado', year: 2026 }, async () => json(Array.from({ length: 205 }, (_, index) => ({ id: index + 1, identificacao: `PL ${index + 1}/2026` }))), now);
  assert.equal(result.rows.length, 200); assert.equal(result.status, 'partial'); assert.ok(result.warnings.some(text => /200/.test(text)));
  const detail = await readLegislativeProposition({ house: 'senado', id: '44' }, async () => json({ id: 44, identificacao: 'PL 12/2026', autuacoes: [{ informesLegislativos: [{ data: '2026-11-21', descricao: 'Sem ID' }] }] }), now);
  assert.equal(detail.movements.length, 0); assert.equal(detail.status, 'partial'); assert.ok(detail.warnings.some(text => /identificador/i.test(text)));
});
test('autoria malformada não derruba o detalhe e corte de texto fica declarado', async () => {
  const result = await readLegislativeProposition({ house: 'camara', id: '123' }, async input => {
    if (String(input).endsWith('/autores')) return json({ dados: [null, { nome: 'Autor sintético' }] });
    if (String(input).endsWith('/tramitacoes')) return json({ dados: [], links: [] });
    return json({ dados: { ...proposal, ementa: 'x'.repeat(13000) } });
  }, now);
  assert.deepEqual(result.proposition.authors, ['Autor sintético']); assert.equal(result.proposition.summary.length, 12000);
  assert.equal(result.status, 'partial'); assert.ok(result.warnings.some(text => /texto.*limit|limit.*texto/i.test(text)));
  assert.ok(result.warnings.some(text => /autor/i.test(text)));
});

test('datas civis do Senado com espaço preservam a hora oficial sem inventar fuso', async () => {
  const result = await readLegislativeProposition({ house: 'senado', id: '44' }, async () => json({
    id: 44, identificacao: 'RQN 23/2000', autuacoes: [{ informesLegislativos: [
      { id: 8, data: '2000-03-29 00:00:01', descricao: 'Informe sintético' },
      { id: 9, data: '2000-02-30 12:00:00', descricao: 'Data inválida' },
    ], movimentacoes: [{ id: 10, dataEnvio: '2016-03-21 14:47:46', dataRecebimento: '2016-03-22 10:02:20' }] }],
  }), now);
  assert.equal(result.movements.find(row => row.officialId === '8').date, '2000-03-29T00:00:01');
  assert.equal(result.movements.find(row => row.officialId === '10').receivedAt, '2016-03-22T10:02:20');
  assert.equal(result.movements.find(row => row.officialId === '9').date, undefined);
  assert.ok(result.warnings.some(text => /sem fuso/.test(text)));
});

test('atalho de tramitação aceita processo do Senado salvo e recusa identidade não oficial', async () => {
  const {pathToFileURL}=require('node:url');
  const {resolve}=require('node:path');
  const {propositionFromOfficialRow}=await import(pathToFileURL(resolve(__dirname,'../../frontend/src/components/screens/legislative-research/legislative-tracking-contract.js')).href);
  const row={sourceId:'senado',kind:'proposal',url:'https://legis.senado.leg.br/dadosabertos/processo?idProcesso=456'};
  assert.deepEqual(propositionFromOfficialRow(row),{house:'senado',id:'456'});
  for(const change of [
    {kind:'publication'},{sourceId:'dou'},
    {url:'https://evil.example/dadosabertos/processo?idProcesso=456'},
    {url:'https://legis.senado.leg.br/dadosabertos/processo?idProcesso=456&idProcesso=789'},
    {url:'https://legis.senado.leg.br/dadosabertos/processo?idProcesso=../456'},
    {url:'https://user:password@legis.senado.leg.br/dadosabertos/processo?idProcesso=456'},
  ]) assert.equal(propositionFromOfficialRow({...row,...change}),null);
});
