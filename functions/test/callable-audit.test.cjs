const {test}=require('node:test');
const assert=require('node:assert/strict');
const {HttpsError}=require('firebase-functions/v2/https');
const {auditCallable,callableAuditStage,callableAuditScope,callableAuditId}=require('../lib/callable-audit');
const id='df1bccf4-965d-423d-aedc-578013a88504';
function capture(){const events=[];return {events,dependencies:{info:(event,fields)=>events.push({event,fields}),error:(event,fields)=>events.push({event,fields}),id:()=>id,now:()=>100}};}

test('auditoria cobre falha no perfil e transforma negação do backend em diagnóstico explícito',async()=>{
  for(const code of [7,16,'7','16']){
    const {events,dependencies}=capture();
    const call=auditCallable('createPerson',async()=>{callableAuditStage('profile');throw Object.assign(new Error('message includes Bearer SECRET user@example.invalid'),{code});},dependencies);
    await assert.rejects(()=>call({auth:{uid:'private-uid'},data:{action:'amendments',amendmentsAction:'state',password:'never-log'}}),error=>error.code==='failed-precondition'&&error.details.operationId===id&&error.details.stage==='profile');
    assert.equal(events[0].event,'callable.started');assert.equal(events[1].fields.errorCode,'backend-access-denied');assert.equal(events[1].fields.stage,'profile');
    assert.doesNotMatch(JSON.stringify(events),/SECRET|private-uid|user@example|never-log|password|Bearer/);
  }
});

test('negação de autorização da aplicação permanece negada e não é confundida com IAM',async()=>{
  const {events,dependencies}=capture(),denied=new HttpsError('permission-denied','Acesso não autorizado.');
  await assert.rejects(()=>auditCallable('createPerson',async()=>{throw denied;},dependencies)({data:{action:'amendments'}}),error=>error===denied);
  assert.equal(events[1].fields.errorCode,'permission-denied');
});

test('sucesso preserva retorno e correlação sem registrar argumentos, resultado ou identificadores privados',async()=>{
  const {events,dependencies}=capture(),result={private:'result-secret'};
  const actual=await auditCallable('createPerson',async()=>{callableAuditStage('dispatch');callableAuditScope('tenant-private');assert.equal(callableAuditId(),id);return result;},dependencies)({auth:{uid:'actor-private',token:{email:'private@example.invalid'}},data:{action:'amendments',amendmentsAction:'unifiedDetails',clientRequestId:id,beneficiary:'12345678000190'}});
  assert.equal(actual,result);assert.equal(events[1].fields.status,'succeeded');assert.equal(events[1].fields.clientRequestId,id);assert.match(events[1].fields.tenantHash,/^[a-f0-9]{20}$/);
  assert.doesNotMatch(JSON.stringify(events),/tenant-private|actor-private|private@example|result-secret|12345678000190/);
  assert.equal(callableAuditId(),undefined);
});

test('entrada livre e erro desconhecido não entram nos logs nem na resposta',async()=>{
  const {events,dependencies}=capture();
  await assert.rejects(()=>auditCallable('createPerson',async()=>{throw Object.assign(new Error('secret=PRIVATE'),{code:'private@example.invalid'});},dependencies)({data:{action:'Bearer SECRET',clientRequestId:'private@example.invalid'}}),error=>error.code==='internal'&&!error.message.includes('PRIVATE'));
  assert.equal(events[0].fields.action,'other');assert.equal(events[0].fields.clientRequestId,undefined);assert.doesNotMatch(JSON.stringify(events),/SECRET|PRIVATE|private@example/);
});

test('falha do logger não interrompe a operação',async()=>{
  const dependencies={info:()=>{throw Error('logger');},error:()=>{throw Error('logger');},now:()=>0,id:()=>id};
  assert.equal(await auditCallable('createPerson',async()=>42,dependencies)({data:{}}),42);
  const denied=new HttpsError('permission-denied','Acesso negado.');
  await assert.rejects(()=>auditCallable('createPerson',async()=>{throw denied;},dependencies)({data:{}}),error=>error===denied);
});

test('chamadas concorrentes conservam etapa e correlação independentes',async()=>{
  const {events,dependencies}=capture();let unblock;
  const waiting=new Promise(resolve=>{unblock=resolve;});
  const first=auditCallable('createPerson',async()=>{callableAuditStage('profile');await waiting;throw Object.assign(Error(),{code:7});},dependencies);
  const second=auditCallable('createPerson',async()=>{callableAuditStage('dispatch');return 'ok';},{...dependencies,id:()=>id.replace(/^d/,'e')});
  const pending=assert.rejects(()=>first({data:{}}),error=>error.details.stage==='profile');
  assert.equal(await second({data:{}}),'ok');unblock();await pending;
  assert.equal(events.find(e=>e.event==='callable.completed').fields.stage,'dispatch');
  assert.equal(events.find(e=>e.event==='callable.failed').fields.operationId,id);
});
