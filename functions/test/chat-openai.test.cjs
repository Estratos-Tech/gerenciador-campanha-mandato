const {test}=require('node:test');const assert=require('node:assert/strict');
const {createOpenAiChatModel}=require('../lib/chat-openai');const {createReadChat}=require('../lib/chat-engine');
const {chatToolDefinitions}=require('../lib/chat-gemini');
const actor={uid:'local-u',tenantId:'local-t',scope:'local',modules:['agenda'],recordModules:['agenda']};
const config=async()=>({apiKey:'synthetic-only',model:'gpt-5.4-mini'}),signal=()=>new AbortController().signal;
const read={status:'ok',data:{title:'REUNIÃO FICTÍCIA ALFA'},asOf:null,evidence:[],warnings:[]};
test('catálogo restringe visualização aos módulos autorizados e exclui votos e leis da agenda interna',()=>{
 assert.deepEqual(chatToolDefinitions(actor).find(t=>t.name==='consult_records').parameters.properties.view.enum,['records']);
 const mixed={...actor,modules:['agenda','pagamentos'],recordModules:['agenda','pagamentos']};assert.deepEqual(chatToolDefinitions(mixed).find(t=>t.name==='consult_records').parameters.properties.view.enum,['records','items']);
 assert.equal(chatToolDefinitions({...actor,modules:['financeiro'],recordModules:['financeiro']}).find(t=>t.name==='consult_records').parameters.properties.view,undefined);
});
test('OpenAI usa motor nativo, dois turnos sem histórico e somente ferramentas autorizadas',async()=>{
 const requests=[],usage=[],output=[{type:'function_call',id:'fc_1',call_id:'call_1',name:'consult_records',arguments:'{"module":"agenda"}',status:'completed'}];
 const model=createOpenAiChatModel({getConfig:config,onUsage:v=>usage.push(v),fetcher:async(url,init)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(init.headers.Authorization,'Bearer synthetic-only');assert.equal(init.redirect,'error');const body=JSON.parse(init.body);requests.push(body);
  return Response.json({status:'completed',output:requests.length===1?output:[{type:'message',content:[{type:'output_text',text:'REUNIÃO FICTÍCIA ALFA'}]}],usage:{input_tokens:12,output_tokens:3,total_tokens:15}});
 }});
 const engine=createReadChat({model,authorize:async()=>actor,read:async(a,call)=>{assert.equal(a.tenantId,'local-t');assert.equal(call.name,'consult_records');return read;}});
 const response=await engine.ask({uid:actor.uid,channel:'site'},{message:'Leia minha agenda'},signal());assert.equal(response.answer,'REUNIÃO FICTÍCIA ALFA');assert.equal(requests.length,2);
 for(const body of requests){assert.equal(body.store,false);assert.equal(body.previous_response_id,undefined);assert.equal(body.max_output_tokens,2048);assert.equal(body.parallel_tool_calls,true);assert.ok(body.tools.every(t=>t.type==='function'&&t.strict===true));assert.ok(!JSON.stringify(body.tools).includes('get_budget_summary'));}
 assert.equal(requests[0].tool_choice,'auto');assert.equal(requests[1].tool_choice,'none');assert.deepEqual(requests[1].input.slice(1,2),output);assert.equal(requests[1].input[2].type,'function_call_output');assert.equal(requests[1].input[2].call_id,'call_1');assert.deepEqual(JSON.parse(requests[1].input[2].output),read);assert.equal(usage.length,2);assert.equal(usage[0].totalTokens,15);
});
test('OpenAI rejeita argumento malformado, resposta incompleta e nova ferramenta no resumo',async()=>{
 for(const response of [{status:'incomplete',output:[]},{status:'completed',output:[{type:'function_call',name:'consult_records',call_id:'c',arguments:'oops'}]},{status:'completed',output:[{type:'function_call',name:'consult_records',call_id:'c',arguments:'[]'}]}]){
  const model=createOpenAiChatModel({getConfig:config,fetcher:async()=>Response.json(response)});await assert.rejects(model.plan('Agenda',actor,signal()));
 }
 let n=0;const model=createOpenAiChatModel({getConfig:config,fetcher:async()=>Response.json({status:'completed',output:[{type:'function_call',name:'consult_records',call_id:'c',arguments:'{"module":"agenda"}'}],n:++n})});
 const plan=await model.plan('Agenda',actor,signal());await assert.rejects(model.answer('Agenda',plan,[{tool:'consult_records',result:read}],signal()));await assert.rejects(model.answer('Agenda',plan,[{tool:'consult_records',result:read}],signal()));assert.equal(n,2);
});
test('OpenAI distingue cota, chave, modelo, configuração e serviço sem revelar corpo ou segredo',async()=>{
 for(const [status,code,word] of [[401,'invalid_api_key','Credencial'],[403,'permission_denied','Credencial'],[429,'insufficient_quota','Saldo'],[429,'rate_limit_exceeded','Limite'],[404,'model_not_found','Modelo'],[400,'invalid_request_error','configuração'],[503,'server_error','indisponível']]){
  const model=createOpenAiChatModel({getConfig:config,fetcher:async()=>Response.json({error:{code,message:'PRIVATE'}},{status})});await assert.rejects(model.plan('Agenda',actor,signal()),e=>e.message.includes(word)&&!e.message.includes('PRIVATE')&&!e.message.includes('synthetic-only'));
 }
});
test('OpenAI limita corpo, prazo e cancelamento sem retentativas',async()=>{
 let cancelled=false;const model=createOpenAiChatModel({getConfig:config,fetcher:async()=>new Response(new ReadableStream({pull(c){c.enqueue(new Uint8Array(1000001));},cancel(){cancelled=true;}}))});await assert.rejects(model.plan('Agenda',actor,signal()));assert.equal(cancelled,true);
 const waiting=createOpenAiChatModel({getConfig:config,timeoutMs:5,fetcher:async(_u,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))});
 const hold=setTimeout(()=>{},300);try{await assert.rejects(waiting.plan('Agenda',actor,signal()),e=>e.code==='unavailable'&&e.message.includes('prazo'));}finally{clearTimeout(hold);}
 const controller=new AbortController();controller.abort();await assert.rejects(waiting.plan('Agenda',actor,controller.signal),{code:'cancelled'});assert.throws(()=>createOpenAiChatModel({getConfig:config,timeoutMs:60000}));
});
test('OpenAI permite planejar até três leituras e preserva todos os resultados no resumo',async()=>{
 const calls=['one','two','three'].map(id=>({type:'function_call',call_id:id,name:'get_my_workspace',arguments:'{}'}));const bodies=[];
 const model=createOpenAiChatModel({getConfig:config,fetcher:async(_url,init)=>{const body=JSON.parse(init.body);bodies.push(body);return Response.json({status:'completed',output:bodies.length===1?calls:[{type:'message',content:[{type:'output_text',text:'Resumo fictício'}]}]});}});
 const plan=await model.plan('Consultar',actor,signal());await model.answer('Consultar',plan,calls.map(()=>({tool:'get_my_workspace',result:read})),signal());
 assert.equal(bodies[0].parallel_tool_calls,true);assert.deepEqual(bodies[1].input.filter(s=>s.type==='function_call_output').map(s=>s.call_id),['one','two','three']);assert.equal(bodies[1].tool_choice,'none');
});
test('planejamento seleciona a fonte pedida diretamente e resumo recebe instruções próprias',async()=>{
 const bodies=[];const model=createOpenAiChatModel({getConfig:config,fetcher:async(_url,init)=>{bodies.push(JSON.parse(init.body));return Response.json({status:'completed',output:bodies.length===1?[{type:'function_call',call_id:'call_agenda',name:'consult_records',arguments:'{"module":"agenda"}'}]:[{type:'message',content:[{type:'output_text',text:'Registro fictício'}]}]});}});
 const plan=await model.plan('Consulte minha agenda interna sem filtros e descreva cada registro.',actor,signal());await model.answer('Consulte minha agenda interna sem filtros e descreva cada registro.',plan,[{tool:'consult_records',result:read}],signal());
 assert.notEqual(bodies[0].instructions,bodies[1].instructions);assert.match(bodies[0].instructions,/consult_records/);assert.match(bodies[0].instructions,/pré-requisito/);assert.match(bodies[1].instructions,/texto simples/);
});
test('campos opcionais nulos do esquema estrito são omitidos sem remover argumentos desconhecidos',async()=>{
 const bodies=[];const model=createOpenAiChatModel({getConfig:config,fetcher:async(_url,init)=>{const body=JSON.parse(init.body);bodies.push(body);return Response.json({status:'completed',output:bodies.length===1?[{type:'function_call',call_id:'strict_call',name:'consult_records',arguments:JSON.stringify({module:'agenda',view:null,search:null,offset:null,source:null})}]:[{type:'message',content:[{type:'output_text',text:'Agenda fictícia'}]}]});}});
 const engine=createReadChat({authorize:async()=>actor,model,read:async(_actor,call)=>{assert.deepEqual(call.arguments,{module:'agenda'});return read;}});
 const result=await engine.ask({uid:actor.uid,channel:'site'},{message:'Minha agenda'},signal());assert.equal(result.answer,'Agenda fictícia');
 const tool=bodies[0].tools.find(t=>t.name==='consult_records');assert.equal(tool.strict,true);assert.deepEqual(tool.parameters.required.sort(),Object.keys(tool.parameters.properties).sort());assert.deepEqual(tool.parameters.properties.view.enum,['records',null]);assert.deepEqual(tool.parameters.properties.view.type,['string','null']);
 const bad=createOpenAiChatModel({getConfig:config,fetcher:async()=>Response.json({status:'completed',output:[{type:'function_call',call_id:'bad_call',name:'consult_records',arguments:'{"module":"agenda","tenantId":null}'}]})});
 const badEngine=createReadChat({authorize:async()=>actor,model:bad,read:async()=>{throw Error('MUST NOT READ');}});await assert.rejects(badEngine.ask({uid:actor.uid,channel:'site'},{message:'Agenda'},signal()),{code:'permission-denied'});
});
