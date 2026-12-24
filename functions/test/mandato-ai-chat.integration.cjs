const {test,after}=require('node:test');
const assert=require('node:assert/strict');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
require('firebase-admin/app').initializeApp({projectId:process.env.GCLOUD_PROJECT});
const db=require('firebase-admin/firestore').getFirestore();
const {setupV2}=require('./helpers/mandato-v2-fixture.cjs');
const {handleMandatoAiChat}=require('../lib/mandato-ai-chat');
after(()=>db.terminate());

test('C11 usa a identidade do gabinete e fecha acesso sem a permissão de Emendas',async()=>{
  const fixture=await setupV2(db);
  await db.doc(`tenants/${fixture.tenant}`).update({clientName:'Gabinete de teste',parliamentarian:{name:'Parlamentar de teste',source:'camara',id:'123',budgetAuthorCode:'9999'}});
  const reader=await fixture.user(['assessor_orcamento']);
  const denied=await fixture.user([]);
  const original=global.fetch;
  let requests=0;
  global.fetch=async()=>{
    requests++;
    return new Response(JSON.stringify({status:requests===1?'requires_action':'completed',steps:requests===1?
      [{type:'function_call',id:'call_1',name:'get_my_workspace',arguments:{}}]:
      [{type:'model_output',content:[{type:'text',text:'O gabinete é Gabinete de teste.'}]}]}),
      {status:200,headers:{'content-type':'application/json'}});
  };
  try{
    await assert.rejects(handleMandatoAiChat(db,denied,{message:'Qual é meu gabinete?'},'test-key'),
      error=>error.code==='permission-denied');
    assert.equal(requests,0);
    await assert.rejects(handleMandatoAiChat(db,reader,{message:'Qual é meu gabinete?',tenantId:'outro'},'test-key'),
      error=>error.code==='invalid-argument');
    assert.equal(requests,0);
    const reply=await handleMandatoAiChat(db,reader,{message:'Qual é meu gabinete?'},'test-key');
    assert.equal(reply.tool,'get_my_workspace');
    assert.equal(reply.result.data.name,'Gabinete de teste');
    assert.equal(reply.result.data.parliamentarian.name,'Parlamentar de teste');
    assert.equal(requests,2);
    global.fetch=async(_url,options)=>{
      requests++;
      const body=JSON.parse(options.body);
      if(requests===3)return new Response(JSON.stringify({status:'requires_action',steps:[
        {type:'function_call',id:'call_2',name:'get_my_workspace',arguments:{}},
        {type:'function_call',id:'call_3',name:'get_budget_summary',arguments:{year:2026}},
      ]}),{status:200});
      assert.equal(body.input.filter(step=>step.type==='function_result').length,2);
      return new Response(JSON.stringify({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Gabinete de teste.'}]}]}),{status:200});
    };
    const multiple=await handleMandatoAiChat(db,reader,{message:'Qual é meu gabinete?'},'test-key');
    assert.equal(multiple.toolResults.length,2);
    assert.equal(multiple.tool,'get_budget_summary');
    assert.equal(multiple.toolResults[0].result.data.name,'Gabinete de teste');
    assert.equal(requests,4);
    await db.doc(`tenants/${fixture.tenant}`).update({status:'paused'});
    await assert.rejects(handleMandatoAiChat(db,reader,{message:'Qual é meu gabinete?'},'test-key'));
    assert.equal(requests,4);
    await db.doc(`tenants/${fixture.tenant}`).update({status:'active'});
    global.fetch=async()=>{
      requests++;
      await db.doc(`tenants/${fixture.tenant}`).update({'parliamentarian.id':'456'});
      return new Response(JSON.stringify({status:'requires_action',steps:[
        {type:'function_call',id:'call_2',name:'get_my_workspace',arguments:{}},
      ]}),{status:200,headers:{'content-type':'application/json'}});
    };
    await assert.rejects(handleMandatoAiChat(db,reader,{message:'Qual é meu gabinete?'},'test-key'),
      error=>error.code==='aborted');
    assert.equal(requests,5);
  }finally{global.fetch=original;}
});
