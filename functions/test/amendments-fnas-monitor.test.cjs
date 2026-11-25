const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,Timestamp}=require('./helpers/fns-monitor-memory.cjs');
const {amendmentScopeHash}=require('../lib/amendment-cache');

test('monitor FNAS materializa repasse parcial, mantém Pago separado e preserva o retrato após falha',async()=>{
  const store=createStore(),app=instance(store,'fnas-monitor-review'),code='202643600012';
  app.control.siopRows=[{...app.siopRow,id:'siop-fnas',amendment:code,budgetUnit:'55901'}];
  app.control.fnasRows=[{id:'fnas-repasse-110001520260001-6900',source:'fnas',amendment:code,year:2026,beneficiary:'FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL',beneficiaryRole:'fund_recipient',municipality:'Alta Floresta D’Oeste',uf:'RO',status:'Repasse fundo a fundo publicado',date:'',amount:50000,payment:false,paid:null,committed:null,operationKind:'fund_transfer',proposalId:'110001520260001',instrumentId:'6900',detail:'Vínculo oficial por programação.',coverageStatus:'partial'}];
  await app.module.syncAmendments(app.tenant);
  const sourcePath=app.root+'/sources/2026-fnas',source=store.records.get(sourcePath);
  assert.equal(app.control.fnasCalls,1);
  assert.equal(source.status,'partial');
  assert.equal(source.rows.length,1);
  const result=await app.module.readMaterializedAmendments(app.tenant,{year:2026,authorCode:'4360'},1,false);
  const amendment=result.rows.find(row=>row.amendment===code);
  assert.equal(amendment.rows.filter(row=>row.source==='fnas').length,1);
  assert.equal(amendment.financial.metrics.paid.amount,null);
  assert.equal(result.sources.find(item=>item.source==='fnas').status,'partial');
  const scopePath=app.root+'/scopes/'+amendmentScopeHash(2026,'4360');
  assert.ok(store.records.has(scopePath+'/amendments/'+code));

  source.successAt=Timestamp.fromMillis(1);
  app.control.fnasFailure=true;
  await app.module.syncAmendments(app.tenant);
  const failed=store.records.get(sourcePath);
  assert.equal(failed.status,'error');
  assert.equal(failed.rows.length,1);
  const preserved=await app.module.readMaterializedAmendments(app.tenant,{year:2026,authorCode:'4360'},1,false);
  assert.equal(preserved.rows.find(row=>row.amendment===code).rows.filter(row=>row.source==='fnas').length,1);
  assert.equal(preserved.sources.find(item=>item.source==='fnas').status,'error');
});
