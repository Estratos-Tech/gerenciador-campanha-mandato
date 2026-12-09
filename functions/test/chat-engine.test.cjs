const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createReadChat}=require('../lib/chat-engine');
const actor={uid:'u',tenantId:'a',scope:'policy:1',modules:['agenda','emendas']};
const result={status:'ok',data:{records:[{title:'Reunião sintética'}]},asOf:'2026-12-09T12:00:00Z',evidence:[],warnings:[]};
function fixture(calls=[{id:'call1',name:'consult_records',arguments:{module:'agenda'}}]){
 let reads=0,auth=0,finish=0;
 const dependencies={authorize:async()=>{auth++;return actor},read:async()=>{reads++;return result},model:{plan:async()=>({calls,steps:[]}),answer:async()=>{finish++;return 'Resultado apoiado na leitura.'}}};
 return {dependencies,counts:()=>({reads,auth,finish})};
}
test('site e WhatsApp executam as mesmas leituras e conservam evidências',async()=>{
 for(const channel of ['site','whatsapp']){
  const f=fixture();const service=createReadChat(f.dependencies);
  const response=await service.ask({uid:'u',channel},{message:'Minha agenda'});
  assert.equal(response.version,1);assert.equal(response.tool,'consult_records');assert.deepEqual(response.result,result);
  assert.equal(response.toolResults.length,1);assert.equal(f.counts().reads,1);assert.equal(f.counts().auth,3);
 }
});
test('todas as chamadas são validadas antes de ler qualquer dado',async()=>{
 for(const calls of [
  [{id:'1',name:'consult_records',arguments:{module:'agenda'}},{id:'2',name:'agenda.create',arguments:{}}],
  [{id:'1',name:'get_my_workspace',arguments:{tenantId:'foreign'}}],
  [{id:'1',name:'consult_records',arguments:{module:'financeiro'}}],
  [{id:'1',name:'get_my_workspace',arguments:{}},{id:'1',name:'get_my_workspace',arguments:{}}],
  Array.from({length:4},(_,i)=>({id:String(i),name:'get_my_workspace',arguments:{}})),
 ]){
  const f=fixture(calls);await assert.rejects(createReadChat(f.dependencies).ask({uid:'u',channel:'site'},{message:'Consulta'}));
  assert.equal(f.counts().reads,0);assert.equal(f.counts().finish,0);
 }
});
test('troca de tenant ou revisão durante a leitura impede resposta e próxima leitura',async()=>{
 const f=fixture([{id:'1',name:'get_my_workspace',arguments:{}},{id:'2',name:'get_my_workspace',arguments:{}}]);let authorizations=0;
 f.dependencies.authorize=async()=>++authorizations>2?{...actor,scope:'changed'}:actor;
 await assert.rejects(createReadChat(f.dependencies).ask({uid:'u',channel:'whatsapp'},{message:'Dados'}),/acesso|autoriz/i);
 assert.equal(f.counts().reads,1);assert.equal(f.counts().finish,0);
});
test('falha de fonte não vira vazio e cancelamento não publica resposta tardia',async()=>{
 const f=fixture();f.dependencies.read=async()=>({...result,status:'unavailable',data:null,warnings:['Fonte indisponível']});
 const response=await createReadChat(f.dependencies).ask({uid:'u',channel:'site'},{message:'Minha agenda'});
 assert.equal(response.result.status,'unavailable');assert.deepEqual(response.result.warnings,['Fonte indisponível']);
 const controller=new AbortController();const g=fixture();g.dependencies.read=async()=>{controller.abort();return result};
 await assert.rejects(createReadChat(g.dependencies).ask({uid:'u',channel:'site'},{message:'Agenda'},controller.signal));
 assert.equal(g.counts().finish,0);
});
test('payload não escolhe identidade e mensagens vazias/grandes são recusadas',async()=>{
 for(const input of [{message:'Oi',tenantId:'foreign'},{message:' '},{message:'x'.repeat(2001)},{message:'Oi',role:'admin'}]){
  const f=fixture();await assert.rejects(createReadChat(f.dependencies).ask({uid:'u',channel:'site'},input));assert.equal(f.counts().reads,0);
 }
});
