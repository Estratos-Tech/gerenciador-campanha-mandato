const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');
const scope=require('../lib/amendment-scope');
let authorCalls=0;
scope.clientMandates=async()=>({years:[2026]});
scope.clientAuthor=async(_identity,year)=>{authorCalls++;return {name:'TEST AUTHOR',authorCode:'9999',year};};
const {handleAmendments}=require('../lib/amendments');
const {getFirestore,Timestamp,FieldValue}=require('firebase-admin/firestore');
const {amendmentIdentityFingerprint,amendmentScopeHash}=require('../lib/amendment-cache');
const {trackedAmendments}=require('../lib/amendment-tracking');
const db=getFirestore(),tenant=`tracking-${Date.now()}`,other=`tracking-other-${Date.now()}`,uid=`tracking-user-${Date.now()}`;
const code='202699990001',noteId='11111111-1111-4111-8111-111111111111';
const call=(data,tenantId=tenant)=>handleAmendments({auth:{uid,token:{email:'test@example.test'}},data:{tenantId,...data}});
after(()=>db.terminate());

test('acompanhamento isola tenant e autoria, preserva notas e repete gravação sem duplicar',async()=>{
  const owner={source:'camara',id:'123',name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'};
  for(const id of [tenant,other])await db.collection('tenants').doc(id).set({status:'active',parliamentarian:owner});
  await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:tenant,name:'Equipe Teste'});
  const parent=db.collection('amendmentMonitors').doc(tenant);
  const partial=await trackedAmendments(parent,new Map(),[2026]);
  assert.equal(partial.total,0);assert.deepEqual(partial.unavailableYears,[2026]);
  const scopeRef=parent.collection('scopes').doc(amendmentScopeHash(2026,'9999'));
  await scopeRef.set({year:2026,authorCode:'9999',schemaVersion:2});
  await scopeRef.collection('amendments').doc(code).set({active:true,row:{amendment:code,paymentStatus:'Empenhado sem pagamento',essential:{rp:'RP6'}}});
  await parent.set({identityFingerprint:amendmentIdentityFingerprint(owner),activeScopes:[{year:2026,authorCode:'9999',scope:'a'.repeat(64),verified:true}]},{merge:true});
  await assert.rejects(call({action:'trackAmendment',amendment:'202688880001',active:true}),{code:'invalid-argument'});
  await assert.rejects(call({action:'trackAmendment',amendment:'202699990002',active:true}),{code:'failed-precondition'});
  await assert.rejects(call({action:'trackedList'},other),{code:'permission-denied'});
  await call({action:'trackAmendment',amendment:code,active:true});
  await call({action:'trackAmendment',amendment:code,active:true});
  assert.equal((await call({action:'trackedList'})).items[0].stage,'queue');
  await call({action:'moveTrackedAmendment',amendment:code,stage:'waiting'});
  await call({action:'moveTrackedAmendment',amendment:code,stage:'waiting'});
  await assert.rejects(call({action:'moveTrackedAmendment',amendment:code,stage:'reviewed'},other),{code:'permission-denied'});
  await assert.rejects(call({action:'moveTrackedAmendment',amendment:code,stage:'paid'}),{code:'invalid-argument'});
  const plan={priority:'high',ownerLabel:'Gabinete',nextReviewDate:'2026-12-03'};
  await call({action:'updateTrackedAmendment',amendment:code,fields:plan});
  await assert.rejects(call({action:'updateTrackedAmendment',amendment:code,fields:{...plan,priority:'other'}}),{code:'invalid-argument'});
  await assert.rejects(call({action:'updateTrackedAmendment',amendment:code,fields:{...plan,nextReviewDate:'2026-02-31'}}),{code:'invalid-argument'});
  await call({action:'addTrackedNote',amendment:code,text:'Cobrar retorno do município.',noteId});
  await call({action:'addTrackedNote',amendment:code,text:'Cobrar retorno do município.',noteId});
  const conflict=error=>error.code==='aborted'&&error.details?.reason==='IDEMPOTENCY_CONFLICT';
  await assert.rejects(call({action:'addTrackedNote',amendment:code,text:'Outra anotação.',noteId}),conflict);
  const secondUid=`${uid}-second`;
  await db.collection('users').doc(secondUid).set({active:true,role:'admin',tenantId:tenant,name:'Segunda equipe de teste'});
  await assert.rejects(handleAmendments({auth:{uid:secondUid,token:{email:'outro@example.test'}},
    data:{action:'addTrackedNote',tenantId:tenant,amendment:code,text:'Cobrar retorno do município.',noteId}}),conflict);
  const list=await call({action:'trackedList'});
  assert.equal(list.total,1);assert.equal(list.items[0].row.paymentStatus,'Empenhado sem pagamento');assert.equal(list.items[0].noteCount,1);
  assert.equal(list.items[0].ownerLabel,'Gabinete');assert.equal(list.items[0].priority,'high');
  assert.equal(list.items[0].stage,'waiting');
  const page=await call({action:'trackedPage',year:2026});
  assert.equal(page.items.length,1);assert.equal(page.next,null);
  const summary=await call({action:'trackedSummary',year:2026});
  assert.equal(summary.total,1);assert.equal(summary.stages.waiting,1);
  const dossier=await call({action:'dossierTracking',amendment:code});
  assert.equal(dossier.tracking.stage,'waiting');
  const currentRevision=dossier.tracking.revision;
  const operationId='22222222-2222-4222-8222-222222222222';
  const request={action:'moveTrackedAmendment',amendment:code,stage:'reviewed',expectedRevision:currentRevision,operationId};
  const moved=await call(request);
  assert.equal(moved.revision,currentRevision+1);
  assert.equal((await call(request)).revision,moved.revision);
  assert.equal((await call({action:'trackedOperation',amendment:code,operationId})).status,'completed');
  await assert.rejects(call({...request,stage:'queue'}),{code:'aborted'});
  await assert.rejects(call({action:'moveTrackedAmendment',amendment:code,stage:'waiting',expectedRevision:currentRevision,operationId:'33333333-3333-4333-8333-333333333333'}),{code:'aborted'});
  const moveHistory=await call({action:'trackedHistory',amendment:code});
  assert.equal(moveHistory.entries[0].kind,'stage');
  const notes=await call({action:'trackedNotes',amendment:code});
  assert.equal(notes.notes.length,1);assert.equal(notes.notes[0].authorName,'Equipe Teste');
  assert.equal(notes.notes[0].text,'Cobrar retorno do município.');
  await call({action:'trackAmendment',amendment:code,active:false});
  assert.equal((await call({action:'trackedList'})).total,0);
  await assert.rejects(call({action:'moveTrackedAmendment',amendment:code,stage:'reviewed'}),{code:'failed-precondition'});
  await assert.rejects(call({action:'trackedNotes',amendment:code}),{code:'failed-precondition'});
  await call({action:'trackAmendment',amendment:code,active:true});
  assert.equal((await call({action:'trackedList'})).items[0].stage,'queue');
  assert.equal((await call({action:'trackedNotes',amendment:code})).notes.length,1);
  const history=await call({action:'trackedHistory',amendment:code});
  assert.deepEqual(history.entries.map(event=>event.revision),[6,5,4,3,2,1]);
  assert.equal(history.entries.at(-1).before,null);
  assert.deepEqual(history.entries.at(-1).after,{active:true,stage:'queue'});
  assert.equal((await db.collection('amendmentMonitors').doc(other).collection('trackedAmendments').get()).size,0);
});

const isRevisionConflict=error=>error.code==='aborted'&&error.details?.reason==='REVISION_CONFLICT';
const initialFields={priority:'normal',ownerLabel:'Planejamento teste',nextReviewDate:null};

async function legacyTrackedFixture(amendment){
  const parent=db.collection('amendmentMonitors').doc(tenant);
  const officialScope=parent.collection('scopes').doc(amendmentScopeHash(2026,'9999'));
  const official=officialScope.collection('amendments').doc(amendment);
  const tracked=parent.collection('trackedAmendments').doc(amendment);
  const batch=db.batch();
  batch.set(db.collection('tenants').doc(tenant),{status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});
  batch.set(db.collection('users').doc(uid),{active:true,role:'admin',tenantId:tenant,name:'Equipe Teste'});
  batch.set(officialScope,{year:2026,authorCode:'9999',schemaVersion:2});
  batch.set(official,{active:true,row:{amendment,paymentStatus:'Empenhado sem pagamento'}});
  batch.set(tracked,{amendment,year:2026,authorCode:'9999',active:true,stage:'queue',...initialFields});
  await batch.commit();
  const item=async()=>(await call({action:'trackedList'})).items.find(x=>x.amendment===amendment);
  return {official,tracked,item};
}

test('edição e movimentação concorrentes da mesma revisão aplicam apenas a operação vencedora',async()=>{
  const amendment='202699990003';
  const f=await legacyTrackedFixture(amendment);
  const officialBefore=(await f.official.get()).updateTime;
  assert.equal((await f.item()).revision,0);
  const planning={action:'updateTrackedAmendment',amendment,expectedRevision:0,fields:{...initialFields,priority:'critical'}};
  const movement={action:'moveTrackedAmendment',amendment,expectedRevision:0,stage:'waiting'};
  const results=await Promise.allSettled([call(planning),call(movement)]);
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert.ok(isRevisionConflict(results.find(result=>result.status==='rejected').reason));
  assert.equal(results.find(result=>result.status==='fulfilled').value.revision,1);
  const current=await f.item();
  assert.equal(current.revision,1);
  assert.equal(current.priority,results[0].status==='fulfilled'?'critical':'normal');
  assert.equal(current.stage,results[1].status==='fulfilled'?'waiting':'queue');
  assert.equal(current.row.paymentStatus,'Empenhado sem pagamento');
  assert.ok((await f.official.get()).updateTime.isEqual(officialBefore));
  const {entries}=await call({action:'trackedHistory',amendment});
  assert.deepEqual(entries.map(({revision,kind})=>({revision,kind})),
    [{revision:1,kind:results[0].status==='fulfilled'?'planning':'stage'}]);
});

test('revisão acompanha o ciclo do acompanhamento e preserva alterações legadas e notas independentes',async()=>{
  const amendment='202699990004';
  const f=await legacyTrackedFixture(amendment);
  const planning={action:'updateTrackedAmendment',amendment,fields:initialFields,expectedRevision:0};
  const before=(await f.tracked.get()).updateTime;
  for(const invalid of ['0',null,-1,0.5,Number.MAX_SAFE_INTEGER+1]){
    await assert.rejects(call({...planning,expectedRevision:invalid}),{code:'invalid-argument'});
  }
  await assert.rejects(call({...planning,fields:{...initialFields,priority:['normal']}}),{code:'invalid-argument'});
  assert.equal((await call(planning)).revision,0);
  assert.ok((await f.tracked.get()).updateTime.isEqual(before));
  await call({action:'addTrackedNote',amendment,noteId:randomUUID(),text:'Anotação sintética independente.'});
  assert.equal((await f.item()).revision,0);
  const legacy=await call({action:'updateTrackedAmendment',amendment,fields:{...initialFields,priority:'high'}});
  assert.equal(legacy.revision,1);
  await assert.rejects(call(planning),isRevisionConflict);
  assert.equal((await call({action:'moveTrackedAmendment',amendment,expectedRevision:1,stage:'reviewing'})).revision,2);
  assert.equal((await call({action:'moveTrackedAmendment',amendment,expectedRevision:2,stage:'reviewing'})).revision,2);
  assert.equal((await call({action:'trackAmendment',amendment,active:false,expectedRevision:2})).revision,3);
  assert.equal((await call({action:'trackAmendment',amendment,active:true,expectedRevision:3})).revision,4);
  await assert.rejects(call({action:'moveTrackedAmendment',amendment,expectedRevision:2,stage:'reviewed'}),isRevisionConflict);
  const current=await f.item();
  assert.equal(current.revision,4);
  assert.equal(current.stage,'queue');
  assert.equal(current.priority,'high');
  assert.equal(current.noteCount,1);
  await f.tracked.update({revision:'inválida'});
  try{
    await assert.rejects(call({...planning,expectedRevision:4}),error=>
      error.code==='failed-precondition'&&error.details?.reason==='REVISION_UNAVAILABLE');
  }finally{await f.tracked.update({revision:4});}
});

test('histórico registra só mudanças internas, pagina por revisão e continua disponível após encerramento',async()=>{
  const amendment='202699990005';
  const f=await legacyTrackedFixture(amendment);
  const history=(after)=>call({action:'trackedHistory',amendment,...(after===undefined?{}:{after})});
  assert.deepEqual(await history(),{entries:[],next:null});
  for(const invalid of [0,-1,1.5,'1',null]){
    await assert.rejects(history(invalid),{code:'invalid-argument'});
  }
  await assert.rejects(call({action:'trackedHistory',amendment},other),{code:'permission-denied'});
  await assert.rejects(call({action:'trackedHistory',amendment:'202688880005'}),{code:'invalid-argument'});
  await assert.rejects(call({action:'trackedHistory',amendment:'202699990099'}),{code:'failed-precondition'});

  const officialBefore=(await f.official.get()).updateTime;
  const moved=await call({action:'moveTrackedAmendment',amendment,expectedRevision:0,stage:'waiting'});
  const fields={...initialFields,priority:'high',nextReviewDate:'2026-12-03'};
  const edited=await call({action:'updateTrackedAmendment',amendment,expectedRevision:moved.revision,fields});
  assert.equal((await call({action:'updateTrackedAmendment',amendment,expectedRevision:edited.revision,fields})).revision,2);
  const legacyTouch=await call({action:'updateTrackedAmendment',amendment,fields});
  await call({action:'addTrackedNote',amendment,noteId:randomUUID(),text:'Texto sintético reservado às anotações.'});
  let revision=legacyTouch.revision;
  for(let i=0;i<19;i++){
    const event=await call({action:'moveTrackedAmendment',amendment,expectedRevision:revision,stage:i%2===0?'reviewing':'waiting'});
    revision=event.revision;
  }
  const stopped=await call({action:'trackAmendment',amendment,active:false,expectedRevision:revision});
  const first=await history();
  assert.equal(first.entries.length,20);
  assert.equal(first.next,first.entries.at(-1).revision);
  assert.deepEqual(first.entries.map(event=>event.revision),Array.from({length:20},(_,i)=>stopped.revision-i));
  assert.deepEqual(first.entries[0].before,{active:true,stage:'reviewing'});
  assert.deepEqual(first.entries[0].after,{active:false,stage:'reviewing'});
  assert.equal(first.entries[0].kind,'tracking');
  assert.equal(first.entries[0].actorName,'Equipe Teste');
  assert.equal(new Date(first.entries[0].changedAt).toISOString(),first.entries[0].changedAt);
  assert.ok(first.entries.every(event=>!Object.hasOwn(event,'actorId')));
  assert.ok((await f.official.get()).updateTime.isEqual(officialBefore));

  const resumed=await call({action:'trackAmendment',amendment,active:true,expectedRevision:stopped.revision});
  const remaining=await history(first.next);
  assert.equal(remaining.next,null);
  assert.deepEqual(remaining.entries.map(event=>event.revision),[2,1]);
  assert.deepEqual(remaining.entries[0].before,initialFields);
  assert.deepEqual(remaining.entries[0].after,fields);
  assert.deepEqual(remaining.entries[1].before,{stage:'queue'});
  assert.deepEqual(remaining.entries[1].after,{stage:'waiting'});
  assert.ok(remaining.entries.every(event=>!Object.hasOwn(event,'actorId')));
  const latest=(await history()).entries[0];
  assert.equal(latest.revision,resumed.revision);
  assert.deepEqual(latest.before,{active:false,stage:'reviewing'});
  assert.deepEqual(latest.after,{active:true,stage:'queue'});

  const sdk=require('../../node_modules/firebase/app');
  const clientFirestore=require('../../node_modules/firebase/firestore');
  const app=sdk.initializeApp({projectId:process.env.GCLOUD_PROJECT},`history-${uid}`);
  try{
    const client=clientFirestore.getFirestore(app);
    clientFirestore.connectFirestoreEmulator(client,'127.0.0.1',8180,{mockUserToken:{sub:uid}});
    const event=clientFirestore.doc(client,f.tracked.collection('history').doc(String(latest.revision)).path);
    await assert.rejects(clientFirestore.getDoc(event),{code:'permission-denied'});
    await assert.rejects(clientFirestore.setDoc(event,{revision:latest.revision}),{code:'permission-denied'});
  }finally{await sdk.deleteApp(app);}
});

test('uma falha no histórico cancela a alteração do acompanhamento na mesma transação',async()=>{
  const amendment='202699990006';
  const f=await legacyTrackedFixture(amendment);
  const before=await f.tracked.get();
  const conflicting=f.tracked.collection('history').doc('1');
  await conflicting.set({revision:1});
  await assert.rejects(call({action:'moveTrackedAmendment',amendment,expectedRevision:0,stage:'waiting'}),
    error=>error.code===6);
  const after=await f.tracked.get();
  assert.ok(after.updateTime.isEqual(before.updateTime));
  assert.equal(after.get('stage'),'queue');
  assert.equal(after.get('revision'),undefined);
  assert.deepEqual((await conflicting.get()).data(),{revision:1});
});

async function bindDossierScope(){
  const tenantRef=db.collection('tenants').doc(tenant);
  const monitor=db.collection('amendmentMonitors').doc(tenant);
  const owner={source:'camara',id:'99998888',name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'};
  const verified={year:2026,authorCode:'9999',scope:'b'.repeat(64),verified:true};
  await tenantRef.update({parliamentarian:owner});
  await monitor.set({identityFingerprint:amendmentIdentityFingerprint(owner),activeScopes:[verified]},{merge:true});
  return {tenantRef,monitor,owner,verified};
}

test('dossiê lê estado e primeiras páginas internas a partir do escopo materializado e preserva a evidência oficial',async()=>{
  const amendment='202699990007';
  const f=await legacyTrackedFixture(amendment);
  const {monitor}=await bindDossierScope();
  const canonical=monitor.collection('canonicalAmendments').doc(amendment);
  await canonical.set({amendment,version:'evidencia-sintetica',calculations:{paid:null},timeline:[]});
  const officialBefore=(await f.official.get()).updateTime;
  const canonicalBefore=(await canonical.get()).updateTime;
  for(let i=0;i<6;i++){
    await call({action:'moveTrackedAmendment',amendment,expectedRevision:i,stage:i%2?'queue':'waiting'});
    await call({action:'addTrackedNote',amendment,noteId:randomUUID(),text:`Anotação sintética ${i+1}`});
  }
  const verifiedReadsBefore=authorCalls;
  const response=await call({action:'dossierTracking',amendment});
  assert.equal(authorCalls,verifiedReadsBefore);
  assert.deepEqual(Object.keys(response).sort(),['amendment','tracking','version','year']);
  assert.equal(response.version,1);
  assert.equal(response.amendment,amendment);
  assert.equal(response.year,2026);
  assert.deepEqual(Object.keys(response.tracking).sort(),
    ['active','history','nextReviewDate','notes','ownerLabel','priority','revision','stage','updatedAt']);
  assert.equal(response.tracking.revision,6);
  assert.equal(response.tracking.active,true);
  assert.deepEqual(response.tracking.history.entries.map(event=>event.revision),[6,5,4,3,2]);
  assert.equal(response.tracking.history.next,2);
  assert.equal(response.tracking.notes.notes.length,5);
  assert.equal(response.tracking.notes.next,response.tracking.notes.notes.at(-1).id);
  assert.ok(response.tracking.notes.notes.every(note=>note.authorName==='Equipe Teste'&&
    !Object.hasOwn(note,'authorId')&&new Date(note.createdAt).toISOString()===note.createdAt));
  const notes=await call({action:'trackedNotes',amendment,after:response.tracking.notes.next});
  const tail=await call({action:'trackedHistory',amendment,after:response.tracking.history.next});
  assert.equal(notes.notes.length,1);
  assert.equal(new Set([...response.tracking.notes.notes,...notes.notes].map(note=>note.id)).size,6);
  assert.deepEqual(tail.entries.map(event=>event.revision),[1]);
  assert.ok((await f.official.get()).updateTime.isEqual(officialBefore));
  assert.ok((await canonical.get()).updateTime.isEqual(canonicalBefore));
});

test('dossiê exclui notas após encerramento e valida gabinete, autoria e exercício do registro',async()=>{
  const amendment='202699990008';
  const f=await legacyTrackedFixture(amendment);
  const {tenantRef,monitor,owner,verified}=await bindDossierScope();
  const request={action:'dossierTracking',amendment};
  const unavailable=error=>error.code==='failed-precondition'&&error.details?.reason==='SCOPE_UNAVAILABLE';

  assert.equal((await call({action:'dossierTracking',amendment:'202699990098'})).tracking,null);
  assert.equal((await call(request)).tracking.revision,0);
  await assert.rejects(call(request,other),{code:'permission-denied'});
  await assert.rejects(call({...request,amendment:'202688880008',authorCode:'8888'}),{code:'invalid-argument'});
  await assert.rejects(call({...request,amendment:'202599990008',year:2026}),unavailable);
  await monitor.update({activeScopes:[{...verified,verified:false}]});
  await assert.rejects(call(request),unavailable);
  await monitor.update({activeScopes:[verified]});
  await tenantRef.update({'parliamentarian.id':'99998887'});
  await assert.rejects(call(request),unavailable);
  await tenantRef.update({'parliamentarian.id':owner.id});
  await f.tracked.update({authorCode:'8888'});
  assert.equal((await call(request)).tracking,null);
  await f.tracked.update({authorCode:'9999'});
  await call({action:'addTrackedNote',amendment,noteId:randomUUID(),text:'Anotação sintética vigente.'});
  await call({action:'trackAmendment',amendment,expectedRevision:0,active:false});
  const closed=(await call(request)).tracking;
  assert.equal(closed.active,false);
  assert.equal(closed.notes,null);
  assert.equal(closed.history.entries[0].kind,'tracking');
  assert.equal(closed.history.entries[0].after.active,false);
  assert.equal(closed.revision,1);
  await db.collection('users').doc(uid).update({active:false});
  try{await assert.rejects(call(request),{code:'permission-denied'});}
  finally{await db.collection('users').doc(uid).update({active:true});}
});

test('gravações do acompanhamento revalidam revogação, gabinete e identidade depois da resolução do autor',async()=>{
  const userRef=db.collection('users').doc(uid);
  const tenantRef=db.collection('tenants').doc(tenant);
  const plan={...initialFields,priority:'critical'};
  const cases=[
    {action:{action:'updateTrackedAmendment',fields:plan},change:()=>userRef.update({active:false}),code:'permission-denied'},
    {action:{action:'moveTrackedAmendment',stage:'waiting'},change:()=>userRef.update({tenantId:other}),code:'permission-denied'},
    {action:{action:'trackAmendment',active:false},change:()=>userRef.update({role:'leader'}),code:'permission-denied'},
    {action:{action:'addTrackedNote',text:'Anotação sintética bloqueada.',noteId:randomUUID()},
      change:()=>tenantRef.update({status:'inactive'}),code:'failed-precondition'},
    {action:{action:'moveTrackedAmendment',stage:'waiting'},
      change:()=>tenantRef.update({'parliamentarian.budgetAuthorCode':'8888'}),code:'aborted'},
    {action:{action:'trackAmendment',active:true},change:()=>userRef.update({accessScope:'territory_agenda'}),code:'permission-denied'},
  ];
  const resolver=scope.clientAuthor;
  try{
    for(const [index,scenario] of cases.entries()){
      const amendment=`2026999900${String(20+index)}`;
      const f=await legacyTrackedFixture(amendment);
      const before=await f.tracked.get();
      scope.clientAuthor=async(owner,year)=>{
        const resolved=await resolver(owner,year);
        await scenario.change();
        return resolved;
      };
      await assert.rejects(call({...scenario.action,amendment,expectedRevision:0}),error=>
        error.code===scenario.code&&(scenario.code!=='aborted'||error.details?.reason==='SCOPE_UNAVAILABLE'));
      assert.ok((await f.tracked.get()).updateTime.isEqual(before.updateTime));
      assert.equal((await f.tracked.collection('history').get()).size,0);
      assert.equal((await f.tracked.collection('notes').get()).size,0);
      scope.clientAuthor=resolver;
    }
  }finally{
    scope.clientAuthor=resolver;
    await userRef.update({active:true,role:'admin',tenantId:tenant,accessScope:'full'});
    await tenantRef.update({status:'active','parliamentarian.budgetAuthorCode':'9999'});
  }
});

test('repetição de nota também exige autorização atual antes de confirmar a gravação existente',async()=>{
  const amendment='202699990030';
  const f=await legacyTrackedFixture(amendment);
  const request={action:'addTrackedNote',amendment,text:'Anotação sintética persistida.',noteId:randomUUID()};
  await call(request);
  const before=await f.tracked.get();
  const userRef=db.collection('users').doc(uid);
  const resolver=scope.clientAuthor;
  scope.clientAuthor=async(owner,year)=>{
    const result=await resolver(owner,year);
    await userRef.update({active:false});
    return result;
  };
  try{
    await assert.rejects(call(request),{code:'permission-denied'});
    assert.ok((await f.tracked.get()).updateTime.isEqual(before.updateTime));
    assert.equal((await f.tracked.collection('notes').get()).size,1);
  }finally{
    scope.clientAuthor=resolver;
    await userRef.update({active:true});
  }
});

test('recibo confirma repetição concorrente e resposta perdida sem reaplicar mudança ou histórico',async()=>{
  const amendment='202699990040';
  const f=await legacyTrackedFixture(amendment);
  const operationId=randomUUID();
  const request={action:'moveTrackedAmendment',amendment,stage:'waiting',expectedRevision:0,operationId};
  const [first,repeated]=await Promise.all([call(request),call(request)]);
  assert.deepEqual(first,repeated);
  assert.equal(first.revision,1);
  assert.equal((await f.tracked.collection('history').get()).size,1);
  assert.equal((await f.tracked.collection('operations').get()).size,1);
  await call({action:'moveTrackedAmendment',amendment,stage:'reviewed',expectedRevision:1,operationId:randomUUID()});
  assert.deepEqual(await call(request),first);
  assert.equal((await f.tracked.get()).get('stage'),'reviewed');
  assert.equal((await f.tracked.get()).get('revision'),2);
  const conflict=error=>error.code==='aborted'&&error.details?.reason==='IDEMPOTENCY_CONFLICT';
  await assert.rejects(call({...request,stage:'reviewing'}),conflict);
  await assert.rejects(call({...request,expectedRevision:2}),conflict);
  const secondUid=`${uid}-receipt`;
  await db.collection('users').doc(secondUid).set({active:true,role:'admin',tenantId:tenant,name:'Operador sintético'});
  await assert.rejects(handleAmendments({auth:{uid:secondUid,token:{}},data:{tenantId:tenant,...request}}),conflict);
  await db.collection('users').doc(uid).update({active:false});
  try{await assert.rejects(call(request),{code:'permission-denied'});}
  finally{await db.collection('users').doc(uid).update({active:true});}
});

test('planejamento e encerramento recuperam recibos, incluindo operações sem alteração',async()=>{
  const amendment='202699990041';
  const f=await legacyTrackedFixture(amendment);
  const update={action:'updateTrackedAmendment',amendment,fields:{...initialFields,priority:'high'},
    expectedRevision:0,operationId:randomUUID()};
  const first=await call(update);
  assert.deepEqual(await call(update),first);
  const unchanged={...update,expectedRevision:1,operationId:randomUUID()};
  assert.equal((await call(unchanged)).revision,1);
  const stopped={action:'trackAmendment',amendment,active:false,expectedRevision:1,operationId:randomUUID()};
  assert.equal((await call(stopped)).revision,2);
  assert.equal((await call(stopped)).revision,2);
  assert.equal((await call(update)).revision,1);
  assert.equal((await call(unchanged)).revision,1);
  assert.equal((await f.tracked.get()).get('active'),false);
  assert.equal((await f.tracked.collection('history').get()).size,2);
  assert.equal((await f.tracked.collection('operations').get()).size,3);
  const receipt=(await f.tracked.collection('operations').doc(update.operationId).get()).data();
  assert.deepEqual(Object.keys(receipt).sort(),['completedAt','ownerHash','requestHash','revision']);
  assert.equal(receipt.revision,1);
});

test('operação requer revisão e identificador válido e falhas não deixam recibo parcial',async()=>{
  const amendment='202699990042';
  const f=await legacyTrackedFixture(amendment);
  const request={action:'moveTrackedAmendment',amendment,stage:'waiting',expectedRevision:0,operationId:randomUUID()};
  for(const operationId of [null,'../../outro','invalido']){
    await assert.rejects(call({...request,operationId}),{code:'invalid-argument'});
  }
  await assert.rejects(call({...request,expectedRevision:undefined}),{code:'invalid-argument'});
  const collision=f.tracked.collection('history').doc('1');
  await collision.set({revision:1});
  await assert.rejects(call(request),error=>error.code===6);
  assert.equal((await f.tracked.collection('operations').get()).size,0);
  assert.equal((await f.tracked.get()).get('revision'),undefined);
  await collision.delete();
  assert.equal((await call(request)).revision,1);
  assert.deepEqual(await call({...request,operationId:request.operationId.toUpperCase()}),await call(request));
});

test('página de notas mantém ordem com horários iguais e lê cursor e acompanhamento sem escrita',async()=>{
  const amendment='202699990050';
  const f=await legacyTrackedFixture(amendment);
  const batch=db.batch();
  const createdAt=Timestamp.fromMillis(1000);
  for(let i=0;i<21;i++){
    batch.create(f.tracked.collection('notes').doc(randomUUID()),
      {text:`Nota sintética ${i+1}`,authorName:'Equipe Teste',authorId:uid,createdAt});
  }
  await batch.commit();
  const before=(await f.tracked.get()).updateTime;
  const first=await call({action:'trackedNotes',amendment});
  assert.equal(first.notes.length,20);
  assert.equal(first.next,first.notes.at(-1).id);
  await f.tracked.collection('notes').add({text:'Nota posterior sintética',authorName:'Equipe Teste',createdAt:Timestamp.fromMillis(2000)});
  const second=await call({action:'trackedNotes',amendment,after:first.next});
  assert.equal(second.notes.length,1);
  assert.equal(second.next,null);
  assert.equal(new Set([...first.notes,...second.notes].map(note=>note.id)).size,21);
  assert.ok((await f.tracked.get()).updateTime.isEqual(before));
  await assert.rejects(call({action:'trackedNotes',amendment,after:randomUUID()}),{code:'invalid-argument'});
  await assert.rejects(call({action:'trackedNotes',amendment,after:'../../notes'}),{code:'invalid-argument'});
});

test('notas e histórico revalidam acesso e identidade durante leitura, inclusive com cursor',async()=>{
  const userRef=db.collection('users').doc(uid);
  const tenantRef=db.collection('tenants').doc(tenant);
  const resolver=scope.clientAuthor;
  const scenarios=[
    {change:()=>userRef.update({active:false}),code:'permission-denied'},
    {change:()=>userRef.update({tenantId:other}),code:'permission-denied'},
    {change:()=>tenantRef.update({status:'inactive'}),code:'failed-precondition'},
    {change:()=>tenantRef.update({'parliamentarian.budgetAuthorCode':'8888'}),code:'aborted'},
  ];
  try{
    for(const [actionIndex,action] of ['trackedNotes','trackedHistory'].entries()){
      for(const [index,scenario] of scenarios.entries()){
        const amendment=`2026999900${60+actionIndex*10+index}`;
        const f=await legacyTrackedFixture(amendment);
        const noteId=randomUUID();
        await call({action:'addTrackedNote',amendment,noteId,text:'Nota sintética autorizada.'});
        await call({action:'moveTrackedAmendment',amendment,stage:'waiting',expectedRevision:0});
        const before=(await f.tracked.get()).updateTime;
        scope.clientAuthor=async(owner,year)=>{
          const result=await resolver(owner,year);
          await scenario.change();
          return result;
        };
        const after=index%2===0?undefined:action==='trackedNotes'?noteId:1;
        await assert.rejects(call({action,amendment,...(after===undefined?{}:{after})}),error=>
          error.code===scenario.code&&(scenario.code!=='aborted'||error.details?.reason==='SCOPE_UNAVAILABLE'));
        assert.ok((await f.tracked.get()).updateTime.isEqual(before));
        scope.clientAuthor=resolver;
      }
    }
  }finally{
    scope.clientAuthor=resolver;
    await userRef.update({active:true,role:'admin',tenantId:tenant});
    await tenantRef.update({status:'active','parliamentarian.budgetAuthorCode':'9999'});
  }
});

let pageSerial=0;
async function pageFixture(){
  const pageTenant=`${tenant}-page-${++pageSerial}`;
  const pageUid=`${uid}-page-${pageSerial}`;
  const owner={source:'camara',id:'99998888',name:'TEST AUTHOR',budgetAuthorCode:'9999'};
  const monitor=db.collection('amendmentMonitors').doc(pageTenant);
  const tenantRef=db.collection('tenants').doc(pageTenant);
  const userRef=db.collection('users').doc(pageUid);
  const official=monitor.collection('scopes').doc(amendmentScopeHash(2026,'9999'));
  const codes=Array.from({length:25},(_,i)=>`20269999${String(i+1).padStart(4,'0')}`);
  const batch=db.batch();
  batch.set(tenantRef,{status:'active',parliamentarian:owner});
  batch.set(userRef,{active:true,role:'admin',tenantId:pageTenant});
  batch.set(monitor,{identityFingerprint:amendmentIdentityFingerprint(owner),
    activeScopes:[{year:2026,authorCode:'9999',scope:'a'.repeat(64),verified:true}]});
  batch.set(official,{year:2026,authorCode:'9999',schemaVersion:2});
  for(const code of codes){
    batch.set(monitor.collection('trackedAmendments').doc(code),
      {amendment:code,year:2026,authorCode:'9999',active:true,stage:'queue',...initialFields});
    if(code!==codes.at(-1))batch.set(official.collection('amendments').doc(code),
      {active:true,row:{amendment:code,paymentStatus:'Empenhado sem pagamento'}});
  }
  batch.set(monitor.collection('trackedAmendments').doc('202699990100'),
    {year:2026,authorCode:'9999',active:false});
  batch.set(monitor.collection('trackedAmendments').doc('202688880100'),
    {year:2026,authorCode:'8888',active:true});
  batch.set(monitor.collection('trackedAmendments').doc('202599990100'),
    {year:2025,authorCode:'9999',active:true});
  await batch.commit();
  const page=(data={})=>handleAmendments({auth:{uid:pageUid,token:{}},
    data:{tenantId:pageTenant,action:'trackedPage',year:2026,...data}});
  return {page,codes,monitor,tenantRef,userRef,pageTenant};
}

test('página de acompanhamento limita consultas, separa exercício e autoria e preserva retrato ausente',async()=>{
  const f=await pageFixture();
  const before=authorCalls;
  const first=await f.page();
  const second=await f.page({after:first.next});
  assert.equal(authorCalls,before);
  assert.equal(first.version,1);
  assert.equal(first.year,2026);
  assert.equal(first.items.length,20);
  assert.equal(first.next,f.codes[19]);
  assert.equal(second.items.length,5);
  assert.equal(second.next,null);
  const items=[...first.items,...second.items];
  assert.deepEqual(items.map(item=>item.amendment),f.codes);
  assert.ok(items.every(item=>item.revision===0&&!Object.hasOwn(item,'authorCode')));
  assert.equal(first.items[0].row.paymentStatus,'Empenhado sem pagamento');
  assert.equal(second.items.at(-1).row,null);
  const original=(await f.monitor.collection('trackedAmendments').doc(f.codes[0]).get()).data();
  assert.equal(original.revision,undefined);
});

test('página de acompanhamento valida cursor e revalida acesso e identidade a cada continuação',async()=>{
  const f=await pageFixture();
  const first=await f.page();
  for(const after of [null,'../../outro','202688880001','202699999999']){
    await assert.rejects(f.page({after}),{code:'invalid-argument'});
  }
  await assert.rejects(f.page({year:'2026'}),{code:'invalid-argument'});
  await assert.rejects(f.page({year:2025}),error=>error.details?.reason==='SCOPE_UNAVAILABLE');
  await assert.rejects(f.page({tenantId:other}),{code:'permission-denied'});
  const anchor=f.monitor.collection('trackedAmendments').doc(first.next);
  await anchor.update({active:false});
  await assert.rejects(f.page({after:first.next}),{code:'invalid-argument'});
  await anchor.update({active:true});
  await f.userRef.update({active:false});
  await assert.rejects(f.page({after:first.next}),{code:'permission-denied'});
  await f.userRef.update({active:true});
  await f.tenantRef.update({'parliamentarian.id':'99998887'});
  await assert.rejects(f.page({after:first.next}),error=>error.details?.reason==='SCOPE_UNAVAILABLE');
  await f.tenantRef.update({'parliamentarian.id':'99998888'});
  const batch=db.batch();
  for(const code of f.codes)batch.update(f.monitor.collection('trackedAmendments').doc(code),{active:false});
  await batch.commit();
  assert.deepEqual(await f.page(),{version:1,year:2026,items:[],next:null});
});

test('resumo conta todas as páginas por etapa, inclui legados e mantém o mesmo recorte autorizado',async()=>{
  const f=await pageFixture();
  const tracked=f.monitor.collection('trackedAmendments');
  const batch=db.batch();
  batch.update(tracked.doc(f.codes[0]),{stage:'reviewing'});
  batch.update(tracked.doc(f.codes[1]),{stage:'waiting'});
  batch.update(tracked.doc(f.codes[2]),{stage:'reviewed'});
  batch.update(tracked.doc(f.codes[3]),{stage:FieldValue.delete()});
  batch.update(tracked.doc(f.codes[4]),{stage:'etapa-legada'});
  await batch.commit();
  const before=(await tracked.doc(f.codes[0]).get()).updateTime;
  const catalogCalls=authorCalls;
  const summary=await f.page({action:'trackedSummary'});
  assert.deepEqual(summary,{version:1,year:2026,total:25,stages:{queue:22,reviewing:1,waiting:1,reviewed:1}});
  assert.equal(authorCalls,catalogCalls);
  const first=await f.page();
  const second=await f.page({after:first.next});
  const fromPages={queue:0,reviewing:0,waiting:0,reviewed:0};
  for(const item of [...first.items,...second.items])fromPages[item.stage]++;
  assert.deepEqual(summary.stages,fromPages);
  assert.ok((await tracked.doc(f.codes[0]).get()).updateTime.isEqual(before));
  await tracked.doc(f.codes[0]).update({active:false});
  assert.deepEqual(await f.page({action:'trackedSummary'}),
    {version:1,year:2026,total:24,stages:{queue:22,reviewing:0,waiting:1,reviewed:1}});
});

test('resumo revalida autorização e autoria e retorna zeros quando o acompanhamento ativo está vazio',async()=>{
  const f=await pageFixture();
  const summary=(overrides={})=>f.page({action:'trackedSummary',...overrides});
  await assert.rejects(summary({year:'2026'}),{code:'invalid-argument'});
  await assert.rejects(summary({year:2025}),error=>error.details?.reason==='SCOPE_UNAVAILABLE');
  await assert.rejects(summary({tenantId:other}),{code:'permission-denied'});
  await f.userRef.update({active:false});
  await assert.rejects(summary(),{code:'permission-denied'});
  await f.userRef.update({active:true});
  await f.tenantRef.update({'parliamentarian.id':'99998887'});
  await assert.rejects(summary(),error=>error.details?.reason==='SCOPE_UNAVAILABLE');
  await f.tenantRef.update({'parliamentarian.id':'99998888'});
  const batch=db.batch();
  for(const code of f.codes)batch.update(f.monitor.collection('trackedAmendments').doc(code),{active:false});
  await batch.commit();
  assert.deepEqual(await summary(),{version:1,year:2026,total:0,stages:{queue:0,reviewing:0,waiting:0,reviewed:0}});
});

test('consulta de operação confirma a revisão original e mantém a mesma resposta para recibos ausentes ou de outro operador',async()=>{
  const amendment='202699990080';
  const f=await legacyTrackedFixture(amendment);
  await bindDossierScope();
  const operationId=randomUUID();
  const request={action:'trackedOperation',amendment,operationId};
  const missing=await call(request);
  assert.deepEqual(missing,{version:1,amendment,operationId,status:'unknown',revision:null,completedAt:null});
  await call({action:'moveTrackedAmendment',amendment,operationId,expectedRevision:0,stage:'waiting'});
  const receipt=f.tracked.collection('operations').doc(operationId);
  const before=(await receipt.get()).updateTime;
  const catalogCalls=authorCalls;
  const confirmed=await call(request);
  assert.equal(authorCalls,catalogCalls);
  assert.deepEqual(Object.keys(confirmed).sort(),['amendment','completedAt','operationId','revision','status','version']);
  assert.equal(confirmed.status,'completed');
  assert.equal(confirmed.revision,1);
  assert.equal(new Date(confirmed.completedAt).toISOString(),confirmed.completedAt);
  await call({action:'trackAmendment',amendment,active:false,expectedRevision:1,operationId:randomUUID()});
  assert.deepEqual(await call(request),confirmed);
  assert.deepEqual(await call({...request,operationId:operationId.toUpperCase()}),confirmed);
  assert.ok((await receipt.get()).updateTime.isEqual(before));
  const secondUid=`${uid}-inspect`;
  await db.collection('users').doc(secondUid).set({active:true,role:'admin',tenantId:tenant});
  assert.deepEqual(await handleAmendments({auth:{uid:secondUid,token:{}},data:{tenantId:tenant,...request}}),missing);
  await receipt.update({ownerHash:FieldValue.delete()});
  assert.deepEqual(await call(request),missing);
});

test('consulta de operação valida o identificador, escopo e autorização atual',async()=>{
  const amendment='202699990081';
  const f=await legacyTrackedFixture(amendment);
  const {tenantRef}=await bindDossierScope();
  const operationId=randomUUID();
  await call({action:'moveTrackedAmendment',amendment,expectedRevision:0,stage:'waiting',operationId});
  const request={action:'trackedOperation',amendment,operationId};
  for(const invalid of [undefined,null,'../../outro','invalido']){
    await assert.rejects(call({...request,operationId:invalid}),{code:'invalid-argument'});
  }
  await assert.rejects(call(request,other),{code:'permission-denied'});
  await assert.rejects(call({...request,amendment:'202688880081'}),{code:'invalid-argument'});
  await db.collection('users').doc(uid).update({active:false});
  try{await assert.rejects(call(request),{code:'permission-denied'});}
  finally{await db.collection('users').doc(uid).update({active:true});}
  await tenantRef.update({'parliamentarian.id':'99998887'});
  await assert.rejects(call(request),error=>error.details?.reason==='SCOPE_UNAVAILABLE');
  await tenantRef.update({'parliamentarian.id':'99998888'});
  await f.tracked.collection('operations').doc(operationId).update({revision:'invalid'});
  await assert.rejects(call(request),error=>error.code==='failed-precondition'&&error.details?.reason==='REVISION_UNAVAILABLE');
});

test('CRUD de notas usa revisão própria, recibos idempotentes e exclusão auditável sem alterar planejamento',async()=>{
  const tenantId=`${tenant}-crud`,actorId=`${uid}-crud`,amendment='202699990090';
  await db.collection('tenants').doc(tenantId).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});
  await db.collection('users').doc(actorId).set({active:true,role:'admin',tenantId,name:'Equipe sintética CRUD'});
  const parent=db.collection('amendmentMonitors').doc(tenantId),scopeRef=parent.collection('scopes').doc(amendmentScopeHash(2026,'9999'));
  await scopeRef.set({year:2026,authorCode:'9999',schemaVersion:2});
  await scopeRef.collection('amendments').doc(amendment).set({active:true,row:{amendment,paymentStatus:'Sem confirmação',essential:{rp:'RP6'}}});
  const request=data=>handleAmendments({auth:{uid:actorId,token:{}},data:{tenantId,...data}});
  await request({action:'trackAmendment',amendment,active:true});
  const ref=parent.collection('trackedAmendments').doc(amendment),before=(await ref.get()).data(),id=randomUUID();
  const create={action:'addTrackedNote',amendment,noteId:id,text:'Contexto sintético original.'};
  await request(create);
  const edit={action:'updateTrackedNote',amendment,noteId:id,text:'Contexto sintético revisado.',expectedRevision:0,operationId:randomUUID()};
  assert.deepEqual(await request(edit),{id,revision:1,deleted:false});
  assert.deepEqual(await request(edit),{id,revision:1,deleted:false});
  await assert.rejects(request({...edit,text:'Payload diferente.'}),error=>error.details?.reason==='IDEMPOTENCY_CONFLICT');
  await assert.rejects(request({...edit,operationId:randomUUID()}),error=>error.details?.reason==='REVISION_CONFLICT');
  await request(create); // Creation receipt still confirms its original text after an edit.
  const notes=await request({action:'trackedNotes',amendment});
  assert.equal(notes.notes[0].text,edit.text);assert.equal(notes.notes[0].revision,1);
  const remove={action:'deleteTrackedNote',amendment,noteId:id,expectedRevision:1,operationId:randomUUID()};
  assert.deepEqual(await request(remove),{id,revision:2,deleted:true});
  assert.deepEqual(await request(remove),{id,revision:2,deleted:true});
  await request(create); // Must not resurrect a deleted note.
  assert.deepEqual(await request(edit),{id,revision:1,deleted:false}); // Old receipt, no replay.
  const removed=(await request({action:'trackedNotes',amendment})).notes[0];
  assert.equal(removed.deleted,true);assert.equal(removed.text,'Anotação excluída.');
  assert.equal((await ref.get()).get('noteCount'),0);assert.equal((await ref.get()).get('latestNote'),null);
  assert.equal((await ref.get()).get('revision'),before.revision);
  assert.equal((await ref.collection('notes').doc(id).collection('revisions').get()).size,2);
  await assert.rejects(request({...edit,operationId:randomUUID(),expectedRevision:2}),{code:'not-found'});
  await db.collection('users').doc(actorId).update({role:'staff'});
  await assert.rejects(request({...remove,operationId:randomUUID()}),{code:'permission-denied'});
  await db.collection('users').doc(actorId).update({role:'admin',tenantId:other});
  await assert.rejects(request({...remove,operationId:randomUUID()}),{code:'permission-denied'});
});
