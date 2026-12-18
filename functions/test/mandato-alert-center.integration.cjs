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
const {amendmentIdentityFingerprint} = require('../lib/amendment-cache');
const {handleMandatoAlertCenter, parseMandatoAlertCenterInput} = require('../lib/mandato-alert-center');
after(() => db.terminate());
const id = value => createHash('sha256').update(String(value)).digest('hex');

test('entrada C02 aceita apenas origem e operação contratadas', () => {
  assert.deepEqual(parseMandatoAlertCenterInput({version:1,origin:'programs',action:'state'}),
    {version:1,origin:'programs',action:'state'});
  for (const value of [
    {version:1,origin:'programs',action:'state',tenantId:'outro'},
    {version:1,origin:'all',action:'state'},
    {version:1,origin:'programs',action:'read',id:'x'},
    {version:1,origin:'amendments',action:'page',cursor:42},
  ]) assert.throws(() => parseMandatoAlertCenterInput(value), {code:'invalid-argument'});
});

test('origens independentes isolam tenant, escopo, cursor e recibos', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('central-'+randomUUID(), ['orcamento.emendas.read','orcamento.alertas.mark_read']);
  const readProfile = await f.custom('central-read-'+randomUUID(), ['orcamento.emendas.read']);
  const uid = await f.user([profile]);
  const other = await f.user([profile]);
  const readOnly = await f.user([readProfile]);
  const denied = await f.user([]);
  const owner = {source:'camara',id:'123',name:'Parlamentar de teste',budgetAuthorCode:'1234'};
  const scope = id('emendas'), programScope = id('programas');
  await db.doc(`tenants/${f.tenant}`).update({parliamentarian:owner});
  const root = db.doc(`amendmentMonitors/${f.tenant}`);
  await root.set({identityFingerprint:amendmentIdentityFingerprint(owner),
    activeScopes:[{scope,year:2026,authorCode:'1234',verified:true}],programScope});
  const batch = db.batch();
  for (let n=0;n<21;n++) batch.set(root.collection('notifications').doc(id(n)),
    {reason:{type:'paid_changed',changes:[{field:'paid',previous:'0',current:'10'}]},scope,source:'camara',title:`Emenda ${n}`,note:'Evidência oficial',createdAt:Timestamp.now(),read:false});
  batch.set(root.collection('notifications').doc(id('escopo-antigo')),
    {scope:id('outro'),source:'camara',title:'Não visível',createdAt:Timestamp.now(),read:false});
  batch.set(root.collection('programNotifications').doc(id('programa')),
    {scope:programScope,source:'programas-transferegov',title:'Programa',createdAt:Timestamp.now(),read:false});
  await batch.commit();
  const call = (actor,origin,action,extra={},options={}) =>
    handleMandatoAlertCenter(db,actor,{version:1,origin,action,...extra},{enabled:true,cursorKey:f.key,...options});
  await assert.rejects(call(uid,'amendments','state',{}, {enabled:false}), {code:'failed-precondition'});
  await assert.rejects(call(denied,'amendments','state'), {code:'permission-denied'});
  await assert.rejects(call(undefined,'amendments','state'), {code:'unauthenticated'});
  const first = await call(uid,'amendments','state');
  assert.equal(first.unread,21);
  assert.equal((await call(uid,"amendments","summary")).unread,21);
  const item=await call(uid,"amendments","item",{id:first.events[0].id});
  assert.equal(item.event.id,first.events[0].id);
  assert.equal((await call(uid,"amendments","summary")).unread,21);
  assert.equal(first.events.length,20);
  assert.ok(first.nextCursor);
  assert.equal((await call(uid,'amendments','page',{cursor:first.nextCursor})).events.length,1);
  await assert.rejects(call(other,'amendments','page',{cursor:first.nextCursor}), {code:'invalid-argument'});
  await assert.rejects(call(uid,'programs','page',{cursor:first.nextCursor}), {code:'invalid-argument'});
  await assert.rejects(call(readOnly,'amendments','read',{id:first.events[0].id}), {code:'permission-denied'});
  await assert.rejects(call(uid,'amendments','read',{id:id('escopo-antigo')}), {code:'not-found'});
  await call(uid,'amendments','read',{id:first.events[0].id});
  assert.equal((await call(uid,'amendments','state')).unread,20);
  assert.equal((await call(other,'amendments','state')).unread,21);
  const program = await call(uid,'programs','state');
  assert.equal(program.unread,1);
  await call(uid,'programs','read',{id:id('programa')});
  assert.equal((await call(uid,'programs','state')).unread,0);
  // Failure of one source is returned for that source only; its peer still has a valid response.
  const partial = await Promise.allSettled([
    call(uid,'amendments','page',{cursor:'invalid'}),call(uid,'programs','state')]);
  assert.equal(partial[0].status,'rejected');
  assert.equal(partial[1].status,'fulfilled');
  assert.equal(partial[1].value.unread,0);
  await root.update({activeScopes:[]});
  await assert.rejects(call(uid,'amendments','page',{cursor:first.nextCursor}), {code:'invalid-argument'});
  const foreign = await setupV2(db);
  const foreignProfile = await foreign.custom('central-'+randomUUID(), ['orcamento.emendas.read']);
  const foreignUid = await foreign.user([foreignProfile]);
  await db.doc(`tenants/${foreign.tenant}`).update({parliamentarian:owner});
  const foreignState = await call(foreignUid,'amendments','state');
  assert.equal(foreignState.scopeStatus,'unavailable');
  assert.equal(foreignState.unread,null);
  await f.root.collection('profiles').doc(profile).update({permissionIds:[]});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(uid,'programs','state'), {code:'permission-denied'});
});


test('histórico exclui inclusões e cadastro, pagina além dos descartados e conserva recibos',async()=>{
 const f=await setupV2(db),profile=await f.custom('changes-'+randomUUID(),['orcamento.emendas.read','orcamento.alertas.mark_read']),uid=await f.user([profile]);
 const owner={source:'camara',id:'1',name:'Parlamentar sintético',budgetAuthorCode:'9999'},scope=id(randomUUID()),root=db.doc(`amendmentMonitors/${f.tenant}`);
 await db.doc(`tenants/${f.tenant}`).update({parliamentarian:owner});await root.set({identityFingerprint:amendmentIdentityFingerprint(owner),activeScopes:[{scope,verified:true,year:2026,authorCode:'9999'}]});
 const batch=db.batch();
 for(let i=0;i<75;i++)batch.create(root.collection('notifications').doc(id(f.tenant+i)),{scope,title:'Histórico '+i,createdAt:Timestamp.fromMillis(Date.now()-i),read:false,reason:i<50?{type:'new_record',changes:[]}:{type:'status_changed',changes:[{field:'status',previous:'Em análise',current:'Aprovada'}]}});
 const hidden=id(f.tenant+'hidden');batch.create(root.collection('notifications').doc(hidden),{scope,title:'Cadastro alterado',createdAt:Timestamp.now(),reason:{type:'beneficiary_changed',changes:[{field:'beneficiary',previous:'Nome antigo',current:'Nome novo'}]}});
 await batch.commit();const call=(action,extra={})=>handleMandatoAlertCenter(db,uid,{version:1,origin:'amendments',action,...extra},{enabled:true,cursorKey:f.key});
 assert.equal((await call('summary')).unread,25);const first=await call('page');assert.equal(first.events.length,20);assert.ok(first.nextCursor);assert.equal((await call('page',{cursor:first.nextCursor})).events.length,5);
 await assert.rejects(call('item',{id:hidden}),{code:'not-found'});await assert.rejects(call('read',{id:hidden}),{code:'not-found'});assert.equal((await root.collection('notifications').doc(hidden).get()).exists,true);
 await call('read',{id:first.events[0].id});assert.equal((await call('summary')).unread,24);
});
