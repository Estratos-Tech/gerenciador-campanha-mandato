import test from 'node:test';
import assert from 'node:assert/strict';
import {ACTION,TENANT,planGrant} from './grant-electoral-plans-hml.mjs';

const fixture=()=>({
  tenant:{status:'active',systemMode:'mandate',platformBillingVersion:1},
  agreement:{tenantId:TENANT,revision:5,terms:[{effectiveCompetence:'2026-12',planId:'plan-1',planRevision:1,
    planName:'Plano contratado',monthlyAmountCents:4900,permissionIds:['gabinete.perfis.read','legislativo.proposicoes.read']}]},
  guard:{policyVersion:2,state:'ready',revision:17,delegablePermissionIds:[ACTION]},
  agreementUpdateTime:'2026-12-15T03:27:07.083Z',currentCompetence:'2026-12',
});

test('adds only electoral plans to the current C10 ceiling, preserving commercial terms and source data',()=>{
  const data=fixture(),before=structuredClone(data),plan=planGrant(data);
  assert.deepEqual(plan.after.term,{...before.agreement.terms[0],permissionIds:[
    'gabinete.perfis.read',ACTION,'legislativo.proposicoes.read',
  ]});
  assert.equal(plan.after.agreementRevision,6);
  assert.deepEqual(data,before);
});

test('refuses stale, already granted, foreign, and nondelegable agreements',()=>{
  for(const mutate of [
    x=>{x.currentCompetence='2027-01';},x=>{x.agreement.terms[0].permissionIds.push(ACTION);},
    x=>{x.agreement.terms.push({...x.agreement.terms[0],effectiveCompetence:'2027-01'});},
    x=>{x.agreement.tenantId='other';},x=>{x.guard.delegablePermissionIds=[];},
    x=>{x.tenant.platformBillingVersion=2;},
  ]){const data=fixture();mutate(data);assert.throws(()=>planGrant(data));}
});
