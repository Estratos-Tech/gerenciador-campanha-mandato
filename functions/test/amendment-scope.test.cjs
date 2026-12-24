const {test}=require('node:test');
const assert=require('node:assert/strict');
const scope=require('../lib/amendment-scope');
const catalog='https://dadosabertos.camara.leg.br/arquivos/legislaturas/json/legislaturas.json';
const term={idLegislatura:57,dataInicio:'2023-02-01',dataFim:'2027-01-31'};
const reply=x=>new Response(JSON.stringify(x));
test('context loads from official history and catalog when REST detail routes are unavailable',async()=>{
 const old=global.fetch,calls=[];
 global.fetch=async url=>{calls.push(String(url));
  if(String(url)===catalog)return reply({dados:[term]});
  if(String(url).endsWith('/historico'))return reply({dados:[{id:991001,idLegislatura:57,nome:'Nome anterior',dataHora:'2023-02-01'},{id:991001,idLegislatura:57,nome:'Nome oficial',dataHora:'2026-04-01'}],links:[]});
  if(String(url).endsWith('/loa/emendas'))return new Response('<select id="parameter__ano"><option value="2024||1"><option value="2025||2"><option value="2026||3"><option value="2027||4"></select>');
  return new Response('upstream request timeout',{status:504});
 };
 try{const r=await scope.clientMandates({source:'camara',id:'991001',name:'Cliente'});assert.equal(r.name,'Nome oficial');assert.deepEqual(r.terms,[{id:57,start:term.dataInicio,end:term.dataFim}]);assert.deepEqual(r.years,[2026,2025,2024]);assert.ok(!calls.some(u=>u.includes('/api/v2/legislaturas/')||u.endsWith('/deputados/991001')));}finally{global.fetch=old;}
});
test('official catalog cannot introduce missing, ambiguous or invalid legislature dates',async()=>{
 const old=global.fetch;
 try{for(const dados of [[],[term,term],[{...term,dataFim:'2022-01-01'}],[{...term,dataInicio:'not-a-date'}]]){
  global.fetch=async()=>reply({dados});await assert.rejects(scope.officialTerms([57]),/não confirmadas/);
 }}finally{global.fetch=old;}
});
test('source failure has an actionable message and never invents dates',async()=>{
 const old=global.fetch;global.fetch=async()=>new Response('timeout',{status:504});
 try{await assert.rejects(scope.officialTerms([57]),/Câmara dos Deputados: catálogo oficial.*indisponível/);}finally{global.fetch=old;}
});
test('history from another deputy or incomplete pagination still fails closed',async()=>{
 const old=global.fetch;
 try{for(const history of [{dados:[{id:999,idLegislatura:57}],links:[]},{dados:[{id:991002,idLegislatura:57}],links:[{rel:'next'}]}]){
  global.fetch=async url=>String(url).endsWith('/historico')?reply(history):new Response('<select id="parameter__ano"><option value="2026||3"></select>');
  await assert.rejects(scope.clientMandates({source:'camara',id:'991002',name:'Cliente'}),/divergente|incompleto/);
 }}finally{global.fetch=old;}
});
test('materialized context only accepts uniquely verified scopes for the confirmed deputy and author', () => {
 const identity = { source: 'camara', id: '991001', name: 'Nome oficial', budgetAuthorCode: '4360' };
 const verified = (year, overrides = {}) => ({
  year, authorCode: '4360', scope: 'a'.repeat(64), verified: true, ...overrides,
 });
 const scopes = [
  verified(2026), verified(2025), verified(2024, { authorCode: '9999' }),
  verified(2023, { verified: false }), verified(2022), verified(2022), verified(2030),
 ];
 assert.deepEqual(scope.materializedMandateContext(identity, scopes, true, '4360', 2026).years, [2026, 2025]);
 assert.throws(() => scope.materializedMandateContext(identity, scopes, false, '4360', 2026), /indisponível/);
 assert.throws(() => scope.materializedMandateContext({ ...identity, id: 'invalid' }, scopes, true, '4360', 2026), /indisponível/);
 assert.throws(() => scope.materializedMandateContext(identity, [verified(2026, { scope: '' })], true, '4360', 2026), /indisponível/);
});
