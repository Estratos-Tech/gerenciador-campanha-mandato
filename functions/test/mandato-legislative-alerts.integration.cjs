const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
require('firebase-admin/app').initializeApp({projectId:process.env.GCLOUD_PROJECT});
const {getFirestore, Timestamp} = require('firebase-admin/firestore');
const db = getFirestore();
const {setupV2} = require('./helpers/mandato-v2-fixture.cjs');
const {handleMandatoAlertCenter} = require('../lib/mandato-alert-center');
const {handleLegislativeMonitor} = require('../lib/mandato-legislative-monitors');
after(() => db.terminate());

test('monitores ativos e alertas legislativos são paginados e isolados por gabinete e leitor', async () => {
  const f = await setupV2(db), foreign = await setupV2(db);
  const profile = await f.custom('legislative-'+randomUUID(), ['legislativo.proposicoes.read','legislativo.monitores.manage']);
  const readerProfile = await f.custom('reader-'+randomUUID(), ['legislativo.proposicoes.read']);
  const foreignProfile = await foreign.custom('legislative-'+randomUUID(), ['legislativo.proposicoes.read']);
  const uid = await f.user([profile]), reader = await f.user([readerProfile]), foreignUid = await foreign.user([foreignProfile]);
  const denied = await f.user([]);
  const ids = [randomUUID(),randomUUID(),randomUUID()];
  const root = db.doc('mandatoLegislative/'+f.tenant);
  const batch = db.batch();
  ids.forEach((id,i) => batch.set(root.collection('monitors').doc(id), {topic:'Tema '+i, enabled:i!==2, revision:1}));
  const expected = [];
  for (let i=0;i<25;i++) {
    const monitor = ids[i%2];
    const eventId = String(i+1).padStart(16,'0')+'-'+createHash('sha256').update(String(i)).digest('hex');
    batch.set(root.collection('monitors').doc(monitor).collection('events').doc(eventId), {
      kind:'new', topic:'Tema', source:'camara', record:{title:'Registro '+i, summary:'Evidência',url:'https://www.camara.leg.br/propostas-legislativas/123'},
      createdAt:Timestamp.fromMillis(1700000000000 + Math.floor(i/3)),
    });
    expected.push(monitor+'_'+eventId);
  }
  await batch.commit();
  const list = q => handleLegislativeMonitor(db,uid,{version:1,action:'listMonitors',...q});
  const active = await list({enabled:true,limit:1});
  assert.equal(active.items.length,1);
  assert.ok(active.nextAfterId);
  const next = await list({enabled:true,limit:1,afterId:active.nextAfterId});
  assert.equal(next.items.length,1);
  assert.equal(next.nextAfterId,null);
  assert.deepEqual(new Set([...active.items,...next.items].map(m=>m.id)),new Set(ids.slice(0,2)));
  assert.equal((await list({limit:20})).items.length,3);
  await assert.rejects(list({enabled:'true'}),{reason:'INVALID_REQUEST'});
  const call = (actor,action,extra={},options={}) => handleMandatoAlertCenter(db,actor,
    {version:1,origin:'legislative',action,...extra},{enabled:true,legislativeEnabled:true,cursorKey:f.key,...options});
  await assert.rejects(call(uid,'summary',{}, {legislativeEnabled:false}),{code:'failed-precondition'});
  await assert.rejects(call(denied,'summary'),{code:'permission-denied'});
  await assert.rejects(call(undefined,'summary'),{code:'unauthenticated'});
  assert.equal((await call(uid,'summary')).unread,25);
  const first = await call(uid,'page');
  assert.equal(first.events.length,20);
  assert.ok(first.nextCursor);
  const second = await call(uid,'page',{cursor:first.nextCursor});
  assert.equal(second.events.length,5);
  assert.equal(second.nextCursor,null);
  assert.deepEqual(new Set([...first.events,...second.events].map(e=>e.id)),new Set(expected));
  assert.equal((await call(uid,'item',{id:first.events[0].id})).event.read,false);
  await assert.rejects(call(reader,'page',{cursor:first.nextCursor}),{code:'invalid-argument'});
  assert.equal((await call(foreignUid,'summary')).unread,0);
  await assert.rejects(call(foreignUid,'item',{id:first.events[0].id}),{code:'not-found'});
  await assert.rejects(call(foreignUid,'read',{id:first.events[0].id}),{code:'not-found'});
  await call(uid,'read',{id:first.events[0].id});
  await call(uid,'read',{id:first.events[0].id});
  assert.equal((await call(uid,'summary')).unread,24);
  assert.equal((await call(reader,'summary')).unread,25);
  assert.equal((await call(uid,'item',{id:first.events[0].id})).event.read,true);
  await assert.rejects(call(uid,'summary',{tenantId:foreign.tenant}),{code:'invalid-argument'});
});
