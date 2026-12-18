const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseAiToolCall,parseAiToolCalls,projectAiAmendments}=require('../lib/mandato-ai-chat');

test('chat aceita apenas ferramentas e filtros de leitura previstos',()=>{
  assert.deepEqual(parseAiToolCall('get_my_workspace','{}'),{name:'get_my_workspace',args:{}});
  assert.deepEqual(parseAiToolCall('search_amendments','{"year":2026,"page":2}'),
    {name:'search_amendments',args:{year:2026,page:2}});
  for(const [name,args] of [
    ['get_my_workspace','{"tenantId":"outro"}'],
    ['search_amendments','{"year":2026,"page":0}'],
    ['search_amendments','{"year":2026,"page":1,"tenantId":"outro"}'],
    ['get_budget_summary','{"year":2008}'],
    ['delete_amendment','{}'],
    ['get_budget_summary','{"year":"2026"}'],
  ])assert.throws(()=>parseAiToolCall(name,args));
});

test('chat aceita até três leituras distintas e recusa IDs repetidos ou excesso',()=>{
  const calls=[
    {id:'c1',name:'get_my_workspace',arguments:{}},
    {id:'c2',name:'get_budget_summary',arguments:{year:2026}},
  ];
  assert.deepEqual(parseAiToolCalls(calls).map(call=>call.name),['get_my_workspace','get_budget_summary']);
  assert.throws(()=>parseAiToolCalls([...calls,{...calls[0],id:'c1'}]));
  assert.throws(()=>parseAiToolCalls([...calls,{id:'c3',name:'search_amendments',arguments:{year:2026,page:1}},
    {id:'c4',name:'get_my_workspace',arguments:{}}]));
  assert.throws(()=>parseAiToolCalls([{id:'c1',name:'delete_amendment',arguments:{}}]));
});

test('chat conserva subtotal, cobertura e posição sem enviar contribuições ou registros brutos',()=>{
  const raw={cacheStatus:'partial',partial:true,total:2,generatedAt:1765000000000,
    sources:[{source:'transparencia',status:'partial',checkedAt:'2026-12-06T10:00:00.000Z',message:'texto não confiável'}],
    executiveSummary:{year:2026,amendments:2,scopeComplete:false,metrics:[
      {key:'paid',amount:null,knownAmount:30,coverage:'partial',contributions:[{beneficiary:'privado'}]},
    ]}};
  const result=projectAiAmendments('get_budget_summary',raw);
  assert.equal(result.status,'partial');
  assert.equal(result.data.metrics[0].amount,null);
  assert.equal(result.data.metrics[0].knownAmount,30);
  assert.equal(result.data.metrics[0].coverage,'partial');
  assert.equal(result.evidence[0].source,'transparencia');
  assert.ok(!JSON.stringify(result).includes('privado'));
  assert.ok(!JSON.stringify(result).includes('texto não confiável'));
});

test('chat não converte retrato ausente ou vencido em zero confirmado',()=>{
  const missing=projectAiAmendments('get_budget_summary',{cacheStatus:'miss',partial:true,total:0,executiveSummary:{year:2026,amendments:0,scopeComplete:false,metrics:[{key:'paid',amount:null,knownAmount:null,coverage:'unavailable'}]}});
  assert.equal(missing.status,'unavailable');
  assert.equal(missing.data.metrics[0].amount,null);
  const stale=projectAiAmendments('search_amendments',{cacheStatus:'stale',stale:true,partial:false,total:1,rows:[{amendment:'202699990001',essential:{rp:'RP6'},financial:{metrics:{paid:{amount:null,coverage:'unavailable'}}},rows:[{name:'não expor'}]}]});
  assert.equal(stale.status,'stale');
  assert.equal(stale.data.items[0].metrics.find(metric=>metric.key==='paid').amount,null);
  assert.ok(!JSON.stringify(stale).includes('não expor'));
});
