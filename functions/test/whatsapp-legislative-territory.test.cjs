const assert = require('node:assert/strict');
const { test } = require('node:test');
const { legislativeSuggestionQuestion, legislativeSuggestionAnswer } = require('../lib/whatsapp-legislative');
const { asksVoteOrigin, personalVoteOriginFollowUp, voteOriginAnswer } = require('../lib/whatsapp-vote-origin');
const { electionSubject } = require('../lib/whatsapp-election');

test('pedido do WhatsApp extrai tema e consulta as fontes antes da sugestão', async () => {
  assert.deepEqual(legislativeSuggestionQuestion('Precisava que você me sugerisse um projeto de lei pro tema celular'), {topic:'celular'});
  assert.deepEqual(legislativeSuggestionQuestion('Sugira um projeto de lei sobre atenção à saúde.'), {topic:'atenção à saúde'});
  assert.equal(legislativeSuggestionQuestion('quais pesquisas legislativas estão salvas?'), undefined);
  assert.deepEqual(legislativeSuggestionQuestion('Pode sugerir um projeto de lei?'), {});
  assert.deepEqual(legislativeSuggestionQuestion('celular nas escolas', true), {topic:'celular nas escolas'});
  assert.equal(legislativeSuggestionQuestion('meus votos por município', true), undefined);
  const source = {id:'camara-1',title:'PL 1/2025',source:'Câmara',url:'https://www.camara.leg.br/propostas-legislativas/1'};
  const response = await legislativeSuggestionAnswer('celular', async (topic) => {
    assert.equal(topic,'celular');
    return {rows:[source], sources:[{source:'Câmara',status:'ok'},{source:'Senado',status:'error'}]};
  }, async ({rows}) => {
    assert.deepEqual(rows,[source]);
    return {ideas:[{title:'Ideia preliminar',gap:'Hipótese',proposal:'Proposta',differences:'Comparação',review:'Verificação',evidenceIds:[source.id]}]};
  });
  assert.match(response,/PL 1\/2025/);
  assert.match(response,/Cobertura parcial: Senado/);
  assert.match(response,/não comprova ineditismo/);
});

test('continuação mantém o candidato pessoal e reconhece a grafia do usuário', () => {
  assert.equal(asksVoteOrigin('De quais municípios vieram os votos?'),true);
  assert.equal(personalVoteOriginFollowUp('De quais municípios vieram os votos?',true,false),true);
  assert.equal(personalVoteOriginFollowUp('Os meu votos nessa eleições',true,true),true);
  assert.equal(electionSubject('Os meu votos nessa eleições'),'personal');
  assert.equal(personalVoteOriginFollowUp('De quais municípios vieram os votos da Celina Leão?',true,true),false);
  assert.equal(asksVoteOrigin('Quais municípios foram beneficiados por emendas?'),false);
});

const candidate = (number, name, votes, sequence = number) => ({n:number,nmu:name,vap:String(votes),sqcand:sequence});
const race = (scope, office, rows) => ({ele:'6259',t:'1',cdabr:scope,carg:[{cd:String(office),agr:[{par:[{cand:rows}]}]}]});
const response = (data) => ({ok:true,json:async()=>data});

test('origem pessoal usa número e sequência, preserva ordenação e falta de dados', async () => {
  const result = await voteOriginAnswer('De quais municípios vieram os votos?', {
    personal:true, tenant:{tseUf:'RO',tseOfficeCode:'5',tseCandidateNumber:'123',tseCandidateSequence:'123'},
  }, async (url) => {
    if(url.includes('/config/'))return response({abr:[{cd:'ro',mu:[{cd:'00001',nm:'A'},{cd:'00002',nm:'B'},{cd:'00003',nm:'C'}]}]});
    if(url.includes('ro00001'))return response(race('00001',5,[candidate('123','FERNANDO MÁXIMO',140)]));
    if(url.includes('ro00002'))return response(race('00002',5,[candidate('123','FERNANDO MÁXIMO',700)]));
    if(url.includes('ro00003'))return response(race('00003',5,[candidate('123','Outra pessoa',999,'456')]));
    return response(race('ro',5,[candidate('123','FERNANDO MÁXIMO',840),candidate('456','OUTRO',110)]));
  });
  assert.match(result.body,/FERNANDO MÁXIMO/);
  assert.match(result.body,/2 de 3 locais/);
  assert.match(result.body,/1\. B · 700 votos/);
  assert.match(result.body,/Consulta parcial: 1 locais/);
  assert.doesNotMatch(result.body,/999/);
});

test('resultado público de candidata do DF usa as RAs do painel e informa votos sem RA', async () => {
  const result = await voteOriginAnswer('De quais RAs vieram os votos de Celina Leão para governadora no DF?', {personal:false}, async (url) => {
    if(url.endsWith('/tse-df-ra-2026.json'))return response({turn:1,candidates:{'3-11':{candidateName:'CELINA LEÃO',unmappedVotes:20,regions:[{ra:'CEILÂNDIA',votes:810}]}}});
    return response(race('df',3,[candidate('11','CELINA LEÃO',830),candidate('12','OUTRA CANDIDATA',200)]));
  });
  assert.match(result.body,/CEILÂNDIA · 810 votos/);
  assert.match(result.body,/20 votos do DF sem associação/);
  assert.doesNotMatch(result.body,/OUTRA CANDIDATA/);
});
