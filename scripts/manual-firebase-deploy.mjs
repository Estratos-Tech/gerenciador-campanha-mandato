import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';
import { firebaseDeployTargets } from './firebase-deploy-targets.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status ?? 'unknown'}.`);
}

function deploy(environment, flag, extra) {
  if (!Object.hasOwn(firebaseEnvironments, environment) || extra !== undefined ||
      (flag !== undefined && flag !== '--functions-only')) {
    throw new Error('Usage: node scripts/manual-firebase-deploy.mjs homologacao|producao [--functions-only]');
  }

  const project = firebaseEnvironments[environment].projectId;
  run('npm', ['run', 'functions:build']);
  const targets = firebaseDeployTargets(require('../functions/lib/index.js'), { functionsOnly: flag === '--functions-only' });
  console.log(`Deploying ${flag ? 'named Functions' : 'named Functions, Firestore rules and indexes'} to ${project}.`);
  run('npm', ['exec', 'firebase', '--', 'deploy', '--project', project, '--config', 'firebase.json', '--only', targets, '--interactive']);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    deploy(process.argv[2], process.argv[3], process.argv[4]);
  } catch (error) {
    console.error(`Manual deploy stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
