const test = require('node:test');
const assert = require('node:assert/strict');
const {electionSubject, electionPeriod, presidentialResults} = require('../lib/whatsapp-election');
const {consultationCatalog} = require('../lib/whatsapp-conversation');
const {modules} = require('../lib/whatsapp-assistant-core');

test('Presidência 2026 não cai no resultado pessoal, mesmo após consulta pessoal', () => {
 assert.equal(electionSubject('Me passa o resultado das eleições de 2026 para a presidência', 'personal'), 'presidency');
 assert.equal(electionSubject('Qual é o meu resultado eleitoral de 2026?'), 'personal');
 assert.equal(electionSubject('Resultado eleitoral de 2026'), 'clarify');
 assert.equal(electionSubject('Resultado do Lula'), undefined);
 assert.equal(electionSubject('E no segundo turno?', 'presidency'), 'presidency');
 assert.equal(electionPeriod('resultado para presidente no DF').territorial, true);
 assert.equal(electionPeriod('resultado das eleições de 2026 para a presidência').territorial, false);
});

test('consulta presidencial usa somente a fonte nacional do turno pedido', async () => {
 const answer = await presidentialResults(1, false, async url => {
  assert.match(url, /6257\/dados\/br\/br-c0001-e006257-u\.json$/);
  return Response.json({ele:'6257', t:'1', cdabr:'br', carg:[{cd:'1',agr:[{par:[{sg:'ABC',cand:[{nmu:'Candidata A',vap:'12345',pvap:'25,00'}]}]}]}]});
 });
 assert.match(answer, /Presidência.*2026/);
 assert.match(answer, /Candidata A.*12\.345 votos/);
 const wrongScope = await presidentialResults(2, false, async () => Response.json({ele:'6258',t:'2',cdabr:'ro'}));
 assert.match(wrongScope, /indisponível/);
});

test('catálogo cobre cada módulo e respeita permissões e cobertura da versão', () => {
 for (const module of modules) assert.match(consultationCatalog([module]), new RegExp('^- '+module+':','m'));
 assert.match(consultationCatalog(['mapa'], true), /representantes por estado/);
 assert.doesNotMatch(consultationCatalog(['agenda']), /^- (financeiro|pagamentos):/m);
});


test('entende deputados por Minas, distingue cargo e reaproveita o cargo se a pessoa informar só o estado', async () => {
 const {stateElectionQuestion,stateElectionAnswer}=require('../lib/whatsapp-election');
 const query=stateElectionQuestion('E deputados por Minas?');
 assert.deepEqual(query,{office:6,uf:'mg',year:2026,electedOnly:true});
 assert.equal(stateElectionQuestion('Quais deputados estaduais por Minas Gerais?').office,7);
 assert.equal(stateElectionQuestion('Deputados estaduais do DF').office,8);
 assert.equal(stateElectionQuestion('E em Goiás?',query).uf,'go');
 assert.equal(stateElectionQuestion('Minas',stateElectionQuestion('Quem são os deputados estaduais?')).office,7);
 assert.equal(stateElectionQuestion('Quais são as propostas dos deputados por Minas?'),undefined);
 const reply=await stateElectionAnswer(query,async url=>{
  assert.match(url,/mg-c0006-e006259-u\.json$/);
  return Response.json({ele:'6259',t:'1',cdabr:'mg',carg:[{cd:'6',agr:[{par:[{sg:'ABC',cand:[{nmu:'Eleita A',vap:'12000',st:'Eleito por QP'},{nmu:'Suplente B',vap:'10000',st:'Suplente'}]}]}]}]});
 });
 assert.match(reply,/Deputados federais · Minas Gerais/);
 assert.match(reply,/Eleita A.*12\.000 votos/);
 assert.doesNotMatch(reply,/Suplente B/);
});

test('correção e pedido de dois cargos consultam estadual e federal sem repetir a pergunta',()=>{
 const {stateElectionQuestion}=require('../lib/whatsapp-election');
 const previous=stateElectionQuestion('Queria consultar os deputados distritais e federais eleitos por minas');
 assert.deepEqual(previous,{office:7,additionalOffice:6,uf:'mg',year:2026,electedOnly:true});
 assert.deepEqual(stateElectionQuestion('Então estaduais e federais por minas',previous),previous);
 assert.deepEqual(stateElectionQuestion('Quais foram eleitos, com quantos votos e qual partido',previous),previous);
});

test('reproduz a conversa real: ranking nacional, confirmação e governador no df',()=>{
 const {stateElectionQuestion}=require('../lib/whatsapp-election');
 const mg=stateElectionQuestion('Quais deputados estaduais e federais foram eleitos por Minas Gerais em 2026?');
 const national=stateElectionQuestion('Quais os 10 federais eleitos com mais votos no Brasil?',mg);
 assert.deepEqual(national,{office:6,uf:'br',year:2026,electedOnly:true,limit:10});
 assert.deepEqual(stateElectionQuestion('Sim',national),national);
 const governor=stateElectionQuestion('Como foi a eleição pra governador no df?',national);
 assert.equal(governor.office,3);assert.equal(governor.uf,'df');assert.equal(governor.electedOnly,false);
 assert.equal(stateElectionQuestion('Df',governor).uf,'df');
 assert.equal(stateElectionQuestion('e o governador?',mg).uf,'mg');
 assert.equal(stateElectionQuestion('os federais mais votados',mg).office,6);
 assert.equal(stateElectionQuestion('os federais mais votados',mg).electedOnly,false);
});

test('aceita cada UF em minúsculas, maiúsculas e resposta curta',()=>{
 const {stateElectionQuestion}=require('../lib/whatsapp-election');
 const previous=stateElectionQuestion('Como foi a eleição para governador?');
 for(const uf of 'ac al ap am ba ce df es go ma mt ms mg pa pb pr pe pi rj rn rs ro rr sc sp se to'.split(' ')){
  for(const value of [uf,uf.toUpperCase(),uf[0].toUpperCase()+uf.slice(1)]){
   assert.equal(stateElectionQuestion(`Como foi a eleição pra governador no ${value}?`).uf,uf);
   assert.equal(stateElectionQuestion(value,previous).uf,uf);
  }
 }
 assert.equal(stateElectionQuestion('Se possível, os deputados mais votados?').uf,undefined);
});

test('ranking nacional ordena todas UFs e falha fechado se uma estiver indisponível',async()=>{
 const {stateElectionAnswer}=require('../lib/whatsapp-election');let count=0;
 const response=async url=>{count++;const uf=url.match(/dados\/([a-z]+)\//)[1];return Response.json({ele:'6259',t:'1',cdabr:uf,carg:[{cd:'6',agr:[{par:[{sg:'ABC',cand:[{nmu:uf.toUpperCase(),vap:uf==='mg'?'999999':'100',st:'Eleito por QP'},{nmu:'SUPLENTE',vap:'9999999',st:'Suplente'}]}]}]}]});};
 const q={office:6,uf:'br',year:2026,electedOnly:true,limit:10};
 const answer=await stateElectionAnswer(q,response);
 assert.equal(count,27);assert.match(answer,/1\. MG.*999\.999 votos/);assert.match(answer,/27 UFs/);assert.doesNotMatch(answer,/SUPLENTE/);
 assert.equal(answer.split('\n').filter(r=>/^\d+\./.test(r)).length,10);
 const partial=await stateElectionAnswer(q,async url=>url.includes('/sp/')?new Response('',{status:503}):response(url));
 assert.match(partial,/Não consegui fechar.*SP/);assert.doesNotMatch(partial,/1\. MG/);
});

test('governador sem turno inclui o segundo quando TSE registra disputa',async()=>{
 const {stateElectionAnswer}=require('../lib/whatsapp-election');const calls=[];
 const answer=await stateElectionAnswer({office:3,uf:'df',year:2026,electedOnly:false},async url=>{
  const t=url.includes('/6260/')?'2':'1';calls.push(t);
  return Response.json({ele:t==='2'?'6260':'6259',t,cdabr:'df',carg:[{cd:'3',agr:[{par:[{sg:'ABC',cand:[{nmu:'Candidata',vap:'1234',st:t==='2'?'Eleito':'2º turno'}]}]}]}]});
 });
 assert.deepEqual(calls,['1','2']);assert.match(answer,/1º turno/);assert.match(answer,/2º turno/);
});

test('AI election plan is strict and public, without arbitrary URL or tenant',async()=>{
 const {readStateElectionPlan,resolveStateElection}=require('../lib/whatsapp-election');
 assert.equal(readStateElectionPlan(JSON.stringify({kind:'stateElection',office:6,uf:'xx'})),undefined);
 assert.equal(readStateElectionPlan(JSON.stringify({kind:'stateElection',office:6,uf:'mg',tenantId:'other'})),undefined);
 assert.equal(readStateElectionPlan(JSON.stringify({kind:'stateElection',office:6,uf:'mg',limit:1000})),undefined);
 const q=await resolveStateElection('votação para governdor em minas',undefined,async()=>JSON.stringify({kind:'stateElection',office:3,uf:'mg'}));
 assert.equal(q.office,3);assert.equal(q.uf,'mg');
 assert.equal(await resolveStateElection('mostre despesas',undefined,()=>{throw Error('No AI');}),undefined);
});
test('elected governor still consults runoff even without winners in first round',async()=>{
 const {stateElectionAnswer}=require('../lib/whatsapp-election');let calls=0;
 const answer=await stateElectionAnswer({office:3,uf:'df',year:2026,electedOnly:true},async url=>{calls++;const second=url.includes('/6260/');return Response.json({ele:second?'6260':'6259',t:second?'2':'1',cdabr:'df',carg:[{cd:'3',agr:[{par:[{sg:'ABC',cand:[{nmu:'Vencedora',vap:'100',st:second?'Eleito':'2º turno'}]}]}]}]});});
 assert.equal(calls,2);assert.match(answer,/Vencedora/);
});
test('validated planner retries invalid JSON, keeps year/beneficiary and rejects unauthorized plans',async()=>{
 const {validatedConsultationChoice}=require('../lib/whatsapp-conversation');let calls=0;
 const q=await validatedConsultationChoice('Emendas destinadas a Porto Velho em 2025',null,['emendas'],async()=>++calls===1?'bad':JSON.stringify({module:'emendas',search:'Porto Velho'}));
 assert.deepEqual(JSON.parse(q),{module:'emendas',beneficiary:'Porto Velho',year:2025});assert.equal(calls,2);
 assert.equal(await validatedConsultationChoice('financeiro',null,['agenda'],async()=>JSON.stringify({module:'financeiro'})),null);
 const follow=await validatedConsultationChoice('E 2024?',{module:'emendas',rp:'RP7',year:2025},['emendas'],async()=>JSON.stringify({followUp:true,query:{module:'emendas',year:2024}}));
 assert.equal(JSON.parse(follow).rp,'RP7');
});

test('municipais preservam cidade, UF e ano e distinguem cargos',()=>{
 const {stateElectionQuestion}=require('../lib/whatsapp-election');
 let q=stateElectionQuestion('Prefeito e vereadores de Barras PI em 2024');
 assert.equal(q.office,11);assert.equal(q.additionalOffice,13);assert.equal(q.municipality,'BARRAS');assert.equal(q.uf,'pi');
 q=stateElectionQuestion('E em 2020?',q);assert.equal(q.year,2020);assert.equal(q.municipality,'BARRAS');
 assert.equal(stateElectionQuestion('Barras PI',stateElectionQuestion('vereadores em 2024')).municipality,'BARRAS');
 assert.equal(stateElectionQuestion('prefeitos de Barras PI',stateElectionQuestion('deputados MG 2026')).year,2024);
 assert.equal(stateElectionQuestion('Como estão as emendas?',q),undefined);
});
test('histórico consulta somente o ano pedido e informa cobertura real',async()=>{
 const {stateElectionAnswer}=require('../lib/whatsapp-election');
 const a=await stateElectionAnswer({office:6,uf:'mg',year:2022,electedOnly:false},async url=>{
 assert.match(url,/2022\/mg.json$/);return Response.json({year:2022,rows:[{name:'Pessoa histórica',office:'Deputado federal',party:'ABC',status:'Eleito'}],source:'https://dadosabertos.tse.jus.br/'});
 });assert.match(a,/Pessoa histórica/);assert.match(a,/somente eleitos/);assert.doesNotMatch(a,/2026/);
 const wrong=await stateElectionAnswer({office:6,uf:'mg',year:2022,electedOnly:false},async()=>Response.json({year:2026,rows:[]}));assert.match(wrong,/Não consegui consultar/);
});
test('municipal 2024 consulta código da cidade e votos reais; prefeito e vereador separados',async()=>{
 const {stateElectionQuestion,stateElectionAnswer}=require('../lib/whatsapp-election');
 const {resolveElectionCity}=require('../lib/whatsapp-election-history');const city=resolveElectionCity('Barras','pi');let urls=[];
 const result=await stateElectionAnswer(stateElectionQuestion('Prefeito e vereadores de Barras PI 2024'),async url=>{
 urls.push(url);const office=url.includes('c0011')?'11':'13';assert.match(url,new RegExp('pi'+city.tse+'-c00'+office));
 return Response.json({ele:'619',t:'1',cdabr:city.tse,carg:[{cd:office,agr:[{par:[{sg:'ABC',cand:[{nmu:'PESSOA '+office,vap:'1234',st:'Eleito'}]}]}]}]});
 });assert.equal(urls.length,2);assert.match(result,/PESSOA 11/);assert.match(result,/PESSOA 13/);assert.match(result,/1.234 votos/);
});
test('município ausente e ano incompatível nunca viram resultado pessoal',async()=>{
 const {stateElectionAnswer}=require('../lib/whatsapp-election');const noFetch=()=>{throw Error('should not call');};
 assert.match(await stateElectionAnswer({office:13,uf:'pi',year:2024,electedOnly:true},noFetch),/Qual município/);
 assert.match(await stateElectionAnswer({office:13,uf:'pi',municipality:'Barras',year:2026,electedOnly:true},noFetch),/não houve eleição ordinária/);
});
