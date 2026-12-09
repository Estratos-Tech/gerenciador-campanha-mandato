const {test}=require('node:test');const assert=require('node:assert/strict');
const {createGeminiChatModel}=require('../lib/chat-gemini');
const actor={uid:'u',tenantId:'a',scope:'1',modules:['agenda']};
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
