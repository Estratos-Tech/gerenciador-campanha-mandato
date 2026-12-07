const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes, randomUUID, createCipheriv} = require('node:crypto');
const {readFirestoreIntegrationCredential: read, integrationCredentialMode: mode,
  configurationEncryptionKey, integrationCredentialParam, integrationSecretBindings} = require('../lib/integration-credentials');
const projectId = 'campanha-ulissis-lima-hml';
const name = 'OPENAI_API_KEY';
const key = randomBytes(32).toString('base64');
const value = randomBytes(40).toString('base64');
function document(options = {}) {
  const version = randomUUID(), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  cipher.setAAD(Buffer.from(`integration-credentials:${projectId}:${options.name || name}:${version}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({value: options.value ?? value})), cipher.final()]).toString('base64');
  return {projectId, scope: 'platform', version, enabled: true,
    encrypted: {iv: iv.toString('base64'), ciphertext, tag: cipher.getAuthTag().toString('base64')}};
}
function fixture(doc = document()) {
  const f = {doc, reads: [], keyReads: 0};
  f.dependencies = {projectId, readDocument: async path => { f.reads.push(path); return f.doc; },
    encryptionKey: () => { f.keyReads++; return key; }};
  f.read = (credential = name) => read(credential, f.dependencies);
  return f;
}
test('HML requires consistent remote project and refuses Firestore emulator or fallback', () => {
  assert.equal(mode({GCLOUD_PROJECT: projectId}), 'firestore');
  assert.equal(mode({FIREBASE_CONFIG: JSON.stringify({projectId})}), 'firestore');
  assert.equal(mode({GCLOUD_PROJECT: 'demo-campanha-local'}), 'secret-manager');
  for (const env of [
    {GCLOUD_PROJECT: projectId, GOOGLE_CLOUD_PROJECT: 'other-project'},
    {GCLOUD_PROJECT: projectId, FIREBASE_CONFIG: '{invalid'},
    {GCLOUD_PROJECT: projectId, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180'},
    {GCLOUD_PROJECT: projectId, INTEGRATION_CREDENTIALS_SOURCE: 'secret-manager'},
    {INTEGRATION_CREDENTIALS_SOURCE: 'firestore'},
    {GCLOUD_PROJECT: 'campanha-ulissis-lima', INTEGRATION_CREDENTIALS_SOURCE: 'firestore'},
    {GCLOUD_PROJECT: projectId, INTEGRATION_CREDENTIALS_SOURCE: 'typo'},
  ]) assert.throws(() => mode(env), {code: 'failed-precondition'});
});
test('backend decrypts value and returns independent, secret-free provenance', async () => {
  const f = fixture(), result = await f.read();
  assert.equal(result.value, value);
  assert.deepEqual(f.reads, ['integrationCredentials/OPENAI_API_KEY']);
  assert.equal(result.provenance.source, 'firestore');
  assert.equal(result.provenance.projectId, projectId);
  assert.equal(result.provenance.version, f.doc.version);
  assert.ok(Number.isFinite(Date.parse(result.provenance.readAt)));
  assert.ok(!JSON.stringify(result.provenance).includes(value));
  assert.ok(!JSON.stringify(f.doc).includes(value));
});
test('event registration signing key uses the protected HML credential boundary', async () => {
  const credential='MANDATO_EVENT_TOKEN_KEY', secret=randomBytes(32).toString('base64url');
  const f=fixture(document({name:credential,value:secret}));
  assert.equal((await f.read(credential)).value,secret);
  assert.deepEqual(f.reads,[`integrationCredentials/${credential}`]);
  assert.ok(!JSON.stringify(f.doc).includes(secret));
});
test('advisor intake key has an independent protected HML credential boundary', async () => {
  const credential='MANDATO_INTAKE_TOKEN_KEY', secret=randomBytes(32).toString('base64url');
  const f=fixture(document({name:credential,value:secret}));
  assert.equal((await f.read(credential)).value,secret);
  assert.deepEqual(f.reads,[`integrationCredentials/${credential}`]);
  assert.ok(!JSON.stringify(f.doc).includes(secret));
});
test('governance v2 cursor key uses its own protected HML credential', async () => {
  const credential='MANDATO_GOVERNANCE_CURSOR_KEY', secret=randomBytes(32).toString('base64url');
  const f=fixture(document({name:credential,value:secret}));
  assert.equal((await f.read(credential)).value,secret);
  assert.deepEqual(f.reads,[`integrationCredentials/${credential}`]);
  assert.ok(!JSON.stringify(f.doc).includes(secret));
});
test('missing configuration and denied access are explicit and never expose provider errors', async () => {
  const f = fixture(); f.doc = undefined;
  await assert.rejects(f.read(), {code: 'failed-precondition'});
  assert.equal(f.keyReads, 0);
  f.dependencies.readDocument = async () => { throw Error(value); };
  await assert.rejects(f.read(), error => error.code === 'unavailable' && !JSON.stringify(error).includes(value));
});
test('project, tenant, scope and enabled metadata cannot redirect resolution', async () => {
  for (const patch of [{projectId:'other-project'}, {scope:'tenant'}, {tenantId:'tenant-a'},
    {enabled:false}, {version:'bad'}, {secretRef:'projects/example/secrets/key', encrypted:undefined}]) {
    const f = fixture({...document(), ...patch});
    await assert.rejects(f.read(), {code:'failed-precondition'});
    assert.equal(f.keyReads, 0);
  }
  const f = fixture(); f.dependencies.projectId = 'other-project';
  await assert.rejects(f.read(), {code:'failed-precondition'});
  assert.equal(f.reads.length, 0);
  for (const invalid of ['tenant-a/OPENAI_API_KEY', '../OPENAI_API_KEY', 'BB_BANK_CONFIG_KEY', 'BB_PIX_SANDBOX_CONFIG']) {
    await assert.rejects(fixture().read(invalid), {code:'failed-precondition'});
  }
});
test('AAD binds name and revision; corruption and wrong key produce sanitized errors', async () => {
  const wrongName = fixture(document({name:'META_ACCESS_TOKEN'}));
  const changedRevision = fixture({...document(), version:randomUUID()});
  const corrupt = fixture(); corrupt.doc.encrypted.tag = randomBytes(16).toString('base64');
  const wrongKey = fixture(); wrongKey.dependencies.encryptionKey = () => randomBytes(32).toString('base64');
  const deniedKey = fixture(); deniedKey.dependencies.encryptionKey = () => { throw Error(value); };
  for (const f of [wrongName, changedRevision, corrupt, wrongKey, deniedKey]) {
    await assert.rejects(f.read(), error => error.code === 'failed-precondition' && !JSON.stringify(error).includes(value));
  }
});
test('malformed ciphertext and empty values fail; no environment value or stale cache rescues them', async () => {
  for (const encrypted of [{}, {iv:'%',tag:'%',ciphertext:'%'}, {...document().encrypted, iv:randomBytes(5).toString('base64')}]) {
    await assert.rejects(fixture({...document(), encrypted}).read(), {code:'failed-precondition'});
  }
  await assert.rejects(fixture(document({value:' '})).read(), {code:'failed-precondition'});
  const f = fixture(); const first = await f.read();
  const rotated = randomBytes(40).toString('base64'); f.doc = document({value:rotated});
  const next = await f.read(); assert.equal(next.value, rotated); assert.notEqual(next.provenance.version, first.provenance.version);
  f.doc = undefined; await assert.rejects(f.read(), {code:'failed-precondition'});
  f.dependencies.readDocument = async () => { throw Error(value); };
  await assert.rejects(f.read(), {code:'unavailable'});
  assert.equal(f.reads.length, 3);
});
test('encryption root stays separate and unavailable roots never become new keys', () => {
  assert.equal(configurationEncryptionKey({value: () => key}), key);
  for (const value of ['', 'bad', randomBytes(31).toString('base64')]) {
    assert.throws(() => configurationEncryptionKey({value: () => value}), {code:'failed-precondition'});
  }
  assert.throws(() => configurationEncryptionKey({value: () => { throw Error(value); }}),
    error => error.code === 'failed-precondition' && !JSON.stringify(error).includes(value));
});
test('HML bindings provide only the protection key for integration consumers', () => {
  const old = process.env.GCLOUD_PROJECT; process.env.GCLOUD_PROJECT = projectId;
  try {
    const param=integrationCredentialParam('MANDATE_ALERT_SMTP_PASSWORD');
    assert.equal(param.name,'MANDATE_ALERT_SMTP_PASSWORD');
    assert.throws(()=>param.value(),{code:'failed-precondition'});
    assert.deepEqual(integrationSecretBindings([param]).map(item=>item.name),['BB_BANK_CONFIG_KEY']);
    assert.deepEqual(integrationSecretBindings([]),[]);
  }
  finally {if(old === undefined) delete process.env.GCLOUD_PROJECT; else process.env.GCLOUD_PROJECT = old;}
});
test('runtime adapter never evaluates an environment token in HML and sanitizes a denied remote read', async () => {
  const {readFileSync} = require('node:fs'), {resolve} = require('node:path');
  const {runInThisContext} = require('node:vm'), {createRequire} = require('node:module');
  const filename=resolve(__dirname,'../lib/integration-credentials.js'), localRequire=createRequire(filename), module={exports:{}};
  let environmentReads=0, denied=false, remoteReads=0, appProject=projectId;
  const doc=document();
  const replacements={
    'firebase-admin/app':{getApp:()=>({options:{projectId:appProject}})},
    'firebase-admin/firestore':{getFirestore:()=>({projectId,doc:path=>({get:async()=>{
      remoteReads++;assert.equal(path,'integrationCredentials/'+name);
      if(denied)throw Error(value);return {data:()=>doc};
    }})})},
  };
  runInThisContext('(function(require,module,exports){'+readFileSync(filename,'utf8')+'\n})',{filename})(
    id=>Object.hasOwn(replacements,id)?replacements[id]:localRequire(id),module,module.exports);
  const before={project:process.env.GCLOUD_PROJECT,master:process.env.BB_BANK_CONFIG_KEY};
  process.env.GCLOUD_PROJECT=projectId;process.env.BB_BANK_CONFIG_KEY=key;
  const secret={name,value:()=>{environmentReads++;return value;}};
  try{
    assert.equal(await module.exports.integrationSecretValue(secret),value);
    denied=true;await assert.rejects(module.exports.integrationSecretValue(secret),error=>error.code==='unavailable'&&!JSON.stringify(error).includes(value));
    assert.equal(environmentReads,0);assert.equal(remoteReads,2);
    delete process.env.GCLOUD_PROJECT;
    await assert.rejects(module.exports.integrationSecretValue(secret),{code:'failed-precondition'});
    process.env.GCLOUD_PROJECT=projectId;appProject='other-project';
    await assert.rejects(module.exports.integrationSecretValue(secret),{code:'failed-precondition'});
    assert.equal(environmentReads,0);assert.equal(remoteReads,2);
  }finally{
    if(before.project===undefined)delete process.env.GCLOUD_PROJECT;else process.env.GCLOUD_PROJECT=before.project;
    if(before.master===undefined)delete process.env.BB_BANK_CONFIG_KEY;else process.env.BB_BANK_CONFIG_KEY=before.master;
  }
});

test('legacy branches block their fixed production roster endpoint in HML before tokens or HTTP', () => {
  const {assertLegacyContractSyncAllowed} = require('../lib/integration-credentials');
  const before=process.env.GCLOUD_PROJECT;process.env.GCLOUD_PROJECT=projectId;
  try {assert.throws(()=>assertLegacyContractSyncAllowed(),{code:'failed-precondition'});}
  finally {if(before===undefined)delete process.env.GCLOUD_PROJECT;else process.env.GCLOUD_PROJECT=before;}
});
