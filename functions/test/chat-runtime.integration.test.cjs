const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador local.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {handleReadChat}=require('../lib/chat-runtime');
const {getFirestore}=require('firebase-admin/firestore');const {getAuth}=require('firebase-admin/auth');
const db=getFirestore(),p='chat-'+Date.now(),uid=p+'-u',a=p+'-a',b=p+'-b';
const original=getAuth().getUser;getAuth().getUser=async()=>({disabled:false});
const fixtureModel={plan:async()=>({calls:[{id:'1',name:'consult_records',arguments:{module:'agenda'}}],steps:[]}),answer:async()=> 'Consulte os registros e fontes abaixo.'};
before(async()=>{for(const tenant of [a,b])await db.doc('tenants/'+tenant).set({status:'active',systemMode:'mandate'});await db.doc('users/'+uid).set({active:true,role:'admin',tenantId:a});await db.doc('events/'+p+'-own').set({tenantId:a,title:'OWN synthetic',calendarType:'ulissis'});await db.doc('events/'+p+'-other').set({tenantId:b,title:'FOREIGN synthetic',calendarType:'ulissis'});});
after(async()=>{getAuth().getUser=original;await db.terminate();});
test('Callable local reusa a leitura do WhatsApp e não devolve dados de outro tenant',async()=>{
 const out=await handleReadChat({auth:{uid},data:{message:'Minha agenda'}},fixtureModel);
 assert.equal(out.result.data.records.length,1);assert.equal(out.result.data.records[0].title,'OWN synthetic');assert.doesNotMatch(JSON.stringify(out),/FOREIGN/);
 await assert.rejects(handleReadChat({auth:{uid},data:{message:'Agenda',tenantId:b}},fixtureModel));
});

test('site usa o backend existente com adaptador Gemini e chave sintética',async()=>{
 const before={enabled:process.env.MANDATO_AI_CHAT_ENABLED,whatsapp:process.env.WHATSAPP_READ_CHAT_ENABLED,key:process.env.GEMINI_API_KEY,model:process.env.MANDATO_AI_CHAT_MODEL},fetchBefore=global.fetch;let calls=0;
 process.env.MANDATO_AI_CHAT_ENABLED='true';process.env.GEMINI_API_KEY='synthetic-site-key';process.env.MANDATO_AI_CHAT_MODEL='synthetic-model';
 global.fetch=async(url,init)=>{
  assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/interactions');assert.equal(init.headers['x-goog-api-key'],'synthetic-site-key');const body=JSON.parse(init.body);calls++;
  assert.equal(body.store,false);assert.doesNotMatch(init.body,/synthetic-site-key|FOREIGN/);
  if(body.generation_config.tool_choice==='none'){
   const reads=body.input.filter(s=>s.type==='function_result');assert.equal(reads.length,1);assert.match(reads[0].result[0].text,/OWN synthetic/);
   return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Leitura sintética do site'}]}]});
  }
  return Response.json({status:'requires_action',steps:[{type:'function_call',id:'site-read',name:'consult_records',arguments:{module:'agenda'}}]});
 };
 try{const result=await handleReadChat({auth:{uid},data:{message:'Minha agenda'}});assert.equal(result.answer,'Leitura sintética do site');assert.equal(calls,2);assert.doesNotMatch(JSON.stringify(result),/synthetic-site-key|FOREIGN/);
  process.env.MANDATO_AI_CHAT_ENABLED='false';process.env.WHATSAPP_READ_CHAT_ENABLED='true';
  await assert.rejects(handleReadChat({auth:{uid},data:{message:'Minha agenda'}}),e=>e.code==='failed-precondition'&&e.message.includes('desativado'));assert.equal(calls,2);
 }
 finally{global.fetch=fetchBefore;for(const [name,value] of [['MANDATO_AI_CHAT_ENABLED',before.enabled],['WHATSAPP_READ_CHAT_ENABLED',before.whatsapp],['GEMINI_API_KEY',before.key],['MANDATO_AI_CHAT_MODEL',before.model]]){if(value===undefined)delete process.env[name];else process.env[name]=value;}}
});
test('adaptador OpenAI lê Firestore emulado pelo mesmo handler e exclui outro gabinete',async()=>{
 const {createOpenAiChatModel}=require('../lib/chat-openai');let requests=0;
 const model=createOpenAiChatModel({getConfig:async()=>({apiKey:'synthetic-openai',model:'gpt-5.4-mini'}),fetcher:async(url,init)=>{
  requests++;assert.equal(url,'https://api.openai.com/v1/responses');const body=JSON.parse(init.body);assert.equal(body.store,false);assert.doesNotMatch(init.body,/synthetic-openai|FOREIGN/);
  if(body.tool_choice==='none'){const results=body.input.filter(s=>s.type==='function_call_output');assert.equal(results.length,1);assert.match(results[0].output,/OWN synthetic/);return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Leitura OpenAI fictícia'}]}]});}
  return Response.json({status:'completed',output:[{type:'function_call',call_id:'call_local',name:'consult_records',arguments:'{"module":"agenda"}'}]});
 }});
 const out=await handleReadChat({auth:{uid},data:{message:'Minha agenda'}},model);assert.equal(out.answer,'Leitura OpenAI fictícia');assert.equal(requests,2);assert.doesNotMatch(JSON.stringify(out),/FOREIGN|synthetic-openai/);
 await assert.rejects(handleReadChat({auth:{uid},data:{message:'Agenda',tenantId:b}},model));assert.equal(requests,2);
});

test('Callable seleciona OpenAI por configuração, mantém isolamento e não recorre ao Gemini',async()=>{
 const names=['MANDATO_AI_CHAT_ENABLED','MANDATO_AI_CHAT_PROVIDER','MANDATO_OPENAI_CHAT_MODEL','OPENAI_API_KEY','GEMINI_API_KEY','WHATSAPP_READ_CHAT_ENABLED'];const saved=Object.fromEntries(names.map(n=>[n,process.env[n]])),fetchBefore=global.fetch;let calls=0;
 Object.assign(process.env,{MANDATO_AI_CHAT_ENABLED:'true',MANDATO_AI_CHAT_PROVIDER:'openai',MANDATO_OPENAI_CHAT_MODEL:'gpt-5.4-mini',OPENAI_API_KEY:'synthetic-openai-site',GEMINI_API_KEY:'synthetic-wrong-provider'});
 global.fetch=async(url,init)=>{calls++;assert.equal(String(url),'https://api.openai.com/v1/responses');assert.equal(init.headers.Authorization,'Bearer synthetic-openai-site');const body=JSON.parse(init.body);assert.equal(body.store,false);assert.doesNotMatch(init.body,/synthetic-openai-site|FOREIGN/);
  if(body.tool_choice==='none'){assert.match(body.input.filter(s=>s.type==='function_call_output')[0].output,/OWN synthetic/);return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'OpenAI pelo backend do site'}]}]});}
  return Response.json({status:'completed',output:[{type:'function_call',call_id:'openai_site',name:'consult_records',arguments:'{"module":"agenda","view":null}'}]});
 };
 try{const callable=require('../lib/index').createPerson;const secrets=callable.__endpoint.secretEnvironmentVariables.map(s=>s.key);assert.equal(secrets.filter(name=>name==='OPENAI_API_KEY').length,1);assert.ok(!secrets.includes('GEMINI_API_KEY'));
  const out=await callable.run({auth:{uid},data:{action:'readChat',message:'Minha agenda'}});assert.equal(out.answer,'OpenAI pelo backend do site');assert.equal(calls,2);assert.doesNotMatch(JSON.stringify(out),/FOREIGN|synthetic-openai-site/);
  process.env.WHATSAPP_READ_CHAT_ENABLED='false';await assert.rejects(require('../lib/chat-runtime').askWorkspaceChat({uid,channel:'whatsapp',contactId:'synthetic-contact'},{message:'Agenda'}),{code:'failed-precondition'});assert.equal(calls,2);
  await assert.rejects(callable.run({auth:{uid},data:{action:'readChat',message:'Agenda',tenantId:b}}));assert.equal(calls,2);
  delete process.env.OPENAI_API_KEY;await assert.rejects(handleReadChat({auth:{uid},data:{message:'Agenda'}}),{code:'failed-precondition'});assert.equal(calls,2);
  process.env.MANDATO_AI_CHAT_ENABLED='false';process.env.WHATSAPP_READ_CHAT_ENABLED='true';await assert.rejects(handleReadChat({auth:{uid},data:{message:'Agenda'}}),{code:'failed-precondition'});assert.equal(calls,2);
 }finally{global.fetch=fetchBefore;for(const name of names){if(saved[name]===undefined)delete process.env[name];else process.env[name]=saved[name];}}
});

test('revogação durante a leitura ou ausência de login não devolve resposta',async()=>{
 await assert.rejects(handleReadChat({data:{message:'Agenda'}},fixtureModel),{code:'unauthenticated'});
 const revoked={...fixtureModel,answer:async()=>{await db.doc('users/'+uid).update({active:false});return 'Não deve aparecer';}};
 await assert.rejects(handleReadChat({auth:{uid},data:{message:'Minha agenda'}},revoked));
 await db.doc('users/'+uid).update({active:true});
});
test('chat bloqueia leitores legados de arquivo/cache antes de tocar fontes externas',async()=>{
 for(const args of [{module:'propostas',view:'document',id:'123'},{module:'comunicacao'},{module:'mapa'},{module:'emendas',year:2026},{module:'agenda',source:'camara'}]){
  const model={...fixtureModel,plan:async()=>({calls:[{id:'blocked',name:'consult_records',arguments:args}],steps:[]})};
  await assert.rejects(handleReadChat({auth:{uid},data:{message:'Consulta sintética'}},model),{code:'permission-denied'});
 }
});
test('orçamento C02 v2 usa somente retrato do autor e nega grant revogado',async()=>{
 const {Timestamp}=require('firebase-admin/firestore'),{amendmentScopeHash}=require('../lib/amendment-cache');
 const tenantId=p+'-v2',userId=p+'-v2user',profileId='custom-budget';
 await db.doc('tenants/'+tenantId).set({status:'active',systemMode:'mandate',parliamentarian:{source:'camara',id:'123',budgetAuthorCode:'1234'}});
 await db.doc('users/'+userId).set({active:true,role:'admin',tenantId,governanceTenantId:tenantId,policyVersion:2,revision:1,profileIds:[profileId]});
 await db.doc('mandatoGovernance/'+tenantId).set({policyVersion:2,catalogVersion:2,state:'ready',legacyConverged:true,revision:1,policyRevision:1,managerCount:1,profileCount:7,delegablePermissionIds:[]});
 const profile=db.doc('mandatoGovernance/'+tenantId+'/profiles/'+profileId);
 await profile.set({tenantId,schemaVersion:2,revision:1,status:'active',kind:'custom',name:'Budget',nameKey:'budget',permissionIds:['orcamento.emendas.read']});
 const scope=db.doc('amendmentMonitors/'+tenantId+'/scopes/'+amendmentScopeHash(2026,'1234'));
 await scope.set({year:2026,authorCode:'1234',schemaVersion:1,generatedAt:Timestamp.now(),sourceStatuses:{siop:'ok',transferegov:'ok',transparencia:'ok'}});
 await scope.collection('amendments').doc('202612340001').set({amendment:'202612340001',active:true,paid:12});
 await scope.collection('amendments').doc('202699990001').set({amendment:'202699990001',active:true,paid:999999});
 const model={...fixtureModel,plan:async()=>({calls:[{id:'1',name:'search_amendments',arguments:{year:2026,page:1}}],steps:[]})};
 const out=await handleReadChat({auth:{uid:userId},data:{message:'Emendas de 2026'}},model);
 assert.equal(out.result.data.total,1);assert.equal(out.result.data.records.length,1);assert.doesNotMatch(JSON.stringify(out),/202699990001|999999/);
 await profile.update({permissionIds:[],revision:2});
 await assert.rejects(handleReadChat({auth:{uid:userId},data:{message:'Emendas de 2026'}},model));
});
