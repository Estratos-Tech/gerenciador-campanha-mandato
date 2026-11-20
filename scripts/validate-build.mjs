// Compile-only fixture. It is never used by dev, Docker runtime or deployment.
import { spawnSync } from 'node:child_process';
import { fixtureWebConfig } from '../tests/fixtures/firebase-web-config.mjs';
const config=fixtureWebConfig();
const result=spawnSync('npm',['run','check:deploy'],{stdio:'inherit',env:{...process.env,VITE_DEPLOY_ENVIRONMENT:'homologacao',VITE_FIREBASE_CONFIG:JSON.stringify(config)}});
process.exit(result.status??1);
