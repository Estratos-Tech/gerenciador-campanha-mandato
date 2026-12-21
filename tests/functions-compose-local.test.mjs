import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {launchCompose} from '../scripts/functions-compose-local.mjs';
const config = { FUNCTIONS_LOCAL_ENV_FILE: '/tmp/fixture-hml.env', FUNCTIONS_LOCAL_ACCOUNT_ID: 'fixture-reference' };
test('rejects another project before acquiring credentials or starting Docker',async()=>{
 let acquired=false;
 await assert.rejects(()=>launchCompose({GCLOUD_PROJECT:'another-project'},{config,prepareIdentity:async()=>{acquired=true;}}),/homologacao/);
 assert.equal(acquired,false);
});
test('invalid backend mount fails before credential acquisition',async()=>{
 for(const invalid of [{...config,FUNCTIONS_LOCAL_ENV_FILE:'relative.env'}, {...config,FUNCTIONS_LOCAL_ENV_FILE:''}]){
  let acquired=false;
  await assert.rejects(()=>launchCompose({},{config:invalid,isFile:()=>true,prepareIdentity:async()=>{acquired=true;}}));
  assert.equal(acquired,false);
 }
});
test('Compose failure cleans the private credential and does not pass inherited CLI tokens',async()=>{
 let cleaned=0;
 await assert.rejects(()=>launchCompose({FIREBASE_TOKEN:''},{config,frontendConfig:{},isFile:()=>true,prepareIdentity:async()=>({path:'/tmp/fixture-private/credential.json',cleanup:()=>{cleaned++;}}),spawn:(command,args,options)=>{
  assert.equal(command,'docker');assert.equal(args.includes('--abort-on-container-exit'),false);
  assert.equal(Object.hasOwn(options.env,'FIREBASE_TOKEN'),false);
  assert.equal(options.env.FUNCTIONS_LOCAL_CREDENTIAL_DIR,'/tmp/fixture-private');
  assert.equal(options.env.FUNCTIONS_LOCAL_ENV_FILE,config.FUNCTIONS_LOCAL_ENV_FILE);
  const child=new EventEmitter();child.exitCode=null;child.signalCode=null;
  queueMicrotask(()=>{child.exitCode=2;child.emit('exit',2);});return child;
 }}),/código 2/);
 assert.equal(cleaned,1);
});

test('frontend pointing at another Firebase project fails before credentials or Docker',async()=>{
 let acquired=false;
 await assert.rejects(()=>launchCompose({},{config,isFile:()=>true,frontendConfig:{NEXT_PUBLIC_FIREBASE_PROJECT_ID:'another-project'},prepareIdentity:async()=>{acquired=true;}}),/frontend.*homologacao/);
 assert.equal(acquired,false);
});

test('private backend environment cannot be injected into frontend',async()=>{
 let acquired=false;
 await assert.rejects(()=>launchCompose({},{config,isFile:()=>true,frontendConfig:{SERVER_SECRET:'synthetic'},prepareIdentity:async()=>{acquired=true;}}),/somente configuração pública/);
 assert.equal(acquired,false);
});
