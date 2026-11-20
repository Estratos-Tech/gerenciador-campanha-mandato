import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function validateEnvironmentProtection(environment, metadata, branches) {
  const branch=environment==='producao'?'main':environment==='homologacao'?'developer':null;
  if(!branch)throw new Error('Unknown GitHub environment.');
  if(!metadata?.deployment_branch_policy?.custom_branch_policies || metadata.deployment_branch_policy.protected_branches)throw new Error('Configure explicit deployment branch policies for this environment.');
  const policies=branches?.branch_policies;
  if(!Array.isArray(policies) || policies.length!==1 || policies[0].name!==branch || (policies[0].type && policies[0].type!=='branch'))throw new Error(`Only branch ${branch} may deploy to ${environment}.`);
  if(environment==='producao') {
    const review=metadata.protection_rules?.find(rule=>rule.type==='required_reviewers');
    if(!review?.reviewers?.length || review.prevent_self_review!==true)throw new Error('Production requires reviewers and prevention of self-review.');
  }
  return branch;
}

export async function checkGitHubEnvironment(env=process.env, request=fetch) {
  const environment=env.VITE_DEPLOY_ENVIRONMENT;
  const expected=environment==='producao'?'refs/heads/main':environment==='homologacao'?'refs/heads/developer':null;
  if(env.GITHUB_ACTIONS!=='true' || env.GITHUB_EVENT_NAME!=='push' || env.GITHUB_REF!==expected || !expected || !env.GITHUB_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY??''))throw new Error('Deployment requires a trusted push and a GitHub token for environment verification.');
  const base=`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/environments/${environment}`;
  const read=async url=>{
    const response=await request(url,{headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${env.GITHUB_TOKEN}`,'X-GitHub-Api-Version':'2022-11-28'}});
    if(!response.ok)throw new Error(`GitHub environment protection could not be verified (HTTP ${response.status}).`);
    return response.json();
  };
  const metadata=await read(base);
  const branches=await read(base+'/deployment-branch-policies?per_page=100');
  validateEnvironmentProtection(environment,metadata,branches);
  console.log(`GitHub environment and branch protection verified: ${environment}.`);
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  checkGitHubEnvironment().catch(error=>{console.error(error.message);process.exitCode=1;});
}
