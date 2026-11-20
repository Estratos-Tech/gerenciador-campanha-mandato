const assert=require('node:assert/strict');
const {test}=require('node:test');
const {contractRosterSyncEndpoint,postContractRosterSync}=require('../lib/contract-roster-sync');
const environments=require('../lib/firebase-environments.json');
const path='/api/integrations/campaign/roster-sync';
for(const [name,target] of Object.entries(environments)){
 test(`contract roster POST uses only the configured ${name} endpoint`,async()=>{
  const origin=name==='producao'?'https://landing-page-ulissis.web.app':`https://${target.hostingSites[1]}.web.app`;
  const endpoint=origin+path,requests=[];
  const response=await postContractRosterSync('fixture-user',()=> 'fixture-token',{
   env:{GCLOUD_PROJECT:target.projectId,CONTRACT_ROSTER_SYNC_URL:endpoint},
   request:async(url,options)=>{requests.push({url,options});return Response.json({ok:true});},
  });
  assert.deepEqual(await response.json(),{ok:true});assert.equal(requests.length,1);
  assert.equal(requests[0].url,endpoint);assert.equal(requests[0].options.method,'POST');
  assert.equal(requests[0].options.headers.authorization,'Bearer fixture-token');
  assert.equal(requests[0].options.redirect,'error');
  assert.deepEqual(JSON.parse(requests[0].options.body),{requestedBy:'fixture-user'});
 });
 test(`${name} without endpoint fails before reading credentials or sending HTTP`,async()=>{
  let calls=0;
  await assert.rejects(()=>postContractRosterSync('fixture-user',()=>{calls++;return 'unused';},{env:{GCLOUD_PROJECT:target.projectId},request:async()=>{calls++;}}),{code:'failed-precondition'});
  assert.equal(calls,0);
 });
}
test('homologacao cannot override the contract endpoint to production or arbitrary destinations',async()=>{
 const base={GCLOUD_PROJECT:environments.homologacao.projectId};
 const own=`https://${environments.homologacao.hostingSites[0]}.web.app`;
 for(const value of [
  'https://landing-page-ulissis.web.app'+path,
  'https://landing-page-ulissis.firebaseapp.com'+path,
  'https://gerenciador-campanha-mandato.web.app'+path,
  'https://campanha-ulissis-lima.web.app'+path,
  'https://unregistered.web.app'+path,
  'https://gerenciador-campanha-hml.web.app.evil.invalid'+path,
  own+path+'?redirect=production',own+path+'#fragment',own+'/wrong-path',
  own.replace('https:','http:')+path,
  own.replace('https://','https://user:password@')+path,
  own.replace('.web.app','.web.app:8443')+path,
 ]){
  let calls=0;
  await assert.rejects(()=>postContractRosterSync('fixture-user',()=>{calls++;return 'unused';},{env:{...base,CONTRACT_ROSTER_SYNC_URL:value},request:async()=>{calls++;}}),{code:'failed-precondition'});
  assert.equal(calls,0,value);
 }
});
test('unknown runtime project cannot enable contract synchronization',()=>{
 assert.throws(()=>contractRosterSyncEndpoint({GCLOUD_PROJECT:'unknown-project',CONTRACT_ROSTER_SYNC_URL:'https://landing-page-ulissis.web.app'+path}),{code:'failed-precondition'});
});
