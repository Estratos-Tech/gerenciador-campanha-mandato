const assert=require('node:assert/strict');
const {test}=require('node:test');
const {runtimeProjectId,runtimeServiceAccount,applicationOrigin}=require('../lib/runtime-environment');

test('runtime identity follows the selected project and has no production fallback',()=>{
 for(const project of ['campanha-ulissis-lima','campanha-ulissis-lima-hml']){
  const env={GCLOUD_PROJECT:project};
  assert.equal(runtimeProjectId(env),project);
  assert.equal(runtimeServiceAccount(env),`firebase-adminsdk-fbsvc@${project}.iam.gserviceaccount.com`);
  assert.equal(applicationOrigin(env),`https://${project}.web.app`);
  assert.equal(runtimeProjectId({FIREBASE_CONFIG:JSON.stringify({projectId:project})}),project);
 }
 assert.equal(runtimeServiceAccount({}),undefined);
 assert.throws(()=>applicationOrigin({}),/required/);
});
test('conflicting project, cross-project service account and external origins are rejected',()=>{
 const env={GCLOUD_PROJECT:'campanha-ulissis-lima-hml'};
 assert.throws(()=>runtimeProjectId({...env,GOOGLE_CLOUD_PROJECT:'campanha-ulissis-lima'}),/Conflicting/);
 assert.throws(()=>runtimeServiceAccount({...env,FUNCTIONS_RUNTIME_SERVICE_ACCOUNT:'runtime@campanha-ulissis-lima.iam.gserviceaccount.com'}),/selected/);
 assert.equal(runtimeServiceAccount({...env,FUNCTIONS_RUNTIME_SERVICE_ACCOUNT:'runtime@campanha-ulissis-lima-hml.iam.gserviceaccount.com'}),'runtime@campanha-ulissis-lima-hml.iam.gserviceaccount.com');
 for(const origin of ['https://campanha-ulissis-lima.web.app','http://campanha-ulissis-lima-hml.web.app','https://user:password@campanha-ulissis-lima-hml.web.app','https://campanha-ulissis-lima-hml.web.app/other'])assert.throws(()=>applicationOrigin({...env,APPLICATION_ORIGIN:origin}));
});
test('secondary Hosting sites are scoped to the selected project',()=>{
 assert.throws(()=>applicationOrigin({GCLOUD_PROJECT:'unregistered-project'}),/not registered/);
 assert.throws(()=>applicationOrigin({GCLOUD_PROJECT:'unregistered-project',APPLICATION_ORIGIN:'https://unregistered-project.web.app'}),/not registered/);
 const registry=require('../lib/firebase-environments.json');
 for(const target of Object.values(registry)){
  for(const site of target.hostingSites){
   for(const suffix of ['web.app','firebaseapp.com']){
    const origin=`https://${site}.${suffix}`;
    assert.equal(applicationOrigin({GCLOUD_PROJECT:target.projectId,APPLICATION_ORIGIN:origin}),origin);
   }
  }
  const other=Object.values(registry).find(value=>value.projectId!==target.projectId);
  for(const site of other.hostingSites)assert.throws(()=>applicationOrigin({GCLOUD_PROJECT:target.projectId,APPLICATION_ORIGIN:`https://${site}.web.app`}));
  for(const origin of ['https://unknown-site.web.app','https://gerenciador-campanha-hml.web.app.evil.invalid','https://gerenciador-campanha-mandato.web.app:8443','https://gerenciador-campanha-hml.web.app/path?query=1'])assert.throws(()=>applicationOrigin({GCLOUD_PROJECT:target.projectId,APPLICATION_ORIGIN:origin}));
 }
});
