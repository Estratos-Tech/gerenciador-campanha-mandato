const {test}=require('node:test'),assert=require('node:assert/strict');const {parseQuery,filterConsultation}=require('../lib/whatsapp-query');
test('consulta executiva aceita exercício e formato e rejeita filtros sem suporte',()=>{
 const query={module:'emendas',view:'executive',year:2026};
 assert.deepEqual(parseQuery(JSON.stringify(query),['emendas']),query);
 for(const extra of [{rp:'RP6'},{beneficiary:'entidade'},{execution:'paid'},{tenantId:'outro'}])
  assert.equal(parseQuery(JSON.stringify({...query,...extra}),['emendas']),null);
 assert.equal(parseQuery(JSON.stringify(query),['financeiro']),null);
 assert.deepEqual(parseQuery(JSON.stringify({module:'emendas',view:'executive',years:[2025,2026]}),['emendas']),
  {module:'emendas',view:'executive',years:[2025,2026]});
 for(const years of [[],[2025,2025],['2025'],[2008],[3000]]){
  assert.equal(parseQuery(JSON.stringify({module:'emendas',view:'executive',years}),['emendas']),null);
 }
 assert.equal(parseQuery(JSON.stringify({...query,years:[2025]}),['emendas']),null);
 assert.equal(parseQuery(JSON.stringify({module:'emendas',years:[2025]}),['emendas']),null);
 assert.equal(parseQuery(JSON.stringify({...query,offset:5}),['emendas']).offset,5);
});
test('consulta territorial exige agrupamento executivo e UF válida sem aceitar filtros incompatíveis',()=>{
 const query={module:'emendas',view:'executive',groupBy:'uf',years:[2025,2026]};
 assert.deepEqual(parseQuery(JSON.stringify(query),['emendas']),query);
 assert.deepEqual(parseQuery(JSON.stringify({...query,uf:'ro'}),['emendas']),{...query,uf:'RO'});
 for(const extra of [{uf:'BR'},{uf:'XX'},{uf:['RO','SC']},{groupBy:'municipality'},{municipality:'1100205'},{rp:'RP6'}])
  assert.equal(parseQuery(JSON.stringify({...query,...extra}),['emendas']),null);
 for(const invalid of [{module:'emendas',view:'executive',uf:'RO'},
  {module:'emendas',groupBy:'uf'},{module:'mapa',groupBy:'uf'},
  {module:'emendas',view:'records',uf:'RO'}])assert.equal(parseQuery(JSON.stringify(invalid),['emendas']),null);
});
test('detalhamento municipal exige UF e usa nome publicado; órgãos não aceitam território',()=>{
 const q={module:'emendas',view:'executive',groupBy:'municipality',years:[2025,2026],uf:'RO',municipality:'Cidade Sintética'};
 assert.deepEqual(parseQuery(JSON.stringify(q),['emendas']),q);
 for(const extra of [{uf:undefined},{municipality:''},{municipality:42},{municipality:'a'.repeat(151)},{groupBy:'uf'}])
  assert.equal(parseQuery(JSON.stringify({...q,...extra}),['emendas']),null);
 const organ={module:'emendas',view:'executive',groupBy:'ministry',years:[2025,2026]};
 assert.deepEqual(parseQuery(JSON.stringify(organ),['emendas']),organ);
 assert.equal(parseQuery(JSON.stringify({...organ,uf:'RO'}),['emendas']),null);
});
test('intenção aceita apenas consultas permitidas; nunca cliente, SQL ou URL indicados pela IA',()=>{assert.deepEqual(parseQuery('{"module":"financeiro","search":"Cabos","format":"txt"}',['financeiro']),{module:'financeiro',search:'Cabos',format:'txt'});for(const q of [{module:'emendas'},{module:'financeiro',tenant:'other'},{module:'financeiro',url:'https://evil'},{module:'financeiro',sql:'select'},{module:'financeiro',offset:-1},{module:'financeiro',year:3000},{module:'financeiro',format:'exe'}])assert.equal(parseQuery(JSON.stringify(q),['financeiro']),null);});
test('filtros são aplicados pelo backend e preservam indicação de consulta parcial',()=>{const data={partial:true,records:[{id:'1',description:'Cabo eleitoral',date:'2025-01-01',status:'Pago'},{id:'2',description:'Outra',date:'2024-01-01',status:'Previsto'}]};const v=filterConsultation(data,{module:'financeiro',search:'cabo',year:2025,status:'pago'});assert.equal(v.records.length,1);assert.equal(v.records[0].id,'1');assert.equal(v.partial,true);});
test('filtros em snapshots de emendas mantêm fonte e ano e não criam registro de sucesso para fonte falha',()=>{const v=filterConsultation({records:[{source:'siop',year:2025,records:[{id:'a',status:'Impedido'}]},{source:'transparencia',year:2024,status:'error'}]},{module:'emendas',year:2025});assert.equal(v.records.length,1);assert.equal(v.records[0].source,'siop');assert.match(v.notice,/indisponível/);});
