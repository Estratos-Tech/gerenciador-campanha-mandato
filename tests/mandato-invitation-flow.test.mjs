import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deploymentInvitationUrl, invitationRecipient, resolveInvitationFunction } from '../lib/mandato-invitation-flow.mjs';
test('convite C10 seleciona aceite C10 sem consultar legado', async () => {
  const calls=[];
  assert.equal(await resolveInvitationFunction(async endpoint=>{calls.push(endpoint);return {state:'available'};}),'mandatoDeploymentActivation');
  assert.deepEqual(calls,['mandatoDeploymentActivation']);
});
test('convite antigo usa legado somente após C10 responder indisponível', async () => {
  const calls=[];
  assert.equal(await resolveInvitationFunction(async endpoint=>{calls.push(endpoint);return {state:endpoint==='mandatoActivation'?'available':'unavailable'};}),'mandatoActivation');
  assert.equal(calls.length,2);
});
test('falha de infraestrutura não inicia fallback ou criação de conta', async () => {
  let calls=0;
  const failure = new Error('indisponível');
  await assert.rejects(resolveInvitationFunction(async()=>{calls++;throw failure;}), error=>error===failure);
  assert.equal(calls,1);
});
test('convite inválido ou expirado não libera cadastro', async () => {
  await assert.rejects(resolveInvitationFunction(async()=>({state:'unavailable'})), error=>error.details?.reason==='INVITATION_UNAVAILABLE');
  await assert.rejects(resolveInvitationFunction(async()=>({state:'unexpected'})), /Resposta de convite inválida/);
});

test('endereço ausente exige null explícito; erro de resposta não é cadastro antigo', () => {
  assert.equal(invitationRecipient({state:'available',recipient:'invited@example.test'}),'invited@example.test');
  assert.equal(invitationRecipient({state:'available',recipient:null}),null);
  for (const data of [{state:'available'}, {state:'available',recipient:''}, {state:'available',recipient:{}}])
    assert.throws(()=>invitationRecipient(data),error=>error.details?.reason==='INVITATION_RESPONSE_INVALID');
  assert.throws(()=>invitationRecipient({state:'unavailable'}),/Resposta de convite inválida/);
});

test('link codifica e-mail com + e mantém dados no fragmento', () => {
  const link = new URL(deploymentInvitationUrl('https://example.test','Invited+Tag@example.test','synthetic-token'));
  assert.equal(link.pathname,'/ativar-mandato');
  assert.equal(link.search,'');
  const fragment = new URLSearchParams(link.hash.slice(1));
  assert.equal(fragment.get('email'),'invited+tag@example.test');
  assert.equal(fragment.get('convite'),'synthetic-token');
  assert.ok(link.hash.includes('%40'));
  assert.ok(link.hash.includes('%2B'));
});
