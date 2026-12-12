import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer,request} from 'node:http';import {once} from 'node:events';
import {createAssistantEmulatorApi} from '../scripts/local-preview/assistant-emulator-api.mjs';
const env={GCLOUD_PROJECT:'demo-campanha-bb',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8180',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'};
const local=(origin,path,body,headers={})=>new Promise((resolve,reject)=>{const req=request(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString())}));res.on('error',reject);});req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
test('API emulada prende o ator ao token, bloqueia outro tenant e não permite operações arbitrárias',async()=>{
 let api,reads=0,timeout,modelOptions;const ids={alfa:'u-a',beta:'u-b'},rows={'users/u-a':{tenantId:'a',active:true},'users/u-b':{tenantId:'b',active:true}};
 const db={projectId:'demo-campanha-bb',doc:p=>({get:async()=>({data:()=>rows[p]})})};const auth={app:{options:{projectId:'demo-campanha-bb'}},verifyIdToken:async token=>{if(!['u-a','u-b'].includes(token))throw Error('PRIVATE');return {uid:token};},createCustomToken:async uid=>'local-custom-'+uid,getUser:async()=>({disabled:false})};
 const server=createServer((req,res)=>api(req,res,()=>{res.statusCode=404;res.end('{}');}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 api=createAssistantEmulatorApi({env,origin,db,auth,ids,configRef:{get:async()=>({data:()=>({enabled:true,model:'synthetic-model',credentialSource:'protected-local'})})},credentials:{get:async()=>({model:'synthetic-model',apiKey:'PRIVATE'})},modelFactory:options=>{timeout=options.timeoutMs;modelOptions=options;return {};},ask:async(caller,input,_model,signal)=>{reads++;assert.ok(signal instanceof AbortSignal);return {version:1,answer:caller.uid,tool:'none',result:{status:'empty',data:null,asOf:null,evidence:[],warnings:[]},toolResults:[]};}});
 try{
  const status=await local(origin,'/__preview/chat/status');assert.equal(status.body.environment,'emulator');assert.equal(status.body.verified,false);assert.doesNotMatch(JSON.stringify(status.body),/PRIVATE/);
  const login=await local(origin,'/__preview/emulator/login',{cabinet:'alfa'});assert.equal(login.body.token,'local-custom-u-a');assert.equal((await local(origin,'/__preview/emulator/login',{cabinet:'other'})).status,400);
  const noLogin=await local(origin,'/__preview/chat',{message:'Agenda'});assert.equal(noLogin.status,401);
  for(const uid of ['u-a','u-b']){const r=await local(origin,'/__preview/chat',{message:'Agenda',tenantId:uid==='u-a'?'a':'b'},{Authorization:'Bearer '+uid});assert.equal(r.status,200);assert.equal(r.body.answer,uid);assert.equal(r.body.simulation,false);}
  assert.equal(timeout,55000);assert.equal((await modelOptions.getConfig()).apiKey,'PRIVATE');const before=reads;
  assert.equal((await local(origin,'/__preview/chat',{message:'Agenda',tenantId:'b'},{Authorization:'Bearer u-a'})).status,403);
  assert.equal((await local(origin,'/__preview/chat',{message:'Agenda',channel:'whatsapp'},{Authorization:'Bearer u-a'})).status,400);assert.equal(reads,before);
  assert.equal((await local(origin,'/__preview/emulator/login',{cabinet:'alfa'},{Origin:'https://example.com'})).status,403);
  assert.equal((await local(origin,'/__preview/gemini/config',{})).status,404);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
