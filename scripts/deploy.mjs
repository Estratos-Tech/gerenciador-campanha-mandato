import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { prepareFirebaseTarget } from './prepare-deploy.mjs';

try {
  const args=process.argv.slice(2);
  if(args.length!==1 || !/^--environment=(homologacao|producao)$/.test(args[0]))throw new Error('Use npm run deploy -- --environment=homologacao|producao with explicit FIREBASE_PROJECT_ID, FIREBASE_HOSTING_SITES and FIREBASE_WEB_CONFIG.');
  const environment=args[0].split('=')[1];
  const prepared=prepareFirebaseTarget(JSON.parse(readFileSync('firebase.json','utf8')),{...process.env,VITE_DEPLOY_ENVIRONMENT:environment});
  writeFileSync('firebase.ci.json',JSON.stringify(prepared.config,null,2)+'\n');
  const env={...process.env,VITE_DEPLOY_ENVIRONMENT:environment,VITE_FIREBASE_CONFIG:JSON.stringify(prepared.webConfig)};
  const build=spawnSync('npm',['run','check:deploy'],{stdio:'inherit',env});
  if(build.status!==0)process.exit(build.status??1);
  const deploy=spawnSync(process.execPath,['node_modules/firebase-tools/lib/bin/firebase.js','deploy','--project',prepared.project,'--config','firebase.ci.json','--only','hosting,functions,firestore:rules,firestore:indexes,storage','--non-interactive'],{stdio:'inherit',env});
  process.exit(deploy.status??1);
} catch(error) {console.error(error.message);process.exitCode=1;}
