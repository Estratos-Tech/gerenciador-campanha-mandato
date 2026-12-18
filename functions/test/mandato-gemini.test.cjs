const {test}=require('node:test');
const assert=require('node:assert/strict');
const {requestMandatoGemini,geminiAnswer}=require('../lib/mandato-gemini');
test('Gemini usa chave em header, não persiste e preserva todos os passos',async()=>{
  const original=global.fetch;
  const steps=[{type:'thought',signature:'preserve'},{type:'function_call',id:'c1',name:'get_my_workspace',arguments:{}}];
  global.fetch=async(url,options)=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(options.headers['x-goog-api-key'],'fixture-secret');
    const body=JSON.parse(options.body);
    assert.equal(body.store,false);assert.equal(body.generation_config.tool_choice,'any');
    assert.equal(body.system_instruction,'instructions');
    return new Response(JSON.stringify({status:'requires_action',steps}));
  };
  try{assert.deepEqual(await requestMandatoGemini('fixture-secret',[],'instructions',[],'any'),steps);}finally{global.fetch=original;}
});
test('Gemini diferencia cota e credencial e não revela erro bruto do provedor',async()=>{
  const original=global.fetch;
  try{for(const [http,code] of [[429,'resource-exhausted'],[403,'failed-precondition'],[404,'failed-precondition'],[500,'unavailable']]){
    global.fetch=async()=>new Response('private provider payload',{status:http});
    await assert.rejects(requestMandatoGemini('key',[],'',[],'none'),e=>e.code===code&&!e.message.includes('private'));
  }}finally{global.fetch=original;}
});
test('Gemini identifica chave inválida no corpo em formato de lista sem expor resposta bruta',async()=>{
  const original=global.fetch;
  global.fetch=async()=>new Response(JSON.stringify([{error:{message:'private provider payload',details:[{reason:'API_KEY_INVALID'}]}}]),{status:400});
  try{
    await assert.rejects(requestMandatoGemini('key',[],'',[],'none'),error=>
      error.code==='failed-precondition'&&error.message.includes('chave Gemini')&&!error.message.includes('private'));
  }finally{global.fetch=original;}
});
test('Gemini rejeita saída truncada e não exibe pensamentos nem executa segunda ferramenta',async()=>{
  assert.equal(geminiAnswer([{type:'thought',content:[{type:'text',text:'private'}]},{type:'model_output',content:[{type:'text',text:'Resposta'}]}]),'Resposta');
  assert.throws(()=>geminiAnswer([{type:'function_call',id:'extra'}]));
  const original=global.fetch;global.fetch=async()=>new Response(JSON.stringify({status:'incomplete',steps:[]}));
  try{await assert.rejects(requestMandatoGemini('key',[],'',[],'none'));}finally{global.fetch=original;}
});
test('Gemini exige o estado correspondente a cada turno',async()=>{
  const original=global.fetch;
  try{
    global.fetch=async()=>new Response(JSON.stringify({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'OK'}]}]}));
    await assert.rejects(requestMandatoGemini('key',[],'',[],'any'),error=>error.code==='unavailable');
    assert.equal((await requestMandatoGemini('key',[],'',[],'none'))[0].type,'model_output');
    global.fetch=async()=>new Response(JSON.stringify({status:'completed',steps:[{type:'function_call',id:'c1',name:'get_my_workspace',arguments:{}}]}));
    assert.equal((await requestMandatoGemini('key',[],'',[],'any'))[0].type,'function_call');
    global.fetch=async()=>new Response(JSON.stringify({status:'requires_action',steps:[{type:'function_call',id:'c1',name:'get_my_workspace',arguments:{}}]}));
    await assert.rejects(requestMandatoGemini('key',[],'',[],'none'),error=>error.code==='unavailable');
  }finally{global.fetch=original;}
});
