const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const {initializeApp} = require('firebase-admin/app');
initializeApp({projectId:process.env.GCLOUD_PROJECT});
const {getFirestore} = require('firebase-admin/firestore');
const db = getFirestore();
const {setupV2} = require('./helpers/mandato-v2-fixture.cjs');
const {handleMandatoElectoralPlans,parseElectoralPlansInput} = require('../lib/mandato-electoral-plans');
const {requireLegacyMandatoBoundary} = require('../lib/mandato-authorization');
after(() => db.terminate());
const grant = 'legislativo.planos-eleitorais.read';
const q = {version:1,action:'proposalCandidates',office:'3',territory:'DF'};

test('C02 valida somente recorte TSE, sem tenant ou autoridade enviados pelo cliente', async () => {
  assert.deepEqual(parseElectoralPlansInput(q), {action:'proposalCandidates',office:'3',territory:'DF'});
  assert.deepEqual(parseElectoralPlansInput({version:1,action:'proposalCities',uf:'df'}), {action:'proposalCities',uf:'df'});
  for (const patch of [{tenantId:'outro'},{permissionIds:[grant]},{office:'11'},{territory:'12345'},
    {id:'1'},{action:'proposalDocument',id:'x'},{version:2}])
    assert.throws(() => parseElectoralPlansInput({...q,...patch}), {code:'invalid-argument'});
  assert.throws(() => parseElectoralPlansInput({version:1,action:'proposalCities',uf:'DF'}), {code:'invalid-argument'});
});

test('C02 exige grant efetivo e revalida após consulta externa; gate fechado não consulta', async () => {
  const f = await setupV2(db);
  const profile = await f.custom('plans-'+randomUUID(), [grant]);
  const uid = await f.user([profile]);
  let calls = 0;
  const query = async input => { calls++; assert.deepEqual(input,{action:'proposalCandidates',office:'3',territory:'DF'}); return {rows:[]}; };
  await assert.rejects(handleMandatoElectoralPlans(db,uid,q,false,query), {code:'failed-precondition'});
  assert.equal(calls,0);
  assert.deepEqual(await handleMandatoElectoralPlans(db,uid,q,true,query), {rows:[]});
  assert.equal(calls,1);
  await assert.rejects(handleMandatoElectoralPlans(db,undefined,q,true,query), {code:'unauthenticated'});
  await assert.rejects(handleMandatoElectoralPlans(db,f.b,q,true,query), {code:'permission-denied'});
  assert.equal(calls,1);
  await assert.rejects(requireLegacyMandatoBoundary(db,uid,f.tenant), {code:'permission-denied'});
  await assert.rejects(handleMandatoElectoralPlans(db,uid,{...q,tenantId:f.tenant},true,query), {code:'invalid-argument'});
  assert.equal(calls,1);
  await assert.rejects(handleMandatoElectoralPlans(db,uid,q,true,async () => {
    await f.root.collection('profiles').doc(profile).update({permissionIds:[]});
    await f.root.update({policyRevision:2});
    return {rows:[{id:'should-not-return'}]};
  }), {code:'permission-denied'});
});
