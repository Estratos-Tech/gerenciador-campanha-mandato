import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {prepareDeploy} from './prepare-deploy.mjs';
import {validateEnvironmentProtection} from './check-github-environment.mjs';
import {repository,workflowPath,workflowFile,workflowSha256,requiredJobs} from './release-policy.mjs';

export const hash=value=>createHash('sha256').update(value).digest('hex');
const base=`/repos/${repository}`;
const check=(value,message)=>{if(!value)throw Error(message);};
export const branchFor=environment=>environment==='homologacao'?'developer':environment==='producao'?'main':null;
export function gitRead(args) {
  const r=spawnSync('git',args,{encoding:'utf8'});
  check(r.status===0,'Git identity could not be verified.');
  return r.stdout.trim();
}
export function assertCleanCommit({sha,environment,git=gitRead,ci=false,context={}}) {
  const branch=branchFor(environment);
  check(branch && /^[a-f0-9]{40}$/.test(sha??''),'Explicit release commit and environment required.');
  check(!git(['status','--porcelain=v1','--untracked-files=all']),'Release requires a clean tracked/untracked working tree.');
  check(git(['rev-parse','HEAD'])===sha,'Working tree HEAD differs from the release commit.');
  check([`https://github.com/${repository}`,`https://github.com/${repository}.git`,`git@github.com:${repository}.git`].includes(git(['remote','get-url','origin'])),'Release repository mismatch.');
  if(ci)check(context.GITHUB_ACTIONS==='true' && context.GITHUB_REPOSITORY===repository && context.GITHUB_SHA===sha && context.GITHUB_REF===`refs/heads/${branch}` && ['push','workflow_dispatch'].includes(context.GITHUB_EVENT_NAME),'Release requires the exact trusted branch/event/SHA in Actions.');
  else check(git(['branch','--show-current'])===branch,'Local branch does not match the deployment environment.');
  return branch;
}
// Fixed host, bounded requests, no redirects or token/response logging.
export function githubReader(env=process.env) {
  return async path=>{
    // Both readers can only GET this repository. Credential scope itself must
    // also be restricted at provisioning; it cannot be inferred from a token.
    check(typeof path==='string' && path.startsWith(`${base}/`) && !/[\\#%]/.test(path) && !path.includes('..'),'GitHub release read outside the approved repository refused.');
    if(env.GITHUB_ACTIONS==='true') {
      const token=env.RELEASE_GITHUB_READ_TOKEN;
      check(typeof token==='string' && /^\S+$/.test(token),'Dedicated GitHub release read credential required; github.token is not a fallback.');
      let r;
      try{r=await fetch(`https://api.github.com${path}`,{method:'GET',headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.timeout(30000)});}catch{throw Error('GitHub release verification unavailable (network error).');}
      check(r.ok,`GitHub release verification unavailable (HTTP ${r.status}).`);
      try{return await r.json();}catch{throw Error('GitHub release verification returned invalid JSON.');}
    }
    const r=spawnSync('gh',['api','--method','GET',path],{encoding:'utf8',timeout:30000});
    check(r.status===0,'GitHub release verification unavailable.');
    try{return JSON.parse(r.stdout);}catch{throw Error('GitHub release verification returned invalid JSON.');}
  };
}
export async function verifyCi({read,runId,sha,branch,workflowId,current=false,event}) {
  check(/^\d+$/.test(String(runId??'')),'Explicit CI run ID required.');
  const run=await read(`${base}/actions/runs/${runId}`);
  check(run.id===Number(runId) && run.workflow_id===workflowId && run.path===workflowPath && run.head_sha===sha && run.head_branch===branch && run.repository?.full_name===repository && run.head_repository?.full_name===repository,'CI run/workflow/repository/branch/SHA mismatch.');
  check(run.event===(current?event:'push'),'Only post-merge branch CI can authorize this release; PR merge SHAs are not interchangeable.');
  check(current ? (run.status==='in_progress' && run.conclusion===null) || (run.status==='completed' && run.conclusion==='success') : run.status==='completed' && run.conclusion==='success','CI run is absent, pending or unsuccessful.');
  check(Number.isSafeInteger(run.run_attempt) && run.run_attempt>0,'CI run attempt missing.');
  const jobs=await read(`${base}/actions/runs/${runId}/attempts/${run.run_attempt}/jobs?per_page=100`);
  check(Array.isArray(jobs.jobs) && jobs.total_count===jobs.jobs.length && jobs.jobs.length<100,'Partial CI job listing refused.');
  for(const [name,steps] of Object.entries(requiredJobs)) {
    const matching=jobs.jobs.filter(j=>j.name===name);
    check(matching.length===1,`Mandatory CI job missing/duplicated: ${name}.`);
    const job=matching[0];
    check(job.run_id===Number(runId) && job.head_sha===sha && job.status==='completed' && job.conclusion==='success',`Mandatory CI job not successful: ${name}.`);
    for(const step of steps) {
      const matches=job.steps?.filter(s=>s.name===step)??[];
      check(matches.length===1 && matches[0].status==='completed' && matches[0].conclusion==='success',`Mandatory CI step missing, skipped or failed: ${step}.`);
    }
  }
  return run;
}
export async function verifyRelease({environment,sha,runId,read=githubReader(),git=gitRead,source=JSON.parse(readFileSync('firebase.json','utf8')),workflow=readFileSync(workflowPath),ci=false,context={},runtimeEnv}) {
  const branch=assertCleanCommit({sha,environment,git,ci,context});
  check(hash(workflow)===workflowSha256,'Local workflow differs from the reviewed release contract.');
  const pin=await read(`${base}/actions/variables/FIREBASE_CI_WORKFLOW_SHA256`);
  check(pin.name==='FIREBASE_CI_WORKFLOW_SHA256' && pin.value===workflowSha256,'External workflow approval absent or inconsistent.');
  const remote=await read(`${base}/git/ref/heads/${branch}`);
  check(remote.object?.type==='commit' && remote.object.sha===sha,'Release commit is not the current remote branch tip.');
  const definition=await read(`${base}/actions/workflows/${workflowFile}`);
  check(Number.isSafeInteger(definition.id) && definition.path===workflowPath && definition.state==='active','Trusted workflow unavailable.');
  const contents=await read(`${base}/contents/${workflowPath}?ref=${sha}`);
  check(contents.encoding==='base64' && typeof contents.content==='string' && hash(Buffer.from(contents.content,'base64'))===workflowSha256,'Remote workflow changed or suppresses required checks.');
  const run=await verifyCi({read,runId,sha,branch,workflowId:definition.id,current:ci,event:context.GITHUB_EVENT_NAME});
  if(ci && context.GITHUB_EVENT_NAME==='workflow_dispatch') {
    check(context.RELEASE_EXPECTED_SHA===sha && context.RELEASE_ENVIRONMENT===environment,'Dispatch commit/environment mismatch.');
    check(context.RELEASE_CI_RUN!==String(runId),'Dispatch must reference a previous completed push CI run.');
    await verifyCi({read,runId:context.RELEASE_CI_RUN,sha,branch,workflowId:definition.id});
  }
  const metadata=await read(`${base}/environments/${environment}`);
  const branches=await read(`${base}/environments/${environment}/deployment-branch-policies?per_page=100`);
  check(branches.total_count===branches.branch_policies?.length,'Partial environment branch policy listing refused.');
  validateEnvironmentProtection(environment,metadata,branches);
  if(environment==='producao') {
    check(metadata.can_admins_bypass===false,'Production environment must prevent approval bypass.');
    if(ci) {
      const history=await read(`${base}/actions/runs/${runId}/approvals`);
      check(Number.isSafeInteger(metadata.id) && Array.isArray(history),'Production approval history unavailable.');
      const relevant=history.filter(r=>r.environments?.some(e=>e.id===metadata.id));
      check(relevant.length>0,'Production requires actual approval of this run and environment.');
      check(run.run_attempt===1 && relevant.length===1,'Ambiguous or reused production approval; request a fresh workflow run.');
      const approval=relevant[0];
      check(run.actor?.login && run.triggering_actor?.login,'Production initiator identity missing.');
      check(approval.state==='approved' && approval.user?.login && ![run.actor?.login,run.triggering_actor?.login].includes(approval.user.login),'Production approval absent, rejected or self-approved.');
    }
  }
  const variables=await read(`${base}/environments/${environment}/variables?per_page=100`);
  check(Array.isArray(variables.variables) && variables.total_count===variables.variables.length && variables.variables.length<100,'Partial environment variables refused.');
  const values=Object.fromEntries(variables.variables.map(v=>[v.name,v.value]));
  const prepared=prepareDeploy(source,{...values,VITE_DEPLOY_ENVIRONMENT:environment});
  if(runtimeEnv)check(isDeepStrictEqual(prepareDeploy(source,{...runtimeEnv,VITE_DEPLOY_ENVIRONMENT:environment}),prepared),'Runtime target/config differs from the approved environment.');
  return {sha,branch,environment,runId:String(runId),workflowId:definition.id,project:prepared.project,sites:prepared.sites,prepared};
}
