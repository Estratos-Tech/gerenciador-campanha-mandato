const {test}=require('node:test');const assert=require('node:assert/strict');
const {createGeminiChatModel}=require('../lib/chat-gemini');
const actor={uid:'u',tenantId:'a',scope:'1',modules:['agenda']};
test('prazo configurável do Gemini distingue timeout do provedor de cancelamento do usuário',async()=>{
 const fetcher=async(_u,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 const model=createGeminiChatModel({timeoutMs:15,getConfig:async()=>({apiKey:'synthetic',model:'synthetic-model'}),fetcher});
 const parent=new AbortController(),timer=setTimeout(()=>parent.abort(),150);
 try{await assert.rejects(model.plan('Agenda',actor,parent.signal),e=>e.code==='unavailable'&&e.message.includes('prazo'));}finally{clearTimeout(timer);}
 const cancel=new AbortController();const pending=model.plan('Agenda',actor,cancel.signal);setTimeout(()=>cancel.abort(),5);await assert.rejects(pending,{code:'cancelled'});
 assert.throws(()=>createGeminiChatModel({timeoutMs:60000,getConfig:async()=>({apiKey:'synthetic',model:'m'})}));
});
test('Gemini usa dois turnos sem armazenamento e preserva passos e todas as chamadas',async()=>{
 const bodies=[];const steps=[{type:'thought',signature:'synthetic-signature'},{type:'function_call',id:'1',name:'consult_records',arguments:{module:'agenda'}}];
 const model=createGeminiChatModel({getConfig:async()=>({apiKey:'synthetic',model:'synthetic-model'}),fetcher:async(url,init)=>{assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/interactions');assert.equal(init.headers['x-goog-api-key'],'synthetic');const b=JSON.parse(init.body);bodies.push(b);return Response.json(bodies.length===1?{status:'requires_action',steps}:{status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Resposta sintética'}]}]});}});
 const plan=await model.plan('Agenda',actor,new AbortController().signal);
 const answer=await model.answer('Agenda',plan,[{tool:'consult_records',result:{status:'empty',data:[],asOf:null,evidence:[],warnings:[]}}],new AbortController().signal);
 assert.equal(answer,'Resposta sintética');assert.equal(bodies.length,2);
 for(const b of bodies){assert.equal(b.store,false);assert.equal(b.previous_interaction_id,undefined);assert.equal(JSON.stringify(b).includes('synthetic-signature'),b===bodies[1]);}
 assert.deepEqual(bodies[1].input.slice(1,3),steps);assert.equal(bodies[1].input[3].type,'function_result');assert.equal(bodies[1].input[3].call_id,'1');
});
test('cota, credencial e resposta com ferramenta adicional são falhas sanitizadas',async()=>{
 for(const status of [401,403,429,503]){
  const model=createGeminiChatModel({getConfig:async()=>({apiKey:'PRIVATEVALUE',model:'m'}),fetcher:async()=>new Response('PRIVATEVALUE',{status})});
  await assert.rejects(model.plan('Agenda',actor,new AbortController().signal),e=>!e.message.includes('PRIVATEVALUE')&&typeof e.code==='string');
 }
 const model=createGeminiChatModel({getConfig:async()=>({apiKey:'x',model:'m'}),fetcher:async()=>Response.json({status:'completed',steps:[{type:'function_call',id:'2',name:'evil',arguments:{}}]})});
 await assert.rejects(model.answer('Agenda',{calls:[],steps:[]},[],new AbortController().signal));
});

test('erros Gemini de chave, saldo e modelo são distintos sem revelar o corpo',async()=>{
 for(const [status,code,expected,word] of [[400,'authentication','failed-precondition','Credencial'],[400,'failed_precondition','failed-precondition','configuração'],[402,'payment_required','resource-exhausted','Saldo'],[404,'model_not_found','failed-precondition','Modelo'],[429,'quota_exceeded','resource-exhausted','Cota'],[503,'service_unavailable','unavailable','indisponível']]){
  const model=createGeminiChatModel({getConfig:async()=>({apiKey:'PRIVATEVALUE',model:'synthetic-model'}),fetcher:async()=>Response.json({error:{code,message:'PRIVATEVALUE'}},{status})});
  await assert.rejects(model.plan('Agenda',actor,new AbortController().signal),error=>error.code===expected&&error.message.includes(word)&&!error.message.includes('PRIVATEVALUE'));
 }
});

test('três resultados e assinaturas chegam juntos ao segundo turno sem novas ferramentas',async()=>{
 const calls=Array.from({length:3},(_,i)=>({type:'function_call',id:String(i),name:i?'search_amendments':'get_my_workspace',arguments:i?{year:2026,page:i}:{}})),steps=[{type:'thought',signature:'synthetic-thought-signature'},...calls];let n=0,second;
 const model=createGeminiChatModel({getConfig:async()=>({apiKey:'synthetic',model:'synthetic-model'}),fetcher:async(_url,init)=>{n++;if(n===2){second=JSON.parse(init.body);return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Síntese sintética'}]}]});}return Response.json({status:'requires_action',steps});}});
 const plan=await model.plan('Emendas', {...actor,modules:['emendas']},new AbortController().signal);
 await model.answer('Emendas',plan,calls.map((call,i)=>({tool:call.name,result:{status:'partial',data:{page:i},asOf:null,evidence:[],warnings:['Fixture '+i]}})),new AbortController().signal);
 assert.equal(second.generation_config.tool_choice,'none');assert.equal(second.store,false);assert.deepEqual(second.input.slice(1,5),steps);assert.deepEqual(second.input.filter(s=>s.type==='function_result').map(s=>s.call_id),['0','1','2']);assert.equal(n,2);
});

test('corpo de erro excessivo é cancelado e continua sanitizado',async()=>{
 let cancelled=false;const response=new Response(new ReadableStream({pull(controller){controller.enqueue(new TextEncoder().encode('PRIVATEVALUE'.repeat(2000)));},cancel(){cancelled=true;}}),{status:401});
 const model=createGeminiChatModel({getConfig:async()=>({apiKey:'synthetic',model:'synthetic-model'}),fetcher:async()=>response});
 await assert.rejects(model.plan('Agenda',actor,new AbortController().signal),e=>e.code==='failed-precondition'&&!e.message.includes('PRIVATEVALUE'));assert.equal(cancelled,true);
});
test('limite de saída e métricas retornam somente contagens técnicas',async()=>{
 let request,usage;const model=createGeminiChatModel({getConfig:async()=>({apiKey:'synthetic',model:'synthetic-model'}),onUsage:v=>usage=v,fetcher:async(_u,init)=>{request=JSON.parse(init.body);return Response.json({status:'completed',steps:[],usage:{total_input_tokens:7,total_output_tokens:3,total_tokens:10,private:'PRIVATE'}});}});
 await model.plan('Teste',actor,new AbortController().signal);assert.equal(request.generation_config.max_output_tokens,2048);assert.equal(usage.totalTokens,10);assert.doesNotMatch(JSON.stringify(usage),/PRIVATE|Teste|synthetic/);
});
