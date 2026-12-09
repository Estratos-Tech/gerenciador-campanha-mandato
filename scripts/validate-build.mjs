// Compile-only fixture. It is never used by dev, Docker runtime or deployment.
import { spawnSync } from 'node:child_process';
import { fixtureWebConfig, fixtureAppCheckSiteKey } from '../tests/fixtures/firebase-web-config.mjs';

const result = spawnSync('npm', ['run', 'check:deploy'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_DEPLOY_ENVIRONMENT: 'homologacao',
    VITE_FIREBASE_CONFIG: JSON.stringify(fixtureWebConfig()),
    VITE_APP_CHECK_SITE_KEY: fixtureAppCheckSiteKey,
  },
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
