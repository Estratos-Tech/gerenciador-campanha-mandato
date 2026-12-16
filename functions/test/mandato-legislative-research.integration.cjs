const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, Timestamp} = require('firebase-admin/firestore');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
initializeApp({projectId:process.env.GCLOUD_PROJECT});
const db = getFirestore();
const {setupV2} = require('./helpers/mandato-v2-fixture.cjs');
const {handleMandatoLegislativeResearch, parseMandatoLegislativeResearchInput} = require('../lib/mandato-legislative-research');
after(() => db.terminate());

test('entrada C02 de pesquisa recusa autoridade e operações sem contrato', () => {
  assert.deepEqual(parseMandatoLegislativeResearchInput({version:1,action:'history'}),{version:1,action:'history'});
  assert.deepEqual(parseMandatoLegislativeResearchInput({version:1,action:'search',topic:' Saúde ',author:' Maria Silva '}),
    {version:1,action:'search',topic:'Saúde',author:'Maria Silva'});
  assert.deepEqual(parseMandatoLegislativeResearchInput({version:1,action:'search',author:' Maria Silva '}),
    {version:1,action:'search',author:'Maria Silva'});
  assert.deepEqual(parseMandatoLegislativeResearchInput({version:1,action:'search',topic:' Saúde '}),
    {version:1,action:'search',topic:'Saúde'});
  for (const value of [{version:1,action:'history',tenantId:'outro'},
    {version:1,action:'get',searchId:'../outro'}, {version:1,action:'get',searchId:'x',uid:'outro'},
    {version:1,action:'search'}, {version:1,action:'search',topic:''},
    {version:1,action:'search',topic:'a'}, {version:1,action:'search',topic:'saúde',tenantId:'outro'},
    {version:1,action:'search',topic:'saúde',author:'a'}, {version:1,action:'search',topic:'saúde',author:'"Maria"'},
    {version:1,action:'analyze',searchId:'../outro'}, {version:2,action:'history'}])
    assert.throws(() => parseMandatoLegislativeResearchInput(value),{code:'invalid-argument'});
});

test('busca e análise C02 preservam evidência, exigem grants e revalidam antes da escrita', async () => {
  const f = await setupV2(db);
  const readProfile = await f.custom('research-'+randomUUID(),['legislativo.pesquisa.read']);
  const analyzeProfile = await f.custom('research-'+randomUUID(),['legislativo.pesquisa.read','legislativo.pesquisa.analyze']);
  const reader = await f.user([readProfile]);
  const analyst = await f.user([analyzeProfile]);
  const row = {topic:'Saúde',author:'Maria Silva',checkedAt:'2026-12-08T12:00:00.000Z',limits:'Cobertura parcial',
    rows:[{id:'camara-1',source:'Câmara',kind:'projeto',title:'PL 1/2026',summary:'Ementa',status:'Verificar',author:'Maria Silva',
      url:'https://www.camara.leg.br/propostas-legislativas/1'}],
    sources:[{source:'Câmara',status:'ok',message:'1 registro',url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes'},
      {source:'Senado',status:'error',message:'Indisponível',url:'https://legis.senado.leg.br/dadosabertos/processo'}]};
  const search = async (topic,author) => { assert.equal(topic,'Saúde'); assert.equal(author,'Maria Silva'); return row; };
  const infer = async () => ({analyzedAt:'2026-12-08T12:10:00.000Z',evidenceCount:1,
    ideas:[{title:'Ideia',gap:'Hipótese',proposal:'Proposta',differences:'Comparar',review:'Revisar',evidenceIds:['camara-1']}]});
  const call = (uid,input,s=search,a=infer) => handleMandatoLegislativeResearch(db,uid,input,true,s,a);
  const result = await call(reader,{version:1,action:'search',topic:' Saúde ',author:' Maria Silva '});
  assert.equal(result.topic,'Saúde');
  assert.equal(result.author,'Maria Silva');
  assert.equal(result.rows[0].author,'Maria Silva');
  assert.equal((await call(reader,{version:1,action:'history'})).history[0].author,'Maria Silva');
  assert.equal(result.sources[1].status,'error');
  assert.equal((await db.doc(`legislativeResearchClients/${f.tenant}/searches/${result.id}`).get()).get('createdBy'),reader);
  await assert.rejects(call(reader,{version:1,action:'analyze',searchId:result.id}),{code:'permission-denied'});
  const analyzed = await call(analyst,{version:1,action:'analyze',searchId:result.id});
  assert.equal(analyzed.analysis.ideas[0].evidenceIds[0],'camara-1');
  assert.equal('createdBy' in analyzed,false);
  await assert.rejects(call(reader,{version:1,action:'search',topic:'Outro tema'}),{code:'resource-exhausted'});
  await f.root.collection('profiles').doc(analyzeProfile).update({permissionIds:['legislativo.pesquisa.read']});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(analyst,{version:1,action:'analyze',searchId:result.id}),{code:'permission-denied'});
  const other = await setupV2(db);
  const otherProfile = await other.custom('research-'+randomUUID(),['legislativo.pesquisa.read','legislativo.pesquisa.analyze']);
  const otherUid = await other.user([otherProfile]);
  await assert.rejects(call(otherUid,{version:1,action:'analyze',searchId:result.id}),{code:'not-found'});
});

test('pesquisa somente por autor salva e reabre o recorte sem tema', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('research-'+randomUUID(),['legislativo.pesquisa.read']);
  const uid = await f.user([profile]);
  const search = async (topic,author) => {
    assert.equal(topic,undefined);
    assert.equal(author,'Maria Silva');
    return {topic:'',author,checkedAt:'2026-12-08T12:00:00.000Z',limits:'Cobertura parcial',rows:[],
      sources:[{source:'Câmara',status:'ok',message:'0 registros',url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes'}]};
  };
  const result = await handleMandatoLegislativeResearch(db,uid,{version:1,action:'search',author:' Maria Silva '},true,search);
  assert.equal(result.topic,'');
  assert.equal(result.author,'Maria Silva');
  const reopened = await handleMandatoLegislativeResearch(db,uid,{version:1,action:'get',searchId:result.id},true);
  assert.equal(reopened.author,'Maria Silva');
  assert.equal((await handleMandatoLegislativeResearch(db,uid,{version:1,action:'history'},true)).history[0].author,'Maria Silva');
});

test('revogação durante consulta externa impede salvar e devolver pesquisa', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('research-'+randomUUID(),['legislativo.pesquisa.read']);
  const uid = await f.user([profile]);
  const before = await db.collection('legislativeResearchClients').doc(f.tenant).collection('searches').get();
  const search = async topic => {
    await f.root.collection('profiles').doc(profile).update({permissionIds:[]});
    await f.root.update({policyRevision:2});
    return {topic,checkedAt:'2026-12-08T12:00:00.000Z',limits:'Parcial',rows:[],
      sources:[{source:'Câmara',status:'ok',message:'0',url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes'}]};
  };
  await assert.rejects(handleMandatoLegislativeResearch(db,uid,{version:1,action:'search',topic:'Saúde'},true,search),
    {code:'permission-denied'});
  const after = await db.collection('legislativeResearchClients').doc(f.tenant).collection('searches').get();
  assert.equal(after.size,before.size);
});

test('histórico e detalhe são isolados, minimizados e revalidam grant', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('research-'+randomUUID(),['legislativo.pesquisa.read']);
  const user = await f.user([profile]);
  const denied = await f.user([]);
  const other = await setupV2(db);
  const otherProfile = await other.custom('research-'+randomUUID(),['legislativo.pesquisa.read']);
  const otherUser = await other.user([otherProfile]);
  const ref = db.collection('legislativeResearchClients').doc(f.tenant).collection('searches').doc('research-a');
  await ref.set({topic:'Saúde',checkedAt:'2026-12-08T12:00:00.000Z',limits:'Cobertura parcial',
    rows:[{id:'camara-1',source:'Câmara',kind:'projeto',title:'PL 1/2026',summary:'Ementa',
      status:'Verificar tramitação',url:'https://www.camara.leg.br/propostas-legislativas/1',secret:'não expor'}],
    sources:[{source:'Câmara',status:'ok',message:'1 registro',url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes'}],
    analysis:{analyzedAt:'2026-12-08T12:10:00.000Z',evidenceCount:1,ideas:[{title:'Ideia',gap:'Hipótese concreta',
      proposal:'Proposta',differences:'Comparar',review:'Revisar',evidenceIds:['camara-1']}]},
    createdAt:Timestamp.now(),createdBy:'uid-interno',internalToken:'segredo'});
  const call = (uid,input,enabled=true) => handleMandatoLegislativeResearch(db,uid,input,enabled);
  await assert.rejects(call(user,{version:1,action:'history'},false),{code:'failed-precondition'});
  await assert.rejects(call(undefined,{version:1,action:'history'}),{code:'unauthenticated'});
  await assert.rejects(call(denied,{version:1,action:'history'}),{code:'permission-denied'});
  assert.deepEqual((await call(user,{version:1,action:'history'})).history,[{id:'research-a',topic:'Saúde',checkedAt:'2026-12-08T12:00:00.000Z',analyzed:true}]);
  const detail = await call(user,{version:1,action:'get',searchId:'research-a'});
  assert.equal(detail.rows.length,1);
  assert.equal(detail.analysis.ideas[0].evidenceIds[0],'camara-1');
  assert.equal('createdBy' in detail,false);
  assert.equal('secret' in detail.rows[0],false);
  assert.equal((await call(otherUser,{version:1,action:'history'})).history.length,0);
  await assert.rejects(call(otherUser,{version:1,action:'get',searchId:'research-a'}),{code:'not-found'});
  await db.collection('legislativeResearchClients').doc(f.tenant).collection('searches').doc('bad-link').set({
    topic:'Tema',checkedAt:'2026-12-08T12:00:00.000Z',limits:'Cobertura parcial',createdAt:Timestamp.now(),
    rows:[{id:'x',source:'Câmara',kind:'projeto',title:'Título',summary:'Ementa',status:'Status',url:'https://example.com/privado'}],
    sources:[],
  });
  await assert.rejects(call(user,{version:1,action:'get',searchId:'bad-link'}),{code:'data-loss'});
  await f.root.collection('profiles').doc(profile).update({permissionIds:[]});
  await f.root.update({policyRevision:2});
  await assert.rejects(call(user,{version:1,action:'get',searchId:'research-a'}),{code:'permission-denied'});
});
