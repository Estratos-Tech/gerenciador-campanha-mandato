const {test}=require('node:test');const assert=require('node:assert/strict');
const {topicInput,authorInput,lawReferences,officialUrl,parseAnalysis}=require('../lib/legislative-research-core');
test('tema e links oficiais rejeitam entrada inválida',()=>{assert.throws(()=>topicInput(''));assert.throws(()=>topicInput('a'.repeat(151)));assert.equal(topicInput(' autismo '),'autismo');assert.equal(officialUrl('https://camara.leg.br.evil.com/x'),undefined);assert.equal(officialUrl('javascript:alert(1)'),undefined);assert.ok(officialUrl('https://www.camara.leg.br/x'));});
test('nome de autor digitado é validado para consulta oficial',()=>{assert.equal(authorInput(' Maria Silva '),'Maria Silva');assert.throws(()=>authorInput('a'));assert.throws(()=>authorInput('Maria "Silva"'));assert.throws(()=>authorInput('a'.repeat(121)));});
test('referências de leis extraídas por número e ano, sem inventar',()=>{assert.deepEqual(lawReferences([{summary:'Altera a Lei nº 12.764, de 27 de dezembro de 2012, e a Lei 13.257/2016.'}]),[{number:'12764',year:'2012'},{number:'13257',year:'2016'}]);});
test('IA não pode citar documentos fora da pesquisa',()=>{const idea={title:'T',gap:'G',proposal:'P',differences:'D',review:'R',evidenceIds:['camara-1']};assert.equal(parseAnalysis(JSON.stringify({ideas:[idea]}),[{id:'camara-1'}]).ideas.length,1);assert.throws(()=>parseAnalysis(JSON.stringify({ideas:[idea]}),[{id:'camara-2'}]));assert.throws(()=>parseAnalysis('{"ideas":[]}',[]));});

test('rejeita rótulo genérico no lugar da descrição da lacuna',()=>{
 const idea={title:'Acesso escolar',gap:'Hipótese de lacuna.',proposal:'P',differences:'D',review:'R',evidenceIds:['camara-1']};
 assert.throws(()=>parseAnalysis(JSON.stringify({ideas:[idea]}),[{id:'camara-1'}]),/não descreveu a lacuna/);
});

test('metadados oficiais mantêm a data civil e o órgão, sem usar data de captura ou inventar valores', () => {
 const {officialEvidenceMetadata} = require('../lib/legislative-research-core');
 assert.deepEqual(officialEvidenceMetadata({dataApresentacao: '2026-12-10T23:30:00-03:00', statusProposicao: {siglaOrgao: 'CSSF'}}), {date: '2026-12-10', organ: 'CSSF'});
 assert.deepEqual(officialEvidenceMetadata({documento: {dataApresentacao: '2026-12-11 08:00:00'}, autuacoes: [{nomeEnteControleAtual: 'CAS'}, {nomeEnteControleAtual: 'CAS'}]}), {date: '2026-12-11', organ: 'CAS'});
 assert.deepEqual(officialEvidenceMetadata({dataApresentacao: '2026-02-30', capturedAt: '2026-12-10', statusProposicao: {siglaOrgao: {name: 'CSSF'}}}), {});
 assert.deepEqual(officialEvidenceMetadata({}), {});
});
