const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID, createHash} = require('node:crypto');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, Timestamp} = require('firebase-admin/firestore');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
initializeApp({projectId:process.env.GCLOUD_PROJECT});
const db = getFirestore();
const {setupV2} = require('./helpers/mandato-v2-fixture.cjs');
const {monitorIdentity} = require('../lib/mandate-alert-model');
const {handleMandatoNews, parseMandatoNewsInput} = require('../lib/mandato-news');
after(() => db.terminate());
const identity = {name:'Parlamentar de teste',id:'123',source:'camara'};
const id = n => createHash('sha256').update(String(n)).digest('hex');
const page = {version:1,action:'publicationPage',start:'2026-12-01',end:'2026-12-08',category:'official'};

test('entrada C02 recusa autoridade fornecida pelo navegador', () => {
  assert.deepEqual(parseMandatoNewsInput({version:1,action:'state'}), {version:1,action:'state'});
  for (const patch of [{tenantId:'outro'},{uid:'outro'},{permissionIds:['politica.noticias.read']},
    {category:'all'},{archive:'false'},{start:'2026-13-01'},{version:2}])
    assert.throws(() => parseMandatoNewsInput({...page,...patch}), {code:'invalid-argument'});
  assert.deepEqual(parseMandatoNewsInput({version:1,action:'runNow'}), {version:1,action:'runNow'});
  for (const input of [{version:1,action:'runNow',tenantId:'outro'},
    {version:1,action:'backfillPeriod',start:'2026-13-01',end:'2026-12-08'},
    {version:1,action:'backfillPeriod',start:'2026-12-01',end:'2026-12-08',uid:'outro'}])
    assert.throws(() => parseMandatoNewsInput(input), {code:'invalid-argument'});
  assert.deepEqual(parseMandatoNewsInput({version:1,action:'readAll'}), {version:1,action:'readAll'});
  for (const input of [{version:1,action:'readAll',tenantId:'outro'}, {version:1,action:'readAll',id:id(1)}])
    assert.throws(() => parseMandatoNewsInput(input), {code:'invalid-argument'});
  const save = {version:1,action:'savePreferences',emailOfficial:true,emailNews:false,expectedRevision:0,operationId:randomUUID()};
  assert.deepEqual(parseMandatoNewsInput(save), save);
  for (const input of [{...save,tenantId:'outro'}, {...save,userId:'outro'}, {...save,expectedRevision:-1},
    {...save,emailNews:'yes'}, {...save,operationId:'bad'}, {version:1,action:'deliveries',uid:'outro'}])
    assert.throws(() => parseMandatoNewsInput(input), {code:'invalid-argument'});
});

test('preferências por UID exigem grant, revisão e repetição idempotente', async () => {
  const f = await setupV2(db);
  const readerProfile = await f.custom('news-pref-read-'+randomUUID(), ['politica.noticias.read']);
  const writerProfile = await f.custom('news-pref-write-'+randomUUID(), ['politica.noticias.read','politica.noticias.preferences.write']);
  const reader = await f.user([readerProfile]);
  const writer = await f.user([writerProfile]);
  const other = await f.user([writerProfile]);
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:identity});
  const call = (uid,input,enabled=true) => handleMandatoNews(db,uid,input,{enabled,cursorKey:f.key});
  const prefs = {version:1,action:'preferences'};
  assert.deepEqual((await call(writer,prefs)).preferences,{emailOfficial:false,emailNews:false,revision:0});
  const save = {version:1,action:'savePreferences',emailOfficial:true,emailNews:false,expectedRevision:0,operationId:randomUUID()};
  await assert.rejects(call(reader,save),{code:'permission-denied'});
  await assert.rejects(call(writer,save,false),{code:'failed-precondition'});
  const first = await call(writer,save);
  assert.deepEqual(first.preferences,{emailOfficial:true,emailNews:false,revision:1});
  assert.deepEqual(await call(writer,save),first);
  await assert.rejects(call(writer,{...save,emailNews:true}),{code:'already-exists'});
  await assert.rejects(call(writer,{...save,operationId:randomUUID()}),{code:'aborted'});
  assert.deepEqual((await call(other,prefs)).preferences,{emailOfficial:false,emailNews:false,revision:0});
  const legacy = await db.doc(`mandateAlertTenants/${f.tenant}/preferences/${writer}`).get();
  const central = await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${writer}`).get();
  assert.equal(legacy.get('emailOfficial'),true);
  assert.equal(central.get('emailOfficial'),true);
  const activatedAt = central.get('emailOfficialAt').toMillis();
  const changed = await call(writer,{...save,emailNews:true,expectedRevision:1,operationId:randomUUID()});
  assert.equal(changed.preferences.revision,2);
  assert.equal((await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${writer}`).get()).get('emailOfficialAt').toMillis(),activatedAt);
  await call(writer,{...save,emailOfficial:false,emailNews:true,expectedRevision:2,operationId:randomUUID()});
  await call(writer,{...save,emailOfficial:true,emailNews:true,expectedRevision:3,operationId:randomUUID()});
  assert.ok((await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${writer}`).get()).get('emailOfficialAt').toMillis() >= activatedAt);
  await f.root.collection('profiles').doc(writerProfile).update({permissionIds:['politica.noticias.read']});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(writer,{...save,emailOfficial:false,expectedRevision:4,operationId:randomUUID()}),{code:'permission-denied'});
});

test('entregas projetam somente jobs do ator e distinguem aceite de confirmação', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('news-delivery-'+randomUUID(), ['politica.noticias.read']);
  const uid = await f.user([profile]);
  const other = await f.user([profile]);
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:identity});
  const key = monitorIdentity(identity).key;
  const now = Timestamp.now();
  const email = db.collection('mandateAlertEmailJobs');
  const whatsapp = db.collection('whatsappAssistantJobs');
  await Promise.all([
    email.doc(id('email-ok')).set({tenantId:f.tenant,userId:uid,identityKey:key,category:'official',status:'accepted',createdAt:now}),
    email.doc(id('email-unknown')).set({tenantId:f.tenant,userId:uid,identityKey:key,category:'news',status:'delivery_unknown',createdAt:now}),
    email.doc(id('other-user')).set({tenantId:f.tenant,userId:other,identityKey:key,status:'accepted',createdAt:now}),
    email.doc(id('old-identity')).set({tenantId:f.tenant,userId:uid,identityKey:id('old'),status:'accepted',createdAt:now}),
    whatsapp.doc(id('wa-delivered')).set({tenantId:f.tenant,userId:uid,identityKey:key,kind:'mandate-alert',status:'delivered',createdAt:now}),
    whatsapp.doc(id('wa-conversation')).set({tenantId:f.tenant,userId:uid,identityKey:key,kind:'conversation',status:'accepted',createdAt:now}),
  ]);
  const call = (actor) => handleMandatoNews(db,actor,{version:1,action:'deliveries'},{enabled:true,cursorKey:f.key});
  const result = await call(uid);
  assert.equal(result.items.length,3);
  const accepted = result.items.find(row => row.id === id('email-ok'));
  assert.equal(accepted.outcome,'accepted');
  assert.equal(accepted.deliveryConfirmed,false);
  assert.equal(result.items.find(row => row.id === id('email-unknown')).outcome,'unknown');
  assert.equal(result.items.find(row => row.id === id('wa-delivered')).deliveryConfirmed,true);
  const unavailableWhatsApp = {where(){return this},orderBy(){return this},limit(){return this},get(){return Promise.reject(new Error('canal indisponível'))}};
  const partialDb = new Proxy(db,{get(target,property){
    if(property==='collection')return name => name==='whatsappAssistantJobs' ? unavailableWhatsApp : target.collection(name);
    const value=Reflect.get(target,property);return typeof value==='function'?value.bind(target):value;
  }});
  const partial = await handleMandatoNews(partialDb,uid,{version:1,action:'deliveries'},{enabled:true,cursorKey:f.key});
  assert.equal(partial.channels.email,'available');
  assert.equal(partial.channels.whatsapp,'unavailable');
  assert.equal(partial.items.length,2);
  assert.equal((await call(other)).items.length,1);
  const foreign = await setupV2(db);
  const foreignProfile = await foreign.custom('news-delivery-'+randomUUID(), ['politica.noticias.read']);
  const foreignUid = await foreign.user([foreignProfile]);
  await db.doc(`tenants/${foreign.tenant}`).update({parliamentarian:identity});
  assert.equal((await call(foreignUid)).items.length,0);
  await f.root.collection('profiles').doc(profile).update({permissionIds:[]});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(uid),{code:'permission-denied'});
});

test('coleta C02 exige grant próprio e enfileira jobs deduplicados por identidade', async () => {
  const f = await setupV2(db);
  const collectorProfile = await f.custom('news-collector-'+randomUUID(), ['politica.noticias.read','politica.noticias.collect']);
  const readerProfile = await f.custom('news-reader-'+randomUUID(), ['politica.noticias.read']);
  const collector = await f.user([collectorProfile]);
  const reader = await f.user([readerProfile]);
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const yesterdayDate = new Date(`${today}T12:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate()-1);
  const historyInput = {version:1,action:'backfillPeriod',start:yesterdayDate.toISOString().slice(0,10),end:yesterdayDate.toISOString().slice(0,10)};
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:identity});
  const call = (uid, input) => handleMandatoNews(db,uid,input,{enabled:true,cursorKey:f.key});
  await assert.rejects(call(reader,{version:1,action:'runNow'}), {code:'permission-denied'});
  await assert.rejects(call(reader,historyInput), {code:'permission-denied'});
  const first = await call(collector,{version:1,action:'runNow'});
  assert.deepEqual(first,{origin:'mandate',queued:4});
  assert.deepEqual(await call(collector,{version:1,action:'runNow'}),{origin:'mandate',queued:0});
  const jobs = await db.collection('mandateAlertJobs').where('tenantId','==',f.tenant).get();
  assert.equal(jobs.size,4);
  assert.ok(jobs.docs.every(doc => doc.get('identityKey') === monitorIdentity(identity).key));
  const history = await call(collector,historyInput);
  assert.deepEqual(history,{origin:'mandate',queued:4});
  assert.deepEqual(await call(collector,historyInput),{origin:'mandate',queued:0});
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:{name:'Outro parlamentar',id:'456',source:'camara'}});
  assert.deepEqual(await call(collector,{version:1,action:'runNow'}),{origin:'mandate',queued:4});
  await f.root.collection('profiles').doc(collectorProfile).update({permissionIds:['politica.noticias.read']});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(collector,{version:1,action:'runNow'}), {code:'permission-denied'});
});

test('origem Mandato exige grant, isola recibo e vincula cursor ao ator e recorte', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('news-'+randomUUID(), ['politica.noticias.read','politica.noticias.mark_read']);
  const readOnlyProfile = await f.custom('news-read-'+randomUUID(), ['politica.noticias.read']);
  const uid = await f.user([profile]);
  const other = await f.user([profile]);
  const readOnly = await f.user([readOnlyProfile]);
  const noGrant = await f.user([]);
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:identity});
  const key = monitorIdentity(identity).key;
  const root = db.collection('mandateAlertTenants').doc(f.tenant);
  const batch = db.batch();
  for (let n=0;n<21;n++) batch.set(root.collection('events').doc(id(n)), {
    identityKey:key,category:'official',source:'camara',title:`Evento ${n}`,publishedAt:'2026-12-07',
    observedAt:Timestamp.now(),read:false,evidence:'Fonte oficial',
  });
  batch.set(root.collection('events').doc(id('outra-identidade')), {
    identityKey:id('outro'),category:'official',source:'camara',title:'Não visível',publishedAt:'2026-12-07',
    observedAt:Timestamp.now(),read:false,
  });
  await batch.commit();
  const call = (actor,q,options={}) => handleMandatoNews(db,actor,q,{enabled:true,cursorKey:f.key,...options});
  await assert.rejects(call(uid,page,{enabled:false}), {code:'failed-precondition'});
  await assert.rejects(call(noGrant,page), {code:'permission-denied'});
  await assert.rejects(call(readOnly,{version:1,action:'read',id:id(0)}), {code:'permission-denied'});
  await assert.rejects(call(readOnly,{version:1,action:'readAll'}), {code:'permission-denied'});
  await assert.rejects(call(undefined,page), {code:'unauthenticated'});
  const first = await call(uid,page);
  assert.equal(first.events.length,20);
  assert.ok(first.nextCursor);
  const second = await call(uid,{...page,cursor:first.nextCursor});
  assert.equal(second.events.length,1);
  await assert.rejects(call(other,{...page,cursor:first.nextCursor}), {code:'invalid-argument'});
  const foreign = await setupV2(db);
  const foreignProfile = await foreign.custom('news-'+randomUUID(), ['politica.noticias.read']);
  const foreignUid = await foreign.user([foreignProfile]);
  await db.doc(`tenants/${foreign.tenant}`).update({parliamentarian:identity});
  await assert.rejects(call(foreignUid,{...page,cursor:first.nextCursor}), {code:'invalid-argument'});
  assert.equal((await call(foreignUid,page)).events.length,0);
  await assert.rejects(call(uid,{...page,category:'news',cursor:first.nextCursor}), {code:'invalid-argument'});
  await assert.rejects(call(uid,{...page,archive:true,cursor:first.nextCursor}), {code:'invalid-argument'});
  const state = await call(uid,{version:1,action:'state'});
  assert.equal(state.origin,'mandate');
  assert.equal(state.unread,21);
  assert.equal(state.events.length,21);
  const eventId = first.events[0].id;
  await call(uid,{version:1,action:'read',id:eventId});
  assert.equal((await call(uid,{version:1,action:'state'})).unread,20);
  assert.equal((await call(other,{version:1,action:'state'})).unread,21);
  await assert.rejects(call(uid,{version:1,action:'read',id:id('outra-identidade')}), {code:'not-found'});
  assert.deepEqual(await call(uid,{version:1,action:'readAll'}), {origin:'mandate',marked:20});
  assert.deepEqual(await call(uid,{version:1,action:'readAll'}), {origin:'mandate',marked:0});
  assert.equal((await call(uid,{version:1,action:'state'})).unread,0);
  assert.equal((await call(other,{version:1,action:'state'})).unread,21);
  assert.equal((await call(foreignUid,{version:1,action:'state'})).unread,0);
  assert.equal((await root.collection('events').doc(id('outra-identidade')).get()).get('read'),false);
  await f.root.collection('profiles').doc(profile).update({permissionIds:[]});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(uid,page), {code:'permission-denied'});
  await assert.rejects(call(uid,{version:1,action:'readAll'}), {code:'permission-denied'});
});

test('RSS e logs C02 usam grants próprios, identidade persistida e projeções mínimas', async () => {
  const f = await setupV2(db);
  const readerProfile = await f.custom('news-base-'+randomUUID(), ['politica.noticias.read']);
  const webProfile = await f.custom('news-web-'+randomUUID(), ['politica.noticias.read','politica.noticias.web.read']);
  const logsProfile = await f.custom('news-logs-'+randomUUID(), ['politica.noticias.read','politica.noticias.diagnostics.read']);
  const reader = await f.user([readerProfile]), webUser = await f.user([webProfile]), logsUser = await f.user([logsProfile]);
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:identity});
  const key = monitorIdentity(identity).key;
  const webInput = {version:1,action:'webNews',start:'2026-12-01',end:'2026-12-08'};
  const logsInput = {version:1,action:'searchLogs'};
  for (const invalid of [{...webInput,tenantId:f.tenant},{...webInput,identity},{...webInput,end:'2026-13-01'},
    {...logsInput,userId:webUser}]) assert.throws(() => parseMandatoNewsInput(invalid), {code:'invalid-argument'});
  let calls = 0;
  const webNews = async input => {
    calls++;
    assert.deepEqual(input,{tenantId:f.tenant,identity:monitorIdentity(identity),start:'2026-12-01',end:'2026-12-08'});
    return {rows:[{title:'Notícia',publishedAt:'2026-12-07T12:00:00.000Z',url:'https://news.google.com/rss/articles/ABC',publisher:'Veículo'}],
      count:1,source:'Google News RSS',period:{start:input.start,end:input.end},checkedAt:'2026-12-08T12:00:00.000Z',
      nextRefreshAt:'2026-12-08T12:30:00.000Z',fromCache:false,stale:false,scope:'Somente metadados',
      feedUrl:'https://news.google.com/rss/search',query:'nome privado'};
  };
  const call = (uid,input) => handleMandatoNews(db,uid,input,{enabled:true,cursorKey:f.key,webNews});
  await assert.rejects(call(reader,webInput),{code:'permission-denied'});
  await assert.rejects(call(reader,logsInput),{code:'permission-denied'});
  await assert.rejects(call(webUser,logsInput),{code:'permission-denied'});
  await assert.rejects(call(logsUser,webInput),{code:'permission-denied'});
  assert.equal(calls,0);
  const web = await call(webUser,webInput);
  assert.equal(web.rows.length,1);
  assert.equal(web.origin,'mandate');
  assert.equal('query' in web,false);
  assert.equal('feedUrl' in web,false);
  await db.collection('mandateAlertJobs').doc(id('log-visible')).set({tenantId:f.tenant,identityKey:key,source:'news',
    period:{start:'2026-12-01',end:'2026-12-08'},status:'done',createdAt:Timestamp.now(),scanned:4,total:4,
    warnings:['conteúdo privado'],unavailable:[],error:'segredo privado'});
  await db.collection('mandateAlertJobs').doc(id('log-other')).set({tenantId:f.tenant,identityKey:id('other'),
    source:'news',status:'failed',createdAt:Timestamp.now(),error:'outro'});
  const logs = await call(logsUser,logsInput);
  assert.equal(logs.coverage,'recent_jobs');
  assert.equal(logs.logs.length,1);
  assert.equal(logs.logs[0].warningCount,1);
  assert.equal('warnings' in logs.logs[0],false);
  assert.equal('error' in logs.logs[0],false);
  await assert.rejects(handleMandatoNews(db,webUser,webInput,{enabled:true,cursorKey:f.key,
    webNews:async () => { throw Error('RSS indisponível'); }}), /RSS indisponível/);
  let releaseFetch;
  let fetchStarted;
  const started = new Promise(resolve => { fetchStarted = resolve; });
  const pending = handleMandatoNews(db,webUser,webInput,{enabled:true,cursorKey:f.key,
    webNews:async input => { fetchStarted(); await new Promise(resolve => { releaseFetch = resolve; }); return webNews(input); }});
  await started;
  await f.root.collection('profiles').doc(webProfile).update({permissionIds:['politica.noticias.read']});
  await f.root.update({policyRevision:2});
  releaseFetch();
  await assert.rejects(pending,{code:'permission-denied'});
  await assert.rejects(call(webUser,webInput),{code:'permission-denied'});
});


test('contagens separadas e páginas de alertas excedem a primeira página sem coleta e sem leitura implícita',async()=>{
 const f=await setupV2(db),profile=await f.custom('news-center-'+randomUUID(),['politica.noticias.read','politica.noticias.mark_read']);
 const uid=await f.user([profile]),other=await f.user([profile]);
 await db.doc(`tenants/${f.tenant}`).update({parliamentarian:identity});
 const key=monitorIdentity(identity).key,events=db.collection(`mandateAlertTenants/${f.tenant}/events`),batch=db.batch();
 for(let i=0;i<44;i++)batch.set(events.doc(id(f.tenant+i)),{tenantId:f.tenant,identityKey:key,category:i<23?'official':'news',title:'Alerta '+i,observedAt:Timestamp.fromMillis(Date.now()+i),publishedAt:'2026-12-16',read:false});
 batch.set(events.doc(id(f.tenant+'baseline')),{tenantId:f.tenant,identityKey:key,category:'news',baseline:true,title:'Base anterior',read:true});
 batch.set(events.doc(id(f.tenant+'foreign')),{tenantId:f.tenant,identityKey:'foreign',category:'official',read:false});await batch.commit();
 const call=(actor,action,extra={})=>handleMandatoNews(db,actor,{version:1,action,...extra},{enabled:true,cursorKey:f.key});
 assert.deepEqual((await call(uid,'alertSummary')).unread,{official:23,news:21});
 const page=await call(uid,'alertPage',{category:'official'});assert.equal(page.events.length,20);assert.ok(page.nextCursor);
 assert.equal((await call(uid,'alertPage',{category:'official',cursor:page.nextCursor})).events.length,3);
 await assert.rejects(call(other,'alertPage',{category:'official',cursor:page.nextCursor}),{code:'invalid-argument'});
 await assert.rejects(call(uid,'alertPage',{category:'news',cursor:page.nextCursor}),{code:'invalid-argument'});
 assert.equal((await call(uid,'alertItem',{category:'official',id:page.events[0].id})).event.id,page.events[0].id);
 assert.deepEqual((await call(uid,'alertSummary')).unread,{official:23,news:21});
 await call(uid,'read',{id:page.events[0].id});assert.deepEqual((await call(uid,'alertSummary')).unread,{official:22,news:21});
 assert.deepEqual((await call(other,'alertSummary')).unread,{official:23,news:21});
 await assert.rejects(call(uid,'alertItem',{category:'news',id:page.events[0].id}),{code:'not-found'});
});
