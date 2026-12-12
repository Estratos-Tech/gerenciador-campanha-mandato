import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer,request} from 'node:http';import {once} from 'node:events';import {build} from 'esbuild';
import {createAssistantEmulatorApi} from '../scripts/local-preview/assistant-emulator-api.mjs';
import {validateReadChatResponse} from '../lib/read-chat-response.mjs';
const env={GCLOUD_PROJECT:'demo-campanha-bb',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8180',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'};
const local=(origin,path,body,headers={})=>new Promise((resolve,reject)=>{const req=request(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(Buffer.concat(chunks).toString())}));});req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
test('OpenAI no emulador exige origem e CSRF para configuração; token define gabinete e rótulo real',async()=>{
 let api,secret,meta={enabled:true,provider:'openai',model:'gpt-5.4-mini',credentialSource:'protected-local'},options;
 const db={projectId:'demo-campanha-bb',doc:()=>({get:async()=>({data:()=>({tenantId:'a',active:true})})})},auth={app:{options:{projectId:'demo-campanha-bb'}},verifyIdToken:async()=>({uid:'u-a'})};
 const configRef={get:async()=>({data:()=>meta}),set:async v=>{meta={...meta,...v};}};
 const credentials={get:async()=>{if(!secret)throw Error();return secret;},configure:async v=>{secret={...v,version:'v1'};}};
 const server=createServer((req,res)=>api(req,res,()=>res.end('{}')));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 api=createAssistantEmulatorApi({env,origin,db,auth,ids:{alfa:'u-a'},provider:'openai',configRef,credentials,modelFactory:v=>{options=v;return {};},ask:async()=>({version:1,answer:'Fictício',tool:'none',result:{status:'empty',data:null,asOf:null,evidence:[],warnings:[]},toolResults:[]})});
 try{
  const status=await local(origin,'/__preview/chat/status');assert.equal(status.body.mode,'openai');assert.equal(status.body.configured,false);
  const config=await local(origin,'/__preview/openai/config');assert.equal(typeof config.body.csrf,'string');
  const value={credentialType:'api-key',apiKey:'synthetic-only',model:'gpt-5.4-mini'};
  assert.equal((await local(origin,'/__preview/openai/config',value)).status,403);
  assert.equal((await local(origin,'/__preview/openai/config',value,{'X-Mandato-Operator':config.body.csrf,Origin:'https://example.com'})).status,403);
  const saved=await local(origin,'/__preview/openai/config',value,{'X-Mandato-Operator':config.body.csrf});assert.equal(saved.status,200);assert.doesNotMatch(JSON.stringify(saved.body),/synthetic-only|apiKey/);
  const reply=await local(origin,'/__preview/chat',{message:'Agenda',tenantId:'a'},{Authorization:'Bearer local'});assert.equal(reply.body.provider,'openai');assert.equal(reply.body.simulation,false);assert.equal(options.timeoutMs,55000);assert.equal((await options.getConfig()).apiKey,'synthetic-only');validateReadChatResponse(reply.body);
  assert.equal((await local(origin,'/__preview/chat',{message:'Agenda',tenantId:'b'},{Authorization:'Bearer local'})).status,403);
  assert.throws(()=>validateReadChatResponse({...reply.body,simulation:true}));assert.throws(()=>validateReadChatResponse({...reply.body,provider:'unknown'}));
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('frontend reconhece OpenAI real somente com status válido e mantém rótulo de emulador demo',async()=>{
 const bundle=await build({entryPoints:['lib/read-chat-api.ts'],bundle:true,write:false,format:'esm',platform:'node',define:{'import.meta.env.DEV':'true','import.meta.env.VITE_LOCAL_CHAT':'"true"'},plugins:[{name:'fake',setup(b){b.onResolve({filter:/firebase\/functions|lib\/firebase$/},()=>({path:'fake',namespace:'fake'}));b.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:'export const auth={app:{options:{projectId:"demo-campanha-bb"}}},functions={};export const httpsCallable=()=>{};'}));}}]});
 const api=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64')),before=global.fetch;
 global.fetch=async()=>Response.json({mode:'openai',configured:true,verified:false,model:'gpt-5.4-mini',environment:'emulator'});
 try{assert.deepEqual(await api.readChatStatus(new AbortController().signal),{mode:'openai',configured:true,verified:false,model:'gpt-5.4-mini',environment:'emulator'});}finally{global.fetch=before;}
});
