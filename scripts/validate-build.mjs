// Compile-only fixture. It is never used by dev, Docker runtime or deployment.
import { spawnSync } from 'node:child_process';
import { fixtureWebConfig } from '../tests/fixtures/firebase-web-config.mjs';

const npmCli = process.env.npm_execpath;
const result = spawnSync(npmCli ? process.execPath : 'npm', npmCli ? [npmCli, 'run', 'check:deploy'] : ['run', 'check:deploy'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_DEPLOY_ENVIRONMENT: 'homologacao',
    VITE_FIREBASE_CONFIG: JSON.stringify(fixtureWebConfig()),
  },
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
