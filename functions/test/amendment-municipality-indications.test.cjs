const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projectMunicipalityIndications}=require('../lib/amendment-municipality-indications');
const code='202600010001',a='00000000000001',b='00000000000002';
const coverage=[{source:'siop',status:'ok'},{source:'parcerias',status:'ok'},{source:'discricionarias',status:'ok'}];
const row=(id,fields={})=>({id,source:'siop',amendment:code,year:2026,beneficiary:'',beneficiaryDocument:a,beneficiaryAmount:100,budgetProgrammingCode:'program-1',budgetClassificationCode:'class-1',status:'Indicada',date:'',amount:null,payment:false,detail:'',...fields});
const geo=(id,document=a,city='Porto Velho',uf='RO')=>row(id,{source:'parcerias',beneficiaryDocument:document,beneficiaryAmount:undefined,objectStage:'proposal',beneficiaryRole:'proposal_recipient',municipality:city,uf,amount:999999});
const pv=rows=>projectMunicipalityIndications(code,rows,coverage).find(place=>place.uf==='RO'&&place.municipality==='Porto Velho');

test('indicação municipal usa apenas CNPJ local e não orçamento ou proposta integral',()=>{
 const result=pv([row('a',{budgetAmount:1000000}),row('b',{beneficiaryDocument:b,beneficiaryAmount:900}),geo('geo-a'),geo('geo-b',b,'Vilhena')]);
 assert.equal(result.amount,100);assert.equal(result.coverage,'confirmed');assert.equal(result.entries.filter(e=>e.decision==='included').length,1);assert.ok(result.entries.some(e=>e.territorialReason==='NOT_INDICATION'));
});
test('prioridades e duplicatas entre SIOP e Parcerias usam a projeção canônica por beneficiário',()=>{
 const result=pv([row('siop-1'),row('siop-copy'),row('siop-2',{beneficiaryAmount:50,budgetClassificationCode:'class-2'}),row('part-1',{source:'parcerias',beneficiaryAmount:100,objectStage:'indication',municipality:'Porto Velho',uf:'RO'})]);
 assert.equal(result.amount,150);assert.equal(result.coverage,'confirmed');assert.ok(result.entries.some(e=>e.source==='parcerias'&&e.decision==='excluded'));
});
test('conflito de outro CNPJ não contamina indicação comprovada do município',()=>{
 const result=pv([row('local'),geo('local-geo'),row('other',{beneficiaryDocument:b,beneficiaryAmount:500}),row('other-part',{source:'parcerias',beneficiaryDocument:b,beneficiaryAmount:700,objectStage:'indication',municipality:'Vilhena',uf:'RO'})]);
 assert.equal(result.amount,100);assert.equal(result.coverage,'confirmed');
});
test('FNAS corrobora indicação SIOP de950mil sem somar1,1milhão de Parcerias ou repasses',()=>{
 const records=[row('s700',{beneficiaryAmount:700000,budgetClassificationCode:'one'}),row('s250',{beneficiaryAmount:250000,budgetClassificationCode:'two'}),row('p400',{source:'parcerias',beneficiaryAmount:400000,objectStage:'indication',municipality:'Porto Velho',uf:'RO'}),row('p700',{source:'parcerias',beneficiaryAmount:700000,objectStage:'indication',municipality:'Porto Velho',uf:'RO'}),row('f700',{source:'fnas',beneficiaryAmount:undefined,operationKind:'fund_transfer',beneficiaryRole:'fund_recipient',amount:700000,municipality:'Porto Velho',uf:'RO'}),row('f250',{source:'fnas',beneficiaryAmount:undefined,operationKind:'fund_programming',beneficiaryRole:'programmed_entity',amount:250000,municipality:'Porto Velho',uf:'RO'})];
 const result=projectMunicipalityIndications(code,records,[...coverage,{source:'fnas',status:'partial'}]).find(place=>place.uf==='RO');assert.equal(result.amount,950000);assert.equal(result.coverage,'partial');assert.equal(result.confirmedAmount,null);assert.ok(result.entries.filter(e=>e.decision==='included').every(e=>e.source==='siop'));
});
test('mesmo CNPJ com território ambíguo não distribui indicação em dois municípios',()=>{
 const result=projectMunicipalityIndications(code,[row('indication'),geo('ro'),geo('sc',a,'Porto Velho','SC')],coverage);
 assert.ok(result.every(place=>place.amount===null));assert.ok(result.every(place=>place.unlocatedIndications>0));
});
test('localidade direta distingue classificações; duplicata da mesma indicação com locais divergentes é bloqueada',()=>{
 const result=projectMunicipalityIndications(code,[row('one',{municipality:'Cidade',uf:'RO'}),row('copy',{municipality:'Cidade',uf:'SC'})],coverage);assert.ok(result.every(place=>place.amount===null&&place.conflicts>0));
 const different=projectMunicipalityIndications(code,[row('one',{municipality:'Cidade',uf:'RO'}),row('two',{municipality:'Cidade',uf:'SC',budgetClassificationCode:'another',beneficiaryAmount:200})],coverage);assert.equal(different.find(p=>p.uf==='RO').amount,100);assert.equal(different.find(p=>p.uf==='SC').amount,200);
});
test('execução ou repasse não serve como endereço para localizar indicação sem território',()=>{
 const result=pv([row('one'),geo('execution',a,'Porto Velho','RO'),]);assert.equal(result.amount,100);
 const blocked=pv([row('one'),row('transfer',{source:'fnas',beneficiaryAmount:undefined,operationKind:'fund_transfer',beneficiaryRole:'fund_recipient',municipality:'Porto Velho',uf:'RO',amount:100})]);assert.equal(blocked.amount,null);
});
test('valor ausente e geografia ausente permanecem lacunas; zero publicado permanece zero',()=>{
 assert.equal(pv([row('missing',{beneficiaryAmount:null}),geo('geo')]).amount,null);
 const missing=pv([row('local'),geo('geo'),row('unknown',{beneficiaryDocument:b,beneficiaryAmount:500})]);assert.equal(missing.amount,100);assert.equal(missing.coverage,'partial');assert.ok(missing.unlocatedIndications>0);
 assert.equal(pv([row('zero',{beneficiaryAmount:0}),geo('geo')]).amount,0);
});
test('dedup de registro sem CNPJ, centavos e isolamento por exercício/emenda',()=>{
 const direct=row('same',{beneficiary:'Entidade fictícia',beneficiaryDocument:undefined,municipality:'Porto Velho',uf:'RO',beneficiaryAmount:0.1});
 const result=pv([direct,{...direct},row('two',{beneficiaryAmount:0.2,budgetClassificationCode:'two',municipality:'Porto Velho',uf:'RO'}),row('foreign-year',{year:2025,beneficiaryAmount:999}),row('foreign-amendment',{amendment:'202600010002',beneficiaryAmount:999})]);assert.equal(result.amount,0.3);
});


test('sinal da indicação canônica é preservado e ajuste negativo não infla o subtotal',()=>{
 const result=pv([row('positive',{beneficiaryAmount:100}),row('negative',{beneficiaryAmount:-30,budgetClassificationCode:'adjustment'}),geo('geo')]);
 assert.equal(result.amount,70);assert.equal(result.coverage,'confirmed');assert.ok(result.entries.some(item=>item.decision==='included'&&item.value===-30));
});

test('leitura materializada acrescenta projeção municipal sem sync, rede ou escrita financeira',async t=>{
 t.mock.method(global,'fetch',async()=>{throw Error('Network forbidden');});
 const {createStore,instance,Timestamp}=require('./helpers/fns-monitor-memory.cjs'),store=createStore(),app=instance(store,'municipal-read-only');
 const ref=app.root+'/scopes/'+require('../lib/amendment-cache').amendmentScopeHash(2026,'4360');
 const records=[row('read-siop',{amendment:app.code,budgetAmount:1000000}),{...geo('read-geo'),amendment:app.code}];
 const unified={id:app.code,amendment:app.code,rows:records,essential:{rp:'RP6',year:2026,amendment:app.code,budgetUnits:[],beneficiaries:[],commitments:[],liquidations:[],payments:[]},conflicts:[],paymentStatus:'Não informado',paid:null,committed:null,settled:null};
 store.records.set(ref,{year:2026,authorCode:'4360',schemaVersion:2,generatedAt:Timestamp.now(),contentHash:'a'.repeat(64),sourceStatuses:{siop:'ok',parcerias:'ok'}});
 store.records.set(ref+'/amendments/'+app.code,{active:true,row:unified});
 store.records.set(ref+'/sources/siop',{status:'ok'});store.records.set(ref+'/sources/parcerias',{status:'ok'});
 const before=store.writes.length,result=await app.module.readMaterializedAmendments(app.tenant,{year:2026,authorCode:'4360',name:'SYNTHETIC'},1,false);
 assert.equal(store.writes.length,before);assert.equal(result.rows[0].municipalIndications.find(place=>place.uf==='RO').amount,100);
 assert.equal(result.rows[0].financial.metrics.budget.amount,1000000);
});
