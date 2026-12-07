import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveAccessWithActivation} from '../lib/mandato-login-recovery.mjs';
const blocked = {details:{reason:'TENANT_UNAVAILABLE'}};
test('login normal não inicia ativação',async()=>{
  assert.equal(await resolveAccessWithActivation({readAccess:async()=> 'ready',currentUser:()=>({emailVerified:true}),resumeActivation:async()=>assert.fail()}),'ready');
});
test('gabinete bloqueado de conta verificada retoma e relê C01',async()=>{
  let reads=0,resumes=0;
  assert.equal(await resolveAccessWithActivation({readAccess:async()=>{if(++reads===1)throw blocked;return 'ready';},currentUser:()=>({emailVerified:true}),resumeActivation:async()=>{resumes++;}}),'ready');
  assert.equal(reads,2);assert.equal(resumes,1);
});
test('sem e-mail verificado não tenta retomar',async()=>{
  await assert.rejects(resolveAccessWithActivation({readAccess:async()=>{throw blocked;},currentUser:()=>({emailVerified:false}),resumeActivation:async()=>assert.fail()}),e=>e===blocked);
});
test('implantação incompleta preserva bloqueio e falha de infraestrutura não vira acesso',async()=>{
  for(const failure of [{details:{reason:'ONBOARDING_INCOMPLETE'}},{details:{reason:'DEPENDENCY_UNAVAILABLE'}}]){
    let reads=0;
    await assert.rejects(resolveAccessWithActivation({readAccess:async()=>{reads++;throw blocked;},currentUser:()=>({emailVerified:true}),resumeActivation:async()=>{throw failure;}}),e=>e===(failure.details.reason==='ONBOARDING_INCOMPLETE'?blocked:failure));
    assert.equal(reads,1);
  }
});
