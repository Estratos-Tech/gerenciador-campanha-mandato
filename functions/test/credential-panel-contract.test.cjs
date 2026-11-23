const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID,createCipheriv}=require('node:crypto');
const {load,store,sdk,projectId}=require('./helpers/credential-fixtures.cjs');
const env={project:process.env.GCLOUD_PROJECT,key:process.env.BB_BANK_CONFIG_KEY};
process.env.GCLOUD_PROJECT=projectId;
const originalFetch=global.fetch;let externalRequests=0;global.fetch=async()=>{externalRequests++;throw Error('Unexpected provider request in a settings-only test');};
after(()=>{global.fetch=originalFetch;if(env.project===undefined)delete process.env.GCLOUD_PROJECT;else process.env.GCLOUD_PROJECT=env.project;if(env.key===undefined)delete process.env.BB_BANK_CONFIG_KEY;else process.env.BB_BANK_CONFIG_KEY=env.key;assert.equal(externalRequests,0);});
const master=randomBytes(32).toString('base64'),marker='SYNTHETIC_PANEL_'+randomBytes(18).toString('hex');
const api=sdk('../lib/integration-credentials'),firestore=sdk('firebase-admin/firestore');
function envelope(value,aad,key=master){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',Buffer.from(key,'base64'),iv);c.setAAD(Buffer.from(aad));return {iv:iv.toString('base64'),ciphertext:Buffer.concat([c.update(JSON.stringify(value)),c.final()]).toString('base64'),tag:c.getAuthTag().toString('base64')};}
function reason(expected,code='failed-precondition'){return error=>error.code===code&&error.details?.reason===expected&&!JSON.stringify(error).includes(marker);}
function fixture(name){const f=store();f.docs.set('users/panel-admin',{role:'admin',active:true,tenantId:'panel-tenant',platformRole:'platform_admin'});f.docs.set('tenants/panel-tenant',{status:'active',systemMode:'mandate',parliamentarian:{name:'Parlamentar fictício',budgetAuthorCode:'9999',uf:'RO'}});
 const replacements={'firebase-admin/app':{getApps:()=>[{}]},'firebase-admin/firestore':{...firestore,getFirestore:()=>f.db},'firebase-functions/v2/scheduler':{onSchedule:()=>({})},'./observability':{runObservedOperation:async(_metadata,work)=>work(),currentOperation:()=>({operationId:'operation-fixture'}),recordIntegrationFailure:async()=>{},recordLineageStep:async()=>{},recordCacheObservation:()=>{}},'./amendment-scope':{clientMandates:async()=>({years:[2026]}),clientAuthor:async(_identity,year)=>({name:'Parlamentar fictício',authorCode:'9999',year})}};
 return {...f,api:load(name,replacements)};}
const req=(action,extra={})=>({auth:{uid:'panel-admin',token:{}},data:{tenantId:'panel-tenant',action,...extra}});
test('missing key is a separate safe reason and never causes generation or a credential fallback',()=>{
 for(const value of ['',randomBytes(5).toString('base64')])assert.throws(()=>api.configurationEncryptionKey({value:()=>value}),reason('credential-protection-key-unavailable'));
 assert.throws(()=>api.configurationEncryptionKey({value:()=>{throw Error(marker);}}),reason('credential-protection-key-unavailable'));
});
test('original AES-GCM envelope/AAD stays compatible; wrong key, tenant and corrupt envelope are typed decryption failures',()=>{
 const value={siopPassword:marker},record=envelope(value,'amendments:panel-tenant');assert.deepEqual(api.openProtectedConfiguration(record,master,'amendments:panel-tenant'),value);
 for(const [data,key,aad] of [[record,randomBytes(32).toString('base64'),'amendments:panel-tenant'],[record,master,'amendments:another-tenant'],[{...record,tag:'invalid'},master,'amendments:panel-tenant'],[{iv:'invalid'},master,'amendments:panel-tenant']])assert.throws(()=>api.openProtectedConfiguration(data,key,aad),reason('credential-decryption-failed'));
 assert.throws(()=>api.openProtectedConfiguration(record,'','amendments:panel-tenant'),reason('credential-protection-key-unavailable'));
});
test('Emendas save/state use amendmentMonitors encrypted config; metadata-only import is not a stored credential',async()=>{
 const f=fixture('amendments');f.docs.set('amendmentMonitors/panel-tenant',{version:'metadata-only',enabled:false,activeScopes:[]});delete process.env.BB_BANK_CONFIG_KEY;
 const initial=await f.api.handleAmendments(req('state'));assert.equal(initial.settings.sourceMode,'public');assert.equal(initial.settings.portalKeyStored,false);assert.equal(initial.settings.siopLoginStored,false);
 process.env.BB_BANK_CONFIG_KEY=master;
 const saved=await f.api.handleAmendments(req('save',{version:'',values:{sourceMode:'enriched',portalKey:marker,siopToken:marker,siopCpf:'0'.repeat(11),siopPassword:marker}}));
 assert.equal(saved.settings.portalKeyStored,true);assert.equal(saved.settings.siopTokenStored,true);assert.equal(saved.settings.siopLoginStored,true);
 assert.ok(!JSON.stringify(saved).includes(marker));const record=f.docs.get('amendmentMonitors/panel-tenant');assert.ok(record.encrypted);assert.ok(!JSON.stringify(record).includes(marker));
 const reread=await f.api.handleAmendments(req('state'));assert.equal(reread.settings.version,saved.settings.version);assert.equal(reread.settings.siopLoginStored,true);assert.ok(!JSON.stringify(reread).includes(marker));
 const preserved=await f.api.handleAmendments(req('save',{version:saved.settings.version,values:{sourceMode:'enriched',portalKey:'',siopToken:'',siopCpf:'',siopPassword:''}}));assert.equal(preserved.settings.siopLoginStored,true);assert.equal(preserved.settings.portalKeyStored,true);
 assert.ok(f.reads.every(path=>!path.startsWith('integrationCredentials/')));
});
test('Emendas state distinguishes unavailable external key from stored configuration that cannot be decrypted',async()=>{
 const f=fixture('amendments');f.docs.set('amendmentMonitors/panel-tenant',{sourceMode:'enriched',encrypted:envelope({name:'Parlamentar fictício',year:2026,authorCode:'9999',enabled:true,siopPassword:marker},'amendments:panel-tenant'),version:randomUUID()});
 delete process.env.BB_BANK_CONFIG_KEY;await assert.rejects(f.api.handleAmendments(req('state')),reason('credential-protection-key-unavailable'));
 process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');await assert.rejects(f.api.handleAmendments(req('state')),reason('credential-decryption-failed'));
});
test('Assistente saveIntegration/state preserve the established private path and return only stored flags for tokens',async()=>{
 process.env.BB_BANK_CONFIG_KEY=master;const f=fixture('whatsapp-assistant');
 const saved=await f.api.handleWhatsAppAssistant(req('whatsappAssistant',{assistantAction:'saveIntegration',version:'',values:{aiToken:marker,metaToken:marker,appSecret:marker,verifyToken:marker,enabled:false}}));
 assert.equal(saved.integration.stored.aiToken,true);assert.equal(saved.integration.stored.metaToken,true);assert.ok(!JSON.stringify(saved).includes(marker));assert.ok(f.docs.get('whatsappAssistantPrivate/integration').encrypted);
 const reread=await f.api.handleWhatsAppAssistant(req('whatsappAssistant',{assistantAction:'state'}));assert.equal(reread.integration.version,saved.integration.version);assert.equal(reread.integration.stored.appSecret,true);assert.ok(!JSON.stringify(reread).includes(marker));
 assert.ok(f.reads.every(path=>!path.startsWith('integrationCredentials/')));
});
test('Assistente panel and bank reads preserve key-unavailable and decryption-failed reasons',async()=>{
 const f=fixture('whatsapp-assistant');f.docs.set('whatsappAssistantPrivate/integration',{encrypted:envelope({metaToken:marker},'whatsapp-assistant-v1'),version:randomUUID()});
 delete process.env.BB_BANK_CONFIG_KEY;await assert.rejects(f.api.handleWhatsAppAssistant(req('whatsappAssistant',{assistantAction:'state'})),reason('credential-protection-key-unavailable'));
 process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');await assert.rejects(f.api.handleWhatsAppAssistant(req('whatsappAssistant',{assistantAction:'state'})),reason('credential-decryption-failed'));
 const bank=fixture('bb-bank-settings'),version=randomUUID(),root='bbBankConfigurations/panel-tenant--sandbox';bank.docs.set(root,{tenantId:'panel-tenant',environment:'sandbox',version});bank.docs.set(root+'/versions/'+version,envelope({clientSecret:marker},'panel-tenant--sandbox/'+version));
 delete process.env.BB_BANK_CONFIG_KEY;await assert.rejects(bank.api.bankConfig('panel-tenant','sandbox',()=>api.configurationEncryptionKey(),{}),reason('credential-protection-key-unavailable'));
 await assert.rejects(bank.api.bankConfig('panel-tenant','sandbox',randomBytes(32).toString('base64'),{}),reason('credential-decryption-failed'));
});
test('global resolver distinguishes unreadable, absent, key unavailable and wrong-key configuration with no private error echo',async()=>{
 const name='OPENAI_API_KEY',version=randomUUID(),doc={projectId,scope:'platform',enabled:true,version,encrypted:envelope({value:marker},`integration-credentials:${projectId}:${name}:${version}`)},deps={projectId,readDocument:async()=>doc,encryptionKey:()=>master};
 await assert.rejects(api.readFirestoreIntegrationCredential(name,{...deps,readDocument:async()=>{throw Error(marker);}}),reason('credential-read-unavailable','unavailable'));
 await assert.rejects(api.readFirestoreIntegrationCredential(name,{...deps,readDocument:async()=>undefined}),reason('credential-not-configured'));
 await assert.rejects(api.readFirestoreIntegrationCredential(name,{...deps,encryptionKey:()=>{throw Error(marker);}}),reason('credential-protection-key-unavailable'));
 await assert.rejects(api.readFirestoreIntegrationCredential(name,{...deps,encryptionKey:()=>randomBytes(32).toString('base64')}),reason('credential-decryption-failed'));
 assert.equal((await api.readFirestoreIntegrationCredential(name,deps)).value,marker);
});
