import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {gitRead,verifyRelease,assertCleanCommit} from './release-gate.mjs';
import {repository,workflowFile} from './release-policy.mjs';

export async function requestDeployment(args,{git=gitRead,verify=verifyRelease,dispatch}={}) {
  if(args.length!==2 || !/^--environment=(homologacao|producao)$/.test(args[0]) || !/^--ci-run=\d+$/.test(args[1]))throw Error('Use npm run deploy -- --environment=homologacao|producao --ci-run=POST_MERGE_PUSH_RUN_ID');
  const environment=args[0].split('=')[1],runId=args[1].split('=')[1],sha=git(['rev-parse','HEAD']);
  const release=await verify({environment,sha,runId,git});
  assertCleanCommit({environment,sha,git});
  const payload={ref:release.branch,inputs:{expected_sha:sha,environment,ci_run:runId}};
  if(dispatch)await dispatch(payload);
  else {
    const r=spawnSync('gh',['api','--method','POST',`/repos/${repository}/actions/workflows/${workflowFile}/dispatches`,'--input','-'],{input:JSON.stringify(payload),encoding:'utf8',timeout:30000});
    if(r.status!==0)throw Error('Deployment dispatch failed or outcome unknown; inspect Actions before retrying.');
  }
  return {sha,environment,branch:release.branch,requested:true,published:false};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  requestDeployment(process.argv.slice(2)).then(r=>console.log(`Publication requested for ${r.environment}, commit ${r.sha}. Follow the protected Actions run; this command does not report deployment success.`)).catch(error=>{console.error(error.message);process.exitCode=1;});
}
