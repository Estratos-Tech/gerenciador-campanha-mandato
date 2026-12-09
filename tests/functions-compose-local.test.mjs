import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {launchCompose} from '../scripts/functions-compose-local.mjs';
import {fixtureAppCheckSiteKey} from './fixtures/firebase-web-config.mjs';
const config={DEV_PORT:'5175',FUNCTIONS_LOCAL_ENV_FILE:'/tmp/fixture-hml.env',FUNCTIONS_LOCAL_ACCOUNT_ID:'fixture-reference',HOMOLOG_FIREBASE_WEB_CONFIG:JSON.stringify({apiKey:'fixture-public-key',projectId:'campanha-ulissis-lima-hml',authDomain:'campanha-ulissis-lima-hml.firebaseapp.com',storageBucket:'campanha-ulissis-lima-hml.firebasestorage.app',messagingSenderId:'110983028593',appId:'1:110983028593:web:fixture'})};
test('rejects another project before acquiring credentials or starting Docker',async()=>{
 let acquired=false;
 await assert.rejects(()=>launchCompose({GCLOUD_PROJECT:'another-project'},{config,prepareIdentity:async()=>{acquired=true;}}),/homologacao/);
 assert.equal(acquired,false);
});
test('invalid web identity or backend mount fails before credential acquisition',async()=>{
 for(const invalid of [{...config,HOMOLOG_FIREBASE_WEB_CONFIG:'{}'},{...config,FUNCTIONS_LOCAL_ENV_FILE:'relative.env'},{...config,DEV_PORT:'5011/tcp'},{...config,VITE_APP_CHECK_SITE_KEY:'invalid-key\nINJECTED=value'}]){
  let acquired=false;
  await assert.rejects(()=>launchCompose({},{config:invalid,isFile:()=>true,prepareIdentity:async()=>{acquired=true;}}));
  assert.equal(acquired,false);
 }
});
test('Compose failure cleans the private credential and does not pass inherited CLI tokens',async()=>{
 let cleaned=0;
 await assert.rejects(()=>launchCompose({FIREBASE_TOKEN:''},{config,isFile:()=>true,prepareIdentity:async()=>({path:'/tmp/fixture-private/credential.json',cleanup:()=>{cleaned++;}}),spawn:(command,args,options)=>{
  assert.equal(command,'docker');assert.ok(args.includes('--abort-on-container-exit'));
  assert.equal(Object.hasOwn(options.env,'FIREBASE_TOKEN'),false);
  assert.equal(options.env.FUNCTIONS_LOCAL_CREDENTIAL_DIR,'/tmp/fixture-private');
  assert.equal(options.env.FUNCTIONS_LOCAL_ENV_FILE,config.FUNCTIONS_LOCAL_ENV_FILE);
  const child=new EventEmitter();child.exitCode=null;child.signalCode=null;
  queueMicrotask(()=>{child.exitCode=2;child.emit('exit',2);});return child;
 }}),/código 2/);
 assert.equal(cleaned,1);
});
test('Compose forwards only the selected public App Check key without logging it',async()=>{
 await assert.rejects(()=>launchCompose({},{config:{...config,VITE_APP_CHECK_SITE_KEY:fixtureAppCheckSiteKey},isFile:()=>true,
 prepareIdentity:async()=>({path:'/tmp/fixture-private/credential.json',cleanup:()=>{}}),spawn:(_command,_args,options)=>{
  assert.equal(options.env.VITE_APP_CHECK_SITE_KEY,fixtureAppCheckSiteKey);
  const child=new EventEmitter();child.exitCode=null;child.signalCode=null;
  queueMicrotask(()=>{child.exitCode=2;child.emit('exit',2);});return child;
 }}),/código 2/);
});
