const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {createStore,load}=require('./helpers/fns-monitor-memory.cjs');
const {amendmentScopeHash}=require('../lib/amendment-cache');
const {semanticDiagnosticContent}=require('../lib/amendment-diagnostics');
function fixture(){
 const store=createStore(),owner={source:'camara',id:'synthetic',name:'Parlamentar sintético',budgetAuthorCode:'9999'},tenant='synthetic-tenant',parent=store.db.collection('amendmentMonitors').doc(tenant),monitor={activeScopes:[{year:2026,authorCode:'9999'}]},path=parent.collection('scopes').doc(amendmentScopeHash(2026,'9999')).path;
 store.records.set('tenants/'+tenant,{status:'active',parliamentarian:owner});store.records.set('users/admin',{active:true,role:'admin',tenantId:tenant});store.records.set(parent.path,monitor);store.records.set(path,{year:2026,authorCode:'9999'});
 const events=[];const module=load('amendment-collective-snapshot',{'firebase-admin/firestore':{getFirestore:()=>store.db},'./observability':{runObservedOperation:async(meta,task)=>{events.push(meta);return task();},recordLineageStep:async step=>events.push(step)}});
 const rows=[{id:'synthetic',source:'coletivas',amendment:'202688880001',year:2026,rp:'RP7',beneficiary:'Entidade sintética',date:'',status:'Publicado',detail:'',amount:123,payment:true,committed:0}];
 function save(value=rows,extra={}){store.records.set(path+'/sources/coletivas',{normalizedRows:value,contentHash:createHash('sha256').update(JSON.stringify(semanticDiagnosticContent(value))).digest('hex'),status:'ok',...extra});}
 return {...store,owner,tenant,parent,monitor,path,module,rows,save,events};
}
test('retrato coletivo usa normalizedRows materializado, mantém zero explícito e não promove amount lossy',async()=>{
 const f=fixture();f.save();const value=await f.module.readCollectiveSnapshot(f.parent,f.owner,f.monitor,2026);
 assert.equal(value.rows.length,1);assert.equal(value.rows[0].committed,0);assert.equal(value.rows[0].paid,null);assert.equal(value.rows[0].indicated,null);assert.equal(value.rows[0].normalizedRecord.amount,null);assert.equal(value.rows[0].normalizedRecord.unclassifiedPublishedAmount,123);assert.equal(value.partial,true);assert.equal(f.writes.length,0);
});
test('raiz rows de outra posição não substitui ausência normalizada; miss não afirma zero completo',async()=>{
 const f=fixture();f.records.set(f.parent.path+'/sources/2026-coletivas',{rows:f.rows,status:'ok'});
 const value=await f.module.readCollectiveSnapshot(f.parent,f.owner,f.monitor,2026);assert.equal(value.cacheStatus,'miss');assert.equal(value.partial,true);assert.equal(f.writes.length,0);
});
test('integridade, ano, autoria e metadado escopo divergentes rejeitam leitura',async()=>{
 for(const kind of ['hash','year','author','scope']){const f=fixture();f.save();if(kind==='hash')f.save(f.rows,{contentHash:'bad'});if(kind==='year')f.save([{...f.rows[0],year:2025}]);if(kind==='author')f.monitor.activeScopes=[{year:2026,authorCode:'8888'}];if(kind==='scope')f.records.set(f.path,{year:2025,authorCode:'9999'});await assert.rejects(f.module.readCollectiveSnapshot(f.parent,f.owner,f.monitor,2026));assert.equal(f.writes.length,0);}
});
test('handler exige perfil persistido admin ativo/tenant e registra apenas leitura salva',async()=>{
 const f=fixture();f.save();const req={auth:{uid:'admin',token:{email:'administrador@example.test'}},data:{tenantId:f.tenant,filter:{year:2026}}};
 for(const changed of [{active:false},{role:'leader'},{tenantId:'other'},{accessScope:'territory_agenda'}]){f.records.set('users/admin',{active:true,role:'admin',tenantId:f.tenant,...changed});await assert.rejects(f.module.handleCollectiveSnapshot(req));}
 f.records.set('users/admin',{active:true,role:'admin',tenantId:'other',platformRole:'platform_admin'});assert.equal((await f.module.handleCollectiveSnapshot(req)).rows.length,1);assert.equal(f.events[0].action,'collectiveSnapshot');assert.equal(f.events[1].recordsWritten,0);assert.equal(f.writes.length,0);
 await assert.rejects(f.module.handleCollectiveSnapshot({...req,auth:null}));
});

test('diagnóstico reconhece transformação e fonte unitária coletiva sem inferir múltiplas origens',()=>{
 const {diagnosticStep}=require('../lib/amendment-diagnostics');
 const data={kind:'lineage',eventName:'data.lineage',status:'ok',sourceSystems:['coletivas'],transformation:'read-materialized-collective-snapshot'};
 const value=diagnosticStep('synthetic-tenant','step',data);assert.equal(value.source,'coletivas');assert.equal(value.rule,'read-materialized-collective-snapshot');
 assert.equal(diagnosticStep('synthetic-tenant','step',{...data,sourceSystems:['coletivas','fnas']}).source,null);
 assert.equal(diagnosticStep('synthetic-tenant','step',{...data,sourceSystems:['Nome arbitrário']}).source,null);
});
