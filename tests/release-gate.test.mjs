import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {verifyRelease,hash,githubReader,assertCleanCommit} from '../scripts/release-gate.mjs';
import {requestDeployment} from '../scripts/deploy.mjs';
import {artifactIdentity,protectedFirebaseDeploy} from '../scripts/release-artifact.mjs';
import {repository,workflowPath,workflowSha256,requiredJobs} from '../scripts/release-policy.mjs';
import {fixtureWebConfig} from './fixtures/firebase-web-config.mjs';
import {firebaseEnvironments} from '../lib/firebase-environments.mjs';
import {assertPublisherIdentity} from '../scripts/release-identity.mjs';

const sha='a'.repeat(40),other='b'.repeat(40),base=`/repos/${repository}`;
const workflow=readFileSync(new URL('../.github/workflows/ci-deploy.yml',import.meta.url));
const source=JSON.parse(readFileSync(new URL('../firebase.json',import.meta.url)));
function fixture({ci=false,production=false,dispatch=false}={}) {
  const environment=production?'producao':'homologacao',branch=production?'main':'developer',target=firebaseEnvironments[environment];
  const values={FIREBASE_PROJECT_ID:target.projectId,FIREBASE_HOSTING_SITES:JSON.stringify(target.hostingSites),FIREBASE_WEB_CONFIG:JSON.stringify(fixtureWebConfig(environment)),GCP_WORKLOAD_IDENTITY_PROVIDER:`projects/${target.projectNumber}/locations/global/workloadIdentityPools/github/providers/release`,GCP_DEPLOY_SERVICE_ACCOUNT:`release@${target.projectId}.iam.gserviceaccount.com`};
  const env={...values,VITE_DEPLOY_ENVIRONMENT:environment,GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:repository,GITHUB_SHA:sha,GITHUB_REF:`refs/heads/${branch}`,GITHUB_EVENT_NAME:dispatch?'workflow_dispatch':'push',GITHUB_RUN_ID:'12',RELEASE_EXPECTED_SHA:sha,RELEASE_ENVIRONMENT:environment,RELEASE_CI_RUN:'13'};
  const run={id:12,workflow_id:7,path:workflowPath,head_sha:sha,head_branch:branch,repository:{full_name:repository},head_repository:{full_name:repository},event:env.GITHUB_EVENT_NAME,status:ci?'in_progress':'completed',conclusion:ci?null:'success',run_attempt:1,actor:{login:'requester'},triggering_actor:{login:'requester'}};
  const jobs={total_count:2,jobs:Object.entries(requiredJobs).map(([name,steps])=>({name,run_id:12,head_sha:sha,status:'completed',conclusion:'success',steps:steps.map(name=>({name,status:'completed',conclusion:'success'}))}))};
  const metadata={id:99,can_admins_bypass:false,deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:production?[{type:'required_reviewers',prevent_self_review:true,reviewers:[{type:'User',reviewer:{login:'reviewer'}}]}]:[]};
  const map=new Map([
    [`${base}/actions/variables/FIREBASE_CI_WORKFLOW_SHA256`,{name:'FIREBASE_CI_WORKFLOW_SHA256',value:workflowSha256}],
    [`${base}/git/ref/heads/${branch}`,{object:{type:'commit',sha}}],
    [`${base}/actions/workflows/ci-deploy.yml`,{id:7,path:workflowPath,state:'active'}],
    [`${base}/contents/${workflowPath}?ref=${sha}`,{encoding:'base64',content:workflow.toString('base64')}],
    [`${base}/actions/runs/12`,run],
    [`${base}/actions/runs/12/attempts/1/jobs?per_page=100`,jobs],
    [`${base}/environments/${environment}`,metadata],
    [`${base}/environments/${environment}/deployment-branch-policies?per_page=100`,{total_count:1,branch_policies:[{name:branch,type:'branch'}]}],
    [`${base}/environments/${environment}/variables?per_page=100`,{total_count:5,variables:Object.entries(values).map(([name,value])=>({name,value}))}],
    [`${base}/actions/runs/12/approvals`,[{state:'approved',environments:[{id:99}],user:{login:'reviewer'}}]],
  ]);
  if(dispatch) {
    map.set(`${base}/actions/runs/13`,{...structuredClone(run),id:13,event:'push',status:'completed',conclusion:'success'});
    const previous=structuredClone(jobs);previous.jobs.forEach(j=>j.run_id=13);
    map.set(`${base}/actions/runs/13/attempts/1/jobs?per_page=100`,previous);
  }
  const state={status:'',head:sha,branch,origin:`https://github.com/${repository}.git`},requests=[];
  const git=args=>{switch(args[0]){case 'status':return state.status;case 'rev-parse':return state.head;case 'branch':return state.branch;case 'remote':return state.origin;default:throw Error('Unexpected Git request');}};
  const read=async path=>{requests.push(path);if(!map.has(path))throw Error('GitHub API unavailable');return structuredClone(map.get(path));};
  const options={environment,sha,runId:'12',git,read,source,workflow,ci,context:env,...(ci?{runtimeEnv:env}:{})};
  return {options,map,run,jobs,metadata,state,env,requests,environment,branch};
}
const manifest={version:1,sha,environment:'homologacao',project:'campanha-ulissis-lima-hml',sites:firebaseEnvironments.homologacao.hostingSites,inputsSha256:'c'.repeat(64),fileCount:9};
async function fakePublication(f) {
  const expected={...manifest,environment:f.environment,project:firebaseEnvironments[f.environment].projectId,sites:firebaseEnvironments[f.environment].hostingSites},actual=expected;
  const calls=[];
  const result=await protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o,read:f.options.read,source,workflow:f.options.workflow}),identity:()=>actual,readManifest:()=>expected,validateIdentity:()=>{},execute:async args=>calls.push(args)});
  return {result,calls};
}
test('workflow bytes match the reviewed contract; manual command only dispatches the exact SHA',async()=>{
  assert.equal(hash(workflow),workflowSha256);
  const f=fixture(),calls=[];
  const result=await requestDeployment(['--environment=homologacao','--ci-run=12'],{git:f.options.git,verify:o=>verifyRelease({...f.options,...o}),dispatch:async payload=>calls.push(payload)});
  assert.equal(result.published,false);assert.equal(calls.length,1);
  assert.deepEqual(calls[0],{ref:'developer',inputs:{expected_sha:sha,environment:'homologacao',ci_run:'12'}});
});
test('missing run ID and extra force/target arguments cannot request publication',async()=>{
  const f=fixture();let starts=0;
  for(const args of [[],['--environment=homologacao'],['--environment=homologacao','--ci-run=12','--force'],['--environment=producao','--project=other']])await assert.rejects(requestDeployment(args,{git:f.options.git,dispatch:async()=>starts++}));
  assert.equal(starts,0);
});
for(const production of [false,true])test(`complete exact CI and ${production?'actual independent production approval':'homologacao protection'} permit only the simulated Firebase call`,async()=>{
  const f=fixture({ci:true,production}),{result,calls}=await fakePublication(f);
  assert.equal(result.published,true);assert.equal(calls.length,1);
  assert.equal(calls[0][calls[0].indexOf('--project')+1],firebaseEnvironments[f.environment].projectId);
});
test('manual dispatch reruns complete CI and verifies the prior post-merge push run',async()=>{
  const f=fixture({ci:true,dispatch:true});await fakePublication(f);
  assert.ok(f.requests.some(p=>p.endsWith('/actions/runs/13')));
});
for(const status of [401,403,404,500])test(`GitHub HTTP ${status}: Firebase never starts`,async()=>{
  const f=fixture({ci:true}),original=globalThis.fetch;let starts=0;
  globalThis.fetch=async()=>new Response('',{status});
  try {
    const read=githubReader({GITHUB_ACTIONS:'true',RELEASE_GITHUB_READ_TOKEN:'fixture-read-only-token'});
    await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o,read}),identity:()=>manifest,readManifest:()=>manifest,validateIdentity:()=>{},execute:async()=>starts++}),new RegExp(`HTTP ${status}`));
    assert.equal(starts,0);
  }finally{globalThis.fetch=original;}
});
for(const name of ['SHA changed','environment changed','previous PR CI','previous run pending'])test(`dispatch ${name}: Firebase never starts`,async()=>{
  const f=fixture({ci:true,dispatch:true});let starts=0;
  if(name==='SHA changed')f.env.RELEASE_EXPECTED_SHA=other;
  if(name==='environment changed')f.env.RELEASE_ENVIRONMENT='producao';
  if(name==='previous PR CI')f.map.get(`${base}/actions/runs/13`).event='pull_request';
  if(name==='previous run pending')f.map.get(`${base}/actions/runs/13`).status='in_progress';
  await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o}),identity:()=>manifest,readManifest:()=>manifest,validateIdentity:()=>{},execute:async()=>starts++}));assert.equal(starts,0);
});

const badCases=[
  ['dirty tracked tree',f=>f.state.status=' M functions/src/index.ts'],
  ['untracked source',f=>f.state.status='?? source.js'],
  ['local SHA changed',f=>f.state.head=other],
  ['different repository',f=>f.state.origin='https://github.com/other/repo.git'],
  ['wrong ref',f=>f.env.GITHUB_REF='refs/heads/main'],
  ['not Actions',f=>f.env.GITHUB_ACTIONS='false'],
  ['API unavailable',f=>f.map.clear()],
  ['approval pin missing',f=>f.map.delete(`${base}/actions/variables/FIREBASE_CI_WORKFLOW_SHA256`)],
  ['wrong external workflow pin',f=>f.map.get(`${base}/actions/variables/FIREBASE_CI_WORKFLOW_SHA256`).value='bad'],
  ['remote tip moved',f=>f.map.get(`${base}/git/ref/heads/developer`).object.sha=other],
  ['another workflow green',f=>f.run.workflow_id=8],
  ['another workflow path',f=>f.run.path='.github/workflows/fake.yml'],
  ['another commit green',f=>f.run.head_sha=other],
  ['another branch green',f=>f.run.head_branch='main'],
  ['fork checks',f=>f.run.head_repository.full_name='other/repo'],
  ['PR synthetic merge validation',f=>f.run.event='pull_request'],
  ['queued run',f=>f.run.status='queued'],
  ['failed run',f=>f.run.conclusion='failure'],
  ['cancelled run',f=>f.run.conclusion='cancelled'],
  ['completed without conclusion',f=>{f.run.status='completed';f.run.conclusion=null;}],
  ['attempt absent',f=>delete f.run.run_attempt],
  ['partial job response',f=>f.jobs.total_count=3],
  ['job absent',f=>{f.jobs.jobs.pop();f.jobs.total_count=1;}],
  ['duplicate green job',f=>{f.jobs.jobs[1]=structuredClone(f.jobs.jobs[0]);}],
  ['job from other run',f=>f.jobs.jobs[0].run_id=11],
  ['job from other SHA',f=>f.jobs.jobs[0].head_sha=other],
  ['job skipped',f=>f.jobs.jobs[1].conclusion='skipped'],
  ['job pending',f=>f.jobs.jobs[1].status='in_progress'],
  ['job failure',f=>f.jobs.jobs[1].conclusion='failure'],
  ['test step skipped',f=>f.jobs.jobs[1].steps.at(-1).conclusion='skipped'],
  ['test step absent',f=>f.jobs.jobs[1].steps.pop()],
  ['partial branch protection list',f=>f.map.get(`${base}/environments/homologacao/deployment-branch-policies?per_page=100`).total_count=2],
  ['wrong environment branch',f=>f.map.get(`${base}/environments/homologacao/deployment-branch-policies?per_page=100`).branch_policies[0].name='main'],
  ['partial environment config',f=>f.map.get(`${base}/environments/homologacao/variables?per_page=100`).total_count=6],
  ['runtime config changed',f=>f.env.FIREBASE_HOSTING_SITES='["gerenciador-campanha-hml"]'],
  ['production target substituted',f=>f.env.FIREBASE_PROJECT_ID='campanha-ulissis-lima'],
  ['local workflow suppressed checks',f=>f.options.workflow=Buffer.from(workflow.toString().replace('run: npm run test:integration','run: echo skipped'))],
  ['remote workflow suppressed checks',f=>f.map.get(`${base}/contents/${workflowPath}?ref=${sha}`).content=Buffer.from(workflow.toString().replace('run: npm run test:integration','run: echo skipped')).toString('base64')],
];
for(const [name,mutate] of badCases)test(`${name}: Firebase never starts`,async()=>{
  const f=fixture({ci:true});mutate(f);let starts=0;
  await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o,read:f.options.read,source,workflow:f.options.workflow}),identity:()=>manifest,readManifest:()=>manifest,validateIdentity:()=>{},execute:async()=>starts++}));
  assert.equal(starts,0);
});
for(const name of ['pending','failure','missing CI','wrong local branch','dirty after verification'])test(`manual ${name}: dispatch never starts`,async()=>{
  const f=fixture();let starts=0;
  if(name==='pending')f.run.status='in_progress';
  if(name==='failure')f.run.conclusion='failure';
  if(name==='missing CI')f.map.delete(`${base}/actions/runs/12`);
  if(name==='wrong local branch')f.state.branch='feature/work';
  await assert.rejects(requestDeployment(['--environment=homologacao','--ci-run=12'],{git:f.options.git,verify:async o=>{const r=await verifyRelease({...f.options,...o});if(name==='dirty after verification')f.state.status=' M changed';return r;},dispatch:async()=>starts++}));assert.equal(starts,0);
});
for(const name of ['absent','self','rejected','other environment','ambiguous','bypass','rerun','missing actor'])test(`production approval ${name}: Firebase never starts`,async()=>{
  const f=fixture({ci:true,production:true}),targetManifest={...manifest,environment:'producao',project:firebaseEnvironments.producao.projectId,sites:firebaseEnvironments.producao.hostingSites},path=`${base}/actions/runs/12/approvals`,history=f.map.get(path);let starts=0;
  if(name==='absent')f.map.set(path,[]);
  if(name==='self')history[0].user.login='requester';
  if(name==='rejected')history[0].state='rejected';
  if(name==='other environment')history[0].environments[0].id=100;
  if(name==='ambiguous')history.push(structuredClone(history[0]));
  if(name==='bypass')f.metadata.can_admins_bypass=true;
  if(name==='missing actor')delete f.run.actor;
  if(name==='rerun'){f.run.run_attempt=2;f.map.set(`${base}/actions/runs/12/attempts/2/jobs?per_page=100`,f.jobs);}
  await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o}),identity:()=>targetManifest,readManifest:()=>targetManifest,validateIdentity:()=>{},execute:async()=>starts++}));assert.equal(starts,0);
});
for(const field of ['sha','project','environment','inputsSha256','fileCount','sites'])test(`artifact ${field} differs: Firebase never starts`,async()=>{
  const f=fixture({ci:true});let starts=0;const changed={...manifest,[field]:'changed'};
  await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o}),identity:()=>changed,readManifest:()=>manifest,validateIdentity:()=>{},execute:async()=>starts++}));assert.equal(starts,0);
});
test('fingerprint covers compiled frontend/backend, Firebase config, rules and environment inputs; symlinks fail closed',async()=>{
  const root=mkdtempSync(join(tmpdir(),'release-artifact-'));
  try {
    const paths=['firebase-dist/painel.html','functions/lib/index.js','functions/package.json','functions/.env.hml','firebase.ci.json','firestore.rules','firestore.indexes.json','storage.rules'];
    for(const path of paths){mkdirSync(join(root,path,'..'),{recursive:true});writeFileSync(join(root,path),'fixture');}
    const f=fixture({ci:true}),release=await verifyRelease(f.options),webConfig=JSON.stringify(release.prepared.webConfig);
    writeFileSync(join(root,'firebase.ci.json'),JSON.stringify(release.prepared.config));
    const before=artifactIdentity({root,release,webConfig});
    for(const path of paths.filter(p=>p!=='firebase.ci.json')){
      writeFileSync(join(root,path),'changed');assert.notEqual(artifactIdentity({root,release,webConfig}).inputsSha256,before.inputsSha256,path);
      let starts=0;
      await assert.rejects(protectedFirebaseDeploy({env:{...f.env,VITE_FIREBASE_CONFIG:webConfig},git:f.options.git,verify:()=>verifyRelease(f.options),identity:({release})=>artifactIdentity({root,release,webConfig}),readManifest:()=>before,validateIdentity:()=>{},execute:async()=>starts++}));
      assert.equal(starts,0);writeFileSync(join(root,path),'fixture');
    }
    writeFileSync(join(root,'firebase.ci.json'),'{}');assert.throws(()=>artifactIdentity({root,release,webConfig}),/Firebase config/);
    writeFileSync(join(root,'firebase.ci.json'),JSON.stringify(release.prepared.config));
    assert.throws(()=>artifactIdentity({root,release,webConfig:'{}'}),/Build public config/);
    if(process.platform==='win32')symlinkSync(join(root,'functions'),join(root,'firebase-dist','alias'),'junction');
    else symlinkSync(join(root,'storage.rules'),join(root,'firebase-dist','alias'));
    assert.throws(()=>artifactIdentity({root,release,webConfig}),/symlink/);
  } finally {rmSync(root,{recursive:true,force:true});}
});
test('real Git fixture rejects modified, staged and untracked source before release',()=>{
  const root=mkdtempSync(join(tmpdir(),'release-git-'));
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  try {
    git(['init','-b','developer']);git(['remote','add','origin',`https://github.com/${repository}.git`]);
    writeFileSync(join(root,'source.txt'),'original');git(['add','source.txt']);
    git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','fixture']);
    const options={sha:git(['rev-parse','HEAD']),environment:'homologacao',git};
    assert.equal(assertCleanCommit(options),'developer');
    writeFileSync(join(root,'source.txt'),'changed');assert.throws(()=>assertCleanCommit(options),/clean/);
    git(['add','source.txt']);assert.throws(()=>assertCleanCommit(options),/clean/);
    git(['restore','--staged','source.txt']);writeFileSync(join(root,'source.txt'),'original');
    writeFileSync(join(root,'extra.txt'),'extra');assert.throws(()=>assertCleanCommit(options),/clean/);
  } finally {rmSync(root,{recursive:true,force:true});}
});
test('publisher accepts only the approved live Actions WIF source, never local token/key fallback',()=>{
  const env={GITHUB_ACTIONS:'true',GOOGLE_APPLICATION_CREDENTIALS:'fixture.json',GOOGLE_GHA_CREDS_PATH:'fixture.json',ACTIONS_ID_TOKEN_REQUEST_URL:'https://token.actions.githubusercontent.com/fixture',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-oidc-token',GCP_WORKLOAD_IDENTITY_PROVIDER:'projects/110983028593/locations/global/workloadIdentityPools/github/providers/release',GCP_DEPLOY_SERVICE_ACCOUNT:'release@campanha-ulissis-lima-hml.iam.gserviceaccount.com'};
  const adc={type:'external_account',audience:`//iam.googleapis.com/${env.GCP_WORKLOAD_IDENTITY_PROVIDER}`,token_url:'https://sts.googleapis.com/v1/token',service_account_impersonation_url:`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env.GCP_DEPLOY_SERVICE_ACCOUNT}:generateAccessToken`,credential_source:{url:`${env.ACTIONS_ID_TOKEN_REQUEST_URL}?audience=${encodeURIComponent('https://iam.googleapis.com/'+env.GCP_WORKLOAD_IDENTITY_PROVIDER)}`,headers:{Authorization:`Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`},format:{type:'json',subject_token_field_name:'value'}}};
  assert.doesNotThrow(()=>assertPublisherIdentity(env,{read:()=>adc,accounts:()=>[]}));
  for(const mutate of [e=>e.FIREBASE_TOKEN='fixture-token',e=>e.GITHUB_ACTIONS='false',e=>e.GOOGLE_GHA_CREDS_PATH='other.json',e=>e.GCP_DEPLOY_SERVICE_ACCOUNT='other@other.iam.gserviceaccount.com',e=>e.GCP_WORKLOAD_IDENTITY_PROVIDER='other',e=>e.ACTIONS_ID_TOKEN_REQUEST_TOKEN='other']) {
    const changed={...env};mutate(changed);assert.throws(()=>assertPublisherIdentity(changed,{read:()=>adc,accounts:()=>[]}));
  }
  assert.throws(()=>assertPublisherIdentity(env,{read:()=>({...adc,type:'service_account'}),accounts:()=>[]}));
  assert.throws(()=>assertPublisherIdentity(env,{read:()=>adc,accounts:()=>[{}]}),/cached/);
});
test('invalid publisher identity prevents the Firebase executor after otherwise successful verification',async()=>{
  const f=fixture({ci:true});let starts=0;
  await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o}),identity:()=>manifest,readManifest:()=>manifest,execute:async()=>starts++}),/OIDC/);
  assert.equal(starts,0);
});

// Exercise the real HTTP reader through the publisher, with only the network and
// final Firebase process simulated. A different credential failure must not make
// the otherwise complete CI/approval/artifact fixture pass these assertions.
for(const production of [false,true])test(`dedicated repository read credential authorizes the simulated ${production?'production':'homologacao'} path`,async()=>{
  const f=fixture({ci:true,production}),prior=globalThis.fetch,requests=[];
  const expected={...manifest,environment:f.environment,project:firebaseEnvironments[f.environment].projectId,sites:firebaseEnvironments[f.environment].hostingSites};
  const readerEnv={GITHUB_ACTIONS:'true',RELEASE_GITHUB_READ_TOKEN:'fixture-scoped-read-token',GITHUB_TOKEN:'fixture-incompatible-builtin-token'};
  globalThis.fetch=async(url,options)=>{
    assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.ok(options.signal);
    assert.equal(options.headers.Authorization,'Bearer fixture-scoped-read-token');
    assert.ok(url.startsWith(`https://api.github.com${base}/`));
    const path=url.slice('https://api.github.com'.length);requests.push(path);
    return new Response(JSON.stringify(await f.options.read(path)),{status:200});
  };
  try {
    let starts=0;
    const read=githubReader(readerEnv);
    f.env.RELEASE_GITHUB_READ_TOKEN=readerEnv.RELEASE_GITHUB_READ_TOKEN;
    await protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o,read}),identity:()=>expected,readManifest:()=>expected,validateIdentity:()=>{},execute:async(args,options)=>{
      starts++;assert.equal(options.env.RELEASE_GITHUB_READ_TOKEN,undefined);
      assert.equal(options.env.VITE_DEPLOY_ENVIRONMENT,f.environment);
    }});
    assert.equal(starts,1);
    assert.ok(requests.includes(`${base}/actions/variables/FIREBASE_CI_WORKFLOW_SHA256`));
    assert.ok(requests.includes(`${base}/environments/${f.environment}/variables?per_page=100`));
  }finally{globalThis.fetch=prior;}
});
for(const credential of ['absent','builtin only','empty','invalid header'])test(`read credential ${credential}: no fallback, HTTP or Firebase`,async()=>{
  const f=fixture({ci:true}),prior=globalThis.fetch;let http=0,starts=0;
  const env={GITHUB_ACTIONS:'true'};
  if(credential==='builtin only')env.GITHUB_TOKEN='fixture-builtin-token';
  if(credential==='empty')env.RELEASE_GITHUB_READ_TOKEN='';
  if(credential==='invalid header')env.RELEASE_GITHUB_READ_TOKEN='fixture\ninvalid';
  globalThis.fetch=async()=>{http++;throw Error('HTTP must not start');};
  try{
    const read=githubReader(env);
    await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o,read}),identity:()=>manifest,readManifest:()=>manifest,validateIdentity:()=>{},execute:async()=>starts++}),/Dedicated GitHub release read credential required/);
    assert.equal(http,0);assert.equal(starts,0);
  }finally{globalThis.fetch=prior;}
});
for(const denied of ['pin','environment variables'])test(`read credential lacks ${denied} permission: HTTP403 prevents Firebase despite complete release evidence`,async()=>{
  const f=fixture({ci:true}),prior=globalThis.fetch,requests=[];let starts=0;
  const target=denied==='pin'?`${base}/actions/variables/FIREBASE_CI_WORKFLOW_SHA256`:`${base}/environments/homologacao/variables?per_page=100`;
  globalThis.fetch=async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer fixture-underprivileged-token');
    const path=url.slice('https://api.github.com'.length);requests.push(path);
    if(path===target)return new Response('',{status:403});
    return new Response(JSON.stringify(await f.options.read(path)),{status:200});
  };
  try{
    const read=githubReader({GITHUB_ACTIONS:'true',RELEASE_GITHUB_READ_TOKEN:'fixture-underprivileged-token',GITHUB_TOKEN:'fixture-otherwise-privileged-token'});
    await assert.rejects(protectedFirebaseDeploy({env:f.env,git:f.options.git,verify:o=>verifyRelease({...f.options,...o,read}),identity:()=>manifest,readManifest:()=>manifest,validateIdentity:()=>{},execute:async()=>starts++}),/HTTP 403/);
    assert.equal(requests.at(-1),target);assert.equal(starts,0);
  }finally{globalThis.fetch=prior;}
});
test('release reader refuses other repositories, origins and path traversal before sending credentials',async()=>{
  const prior=globalThis.fetch;let http=0;
  globalThis.fetch=async()=>{http++;throw Error('HTTP must not start');};
  try{
    for(const env of [{GITHUB_ACTIONS:'true',RELEASE_GITHUB_READ_TOKEN:'fixture-token'},{}]){
      const read=githubReader(env);
      for(const path of ['/repos/other/repo/actions/runs/1',`${base}/../other`,`${base}/%2e%2e/other`,`${base}/contents/x#fragment`,`https://external.invalid${base}/contents/x`])await assert.rejects(read(path),/outside the approved repository/);
    }
    assert.equal(http,0);
  }finally{globalThis.fetch=prior;}
});
test('release reader sanitizes invalid responses and network errors without exposing credentials',async()=>{
  const prior=globalThis.fetch,read=githubReader({GITHUB_ACTIONS:'true',RELEASE_GITHUB_READ_TOKEN:'fixture-private-token'});
  try{
    globalThis.fetch=async()=>new Response('fixture-private-token',{status:200});
    await assert.rejects(read(`${base}/actions/variables/x`),{message:'GitHub release verification returned invalid JSON.'});
    globalThis.fetch=async()=>{throw Error('fixture-private-token');};
    await assert.rejects(read(`${base}/actions/variables/x`),{message:'GitHub release verification unavailable (network error).'});
  }finally{globalThis.fetch=prior;}
});
test('only the three gate steps receive the dedicated environment secret; builtin token permissions stay valid',()=>{
  const text=workflow.toString(),deploy=text.slice(text.indexOf('  deploy:'));
  assert.equal((deploy.match(/RELEASE_GITHUB_READ_TOKEN: \$\{\{ secrets.FIREBASE_RELEASE_READ_TOKEN \}\}/g)||[]).length,3);
  assert.doesNotMatch(deploy,/GITHUB_TOKEN:/);
  assert.doesNotMatch(deploy,/^      (variables|environments|actions):/m);
  for(const name of ['Verify exact CI commit, workflow and environment approval','Capture exact release input identity','Deploy Hosting, Functions, Firestore and Storage rules'])assert.ok(deploy.includes(`- name: ${name}\n        env:\n          RELEASE_GITHUB_READ_TOKEN: \${{ secrets.FIREBASE_RELEASE_READ_TOKEN }}`));
});
