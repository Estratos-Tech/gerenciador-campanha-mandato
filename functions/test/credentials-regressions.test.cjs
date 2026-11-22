const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {sdk,projectId,load,store}=require('./helpers/credential-fixtures.cjs');
process.env.GCLOUD_PROJECT=projectId;
delete process.env.GOOGLE_CLOUD_PROJECT;delete process.env.FIREBASE_CONFIG;delete process.env.FIRESTORE_EMULATOR_HOST;
const master=randomBytes(32).toString('base64');
const marker='SYNTHETIC_CREDENTIAL_'+randomBytes(18).toString('hex');
const {HttpsError}=sdk('firebase-functions/v2/https');
const firestore=sdk('firebase-admin/firestore');
function bank(f=store()) {return {...f,api:load('bb-bank-settings',{'firebase-admin/firestore':{...firestore,getFirestore:()=>f.db}})};}
function caller(f,bankApi) {return load('bb-settings-callable',{
 'firebase-admin/app':{getApps:()=>[{}]},'firebase-admin/firestore':{getFirestore:()=>f.db},
 'firebase-functions/v2/https':{...sdk('firebase-functions/v2/https'),onCall:(_options,run)=>({run})},
 './bb-bank-settings':bankApi,
}).manageBbBankSettings.run;}
function request(data={}) {return {auth:{uid:'admin-fixture',token:{}},data:{tenantId:'tenant-fixture',environment:'sandbox',action:'settingsGet',...data}};}
function seedAdmin(f){f.docs.set('users/admin-fixture',{role:'admin',active:true,tenantId:'tenant-fixture'});f.docs.set('tenants/tenant-fixture',{status:'active'});}
test('R1 settingsGet works without a key only for an absent record; first null/undefined save stays encrypted and versioned',async()=>{
 const f=bank();seedAdmin(f);const run=caller(f,f.api),before=process.env.BB_BANK_CONFIG_KEY;delete process.env.BB_BANK_CONFIG_KEY;
 try{
  const summary=await run(request());assert.equal(summary.configurationState,'not_configured');assert.equal(summary.version,null);assert.equal(summary.ready,false);assert.equal(summary.paymentsEnabled,false);
  assert.ok(Object.values(summary.stored).every(value=>value===false));
  await assert.rejects(run(request({action:'settingsSave',version:summary.version,values:{clientSecret:marker}})),{code:'failed-precondition'});
  assert.equal(f.docs.has('bbBankConfigurations/tenant-fixture--sandbox'),false);
  process.env.BB_BANK_CONFIG_KEY=master;
  const saved=await run(request({action:'settingsSave',version:summary.version,values:{clientSecret:marker}}));
  assert.equal(saved.configurationState,'configured');assert.equal(saved.ready,false);assert.equal(typeof saved.version,'string');assert.ok(!JSON.stringify(saved).includes(marker));
  const reread=await run(request());assert.equal(reread.version,saved.version);assert.equal(reread.stored.clientSecret,true);
  await assert.rejects(run(request({action:'settingsSave',version:summary.version,values:{}})),{code:'aborted'});
  const next=await run(request({action:'settingsSave',version:saved.version,values:{}}));assert.notEqual(next.version,saved.version);
  for(const write of f.writes)assert.ok(!JSON.stringify(write.value).includes(marker));
 }finally{if(before===undefined)delete process.env.BB_BANK_CONFIG_KEY;else process.env.BB_BANK_CONFIG_KEY=before;}
});
test('R1 concurrent first saves produce one revision and one typed conflict',async()=>{
 const f=bank(),legacy=()=>assert.fail('No legacy source');
 const results=await Promise.allSettled([null,undefined].map(version=>f.api.saveBankConfig('tenant-fixture','sandbox',master,legacy,{version,values:{clientSecret:marker}},'admin-fixture')));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const failure=results.find(r=>r.status==='rejected');assert.equal(failure.reason.code,'aborted');
 assert.equal([...f.docs.keys()].filter(k=>k.includes('/versions/')).length,1);
});
test('R1 unconfigured and incomplete bank operations fail before external HTTP or legacy reads',async()=>{
 const f=bank();seedAdmin(f);const before=process.env.BB_BANK_CONFIG_KEY;process.env.BB_BANK_CONFIG_KEY=master;
 const api=load('bb-pix',{'firebase-admin/app':{getApps:()=>[{}]},'firebase-admin/firestore':{...firestore,getFirestore:()=>f.db},'./bb-bank-settings':f.api});
 let http=0;const original=global.fetch;global.fetch=async()=>{http++;throw Error(marker);};
 try{
  await assert.rejects(api.manageBbPixSandbox.run(request({action:'testConnection'})),{code:'failed-precondition'});
  await f.api.saveBankConfig('tenant-fixture','sandbox',master,()=>assert.fail('No legacy source'),{version:null,values:{clientSecret:marker}},'admin-fixture');
  await assert.rejects(api.manageBbPixSandbox.run(request({action:'testConnection'})),{code:'failed-precondition'});
  assert.equal(http,0);
 }finally{global.fetch=original;if(before===undefined)delete process.env.BB_BANK_CONFIG_KEY;else process.env.BB_BANK_CONFIG_KEY=before;}
});
test('R2 connected Firestore mismatch blocks bank get/save, globals and admin settings before reads/writes',async()=>{
 const f=bank(store('campanha-ulissis-lima'));seedAdmin(f);
 await assert.rejects(f.api.bankConfig('tenant-fixture','sandbox',master,{}),{code:'failed-precondition'});
 await assert.rejects(f.api.saveBankConfig('tenant-fixture','sandbox',master,{}, {version:null,values:{}},'admin-fixture'),{code:'failed-precondition'});
 await assert.rejects(caller(f,f.api)(request()),{code:'failed-precondition'});
 const api=load('integration-credentials',{'firebase-admin/app':{getApp:()=>({options:{projectId}})},'firebase-admin/firestore':{getFirestore:()=>f.db}});
 await assert.rejects(api.integrationSecretValue({name:'OPENAI_API_KEY',value:()=>assert.fail('No env fallback')}),{code:'failed-precondition'});
 assert.equal(f.reads.length,0);assert.equal(f.writes.length,0);
});
function instagram(options={}) {
 const f=store();seedAdmin(f);f.docs.set('instagramConnections/tenant-fixture',{tenantId:'tenant-fixture',accessToken:marker,instagramUserId:'123',username:'fixture'});
 f.docs.set('instagramOauthStates/fixture-state',{tenantId:'tenant-fixture',userId:'admin-fixture',expiresAt:{toMillis:()=>Date.now()+60000}});
 const actualCredentials=sdk('../lib/integration-credentials');
 const credentials={...actualCredentials,integrationSecretValue:options.readCredential|| (async()=>marker)};
 const api=load('instagram-analytics',{'firebase-admin/app':{getApps:()=>[{}]},'firebase-admin/firestore':{...firestore,getFirestore:()=>f.db},
 'firebase-functions/v2/scheduler':{onSchedule:(_options,run)=>({run})},'./integration-credentials':credentials},['graphGet','listMedia','runStrategist','researchStrategyOnWeb']);
 return {...f,api};
}
async function capture(run) {
 const logs=[];const originals={log:console.log,warn:console.warn,error:console.error,fetch:global.fetch};
 for(const name of ['log','warn','error'])console[name]=(...args)=>logs.push(args);
 try{await run(logs);assert.ok(!JSON.stringify(logs).includes(marker));}
 finally{for(const name of ['log','warn','error'])console[name]=originals[name];global.fetch=originals.fetch;}
}
const safeError=e=>e.code==='unavailable'&&!JSON.stringify(e).includes(marker);
test('R3 denied/missing remote credential is propagated with its typed code, no HTTP, writes or local heuristic',async()=>{
 for(const code of ['unavailable','failed-precondition'])await capture(async()=>{
  const f=instagram({readCredential:async()=>{throw new HttpsError(code,'Configuração protegida indisponível.');}});let http=0;
  global.fetch=async()=>{http++;throw Error(marker);};
  await assert.rejects(f.api.handleInstagramAnalytics(request({action:'analyze'})),{code});assert.equal(http,0);assert.equal(f.writes.length,0);
 });
});
test('R4 OAuth and graph errors never return an echoed credential, including transport and JSON errors',async()=>{
 for(const failure of [()=>new Response(JSON.stringify({error_message:marker}),{status:400}),()=>{throw Error(marker);},()=>new Response('{'),()=>new Response('null')])await capture(async()=>{
  const f=instagram();global.fetch=async()=>failure();
  await assert.rejects(f.api.handleInstagramAnalytics(request({action:'completeOauth',state:'fixture-state',code:'fixture-code'})),safeError);
  assert.equal(f.writes.length,0);
  await assert.rejects(f.api.__test.graphGet('me',marker),safeError);
 });
});
test('R4 graph pagination, strategist and research use stable typed errors instead of supplier text',async()=>{
 await capture(async()=>{
  const f=instagram();
  for(const name of ['runStrategist','researchStrategyOnWeb']) {
   for(const status of [400,200]) {
    global.fetch=async()=>new Response(JSON.stringify({error:{message:marker}}),{status});
    const args=name==='runStrategist'?['fixture',[]]:['fixture','query'];await assert.rejects(f.api.__test[name](...args),safeError);
   }
   global.fetch=async()=>{throw Error(marker);};
   const args=name==='runStrategist'?['fixture',[]]:['fixture','query'];await assert.rejects(f.api.__test[name](...args),safeError);
  }
  let calls=0;global.fetch=async()=>++calls===1?new Response(JSON.stringify({data:[{timestamp:'2026-11-01T00:00:00Z'}],paging:{next:'https://graph.instagram.com/next'}})):new Response(JSON.stringify({error:{message:marker}}),{status:400});
  await assert.rejects(f.api.__test.listMedia({instagramUserId:'123',accessToken:marker},new Date('2026-10-01'),new Date('2026-11-20')),safeError);
 });
});
test('R4 persisted refresh summaries and logs are stable even when provider echoes the access token',async()=>{
 await capture(async()=>{
  const f=instagram();global.fetch=async()=>new Response(JSON.stringify({error:{message:marker}}),{status:400});
  await f.api.snapshotInstagramAnalytics.run();
  const errorWrites=f.writes.filter(w=>w.value.lastError);assert.equal(errorWrites.length,1);
  for(const write of errorWrites)assert.ok(!JSON.stringify(write).includes(marker));
 });
});
test('R3/R4 valid AI analysis still returns provider output; provider rejection stays explicit',async()=>{
 await capture(async()=>{
  const f=instagram();let reject=false;
  global.fetch=async url=>{
   if(new URL(url).hostname==='api.openai.com')return new Response(JSON.stringify(reject?{error:{message:marker}}:{output:[{content:[{type:'output_text',text:'Análise fictícia com origem de IA.'}]}]}),{status:reject?401:200});
   return new Response(JSON.stringify(String(url).includes('/me?')?{username:'fixture',followers_count:10}:{data:[]}));
  };
  const result=await f.api.handleInstagramAnalytics(request({action:'analyze'}));assert.equal(result.analysis,'Análise fictícia com origem de IA.');assert.ok(result.metrics);
  reject=true;await assert.rejects(f.api.handleInstagramAnalytics(request({action:'analyze'})),safeError);
 });
});
test('R2 existing amendment, assistant and Instagram config paths reject a wrong connected project before protected get/list',async()=>{
 const f=store('campanha-ulissis-lima');
 const common={'firebase-admin/app':{getApps:()=>[{}]},'firebase-admin/firestore':{...firestore,getFirestore:()=>f.db},
  'firebase-functions/v2/scheduler':{onSchedule:(_options,run)=>({run})}};
 const amendments=load('amendments',common,['root','authorize']);
 assert.throws(()=>amendments.__test.root('tenant-fixture'),{code:'failed-precondition'});
 await assert.rejects(amendments.__test.authorize(request()),{code:'failed-precondition'});
 await assert.rejects(amendments.pollAmendments.run(),{code:'failed-precondition'});
 const assistant=load('whatsapp-assistant',common,['config']);
 await assert.rejects(assistant.__test.config(),{code:'failed-precondition'});
 await assert.rejects(assistant.assistantAdmin(request()),{code:'failed-precondition'});
 await assert.rejects(assistant.assistantData({tenantId:'tenant-fixture'},'emendas'),{code:'failed-precondition'});
 const instagramApi=load('instagram-analytics',common,['connectionFor']);
 await assert.rejects(instagramApi.__test.connectionFor('tenant-fixture'),{code:'failed-precondition'});
 await assert.rejects(instagramApi.snapshotInstagramAnalytics.run(),{code:'failed-precondition'});
 assert.equal(f.reads.length,0);assert.equal(f.writes.length,0);
});
test('R4 OAuth completes without exposing tokens and persists only a stable snapshot failure summary',async()=>{
 await capture(async()=>{
  const f=instagram();let graphCalls=0;
  global.fetch=async url=>{
   const address=new URL(url);
   if(address.hostname==='api.instagram.com')return new Response(JSON.stringify({access_token:marker,user_id:'123'}));
   if(address.pathname==='/access_token')return new Response(JSON.stringify({access_token:marker,expires_in:3600}));
   return ++graphCalls===1?new Response(JSON.stringify({id:'123',username:'fixture'})):new Response(JSON.stringify({error:{message:marker}}),{status:400});
  };
  const result=await f.api.handleInstagramAnalytics(request({action:'completeOauth',state:'fixture-state',code:'fixture-code'}));
  assert.equal(result.connected,true);assert.ok(!JSON.stringify(result).includes(marker));
  const summaries=f.writes.filter(write=>write.value.lastError);assert.equal(summaries.length,1);assert.ok(!JSON.stringify(summaries).includes(marker));
 });
});
test('R1 protected write denial is typed and sanitized, without creating a revision or audit',async()=>{
 const f=store();f.db.runTransaction=async()=>{throw Error(marker);};const api=bank(f).api;
 await assert.rejects(api.saveBankConfig('tenant-fixture','sandbox',master,()=>assert.fail('No legacy source'),{version:null,values:{clientSecret:marker}},'admin-fixture'),safeError);
 assert.equal(f.docs.size,0);assert.equal(f.writes.length,0);
});
