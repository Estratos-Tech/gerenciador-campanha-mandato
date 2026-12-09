const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { runInThisContext } = require('node:vm');
const { randomBytes, randomUUID, createCipheriv } = require('node:crypto');
const base = process.env.CREDENTIALS_REVIEW_LIB || path.resolve(__dirname, '../lib');
const req = createRequire(path.join(base, 'integration-credentials.js'));
const { HttpsError } = req('firebase-functions/v2/https');
const project = 'campanha-ulissis-lima-hml';
process.env.GCLOUD_PROJECT = project;
delete process.env.GOOGLE_CLOUD_PROJECT;
delete process.env.FIREBASE_CONFIG;
delete process.env.FIRESTORE_EMULATOR_HOST;
delete process.env.INTEGRATION_CREDENTIALS_SOURCE;
const master = randomBytes(32).toString('base64');
process.env.BB_BANK_CONFIG_KEY = master;
global.fetch = async () => { throw Error('Unexpected real HTTP forbidden by reviewer'); };
function load(name, replacements = {}) {
  const filename = path.join(base, name + '.js'), module = { exports: {} };
  const localRequire = createRequire(filename);
  runInThisContext('(function(require,module,exports){' + fs.readFileSync(filename, 'utf8') + '\n})', {filename})(
    id => Object.hasOwn(replacements, id) ? replacements[id] : localRequire(id), module, module.exports);
  return module.exports;
}
function envelope(name, value, version = randomUUID()) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', Buffer.from(master, 'base64'), iv);
  cipher.setAAD(Buffer.from(`integration-credentials:${project}:${name}:${version}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({value})), cipher.final()]).toString('base64');
  return {projectId: project, scope:'platform', enabled:true, version,
    encrypted:{iv:iv.toString('base64'), ciphertext, tag:cipher.getAuthTag().toString('base64')}};
}
test('independent: every global credential reads current remote revision; denial and deletion fail without secret.value', async () => {
  let document, reads=0, envReads=0, appProject=project;
  const api=load('integration-credentials',{
    'firebase-admin/app':{getApp:()=>({options:{projectId:appProject}})},
    'firebase-admin/firestore':{getFirestore:()=>({projectId:project,doc:()=>({get:async()=>{reads++;if(document instanceof Error)throw document;return {data:()=>document};}})})},
  });
  const names=['BB_WEBHOOK_EDGE_KEY','CAMPAIGN_ANALYTICS_OPENAI_API_KEY','CAMPAIGN_INSTAGRAM_APP_ID','CAMPAIGN_INSTAGRAM_APP_SECRET','FINANCE_SYNC_TOKEN','META_ACCESS_TOKEN','META_IG_USER_ID','META_INSTAGRAM_ACCESS_TOKEN','META_PHONE_NUMBER_ID','OPENAI_API_KEY'];
  for(const name of names){
    const secret={name,value:()=>{envReads++;throw Error('No fallback');}};
    for(let i=0;i<2;i++){const value=randomBytes(20).toString('hex');document=envelope(name,value);assert.equal(await api.integrationSecretValue(secret),value);}
    document=undefined;await assert.rejects(api.integrationSecretValue(secret),{code:'failed-precondition'});
    document=Error('synthetic-private-sentinel');await assert.rejects(api.integrationSecretValue(secret),e=>e.code==='unavailable'&&!JSON.stringify(e).includes('synthetic-private-sentinel'));
  }
  assert.equal(reads,40);assert.equal(envReads,0);
  appProject='campanha-ulissis-lima';
  await assert.rejects(api.integrationSecretValue({name:'OPENAI_API_KEY',value:()=>assert.fail()}),{code:'failed-precondition'});
  assert.equal(reads,40);
});
test('independent: forged global name, project and revision fail AAD authentication',async()=>{
  const api=load('integration-credentials');const doc=envelope('OPENAI_API_KEY','synthetic-only');
  const deps={projectId:project,encryptionKey:()=>master,readDocument:async()=>doc};
  await assert.rejects(api.readFirestoreIntegrationCredential('META_ACCESS_TOKEN',deps),{code:'failed-precondition'});
  doc.version=randomUUID();await assert.rejects(api.readFirestoreIntegrationCredential('OPENAI_API_KEY',deps),{code:'failed-precondition'});
  doc.projectId='campanha-ulissis-lima';await assert.rejects(api.readFirestoreIntegrationCredential('OPENAI_API_KEY',deps),{code:'failed-precondition'});
});
function bankFixture(){
  const docs=new Map(),reads=[];
  const ref=p=>({id:p.split('/').at(-1),path:p,collection:c=>collection(p+'/'+c),get:async()=>{reads.push(p);return {exists:docs.has(p),data:()=>docs.get(p),ref:ref(p)};}});
  const collection=p=>({doc:(id=randomUUID())=>ref(p+'/'+id)});
  const api=load('bb-bank-settings',{
    'firebase-admin/app':{getApp:()=>({options:{projectId:project}})},
    'firebase-admin/firestore':{...req('firebase-admin/firestore'),getFirestore:()=>({projectId:project,collection,runTransaction:async work=>work({get:r=>r.get(),set:(r,v)=>docs.set(r.path,v),create:(r,v)=>docs.set(r.path,v)})})},
  });
  return {api,docs,reads};
}
test('R1 acceptance: first settings read is explicitly unconfigured and UI version can create a protected revision',async()=>{
  const {api,docs}=bankFixture();
  const legacy=()=>assert.fail('No legacy fallback');
  const saved=await api.bankConfig('tenant-review','sandbox',()=>assert.fail('No key needed for empty settings'),legacy,undefined,true);
  const summary=api.settingsSummary(saved.config,saved.version,'sandbox');
  assert.equal(summary.configurationState,'not_configured');assert.equal(summary.version,null);assert.equal(summary.ready,false);
  await assert.rejects(api.bankConfig('tenant-review','sandbox',master,legacy),{code:'failed-precondition'});
  const result=await api.saveBankConfig('tenant-review','sandbox',master,legacy,{version:undefined,values:{clientSecret:'synthetic'}},'reviewer');
  assert.equal(result.configurationState,'configured');assert.equal(result.ready,false);
  assert.equal(result.stored.clientSecret,true);assert.ok(docs.size>0);
  await assert.rejects(api.saveBankConfig('tenant-review','sandbox',master,legacy,{version:null,values:{}},'reviewer'),{code:'aborted'});
});
test('R2 acceptance: initialized production Firestore is rejected under HML before protected reads',async()=>{
  const {initializeApp,getApp,deleteApp}=req('firebase-admin/app');
  const app=initializeApp({projectId:'campanha-ulissis-lima'});
  const firestore=req('firebase-admin/firestore'),db=firestore.getFirestore(app),originalCollection=db.collection;
  const fixture=bankFixture(),{docs,reads}=fixture,version=randomUUID(),root='bbBankConfigurations/tenant-review--sandbox';
  db.collection=p=>({doc:id=>({id,path:p+'/'+id,collection:c=>db.collection(p+'/'+id+'/'+c),get:async()=>{const target=p+'/'+id;reads.push(target);return {exists:docs.has(target),data:()=>docs.get(target),ref:{path:target}};}})});
  const api=load('bb-bank-settings',{'firebase-admin/firestore':{...firestore,getFirestore:()=>db}});
  docs.set(root,{tenantId:'tenant-review',environment:'sandbox',version});
  docs.set(root+'/versions/'+version,api.seal({clientSecret:'synthetic-production-sentinel'},master,'tenant-review--sandbox/'+version));
  try{
    assert.equal(getApp().options.projectId,'campanha-ulissis-lima');assert.equal(db.projectId,'campanha-ulissis-lima');
    await assert.rejects(api.bankConfig('tenant-review','sandbox',master,()=>assert.fail('legacy')),{code:'failed-precondition'});
    assert.equal(reads.length,0);
    await assert.rejects(load('integration-credentials').integrationSecretValue({name:'OPENAI_API_KEY',value:()=>assert.fail()}),{code:'failed-precondition'});
  }finally{db.collection=originalCollection;await deleteApp(app);}
});
test('R3 acceptance: Instagram analyze propagates denied credential without a heuristic or HTTP fallback',async()=>{
  let credentialReads=0;
  const docs=new Map([
    ['users/reviewer',{active:true,role:'admin',tenantId:'tenant-review'}],
    ['instagramConnections/tenant-review',{tenantId:'tenant-review',accessToken:'synthetic-instagram',instagramUserId:'123',username:'fixture'}],
  ]);
  const collection=p=>({doc:id=>({get:async()=>({exists:docs.has(p+'/'+id),data:()=>docs.get(p+'/'+id)}),set:async()=>{}}),where:()=>query(),get:async()=>({size:0,docs:[]})});
  const query=()=>({where:()=>query(),orderBy:()=>query(),get:async()=>({size:0,docs:[]})});
  const api=load('instagram-analytics',{
    'firebase-admin/app':{getApps:()=>[{}]},
    'firebase-admin/firestore':{getFirestore:()=>({projectId:project,collection,doc:path=>({get:async()=>({exists:docs.has(path),data:()=>docs.get(path)})}),runTransaction:work=>work({get:r=>r.get()}),batch:()=>({set:()=>{},commit:async()=>{}})}),FieldValue:{serverTimestamp:()=>0}},
    'firebase-functions/v2/scheduler':{onSchedule:()=>({})},
    './integration-credentials':{integrationSecretBindings:x=>x,assertCredentialFirestoreProject:()=>{},integrationSecretValue:async()=>{credentialReads++;throw new HttpsError('unavailable','Remote denied synthetic');}},
  });
  const previous=global.fetch;
  global.fetch=async url=>{assert.equal(new URL(url).hostname,'graph.instagram.com');return new Response(JSON.stringify(String(url).includes('/me?')?{username:'fixture',followers_count:10}:{data:[]}));};
  try{
    await assert.rejects(api.handleInstagramAnalytics({auth:{uid:'reviewer'},data:{action:'analyze'}}),{code:'unavailable'});
    assert.equal(credentialReads,1);
  }finally{global.fetch=previous;}
});
test('R4 acceptance: OAuth error contains stable application text and no echoed synthetic secret',async()=>{
  const sentinel='synthetic-private-credential-review-only';
  const docs=new Map([
    ['users/reviewer',{active:true,role:'admin',tenantId:'tenant-review'}],
    ['instagramOauthStates/state',{tenantId:'tenant-review',userId:'reviewer',expiresAt:{toMillis:()=>Date.now()+60000}}],
  ]);
  const api=load('instagram-analytics',{
    'firebase-admin/app':{getApps:()=>[{}]},
    'firebase-admin/firestore':{getFirestore:()=>({collection:p=>({doc:id=>({get:async()=>({exists:docs.has(p+'/'+id),data:()=>docs.get(p+'/'+id)})})})})},
    'firebase-functions/v2/scheduler':{onSchedule:()=>({})},
    './integration-credentials':{integrationSecretBindings:x=>x,assertCredentialFirestoreProject:()=>{},integrationSecretValue:async()=>sentinel},
  });
  const previous=global.fetch;
  global.fetch=async()=>new Response(JSON.stringify({error_message:'invalid credential '+sentinel}),{status:400});
  try{
    await assert.rejects(api.handleInstagramAnalytics({auth:{uid:'reviewer'},data:{action:'completeOauth',state:'state',code:'synthetic-code'}}),e=>e.code==='unavailable'&&!JSON.stringify(e).includes(sentinel));
  }finally{global.fetch=previous;}
});
test('independent: roster HML refuses production destination before credential access and HTTP',async()=>{
  if(fs.existsSync(path.join(base,'contract-roster-sync.js'))){
    const api=load('contract-roster-sync');let reads=0,http=0;
    await assert.rejects(api.postContractRosterSync('reviewer',async()=>{reads++;return 'synthetic';},{env:{GCLOUD_PROJECT:project,CONTRACT_ROSTER_SYNC_URL:'https://landing-page-ulissis.web.app/api/integrations/campaign/roster-sync'},request:async()=>{http++;return new Response();}}),{code:'failed-precondition'});
    assert.equal(reads,0);assert.equal(http,0);
    await api.postContractRosterSync('reviewer',async()=>{reads++;return 'synthetic';},{env:{GCLOUD_PROJECT:project,CONTRACT_ROSTER_SYNC_URL:'https://campanha-ulissis-lima-hml.web.app/api/integrations/campaign/roster-sync'},request:async(url,options)=>{http++;assert.equal(options.redirect,'error');assert.equal(options.headers.authorization,'Bearer synthetic');return new Response();}});
    assert.equal(reads,1);assert.equal(http,1);
  }else{
    const api=load('integration-credentials');assert.throws(api.assertLegacyContractSyncAllowed,{code:'failed-precondition'});
    const src=fs.readFileSync(path.join(base,'index.js'),'utf8');
    const start=src.indexOf('async function requestContractRosterSync');
    const section=src.slice(start,start+1600);
    assert.ok(section.indexOf('assertLegacyContractSyncAllowed')<section.indexOf('await fetch('));
  }
});
