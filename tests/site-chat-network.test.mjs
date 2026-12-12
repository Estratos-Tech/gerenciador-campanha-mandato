import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {once} from 'node:events';
import * as site from '../scripts/local-preview/site-chat-api.mjs';
import {buildReadOnlyBackend} from '../scripts/local-preview/backend.mjs';

const backend=await buildReadOnlyBackend(process.cwd());
const localJson=(origin,path,body,headers={})=>new Promise((resolve,reject)=>{
 const req=request(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...headers}},res=>{
  const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,value:JSON.parse(Buffer.concat(chunks).toString())}));res.on('error',reject);
 });req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('Local fixture timeout')));req.end(body?JSON.stringify(body):undefined);
});

test('site integrado separa Gemini/Auth da rede restrita das fontes e mantém bloqueios',async()=>{
 assert.equal(typeof site.createSiteApis,'function');
 const original=globalThis.fetch,seen=[];let api,chatApi,tool='get_my_workspace';
 const fetcher=async(input,init={})=>{
  const u=new URL(input);seen.push({host:u.hostname,method:init.method||'GET'});
  if(u.hostname==='generativelanguage.googleapis.com'){
   const b=JSON.parse(init.body);return Response.json(b.generation_config.tool_choice==='none'?{status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Resposta fictícia'}]}]}:{status:'requires_action',steps:[{type:'function_call',id:'w',name:tool,arguments:tool==='get_proposition'?{house:'camara',id:'123'}:{}}]});
  }
  if(u.hostname==='identitytoolkit.googleapis.com')return Response.json({users:[{localId:'u'}]});
  if(u.hostname==='firestore.googleapis.com'){
   if(u.pathname.includes('/mandatoGovernance/'))return new Response('',{status:404});
   const record=u.pathname.includes('/users/')?{active:true,role:'admin',tenantId:'a'}:{status:'active',systemMode:'mandate',name:'Gabinete fictício'};
   return Response.json({fields:Object.fromEntries(Object.entries(record).map(([k,v])=>[k,typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]))});
  }
  if(u.hostname==='dadosabertos.camara.leg.br')return Response.json({synthetic:true});
  throw Error('Unapproved fixture destination');
 };
 const credentials={get:async()=>({apiKey:'synthetic-only',model:'synthetic-model',version:'v'})};
 const server=createServer((req,res)=>(req.url.startsWith('/__preview/chat')||req.url.startsWith('/__preview/gemini')?chatApi:api)(req,res,()=>res.end()));
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 try{
  ({api,chatApi}=site.createSiteApis({...backend,readLegislativeProposition:async()=>{
   const r=await fetch('https://dadosabertos.camara.leg.br/api/v2/proposicoes/123');assert.equal(r.status,200);
   await assert.rejects(fetch('https://firestore.googleapis.com/blocked',{method:'POST'}),/bloqueado/);
   return {status:'ok',proposition:{id:'123',url:'https://www.camara.leg.br/propostas-legislativas/123'},movements:[],warnings:[]};
  }},{origin,mode:'gemini',firebaseConfig:{projectId:'campanha-ulissis-lima-hml',apiKey:'public-fixture'},credentials,inlabsCredentials:{status:()=>({configured:false}),get:async()=>{throw Error('Not used');}},fetcher}));
  await assert.rejects(fetch('https://example.com'),/bloqueada/);
  const config=await localJson(origin,'/__preview/gemini/config');
  const diagnostic=await localJson(origin,'/__preview/gemini/test',{}, {'X-Mandato-Operator':config.value.csrf});assert.equal(diagnostic.status,200,JSON.stringify(diagnostic.value));
  const chat=await localJson(origin,'/__preview/chat',{message:'Meu gabinete'},{Authorization:'Bearer synthetic-id'});assert.equal(chat.status,200,JSON.stringify(chat.value));assert.equal(chat.value.provider,'gemini');
  tool='get_proposition';const tracking=await localJson(origin,'/__preview/chat',{message:'Detalhes da proposição 123 da Câmara'},{Authorization:'Bearer synthetic-id'});assert.equal(tracking.status,200,JSON.stringify(tracking.value));
  assert.ok(seen.some(r=>r.host==='dadosabertos.camara.leg.br'));assert.ok(seen.some(r=>r.host==='identitytoolkit.googleapis.com'));assert.ok(seen.some(r=>r.host==='generativelanguage.googleapis.com'));assert.ok(seen.filter(r=>r.host==='firestore.googleapis.com').every(r=>r.method==='GET'));
 }finally{globalThis.fetch=original;server.closeAllConnections();await new Promise(r=>server.close(r));}
});
