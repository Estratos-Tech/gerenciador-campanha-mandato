import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer,request as httpRequest} from 'node:http';import {once} from 'node:events';
import {buildReadOnlyBackend} from '../scripts/local-preview/backend.mjs';
import {createSiteChatApi} from '../scripts/local-preview/site-chat-api.mjs';
const backend=await buildReadOnlyBackend(process.cwd());
const field=v=>typeof v==='boolean'?{booleanValue:v}:{stringValue:v};
const localFetch=(input,init={})=>new Promise((resolve,reject)=>{const url=new URL(input);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');const req=httpRequest(url,{method:init.method||'GET',headers:init.headers},res=>{const chunks=[];let size=0;res.on('data',chunk=>{size+=chunk.length;if(size>1000000)res.destroy(Error('Fixture acima do limite'));else chunks.push(chunk);});res.on('error',reject);res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:{'Content-Type':'application/json'}})));});req.on('error',reject);req.setTimeout(10000,()=>req.destroy(Error('Fixture timeout')));req.end(init.body);});

test('política bloqueada identifica falta de leitura técnica sem liberar legado ou culpar login',async()=>{
 let api,calls=0,policyVersion,denyUser=false;
 const dataFetcher=async url=>{
  const u=String(url);if(u.includes('identitytoolkit'))return Response.json({users:[{localId:'u'}]});
  if(u.includes('/mandatoGovernance/')||denyUser&&u.includes('/users/'))return new Response('PRIVATE',{status:403});
  const data=u.includes('/users/')?{active:true,role:'admin',tenantId:'a',...(policyVersion?{policyVersion}:{})}:{status:'active',systemMode:'mandate'};
  return Response.json({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,typeof v==='number'?{integerValue:String(v)}:field(v)]))});
 };
 const server=createServer((req,res)=>api(req,res,()=>res.end()));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 api=createSiteChatApi(backend,{origin,projectId:'campanha-ulissis-lima-hml',apiKey:'fixture-public',credentials:{get:async()=>({apiKey:'fixture-secret',model:'synthetic-model',version:'v'})},dataFetcher,geminiFetcher:async()=>{calls++;return Response.json({status:'requires_action',steps:[{type:'function_call',id:'1',name:'get_my_workspace',arguments:{}}]});}});
 const post=(path,headers={})=>localFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(path==='/__preview/chat'?{message:'Meu gabinete'}:{})});
 try{
  const c=await (await localFetch(origin+'/__preview/gemini/config')).json();assert.equal((await post('/__preview/gemini/test',{'X-Mandato-Operator':c.csrf})).status,200);
  for(const version of [undefined,2]){policyVersion=version;const r=await post('/__preview/chat',{Authorization:'Bearer fixture-id'});const value=await r.json();assert.equal(r.status,409,JSON.stringify(value));assert.equal(value.reason,'LOCAL_POLICY_READ_UNAVAILABLE');assert.match(value.error,/backend local.*política/i);assert.doesNotMatch(JSON.stringify(value),/fixture-secret|PRIVATE|mandatoGovernance|fixture-id/);assert.equal(calls,1);}
  denyUser=true;const denied=await post('/__preview/chat',{Authorization:'Bearer fixture-id'});assert.equal(denied.status,403);assert.equal((await denied.json()).reason,undefined);assert.equal(calls,1);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('Gemini do site usa login, dados autorizados e nenhum canal de escrita',async()=>{
 let api,version='fixture-v1',calls=0,providerFailure=false;const dataCalls=[];
 const credentials={get:async()=>({apiKey:'synthetic-secret',model:'synthetic-model',version}),status:async()=>({configured:true}),configure:async()=>{version='changed';return {configured:true};}};
 const dataFetcher=async(url,init)=>{
  const u=String(url);dataCalls.push({u,...init});
  if(u.includes('identitytoolkit'))return Response.json({users:[{localId:'user-a'}]});
  if(u.includes('/mandatoGovernance/'))return new Response('',{status:404});
  if(u.includes('/users/'))return Response.json({fields:Object.fromEntries(Object.entries({active:true,role:'admin',tenantId:'tenant-a'}).map(([k,v])=>[k,field(v)]))});
  if(u.includes('/tenants/'))return Response.json({fields:{status:field('active'),systemMode:field('mandate'),name:field('Gabinete autorizado sintético')}});
  if(u.endsWith(':runQuery')){assert.match(init.body,/tenant-a/);return Response.json([{document:{name:'projects/campanha-ulissis-lima-hml/databases/(default)/documents/events/e1',fields:{tenantId:field('tenant-a'),title:field('Agenda autorizada sintética'),calendarType:field('ulissis')}}}]);}
  throw Error('Rota não prevista');
 };
 const geminiFetcher=async(url,init)=>{
  assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/interactions');assert.equal(init.headers['x-goog-api-key'],'synthetic-secret');assert.doesNotMatch(init.body,/synthetic-secret/);calls++;
  const b=JSON.parse(init.body);if(providerFailure)return Response.json({error:{code:'authentication',message:'synthetic-secret'}},{status:401});
  if(b.generation_config.tool_choice==='none'){assert.match(init.body,/Agenda autorizada sintética/);return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Resposta do transporte Gemini sintético'}]}]});}
  return Response.json({status:'requires_action',steps:[{type:'function_call',id:'a',name:'consult_records',arguments:{module:'agenda'}}]});
 };
 const server=createServer((req,res)=>api(req,res,()=>{res.statusCode=404;res.end();}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 api=createSiteChatApi(backend,{origin,mode:'gemini',projectId:'campanha-ulissis-lima-hml',apiKey:'synthetic-public-key',credentials,dataFetcher,geminiFetcher});
 const post=(path,body,extra={})=>localFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...extra},body:JSON.stringify(body)});
 try{
  const meta=await (await localFetch(origin+'/__preview/chat/status')).json();assert.equal(meta.mode,'gemini');assert.equal(meta.verified,false);
  const noLogin=await post('/__preview/chat',{message:'Agenda'});assert.equal(noLogin.status,401);
  const operator=await (await localFetch(origin+'/__preview/gemini/config')).json();assert.doesNotMatch(JSON.stringify(operator),/synthetic-secret/);
  assert.equal((await post('/__preview/gemini/test',{}, {'X-Mandato-Operator':'wrong'})).status,403);
  assert.equal((await post('/__preview/gemini/test',{}, {'X-Mandato-Operator':operator.csrf})).status,200);
  assert.equal((await post('/__preview/gemini/test',{}, {'X-Mandato-Operator':operator.csrf})).status,429);
  const response=await post('/__preview/chat',{message:'Minha agenda',tenantId:'tenant-a'},{Authorization:'Bearer synthetic-id-token'});const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));assert.equal(body.simulation,false);assert.equal(body.provider,'gemini');assert.equal(body.metrics.requests,2);assert.match(JSON.stringify(body),/Agenda autorizada sintética/);assert.doesNotMatch(JSON.stringify(body),/synthetic-secret/);
  const before=calls;assert.equal((await post('/__preview/chat',{message:'Agenda',tenantId:'other'},{Authorization:'Bearer synthetic-id-token'})).status,403);assert.equal(calls,before);
  assert.equal((await post('/__preview/chat',{message:'Agenda',channel:'whatsapp'},{Authorization:'Bearer synthetic-id-token'})).status,400);
  assert.ok(dataCalls.every(c=>c.u.includes('identitytoolkit')||c.method==='GET'||c.u.endsWith(':runQuery')));
  version='rotated';assert.equal((await (await localFetch(origin+'/__preview/chat/status')).json()).verified,false);
  await post('/__preview/gemini/config',{credentialType:'api-key',apiKey:'synthetic-secret',model:'synthetic-model'},{'X-Mandato-Operator':operator.csrf});providerFailure=true;
  const failed=await post('/__preview/gemini/test',{}, {'X-Mandato-Operator':operator.csrf});const error=await failed.json();assert.match(error.error,/Credencial Gemini/);assert.doesNotMatch(JSON.stringify(error),/synthetic-secret/);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('C02 mantém a autorização canônica em transação REST sem escrita',async()=>{
 let api,unavailable=false,modelCalls=0;const project='projects/campanha-ulissis-lima-hml/databases/(default)/documents/';
 const docs={'users/u':{active:true,role:'admin',tenantId:'a',governanceTenantId:'a',policyVersion:2,revision:1,profileIds:['custom-budget']},'tenants/a':{status:'active',systemMode:'mandate',name:'Fixture C02'},'mandatoGovernance/a':{policyVersion:2,catalogVersion:2,state:'ready',legacyConverged:true,revision:1,policyRevision:1,managerCount:1,profileCount:7,delegablePermissionIds:[]},'mandatoGovernance/a/profiles/custom-budget':{tenantId:'a',schemaVersion:2,revision:1,status:'active',kind:'custom',name:'Budget',nameKey:'budget',permissionIds:['orcamento.emendas.read']}};
 const value=v=>Array.isArray(v)?{arrayValue:{values:v.map(value)}}:typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v};
 const document=path=>({name:project+path,fields:Object.fromEntries(Object.entries(docs[path]).map(([k,v])=>[k,value(v)]))});
 const dataFetcher=async(url,init)=>{
  const u=String(url);if(u.includes('identitytoolkit'))return Response.json({users:[{localId:'u'}]});
  if(u.endsWith(':beginTransaction')){assert.deepEqual(JSON.parse(init.body),{options:{readOnly:{}}});return Response.json({transaction:'fixture-readonly'});}
  if(u.endsWith(':rollback'))return Response.json({});
  if(u.endsWith(':batchGet'))return Response.json(JSON.parse(init.body).documents.map(name=>({found:document(name.slice(project.length))})));
  const path=u.split('/documents/')[1];if(unavailable&&path==='mandatoGovernance/a')docs[path].state='migrating';return Response.json(document(path));
 };
 const credentials={get:async()=>({apiKey:'fixture-secret',model:'synthetic-model',version:'v'}),status:async()=>({configured:true})};
 const geminiFetcher=async(_url,init)=>{modelCalls++;const body=JSON.parse(init.body);return Response.json(body.generation_config.tool_choice==='none'?{status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Workspace C02 sintético'}]}]}:{status:'requires_action',steps:[{type:'function_call',id:'w',name:'get_my_workspace',arguments:{}}]});};
 const server=createServer((req,res)=>api(req,res,()=>res.end()));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;api=createSiteChatApi(backend,{origin,mode:'gemini',projectId:'campanha-ulissis-lima-hml',apiKey:'public-fixture',credentials,dataFetcher,geminiFetcher});
 const post=(path,extra={})=>localFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...extra},body:JSON.stringify(path==='/__preview/chat'?{message:'Meu gabinete'}:{})});
 try{const operator=await (await localFetch(origin+'/__preview/gemini/config')).json();await post('/__preview/gemini/test',{'X-Mandato-Operator':operator.csrf});const response=await post('/__preview/chat',{Authorization:'Bearer fixture-id'});const out=await response.json();assert.equal(response.status,200,JSON.stringify(out));assert.equal(out.result.data.name,'Fixture C02');
  const before=modelCalls;unavailable=true;const refused=await post('/__preview/chat',{Authorization:'Bearer fixture-id'});assert.equal(refused.status,409);assert.match((await refused.json()).error,/política/);assert.equal(modelCalls,before);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
