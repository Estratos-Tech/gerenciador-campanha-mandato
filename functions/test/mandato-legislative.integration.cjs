const {test,after}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {initializeApp}=require('firebase-admin/app');initializeApp({projectId:'demo-campanha-bb'});
const {getFirestore}=require('firebase-admin/firestore');const db=getFirestore();
const {handleMandatoLegislative}=require('../lib/mandato-legislative');
after(()=>db.terminate());
async function setup(){
 const tenant=randomUUID(),uid=randomUUID(),other=randomUUID();
 const batch=db.batch();
 batch.set(db.doc(`tenants/${tenant}`),{status:'active',systemMode:'mandate'});
 batch.set(db.doc(`mandatoGovernance/${tenant}`),{policyVersion:1,state:'ready',managerCount:1,revision:0});
 for(const id of [uid,other])batch.set(db.doc(`users/${id}`),{tenantId:tenant,active:true,role:'admin',platformRole:'platform_admin',policyVersion:1,revision:0,profileIds:['assessor_legislativo']});
 await batch.commit();
 const save={version:1,action:'saveDraft',draftId:randomUUID(),operationId:randomUUID(),expectedRevision:0,title:'Minuta sintética',body:'Conteúdo interno para teste.',status:'draft'};
 return {tenant,uid,other,save,call:(input,id=uid)=>handleMandatoLegislative(db,id,input,true)};
}
test('C06 cria versões imutáveis e uma só auditoria sob repetição concorrente',async()=>{
 const f=await setup();
 const [first,repeated]=await Promise.all([f.call(f.save),f.call(f.save)]);
 assert.deepEqual(first,repeated);assert.equal(first.revision,1);
 const next=await f.call({...f.save,operationId:randomUUID(),expectedRevision:1,body:'Segunda versão.',status:'review'});
 assert.equal(next.revision,2);
 const old=await f.call({version:1,action:'getDraftVersion',draftId:f.save.draftId,revision:1});
 assert.equal(old.body,f.save.body);assert.equal(old.officialProtocol,null);assert.equal(old.kind,'INTERNAL_DRAFT');
 assert.match(old.notice,/Não confirma protocolo/);
 assert.equal((await f.call(f.save)).revision,1);
 assert.equal((await db.collection(`mandatoLegislative/${f.tenant}/audit`).get()).size,2);
 const versions=await f.call({version:1,action:'listDraftVersions',draftId:f.save.draftId,limit:1});
 assert.equal(versions.items[0].revision,2);assert.equal(versions.nextBeforeRevision,2);
 const older=await f.call({version:1,action:'listDraftVersions',draftId:f.save.draftId,limit:1,beforeRevision:2});
 assert.equal(older.items[0].revision,1);assert.equal(older.nextBeforeRevision,null);
 await assert.rejects(f.call({...f.save,body:'Outro conteúdo.'}),{code:'aborted'});
 await assert.rejects(f.call({...f.save,operationId:randomUUID()}),{code:'aborted'});
 assert.equal((await f.call({version:1,action:'inspectOperation',operationId:f.save.operationId})).revision,1);
 assert.equal((await f.call({version:1,action:'inspectOperation',operationId:f.save.operationId},f.other)).status,'unknown');
});
test('C06 nega tenant, elevação de grants, protocolo informado e referências de outro gabinete',async()=>{
 const a=await setup(),b=await setup();await b.call(b.save);
 await assert.rejects(a.call({version:1,action:'getDraft',draftId:b.save.draftId}),{code:'not-found'});
 for(const extra of [{tenantId:b.tenant},{createdBy:b.uid},{officialProtocol:'PL1'},{status:'published'},{body:''},{body:'x'.repeat(50001)}])
  await assert.rejects(a.call({...a.save,...extra}),{code:'invalid-argument'});
 await assert.rejects(a.call({...a.save,researchId:randomUUID(),evidenceIds:['camara-1']}),{code:'failed-precondition'});
 await db.doc(`users/${a.uid}`).update({profileIds:['gestor_gabinete']});
 await assert.rejects(a.call(a.save),{code:'permission-denied'});
 await db.doc(`users/${a.uid}`).update({profileIds:['assessor_legislativo'],active:false});
 await assert.rejects(a.call(a.save),{code:'failed-precondition'});
 await assert.rejects(handleMandatoLegislative(db,a.uid,a.save),{code:'failed-precondition'});
});
test('C06 pagina minutas e só associa evidências da pesquisa do próprio tenant',async()=>{
 const f=await setup(),researchId=randomUUID();
 await db.doc(`legislativeResearchClients/${f.tenant}/searches/${researchId}`).set({rows:[{id:'camara-1'}]});
 await f.call({...f.save,researchId,evidenceIds:['camara-1']});
 await f.call({...f.save,draftId:randomUUID(),operationId:randomUUID(),status:'ready'});
 const first=await f.call({version:1,action:'listDrafts',limit:1});
 assert.equal(first.items.length,1);assert.equal(first.items[0].body,undefined);assert.ok(first.nextAfterId);
 const second=await f.call({version:1,action:'listDrafts',limit:1,afterId:first.nextAfterId});
 assert.equal(second.items.length,1);assert.notEqual(second.items[0].id,first.items[0].id);assert.equal(second.nextAfterId,null);
 const ready=await f.call({version:1,action:'listDrafts',status:'ready'});assert.equal(ready.items.length,1);
 await assert.rejects(f.call({version:1,action:'listDrafts',afterId:randomUUID()}),{code:'invalid-argument'});
 await db.doc(`mandatoGovernance/${f.tenant}`).update({state:'pending'});
 await assert.rejects(f.call({version:1,action:'getDraft',draftId:f.save.draftId}),{code:'failed-precondition'});
});
const evidence=(id,status='Apresentada')=>({id:`camara-${id}`,source:'Câmara',kind:'projeto',title:`PL sintético ${id}`,summary:'Ementa sintética.',status,url:`https://www.camara.leg.br/propostas-legislativas/${id}`});
const snapshot=(rows,camara='ok')=>({topic:'Transporte',checkedAt:new Date().toISOString(),rows,
 sources:[{source:'Câmara',status:camara,message:'Fixture',url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes'},
 {source:'Senado / Congresso',status:'ok',message:'Fixture',url:'https://legis.senado.leg.br/dadosabertos/processo'}],limits:'Consulta temática, não exaustiva.'});
async function monitor(f){
 const monitorId=randomUUID();
 await f.call({version:1,action:'saveMonitor',monitorId,operationId:randomUUID(),expectedRevision:0,topic:'Transporte',enabled:true});
 const ref=db.doc(`mandatoLegislative/${f.tenant}/monitors/${monitorId}`);
 const run=async(collect,operationId=randomUUID())=>{
  await ref.update({lastAttemptAt:Timestamp.fromMillis(0)});
  return handleMandatoLegislative(db,f.uid,{version:1,action:'runMonitor',monitorId,operationId,expectedRevision:1},true,collect);
 };
 return {monitorId,ref,run};
}
const {Timestamp}=require('firebase-admin/firestore');
test('C06 baseline por fonte, parcial sem alerta e retorno A-B-A mantêm deduplicação e recibo',async()=>{
 const f=await setup(),m=await monitor(f),id=randomUUID();
 const baseline=await m.run(async()=>{
  require('../lib/amendments-core').capturePublicSourcePayload('https://dadosabertos.camara.leg.br/api/v2/proposicoes','{"dados":[]}');
  return snapshot([evidence(1)]);
 },id);assert.equal(baseline.events,0);
 const raw=(await m.ref.collection('runs').doc(baseline.evidenceRunId).get()).data();
 assert.equal(raw.payloads[0].sha256.length,64);
 const part=(await m.ref.collection('runs').doc(baseline.evidenceRunId).collection('payloadParts').doc('0-0').get()).get('data');
 assert.equal(Buffer.from(part,'base64').toString('utf8'),'{"dados":[]}');
 const repeated=await m.run(async()=>{throw Error('Não deve coletar de novo');},id);assert.deepEqual(repeated,baseline);
 const partial=await m.run(async()=>snapshot([evidence(1,'Em análise'),evidence(2)],'partial'));assert.equal(partial.events,0);assert.equal(partial.status,'partial');
 const confirmed=await m.run(async()=>snapshot([evidence(1,'Em análise'),evidence(2)]));assert.equal(confirmed.events,2);
 assert.equal((await m.run(async()=>snapshot([evidence(1),evidence(2)]))).events,1);
 assert.equal((await m.ref.collection('events').get()).size,3);
 const page=await f.call({version:1,action:'listMonitorEvents',monitorId:m.monitorId,limit:2});
 assert.equal(page.items.length,2);assert.ok(page.nextAfterId);assert.equal(page.items[0].configRevision,1);
 const last=await f.call({version:1,action:'listMonitorEvents',monitorId:m.monitorId,limit:2,afterId:page.nextAfterId});assert.equal(last.items.length,1);
 const capped=await m.run(async()=>snapshot(Array.from({length:101},(_,i)=>evidence(i+10))));
 assert.equal(capped.status,'partial');assert.equal(capped.events,0);assert.equal(capped.coverage[0].retained,100);
});
test('C06 concorrência, grant revogado e mudança de configuração impedem publicação tardia',async()=>{
 const f=await setup(),m=await monitor(f),operationId=randomUUID();
 let release,started;const waiting=new Promise(resolve=>{started=resolve;});
 const running=m.run(async()=>{started();await new Promise(resolve=>{release=resolve;});return snapshot([evidence(1)]);},operationId);
 await waiting;
 assert.equal((await f.call({version:1,action:'inspectOperation',operationId})).status,'processing');
 await assert.rejects(m.run(async()=>snapshot([])),{code:'aborted'});
 await db.doc(`users/${f.uid}`).update({active:false});release();await assert.rejects(running,{code:'failed-precondition'});
 assert.equal((await m.ref.collection('records').get()).size,0);assert.equal((await m.ref.collection('events').get()).size,0);
 await db.doc(`users/${f.uid}`).update({active:true});
 assert.equal((await f.call({version:1,action:'inspectOperation',operationId})).status,'failed');
 const changedId=randomUUID();
 await assert.rejects(m.run(async()=>{
  await f.call({version:1,action:'saveMonitor',monitorId:m.monitorId,operationId:changedId,expectedRevision:1,topic:'Saúde pública',enabled:true});
  return snapshot([evidence(1)]);
 }),{code:'aborted'});
 assert.equal((await m.ref.collection('events').get()).size,0);
});
test('C06 retoma lease expirado sem proprietário antigo sobrescrever recibo ou evidências',async()=>{
 const f=await setup(),m=await monitor(f),operationId=randomUUID();let release,started;
 const waiting=new Promise(resolve=>{started=resolve;});
 const old=m.run(async()=>{started();await new Promise(resolve=>{release=resolve;});return snapshot([evidence(2)]);},operationId);
 await waiting;await m.ref.update({'lease.until':Timestamp.fromMillis(0)});
 const recovered=await m.run(async()=>snapshot([evidence(1)]),operationId);assert.equal(recovered.events,0);
 release();await assert.rejects(old,{code:'aborted'});
 const receipt=await f.call({version:1,action:'inspectOperation',operationId});assert.deepEqual(receipt,recovered);
 const records=await m.ref.collection('records').get();assert.deepEqual(records.docs.map(doc=>doc.get('id')),['camara-1']);
});
const {queueLegislativeMonitors,processLegislativeMonitorJob}=require('../lib/mandato-legislative-scheduler');
async function queuedMonitor(f){
 const m=await monitor(f);
 await Promise.all([queueLegislativeMonitors(db,true),queueLegislativeMonitors(db,true)]);
 const jobs=await db.collection('mandatoLegislativeJobs').where('tenantId','==',f.tenant).get();
 assert.equal(jobs.size,1);return {...m,job:jobs.docs[0].ref};
}
test('C06 agenda sem duplicar e recupera conclusão de job sem repetir coleta',async()=>{
 const f=await setup();assert.deepEqual(await queueLegislativeMonitors(db,false),{queued:0,skipped:0});
 const m=await queuedMonitor(f);let calls=0;
 const collect=async()=>{calls++;return snapshot([evidence(1)]);};
 assert.equal((await processLegislativeMonitorJob(db,m.job.id,true,collect)).status,'completed');
 assert.equal((await processLegislativeMonitorJob(db,m.job.id,true,collect)).status,'completed');
 assert.equal(calls,1);
 await m.job.update({status:'processing',lease:{token:'old',until:Timestamp.fromMillis(0)}});
 assert.equal((await processLegislativeMonitorJob(db,m.job.id,true,collect)).status,'completed');assert.equal(calls,1);
 assert.equal((await m.ref.collection('events').get()).size,0);
 const schedule=await db.doc(`mandatoLegislative/${f.tenant}/legislativeSchedules/${m.monitorId}`).get();
 assert.ok(schedule.get('nextRunAt').toMillis()>Date.now()+5*60*60*1000);
 const detail=await f.call({version:1,action:'getMonitor',monitorId:m.monitorId});
 assert.equal(detail.schedule.state,'scheduled');assert.equal(detail.schedule.jobStatus,'completed');
});
test('C06 worker cancela vínculo revogado ou transferido antes de chamar a fonte',async()=>{
 const a=await setup(),first=await queuedMonitor(a);let calls=0;
 await db.doc(`users/${a.uid}`).update({active:false});
 const collect=async()=>{calls++;return snapshot([]);};
 assert.equal((await processLegislativeMonitorJob(db,first.job.id,true,collect)).status,'cancelled');
 const b=await setup(),second=await queuedMonitor(b),other=await setup();
 await db.doc(`users/${b.uid}`).update({tenantId:other.tenant});
 await db.doc(`mandatoLegislative/${other.tenant}/monitors/${second.monitorId}`).set({topic:'Outro gabinete',enabled:true,revision:1});
 assert.equal((await processLegislativeMonitorJob(db,second.job.id,true,collect)).status,'cancelled');
 assert.equal(calls,0);
});
test('C06 limita falhas efetivas a três tentativas e não coleta depois do limite',async()=>{
 const f=await setup(),m=await queuedMonitor(f);let calls=0;
 const collect=async()=>{calls++;throw Error('Fonte simulada indisponível');};
 for(let attempt=1;attempt<=3;attempt++){
  await m.job.update({nextAttemptAt:Timestamp.fromMillis(0)});await m.ref.update({lastAttemptAt:Timestamp.fromMillis(0)});
  if(attempt<3)await assert.rejects(processLegislativeMonitorJob(db,m.job.id,true,collect),{code:'unavailable'});
  else assert.equal((await processLegislativeMonitorJob(db,m.job.id,true,collect)).status,'failed');
 }
 assert.equal((await processLegislativeMonitorJob(db,m.job.id,true,collect)).status,'failed');assert.equal(calls,3);
 assert.equal((await processLegislativeMonitorJob(db,m.job.id,false,collect)).status,'disabled');assert.equal(calls,3);
});
test('C06 repete falha parcial de fonte sem duplicar baseline e conserva o resultado parcial no limite',async()=>{
 const f=await setup(),m=await queuedMonitor(f);let calls=0;
 const collect=async()=>{calls++;return snapshot([evidence(1)],'error');};
 for(let attempt=1;attempt<=3;attempt++){
  await m.job.update({nextAttemptAt:Timestamp.fromMillis(0)});await m.ref.update({lastAttemptAt:Timestamp.fromMillis(0)});
  if(attempt<3)await assert.rejects(processLegislativeMonitorJob(db,m.job.id,true,collect),{code:'unavailable'});
  else assert.equal((await processLegislativeMonitorJob(db,m.job.id,true,collect)).status,'partial');
 }
 assert.equal(calls,3);assert.equal((await m.ref.collection('events').get()).size,0);
 assert.equal((await m.job.get()).get('partialResult').coverage[0].status,'error');
});
test('C06 produção oficial usa identidade do tenant, cache autorizado e preserva último resultado após falha',async()=>{
 const f=await setup();await db.doc(`tenants/${f.tenant}`).update({parliamentarian:{source:'camara',id:'999999'}});
 const q={version:1,action:'getProduction',year:2026,relation:'author',phase:'1',commission:'10'};
 let calls=0;
 const request=async url=>{
  calls++;const parsed=new URL(url);
  if(parsed.pathname.endsWith('/proposicoes')){
   assert.equal(parsed.searchParams.get('idDeputadoAutor'),'999999');
   return {dados:[{id:1,ano:2026,siglaTipo:'PL',numero:1,ementa:'Sintética'}],links:[]};
  }
  return {dados:{id:1,ano:2026,ementa:'Sintética',statusProposicao:{codSituacao:1,descricaoSituacao:'Apresentada',uriOrgao:'https://dadosabertos.camara.leg.br/api/v2/orgaos/10',siglaOrgao:'SINT'}}};
 };
 const call=(input=q,fetch=request)=>handleMandatoLegislative(db,f.uid,input,true,undefined,undefined,fetch);
 const result=await call();assert.equal(result.kind,'OFFICIAL_PRODUCTION');assert.equal(result.rows.length,1);
 assert.equal(result.rows[0].phase,'1');assert.equal(result.rows[0].commission,'10');assert.equal(result.total,null);
 assert.equal((await call()).fromCache,true);assert.equal(calls,2);
 for(const extra of [{tenantId:'outro'},{parliamentarianId:'888888'},{source:'senado'},{url:'https://example.test'}])
  await assert.rejects(call({...q,...extra}),{code:'invalid-argument'});
 const queries=await db.collection(`mandatoLegislative/${f.tenant}/productionQueries`).get();assert.equal(queries.size,1);
 await queries.docs[0].ref.update({generatedAt:Timestamp.fromMillis(0)});
 await db.doc(`mandatoLegislative/${f.tenant}`).update({lastProductionAttemptAt:Timestamp.fromMillis(0)});
 const stale=await call(q,async()=>{throw Error('Fonte indisponível');});
 assert.equal(stale.stale,true);assert.equal(stale.rows.length,1);assert.equal(stale.checkedAt,result.checkedAt);
 await db.doc(`users/${f.uid}`).update({active:false});await assert.rejects(call(),{code:'failed-precondition'});
});
test('C06 produção impede publicação após identidade alterada e distingue detalhe ausente de recorte vazio',async()=>{
 const f=await setup();await db.doc(`tenants/${f.tenant}`).update({parliamentarian:{source:'camara',id:'999999'}});
 const q={version:1,action:'getProduction',year:2026,phase:'1'};
 let changed=false;
 await assert.rejects(handleMandatoLegislative(db,f.uid,q,true,undefined,undefined,async()=>{
  if(!changed){changed=true;await db.doc(`tenants/${f.tenant}`).update({'parliamentarian.id':'888888'});}
  return {dados:[],links:[]};
 }),{code:'failed-precondition'});
 const g=await setup();await db.doc(`tenants/${g.tenant}`).update({parliamentarian:{source:'camara',id:'999999'}});
 const partial=await handleMandatoLegislative(db,g.uid,q,true,undefined,undefined,async url=>{
  if(new URL(url).pathname.endsWith('/proposicoes'))return {dados:[{id:1,ano:2026,siglaTipo:'PL',numero:1}],links:[]};
  throw Error('Detalhe indisponível');
 });assert.equal(partial.rows.length,0);assert.equal(partial.unverified,1);assert.equal(partial.coverage,'partial');
});
