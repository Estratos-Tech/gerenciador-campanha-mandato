const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,Timestamp}=require('./helpers/fns-monitor-memory.cjs');
const {amendmentScopeHash}=require('../lib/amendment-cache');
function publicInstance(){
 const store=createStore(),app=instance(store,'public-fixture');
 store.records.set(app.root,{sourceMode:'public',version:'v1',encrypted:{invalid:'must not be read in public mode'}});
 app.control.publicRows=[{id:'public-total',source:'transparencia',amendment:app.code,year:2026,beneficiary:'',status:'Individual',date:'',amount:null,payment:false,paid:0,committed:100,settled:0,remainsPaid:0}];
 return {store,app};
}
test('monitor público funciona com envelope antigo ilegível, sem ler credenciais ou tentar autenticar no SIOP',async t=>{
 t.mock.method(global,'fetch',async()=>{throw Error('Network forbidden');});
 const {store,app}=publicInstance();app.control.siopRows=new Proxy([],{get(){throw Error('SIOP must not be consulted');}});
 await app.module.syncAmendments(app.tenant);
 const portal=store.records.get(app.root+'/sources/2026-transparencia');assert.equal(portal.status,'ok');assert.equal(portal.rows.length,1);
 assert.equal(store.records.get(app.root+'/sources/2026-siop').status,'not_configured');
 const metadata=store.records.get(app.root+'/scopes/'+amendmentScopeHash(2026,'4360'));assert.ok(metadata);assert.equal(metadata.cacheStatus,'fresh');assert.equal(metadata.sourceStatuses.siop,'not_configured');
 assert.equal([...store.records.keys()].filter(k=>k.startsWith(app.root+'/notifications/')).length,0,'primeira coleta é referência sem alertas históricos');
});
test('nova mudança cria um alerta e versão; reentrega não duplica e falha mantém snapshot anterior',async t=>{
 t.mock.method(global,'fetch',async()=>{throw Error('Network forbidden');});
 const {store,app}=publicInstance();await app.module.syncAmendments(app.tenant);
 const source=app.root+'/sources/2026-transparencia';store.records.get(source).checkedAt=Timestamp.fromMillis(1);
 app.control.publicRows=[{...app.control.publicRows[0],paid:20}];await app.module.syncAmendments(app.tenant);
 const notices=()=>[...store.records.keys()].filter(k=>k.startsWith(app.root+'/notifications/'));assert.equal(notices().length,1);
 const previous=structuredClone(store.records.get(source).rows);await app.module.syncAmendments(app.tenant);assert.equal(notices().length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(store.records.get(source).rows)),JSON.parse(JSON.stringify(previous)));
 const publicRow=[...store.records.values()].find(v=>v.row?.amendment===app.code);assert.equal(publicRow.row.paid,20);
 const successAt=store.records.get(source).successAt.toMillis();store.records.get(source).checkedAt=Timestamp.fromMillis(1);app.control.publicFailure=true;
 await app.module.syncAmendments(app.tenant);assert.equal(store.records.get(source).status,'error');assert.deepEqual(JSON.parse(JSON.stringify(store.records.get(source).rows)),JSON.parse(JSON.stringify(previous)));assert.equal(store.records.get(source).successAt.toMillis(),successAt);assert.equal(notices().length,1);
});
test('Callable de outro tenant não inicia coleta pública nem grava monitor',async()=>{
 const {store,app}=publicInstance(),before=store.writes.length;
 await assert.rejects(app.module.handleAmendments({auth:{uid:app.tenant,token:{}},data:{tenantId:'other-tenant',action:'sync'}}),{code:'permission-denied'});
 assert.equal(store.writes.length,before);
});
