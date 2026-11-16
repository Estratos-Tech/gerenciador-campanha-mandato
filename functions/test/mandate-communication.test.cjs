const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sourceError,stfCommunication,communicationQuery,hasMention}=require('../lib/mandate-communication');
test('falhas TLS e tempo limite são explicados sem desativar validação',()=>{
 assert.match(sourceError({message:'fetch failed',cause:{code:'CERT_HAS_EXPIRED'}}),/certificado.*vencido/i);
 assert.match(sourceError({name:'TimeoutError'}),/tempo de resposta/);
 assert.equal(hasMention('O deputado Fernando Máximo apresentou a proposta.','Dr. Fernando Máximo'),true);
 assert.equal(hasMention('Fernando recebeu o valor máximo.','Fernando Máximo'),false);
});
test('STF usa API de notícias, pagina e só inclui menções nominais com link oficial',async()=>{
 const original=global.fetch;const calls=[];
 global.fetch=async url=>{
  calls.push(String(url));const page=new URL(url).searchParams.get('page');
  return Response.json(page==='1' ? [
   {id:1,date:'2026-09-15',link:'https://noticias.stf.jus.br/teste-1/',title:{rendered:'Nota'},content:{rendered:'<p>O senador Teste Nominal falou sobre o processo.</p>'}},
   {id:2,date:'2026-09-15',link:'https://noticias.stf.jus.br/teste-2/',title:{rendered:'Outro assunto'},content:{rendered:'Sem menção ao cliente.'}},
   {id:3,date:'2026-09-15',link:'https://example.org/',title:{rendered:'Teste Nominal'},content:{rendered:'Teste Nominal'}},
  ] : [{id:4,date:'2026-09-16',link:'https://noticias.stf.jus.br/teste-4/',title:{rendered:'Teste Nominal'},content:{rendered:'Texto integral institucional.'}}],{headers:{'x-wp-totalpages':'2'}});
 };
 try{
  const rows=await stfCommunication({start:'2026-09-01',end:'2026-09-30'},'Senador Teste Nominal');
  assert.equal(calls.length,2); assert.ok(calls.every(url=>url.includes('/wp/v2/postsnoticias?')));
  assert.deepEqual(rows.map(r=>r.id),['stf-1','stf-4']);
  assert.ok(rows.every(r=>r.relation==='Menção ao cliente'));
  assert.ok(rows.every(r=>r.matchSource.includes('não é transcrição')));
 }finally{global.fetch=original;}
});
test('erro em notas da Câmara mantém os registros encontrados e expõe o motivo real',async()=>{
 const original=global.fetch;
 global.fetch=async url=>{
  const path=String(url);
  if(path.includes('ListarDiscursosPlenario'))return new Response('<sessoesDiscursos/>');
  if(path.includes('/eventos?'))return Response.json({dados:[{id:900001,situacao:'Encerrada',descricaoTipo:'Audiência Pública',descricao:'Teste',dataHoraInicio:'2026-08-10T10:00:00'}],links:[]});
  if(path.includes('/comissao/agenda/'))return Response.json({AgendaReuniao:{reunioes:{}}});
  if(path.includes('/plenario/lista/discursos/'))return Response.json({DiscursosSessao:{Sessoes:{}}});
  if(path.includes('postsnoticias'))return Response.json([{id:901,date:'2026-08-10',link:'https://noticias.stf.jus.br/901/',title:{rendered:'Teste Único'},content:{rendered:'Teste Único compareceu.'}}]);
  if(path.includes('escriba'))throw Object.assign(new Error('fetch failed'),{cause:{code:'CERT_HAS_EXPIRED'}});
  throw Error('Rota inesperada '+path);
 };
 try{
  const result=await communicationQuery({name:'Teste Único',identity:{},start:'2026-08-01',end:'2026-08-30'});
  assert.equal(result.failed,1);assert.equal(result.unavailable.length,1);
  assert.match(result.unavailable[0].reason,/certificado.*vencido/i);
  assert.equal(result.rows[0].source,'STF');assert.equal(result.nextOffset,null);
 }finally{global.fetch=original;}
});
test('discursos RTF e Base64 da Câmara preservam acentos, unicode e excluem metadados',()=>{
 const {rtfSpeechText}=require('../lib/mandate-speech-text');
 const {restSpeechText,decodeSpeechXml}=require('../lib/mandate-communication');
 const rtf=String.raw`{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}{\*\generator Oculto;}Fernando M\'e1ximo\par Sa\u250?de e educa\'e7\'e3o.}`;
 const text=rtfSpeechText(rtf);
 assert.equal(text,'Fernando Máximo\nSaúde e educação.');
 assert.equal(restSpeechText(Buffer.from(rtf).toString('base64')),text);
 assert.equal(decodeSpeechXml('<sessao><discursoRTFBase64>'+Buffer.from(rtf).toString('base64')+'</discursoRTFBase64></sessao>'),text);
});

test('notas do Senado preservam oradores, continuação e menções sem trocar o autor',()=>{
 const {senateNoteSections}=require('../lib/mandate-communication');
 const sections=senateNoteSections(JSON.stringify({notasTaquigraficas:{quartos:[
  {codigo:1,itens:{nomeOrador:'Maria Silva'},texto:'A SRA. MARIA SILVA (Partido - UF) – Cito Fernando Máximo.'},
  {codigo:2,itens:{nomeOrador:'Maria Silva'},texto:'Continuação da mesma fala.'},
  {codigo:3,itens:[{nomeOrador:'Fernando Máximo'},{nomeOrador:'José Silva'}],texto:'O SR. FERNANDO MÁXIMO (Partido - UF) – Minha fala.\nO SR. JOSÉ SILVA (Partido - UF) – Outra fala.'}
 ]}}));
 assert.deepEqual(sections.map(r=>r.author),['MARIA SILVA','FERNANDO MÁXIMO','JOSÉ SILVA']);
 assert.match(sections[0].text,/Continuação/);
 assert.ok(!sections[1].text.includes('Outra fala'));
});
test('comissões do Senado são consultadas em intervalos de até 30 dias e sem reuniões privadas',async()=>{
 const original=global.fetch,calls=[];
 global.fetch=async url=>{
  const path=String(url);calls.push(path);
  if(path.includes('ListarDiscursosPlenario'))return new Response('<sessoesDiscursos/>');
  if(path.includes('/eventos?'))return Response.json({dados:[],links:[]});
  if(path.includes('/plenario/lista/discursos/'))return Response.json({DiscursosSessao:{Sessoes:{}}});
  if(path.includes('postsnoticias'))return Response.json([]);
  if(path.includes('/comissao/agenda/'))return Response.json({AgendaReuniao:{reunioes:{reuniao:[
   {codigo:777001,realizada:'true',secreta:'false',dataInicio:'2026-05-20',colegiadoCriador:{sigla:'CDH'}},
   {codigo:777002,realizada:'true',secreta:'true',dataInicio:'2026-05-20'}
  ]}}});
  if(path.endsWith('/taquigrafia/notas/reuniao/777001'))return Response.json({notasTaquigraficas:{quartos:[{codigo:1,itens:{nomeOrador:'Maria Silva'},texto:'A SRA. MARIA SILVA (Partido - UF) – Cito Teste Senado Isolado.'}]}});
  throw Error('Rota inesperada '+path);
 };
 try{
  const result=await communicationQuery({name:'Teste Senado Isolado',identity:{},start:'2026-05-01',end:'2026-06-01'});
  assert.equal(result.rows.length,1);assert.equal(result.rows[0].source,'Senado');
  assert.equal(result.rows[0].relation,'Menção ao cliente');
  assert.equal(result.rows[0].author,'MARIA SILVA');assert.equal(result.total,1);
  assert.equal(result.unavailable.length,0);
  assert.ok(calls.some(url=>url.includes('/comissao/agenda/20260501/20260530.json')));
  assert.ok(calls.some(url=>url.includes('/comissao/agenda/20260531/20260601.json')));
  assert.ok(!calls.some(url=>url.endsWith('/777002')));
 }finally{global.fetch=original;}
});
