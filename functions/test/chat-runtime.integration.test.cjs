const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador local.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {handleReadChat}=require('../lib/chat-runtime');
const {getFirestore}=require('firebase-admin/firestore');const {getAuth}=require('firebase-admin/auth');
const db=getFirestore(),p='chat-'+Date.now(),uid=p+'-u',a=p+'-a',b=p+'-b';
const original=getAuth().getUser;getAuth().getUser=async()=>({disabled:false});
const fixtureModel={plan:async()=>({calls:[{id:'1',name:'consult_records',arguments:{module:'agenda'}}],steps:[]}),answer:async()=> 'Consulte os registros e fontes abaixo.'};
before(async()=>{for(const tenant of [a,b])await db.doc('tenants/'+tenant).set({status:'active',systemMode:'mandate'});await db.doc('users/'+uid).set({active:true,role:'admin',tenantId:a});await db.doc('events/'+p+'-own').set({tenantId:a,title:'OWN synthetic',calendarType:'ulissis'});await db.doc('events/'+p+'-other').set({tenantId:b,title:'FOREIGN synthetic',calendarType:'ulissis'});});
after(async()=>{getAuth().getUser=original;await db.terminate();});
test('Callable local reusa a leitura do WhatsApp e não devolve dados de outro tenant',async()=>{
 const out=await handleReadChat({auth:{uid},data:{message:'Minha agenda'}},fixtureModel);
 assert.equal(out.result.data.records.length,1);assert.equal(out.result.data.records[0].title,'OWN synthetic');assert.doesNotMatch(JSON.stringify(out),/FOREIGN/);
 await assert.rejects(handleReadChat({auth:{uid},data:{message:'Agenda',tenantId:b}},fixtureModel));
});
test('revogação durante a leitura ou ausência de login não devolve resposta',async()=>{
 await assert.rejects(handleReadChat({data:{message:'Agenda'}},fixtureModel),{code:'unauthenticated'});
 const revoked={...fixtureModel,answer:async()=>{await db.doc('users/'+uid).update({active:false});return 'Não deve aparecer';}};
 await assert.rejects(handleReadChat({auth:{uid},data:{message:'Minha agenda'}},revoked));
 await db.doc('users/'+uid).update({active:true});
});
test('chat bloqueia leitores legados de arquivo/cache antes de tocar fontes externas',async()=>{
 for(const args of [{module:'propostas',view:'document',id:'123'},{module:'comunicacao'},{module:'mapa'},{module:'emendas',year:2026},{module:'agenda',source:'camara'}]){
  const model={...fixtureModel,plan:async()=>({calls:[{id:'blocked',name:'consult_records',arguments:args}],steps:[]})};
  await assert.rejects(handleReadChat({auth:{uid},data:{message:'Consulta sintética'}},model),{code:'permission-denied'});
 }
});
test('orçamento C02 v2 usa somente retrato do autor e nega grant revogado',async()=>{
 const {Timestamp}=require('firebase-admin/firestore'),{amendmentScopeHash}=require('../lib/amendment-cache');
 const tenantId=p+'-v2',userId=p+'-v2user',profileId='custom-budget';
 await db.doc('tenants/'+tenantId).set({status:'active',systemMode:'mandate',parliamentarian:{source:'camara',id:'123',budgetAuthorCode:'1234'}});
 await db.doc('users/'+userId).set({active:true,role:'admin',tenantId,governanceTenantId:tenantId,policyVersion:2,revision:1,profileIds:[profileId]});
 await db.doc('mandatoGovernance/'+tenantId).set({policyVersion:2,catalogVersion:2,state:'ready',legacyConverged:true,revision:1,policyRevision:1,managerCount:1,profileCount:7,delegablePermissionIds:[]});
 const profile=db.doc('mandatoGovernance/'+tenantId+'/profiles/'+profileId);
 await profile.set({tenantId,schemaVersion:2,revision:1,status:'active',kind:'custom',name:'Budget',nameKey:'budget',permissionIds:['orcamento.emendas.read']});
 const scope=db.doc('amendmentMonitors/'+tenantId+'/scopes/'+amendmentScopeHash(2026,'1234'));
 await scope.set({year:2026,authorCode:'1234',schemaVersion:1,generatedAt:Timestamp.now(),sourceStatuses:{siop:'ok',transferegov:'ok',transparencia:'ok'}});
 await scope.collection('amendments').doc('202612340001').set({amendment:'202612340001',active:true,paid:12});
 await scope.collection('amendments').doc('202699990001').set({amendment:'202699990001',active:true,paid:999999});
 const model={...fixtureModel,plan:async()=>({calls:[{id:'1',name:'search_amendments',arguments:{year:2026,page:1}}],steps:[]})};
 const out=await handleReadChat({auth:{uid:userId},data:{message:'Emendas de 2026'}},model);
 assert.equal(out.result.data.total,1);assert.equal(out.result.data.records.length,1);assert.doesNotMatch(JSON.stringify(out),/202699990001|999999/);
 await profile.update({permissionIds:[],revision:2});
 await assert.rejects(handleReadChat({auth:{uid:userId},data:{message:'Emendas de 2026'}},model));
});
