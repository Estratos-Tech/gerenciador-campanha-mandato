import {readFileSync,writeFileSync,readdirSync,lstatSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {hash,assertCleanCommit,verifyRelease,githubReader,gitRead} from './release-gate.mjs';
import {isDeepStrictEqual} from 'node:util';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {assertPublisherIdentity} from './release-identity.mjs';

export function artifactIdentity({root=process.cwd(),release,webConfig}) {
  const config=JSON.parse(readFileSync(join(root,'firebase.ci.json'),'utf8'));
  if(!isDeepStrictEqual(config,release.prepared.config))throw Error('Generated Firebase config differs from the approved destination.');
  if(!isDeepStrictEqual(JSON.parse(webConfig??'null'),release.prepared.webConfig))throw Error('Build public config differs from the approved environment.');
  if(!Array.isArray(config.functions)||config.functions.length!==1||config.functions[0].source!=='functions'||config.functions[0].runtime!=='nodejs22'||config.functions[0].codebase!=='default'||!Array.isArray(config.hosting)||config.hosting.some(h=>h.public!=='firebase-dist')||config.firestore?.rules!=='firestore.rules'||config.firestore?.indexes!=='firestore.indexes.json'||config.storage?.rules!=='storage.rules')throw Error('Unsupported deployment input layout.');
  const files=[];
  function add(path) {
    const stat=lstatSync(path),name=relative(root,path).replaceAll('\\','/');
    if(stat.isSymbolicLink())throw Error('Release input symlink refused.');
    if(stat.isDirectory())for(const child of readdirSync(path).sort()) {
      if(name==='functions' && child==='node_modules')continue;
      add(join(path,child));
    }else if(stat.isFile())files.push([name,stat.mode&0o777,hash(readFileSync(path))]);
    else throw Error('Unsupported release input.');
  }
  for(const path of ['firebase-dist','functions','firebase.ci.json','firestore.rules','firestore.indexes.json','storage.rules'])add(join(root,path));
  if(!files.some(([p])=>p==='firebase-dist/painel.html')||!files.some(([p])=>p==='functions/lib/index.js'))throw Error('Compiled release output missing.');
  return {version:1,sha:release.sha,environment:release.environment,project:release.project,sites:release.sites,webConfigSha256:hash(JSON.stringify(release.prepared.webConfig)),inputsSha256:hash(JSON.stringify(files.sort())),fileCount:files.length};
}
export async function protectedFirebaseDeploy({env=process.env,git=gitRead,verify=verifyRelease,identity=artifactIdentity,readManifest=()=>JSON.parse(readFileSync('.firebase-release-manifest.json','utf8')),validateIdentity=assertPublisherIdentity,execute}={}) {
  const options={environment:env.VITE_DEPLOY_ENVIRONMENT,sha:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,git,ci:true,context:env,runtimeEnv:env};
  const release=await verify(options);
  const manifest=readManifest();
  if(manifest.sha!==release.sha || manifest.environment!==release.environment || manifest.project!==release.project || !isDeepStrictEqual(manifest.sites,release.sites))throw Error('Artifact destination or source commit mismatch.');
  if(!isDeepStrictEqual(manifest,identity({release,webConfig:env.VITE_FIREBASE_CONFIG})))throw Error('Release artifact/config/commit changed after build.');
  assertCleanCommit({environment:release.environment,sha:release.sha,git,ci:true,context:env});
  validateIdentity(env);
  const args=['node_modules/firebase-tools/lib/bin/firebase.js','deploy','--project',release.project,'--config','firebase.ci.json','--only','hosting,functions,firestore:rules,firestore:indexes,storage','--non-interactive'];
  // The GitHub read credential authorizes the gate, not the Firebase process.
  const publisherEnv={...env,FIREBASE_DEBUG_PATH:'/dev/null'};
  delete publisherEnv.RELEASE_GITHUB_READ_TOKEN;
  const processOptions={env:publisherEnv,stdio:'inherit'};
  if(execute)await execute(args,processOptions);
  else {
    const result=spawnSync(process.execPath,args,processOptions);
    if(result.status!==0)throw Error('Firebase publication failed; inspect partial resource state before retrying.');
  }
  return {sha:release.sha,project:release.project,published:true};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const env=process.env;
  const options={environment:env.VITE_DEPLOY_ENVIRONMENT,sha:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,ci:true,context:env,runtimeEnv:env,read:githubReader(env)};
  (async()=>{
    if(process.argv[2]==='capture') {
      const release=await verifyRelease(options);
      writeFileSync('.firebase-release-manifest.json',JSON.stringify(artifactIdentity({release,webConfig:env.VITE_FIREBASE_CONFIG}),null,2)+'\n');
    }else if(process.argv[2]==='verify')await verifyRelease(options);
    else if(process.argv[2]==='publish')await protectedFirebaseDeploy({env});
    else throw Error('Explicit release artifact command required.');
  })().catch(error=>{console.error(error.message);process.exitCode=1;});
}
