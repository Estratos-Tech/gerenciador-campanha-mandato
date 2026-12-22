const {test,after}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {initializeApp}=require('firebase-admin/app');initializeApp({projectId:'demo-campanha-bb'});
const {getFirestore}=require('firebase-admin/firestore');const db=getFirestore();
const {handleMandatoPolitical}=require('../lib/mandato-political');
after(()=>db.terminate());
async function setup(profiles=['articulacao_territorial'],role='admin'){
 const tenant=randomUUID(),uid=randomUUID(),leaderId=randomUUID(),branch=randomUUID();
 const batch=db.batch();batch.set(db.doc(`tenants/${tenant}`),{status:'active',systemMode:'mandate'});
 batch.set(db.doc(`users/${uid}`),{tenantId:tenant,active:true,role,leaderId:branch,platformRole:'platform_admin',policyVersion:1,revision:0,profileIds:profiles});
 batch.set(db.doc(`mandatoGovernance/${tenant}`),{policyVersion:1,state:'ready',managerCount:1,revision:0});
 batch.set(db.doc(`sources/${leaderId}`),{tenantId:tenant,rootLeaderId:branch,type:'leader',name:'Liderança Sintética',active:true,
  phone:'5500000000000',email:'fixture@example.test',cpf:'SYNTHETIC-DOCUMENT',residentialAddress:'PRIVATE-FIXTURE'});
 await batch.commit();
 return {tenant,uid,leaderId,branch,call:q=>handleMandatoPolitical(db,uid,{version:1,...q},true)};
}
test('C07 atualiza perfil sem reatribuir árvore e mantém revisão, notas e recibo idempotente',async()=>{
 const f=await setup(),operationId=randomUUID();
 const q={action:'saveLeader',leaderId:f.leaderId,operationId,expectedRevision:0,fields:{name:'Nome sintético atualizado',active:true,
  officeDeclared:'councillor',partyDeclared:'SINT',uf:'RO',municipalityCodeDeclared:'1100205',municipalityNameDeclared:'Cidade Sintética'}};
 const [a,b]=await Promise.all([f.call(q),f.call(q)]);assert.deepEqual(a,b);assert.equal(a.revision,1);
 const original=await db.doc(`sources/${f.leaderId}`).get();assert.equal(original.get('tenantId'),f.tenant);assert.equal(original.get('rootLeaderId'),f.branch);
 assert.equal(original.get('phone'),'5500000000000');
 const result=await f.call({action:'getLeader',leaderId:f.leaderId});assert.equal(result.provenance,'CABINET_DECLARATION');assert.equal(result.partyDeclared,'SINT');
 assert.equal(result.phone,undefined);assert.equal(result.cpf,undefined);assert.equal(result.financialDataAvailable,false);
 const note=await f.call({action:'addLeaderNote',leaderId:f.leaderId,operationId:randomUUID(),expectedRevision:1,body:'Anotação interna sintética.'});
 assert.equal(note.revision,2);assert.equal((await f.call({action:'listLeaderNotes',leaderId:f.leaderId})).items.length,1);
 await assert.rejects(f.call({...q,operationId:randomUUID()}),{code:'aborted'});
 await assert.rejects(f.call({...q,fields:{...q.fields,name:'Outro nome'}}),{code:'aborted'});
 for(const extra of [{tenantId:'other'},{rootLeaderId:'other'},{role:'admin'},{cpf:'synthetic'}])
  await assert.rejects(f.call({...q,fields:{...q.fields,...extra}}),{code:'invalid-argument'});
 assert.equal((await f.call({action:'inspectOperation',operationId})).revision,1);
 assert.equal((await f.call({action:'getLeaderContacts',leaderId:f.leaderId})).phone,'5500000000000');
 await db.doc(`sources/${f.leaderId}`).update({rootLeaderId:'changed-branch'});
 for(const command of [{action:'getLeader',leaderId:f.leaderId},{action:'listLeaderNotes',leaderId:f.leaderId},{action:'inspectOperation',operationId}])
  await assert.rejects(f.call(command),{code:'failed-precondition'});
});
test('C07 recepção recebe somente projeção mínima e cria atendimento sem texto livre ou anexos',async()=>{
 const f=await setup(['recepcao']);
 const view=await f.call({action:'getReceptionLeader',leaderId:f.leaderId});
 assert.deepEqual(Object.keys(view).sort(),['version','id','name','officeDeclared','uf','municipalityNameDeclared','scheduledAt','attendanceState'].sort());
 assert.doesNotMatch(JSON.stringify(view),/5500000000000|fixture@example|SYNTHETIC-DOCUMENT|PRIVATE-FIXTURE/);
 for(const action of ['getLeader','getLeaderContacts','listLeaderNotes'])await assert.rejects(f.call({action,leaderId:f.leaderId}),{code:'permission-denied'});
 const q={action:'createAttendance',leaderId:f.leaderId,operationId:randomUUID(),kind:'visit'};
 const [a,b]=await Promise.all([f.call(q),f.call(q)]);assert.deepEqual(a,b);
 assert.equal((await db.collection(`mandatoPolitical/${f.tenant}/attendances`).get()).size,1);
 const queue=await f.call({action:'listAttendance'});assert.equal(queue.items[0].state,'waiting');assert.equal(queue.items[0].name,'Liderança Sintética');
 for(const extra of [{body:'Texto não permitido'},{attachments:[]},{state:'closed'},{phone:'5500000000000'}])
  await assert.rejects(f.call({...q,...extra}),{code:'invalid-argument'});
});
test('C07 nega tenant, ramo alheio, grant ausente e usuário revogado mesmo com plataforma',async()=>{
 const f=await setup(['articulacao_territorial'],'leader'),other=await setup();
 await assert.rejects(f.call({action:'getLeader',leaderId:other.leaderId}),{code:'not-found'});
 const alien=randomUUID();await db.doc(`sources/${alien}`).set({tenantId:f.tenant,rootLeaderId:'other-branch',type:'leader',name:'Outro ramo sintético',active:true});
 await assert.rejects(f.call({action:'getLeader',leaderId:alien}),{code:'not-found'});
 assert.deepEqual((await f.call({action:'listLeaders'})).items.map(item=>item.id),[f.leaderId]);
 await db.doc(`users/${f.uid}`).update({profileIds:['gestor_gabinete']});
 await assert.rejects(f.call({action:'getLeader',leaderId:f.leaderId}),{code:'permission-denied'});
 await db.doc(`users/${f.uid}`).update({profileIds:['articulacao_territorial'],active:false});
 await assert.rejects(f.call({action:'getLeader',leaderId:f.leaderId}),{code:'failed-precondition'});
 await assert.rejects(handleMandatoPolitical(db,f.uid,{version:1,action:'listLeaders'}),{code:'failed-precondition'});
});
test('C07 varredura filtrada vazia mantém continuação e não perde liderança depois da janela',async()=>{
 const f=await setup(),batch=db.batch();
 for(let i=0;i<101;i++){
  const id='z-'+String(i).padStart(3,'0')+'-'+f.tenant;
  batch.set(db.doc(`sources/${id}`),{tenantId:f.tenant,rootLeaderId:f.branch,type:'leader',name:'Cadastro sintético',active:true});
  if(i===100)batch.set(db.doc(`mandatoPolitical/${f.tenant}/leaderProfiles/${id}`),{revision:1,partyDeclared:'SINT',scopeVersion:1,sourceTenantId:f.tenant,sourceRootLeaderId:f.branch});
 }
 await batch.commit();
 const first=await f.call({action:'listLeaders',partyDeclared:'SINT'});assert.equal(first.items.length,0);assert.ok(first.nextAfterId);assert.equal(first.total,null);
 const second=await f.call({action:'listLeaders',partyDeclared:'SINT',afterId:first.nextAfterId});assert.equal(second.items.length,1);assert.equal(second.nextAfterId,null);
});

test('C07 anexo privado, edição, remoção, isolamento, paginação e repetição',async()=>{
 const f=await setup(), other=await setup(),leaderId=f.leaderId;
 const objects=new Map(),store={
   put:async(path,bytes)=>{objects.set(path,bytes.toString('base64'));return '1';},
   read:async path=>objects.get(path),
   remove:async path=>objects.delete(path),
 };
 const call=q=>handleMandatoPolitical(db,f.uid,{version:1,leaderId,...q},true,store);
 const photo=Buffer.from([255,216,1,2,255,217]).toString('base64');
 const request={action:'addLeaderNote',operationId:randomUUID(),expectedRevision:0,body:'',photo};
 await assert.rejects(call({...request,photo:'abcdef'}),{code:'invalid-argument'});
 await assert.rejects(call({...request,leaderId:other.leaderId}),{code:'not-found'});
 assert.equal(objects.size,0);
 const receipt=await call(request),noteId=receipt.recordId;
 assert.deepEqual(await call(request),receipt);
 assert.equal((await call({action:'listLeaderPhotos'})).total,1);
 assert.equal((await call({action:'getLeaderPhoto',noteId})).base64,photo);
 await assert.rejects(other.call({action:'getLeaderPhoto',leaderId,noteId}),{code:'not-found'});
 const edit={action:'editLeaderNote',noteId,body:'Registro atualizado',operationId:randomUUID(),expectedRevision:1};
 assert.deepEqual(await call(edit),await call(edit));
 const updated=(await call({action:'listLeaderNotes'})).items[0];
 assert.equal(updated.body,edit.body);
 assert.equal(updated.hasPhoto,true);
 await assert.rejects(call({...edit,operationId:randomUUID()}),{code:'aborted'});
 const remove={action:'removeLeaderNote',noteId,operationId:randomUUID(),expectedRevision:2};
 assert.deepEqual(await call(remove),await call(remove));
 assert.equal(objects.size,0);
 assert.equal((await call({action:'listLeaderPhotos'})).total,0);
 assert.equal((await call({action:'listLeaderNotes'})).items.length,0);
 await assert.rejects(call({action:'getLeaderPhoto',noteId}),{code:'not-found'});
});
