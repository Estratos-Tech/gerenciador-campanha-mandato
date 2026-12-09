const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes, randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {runInThisContext} = require('node:vm');
const {createRequire} = require('node:module');
const project = 'campanha-ulissis-lima-hml';
const savedEnv = process.env.GCLOUD_PROJECT;
process.env.GCLOUD_PROJECT = project;
process.on('exit', () => {if(savedEnv === undefined) delete process.env.GCLOUD_PROJECT; else process.env.GCLOUD_PROJECT=savedEnv;});
function load(name, replacements) {
  const filename = resolve(__dirname, '../lib/', name+'.js'), module = {exports:{}};
  const localRequire = createRequire(filename);
  const requireWithDependencies = name => Object.hasOwn(replacements, name) ? replacements[name] : localRequire(name);
  runInThisContext('(function(require,module,exports){'+readFileSync(filename,'utf8')+'\n})', {filename})(requireWithDependencies, module, module.exports);
  return module.exports;
}
function fixture() {
  const docs = new Map(); let failRead=false, reads=[];
  const ref = path => ({path, id:path.split('/').at(-1), collection:name => collection(path+'/'+name),
    get:async () => {reads.push(path);if(failRead)throw Error(privateValue);return {exists:docs.has(path),data:()=>docs.get(path),ref:ref(path)};}});
  const collection = path => ({doc:(id=randomUUID()) => ref(path+'/'+id)});
  const db={projectId:project,collection,runTransaction:async work => {
    const writes=[];
    const tx={get:r=>r.get(),create:(r,v)=>writes.push(()=>{assert.ok(!docs.has(r.path));docs.set(r.path,v);}),
      set:(r,v)=>writes.push(()=>docs.set(r.path,v))};
    const result=await work(tx);writes.forEach(w=>w());return result;
  }};
  const actual = require('firebase-admin/firestore');
  return {docs,reads,db,deny:()=>{failRead=true;},api:load('bb-bank-settings', {'firebase-admin/firestore':{...actual,getFirestore:()=>db}})};
}
const master=randomBytes(32).toString('base64'),privateValue=randomBytes(40).toString('base64');
test('tenant/version-bound bank configuration comes from Firestore without evaluating a legacy secret', async () => {
  const f=fixture(),version=randomUUID(),root='bbBankConfigurations/tenant-a--sandbox';
  f.docs.set(root,{tenantId:'tenant-a',environment:'sandbox',version});
  f.docs.set(root+'/versions/'+version,f.api.seal({clientSecret:privateValue},master,'tenant-a--sandbox/'+version));
  const legacy=async()=>assert.fail('remote source must not evaluate a legacy secret');
  const result=await f.api.bankConfig('tenant-a','sandbox',master,legacy);
  assert.equal(result.config.clientSecret,privateValue);
  assert.equal(result.provenance.documentPath,root+'/versions/'+version);
  assert.ok(!JSON.stringify(result.provenance).includes(privateValue));
  await assert.rejects(f.api.bankConfig('tenant-b','sandbox',master,legacy),{code:'failed-precondition'});
  f.docs.set(root,{tenantId:'tenant-b',environment:'sandbox',version});
  await assert.rejects(f.api.bankConfig('tenant-a','sandbox',master,legacy),{code:'failed-precondition'});
});
test('bank rotation is read again; historical revisions remain exact and cannot transfer between tenants',async()=>{
  const f=fixture(),root='bbBankConfigurations/tenant-a--sandbox',v1=randomUUID(),v2=randomUUID();
  for(const version of [v1,v2])f.docs.set(root+'/versions/'+version,f.api.seal({clientSecret:version},master,'tenant-a--sandbox/'+version));
  f.docs.set(root,{tenantId:'tenant-a',environment:'sandbox',version:v1});
  assert.equal((await f.api.bankConfig('tenant-a','sandbox',master,{})).version,v1);
  f.docs.set(root,{tenantId:'tenant-a',environment:'sandbox',version:v2});
  assert.equal((await f.api.bankConfig('tenant-a','sandbox',master,{})).version,v2);
  assert.equal((await f.api.bankConfig('tenant-a','sandbox',master,{},v1)).config.clientSecret,v1);
  f.docs.set('bbBankConfigurations/tenant-b--sandbox',{tenantId:'tenant-b',environment:'sandbox',version:v1});
  f.docs.set('bbBankConfigurations/tenant-b--sandbox/versions/'+v1,f.docs.get(root+'/versions/'+v1));
  await assert.rejects(f.api.bankConfig('tenant-b','sandbox',master,{}),{code:'failed-precondition'});
  f.docs.delete(root+'/versions/'+v2);
  await assert.rejects(f.api.bankConfig('tenant-a','sandbox',master,{}),{code:'failed-precondition'});
});
test('remote bank absence and permission errors never turn into legacy or empty success',async()=>{
  const f=fixture(),legacy=async()=>assert.fail('no legacy fallback');
  await assert.rejects(f.api.bankConfig('tenant-a','sandbox',master,legacy),{code:'failed-precondition'});
  await assert.rejects(f.api.bankConfig('tenant-a','production',master,legacy),{code:'failed-precondition'});
  await assert.rejects(f.api.bankConfig('../tenant-a','sandbox',master,legacy),{code:'invalid-argument'});
  f.deny();await assert.rejects(f.api.bankConfig('tenant-a','sandbox',master,legacy),error=>error.code==='unavailable'&&!JSON.stringify(error).includes(privateValue));
});
test('first authorized save creates a protected revision without migrating a legacy secret',async()=>{
  const f=fixture(),legacy=async()=>assert.fail('no legacy fallback');
  const result=await f.api.saveBankConfig('tenant-a','sandbox',master,legacy,{version:null,values:{clientSecret:privateValue}},'admin-test');
  assert.equal(result.stored.clientSecret,true);assert.ok(!JSON.stringify(result).includes(privateValue));
  const stored=await f.api.bankConfig('tenant-a','sandbox',master,legacy);
  assert.equal(stored.config.clientSecret,privateValue);
  for(const data of f.docs.values())assert.ok(!JSON.stringify(data).includes(privateValue));
  await assert.rejects(f.api.saveBankConfig('tenant-a','sandbox',master,legacy,{version:'legacy',values:{}},'admin-test'),{code:'aborted'});
});
test('bank settings authorize active tenant admins before reading any credential',async()=>{
  let profile={role:'admin',active:true,tenantId:'tenant-a'},tenant={status:'active'},credentialReads=0;
  const doc=path=>({get:async()=>({exists:path.startsWith('users/')||path.startsWith('tenants/'),data:()=>path.startsWith('users/')?profile:path.startsWith('tenants/')?tenant:undefined})});
  const db={projectId:project,doc,collection:name=>({doc:id=>doc(name+'/'+id)}),runTransaction:work=>work({get:r=>r.get()})};
  const api=load('bb-settings-callable',{
    'firebase-admin/app':{getApps:()=>[{}]},
    'firebase-admin/firestore':{getFirestore:()=>db},
    'firebase-functions/v2/https':{...require('firebase-functions/v2/https'),onCall:(_options,run)=>({run})},
    './bb-bank-settings':{...require('../lib/bb-bank-settings'),bankConfig:async()=>{credentialReads++;return {config:{},version:'configured'};}},
  });
  const run=(data={},auth={uid:'admin-test',token:{}})=>api.manageBbBankSettings.run({auth,data:{tenantId:'tenant-a',environment:'sandbox',action:'settingsGet',...data}});
  const oldMaster=process.env.BB_BANK_CONFIG_KEY;
  process.env.BB_BANK_CONFIG_KEY=master;
  try{
    await run();assert.equal(credentialReads,1);
    const noRead=async(work,code)=>{const before=credentialReads;await assert.rejects(work,{code});assert.equal(credentialReads,before);};
    await noRead(()=>run({},null),'unauthenticated');
    await noRead(()=>run({tenantId:'tenant-b'}),'permission-denied');
    for(const patch of [{active:false},{role:'leader'},{accessScope:'territory_agenda'},{tenantId:undefined}]){
      profile={role:'admin',active:true,tenantId:'tenant-a',...patch};await noRead(()=>run(),'permission-denied');
    }
    profile={role:'admin',active:true,tenantId:'tenant-a'};tenant={status:'paused'};
    await noRead(()=>run(),'failed-precondition');
    tenant={status:'active'};profile.platformRole='platform_admin';await run({tenantId:'tenant-b'});assert.equal(credentialReads,2);
  }finally{if(oldMaster===undefined)delete process.env.BB_BANK_CONFIG_KEY;else process.env.BB_BANK_CONFIG_KEY=oldMaster;}
});
