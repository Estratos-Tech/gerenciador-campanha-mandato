import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {validateEnvironmentProtection,checkGitHubEnvironment} from '../scripts/check-github-environment.mjs';
import {firebaseEnvironments} from '../lib/firebase-environments.mjs';

const protectedEnvironment={deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:[{type:'required_reviewers',prevent_self_review:true,reviewers:[{reviewer:{id:1}}]}]};
const policy=branch=>({branch_policies:[{name:branch,type:'branch'}]});
test('deployment requires exact environment branches and real production approval',()=>{
 assert.equal(validateEnvironmentProtection('homologacao',protectedEnvironment,policy('developer')),'developer');
 assert.equal(validateEnvironmentProtection('producao',protectedEnvironment,policy('main')),'main');
 assert.throws(()=>validateEnvironmentProtection('producao',{...protectedEnvironment,protection_rules:[]},policy('main')),/reviewers/);
 assert.throws(()=>validateEnvironmentProtection('producao',{...protectedEnvironment,protection_rules:[{type:'required_reviewers',prevent_self_review:false,reviewers:[{}]}]},policy('main')),/reviewers/);
 for(const branch of ['developer','*','refs/heads/main'])assert.throws(()=>validateEnvironmentProtection('producao',protectedEnvironment,policy(branch)),/Only branch/);
 assert.throws(()=>validateEnvironmentProtection('producao',protectedEnvironment,{branch_policies:[...policy('main').branch_policies,...policy('developer').branch_policies]}));
 assert.throws(()=>validateEnvironmentProtection('producao',{},policy('main')));
});
test('deployment cannot proceed from PRs or when GitHub protections cannot be verified',async()=>{
 const env={GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'push',GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:'example/repository',GITHUB_TOKEN:'unit-test-token',VITE_DEPLOY_ENVIRONMENT:'producao'};
 await assert.rejects(()=>checkGitHubEnvironment({...env,GITHUB_EVENT_NAME:'pull_request'}),/trusted push/);
 await assert.rejects(()=>checkGitHubEnvironment(env,async()=>({ok:false,status:403})),/HTTP 403/);
 const responses=[protectedEnvironment,policy('main')];
 await checkGitHubEnvironment(env,async()=>({ok:true,json:async()=>responses.shift()}));
});
const docker=spawnSync('docker',['compose','version'],{stdio:'ignore'}).status===0;
for(const [file,variable,environment] of [['compose.yaml','HOMOLOG_FIREBASE_WEB_CONFIG','homologacao'],['compose.producao.yaml','PROD_FIREBASE_WEB_CONFIG','producao']]){
 test(`${file} fails without config and contains only the remote frontend`,{skip:!docker},()=>{
  const missing={...process.env};delete missing[variable];
  const failure=spawnSync('docker',['compose','-f',file,'config','--format','json'],{env:missing,encoding:'utf8'});
  assert.notEqual(failure.status,0);
  assert.match(failure.stderr,new RegExp(variable));
  const target=firebaseEnvironments[environment];
  const config={apiKey:'compile-only-fixture',projectId:target.projectId,authDomain:`${target.projectId}.firebaseapp.com`,storageBucket:`${target.projectId}.firebasestorage.app`,appId:`1:${target.projectNumber}:web:fixture`,messagingSenderId:target.projectNumber};
  const parsed=spawnSync('docker',['compose','-f',file,'config','--format','json'],{env:{...process.env,[variable]:JSON.stringify(config)},encoding:'utf8'});
  assert.equal(parsed.status,0,parsed.stderr);
  const compose=JSON.parse(parsed.stdout);
  assert.deepEqual(Object.keys(compose.services),['frontend']);
  const frontend=compose.services.frontend;
  assert.equal(frontend.build.target,environment==='homologacao'?'development':'production');
  assert.ok(!JSON.stringify(compose).includes('emulator'));
  if(environment==='homologacao')assert.equal(frontend.environment.VITE_DEPLOY_ENVIRONMENT,'homologacao');
  else {assert.equal(frontend.build.args.VITE_DEPLOY_ENVIRONMENT,'producao');assert.equal(frontend.volumes,undefined);}
 });
}
