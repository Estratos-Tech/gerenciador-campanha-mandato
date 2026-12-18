const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseResearchSelection,researchSelectedSources}=require('../lib/legislative-research-selection');
const {createOfficialSourceSearch}=require('../lib/legislative-official/official-source-search');
const {collectConfiguredLegislativeSources,validateLegislativeSourceConfiguration}=require('../lib/mandato-legislative-sources');
const longRange={start:'1988-10-05',end:'2026-12-01'};

test('pesquisa aceita décadas sem truncar as datas; rejeita datas impossíveis, invertidas e futuras',()=>{
 const input={sourceIds:['camara'],topic:'saúde',...longRange};
 assert.deepEqual(parseResearchSelection(input),{sourceIds:['camara'],...longRange});
 for(const range of [{start:'2025-02-30',end:'2025-03-01'},{start:'2026-12-01',end:'2026-11-01'},{start:'2026-01-01',end:'9999-12-31'}])assert.throws(()=>parseResearchSelection({...input,...range}),{code:'invalid-argument'});
});

test('leitor oficial recebe o intervalo inteiro, com resultado parcial e autorização isolada',async()=>{
 let received;
 const service=createOfficialSourceSearch({now:()=> '2026-12-17T12:00:00Z',sources:[{id:'camara',collect:async input=>{received=input;return {status:'partial',warning:'Fonte com cobertura parcial no recorte',events:[]};}}]});
 try {
  const result=await service.query('tenant:user',{sourceId:'camara',terms:['saúde'],...longRange});
  assert.equal(received.queryFromDay,longRange.start);assert.equal(received.queryThroughDay,longRange.end);assert.equal(result.status,'partial');
 }finally{service.dispose();}
});

test('pesquisa multifuente conserva intervalo longo, sem ampliar o limite do monitor recorrente',async()=>{
 let received;
 const result=await researchSelectedSources('saúde',undefined,{sourceIds:['dou'],...longRange},async(config,options)=>{received={config,options};return {checkedAt:'2026-12-17T12:00:00Z',rows:[],sources:[]};});
 assert.equal(received.options.range.start,longRange.start);assert.equal(received.options.range.end,longRange.end);assert.ok(received.config.lookbackDays>32);assert.ok(result.limits);
 assert.throws(()=>validateLegislativeSourceConfiguration(['camara'],['saúde'],33),{code:'invalid-argument'});
});

test('coletor comum usa o intervalo explícito completo em vez de limitar a janela',async()=>{
 let received;
 const service=createOfficialSourceSearch({now:()=> '2026-12-17T12:00:00Z',sources:[{id:'camara',collect:async input=>{received=input;return {status:'ok',events:[]};}}]});
 try {
  await collectConfiguredLegislativeSources({sourceIds:['camara'],terms:['saúde'],lookbackDays:13937},{range:longRange,service});
  assert.equal(received.queryFromDay,longRange.start);assert.equal(received.queryThroughDay,longRange.end);
 }finally{service.dispose();}
});
