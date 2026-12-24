import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateSource} from './reconcile-single-admin-hml.mjs';
const tenant={status:'active',systemMode:'mandate'};
const original={tenantId:'fernando-maximo-mandato',active:true,role:'admin',accessScope:'full'};
const member=(patch={})=>({id:'administrator',data:{...original,...patch}});
test('accepts the single authorized legacy administrator',()=>{
  assert.doesNotThrow(()=>validateSource([member()],tenant,undefined,'administrator'));
});
test('refuses omitted, additional or different members',()=>{
  for(const rows of [[],[member(),{...member(),id:'additional'}]])assert.throws(()=>validateSource(rows,tenant,undefined,'administrator'));
  assert.throws(()=>validateSource([member()],tenant,undefined,'different'));
});
test('refuses managed state rather than overwriting authority',()=>{
  assert.throws(()=>validateSource([member()],tenant,{policyVersion:1},'administrator'));
  for(const patch of [{policyVersion:1},{revision:0},{profileIds:[]},{governanceTenantId:'other'}])assert.throws(()=>validateSource([member(patch)],tenant,undefined,'administrator'));
});
test('refuses inactive, limited, foreign or non administrator sources',()=>{
  for(const patch of [{active:false},{role:'member'},{accessScope:'territory_agenda'},{onboardingOnly:true},{tenantId:'another'}])assert.throws(()=>validateSource([member(patch)],tenant,undefined,'administrator'));
  assert.throws(()=>validateSource([member()],{...tenant,status:'paused'},undefined,'administrator'));
});
