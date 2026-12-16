import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

function requireValue(env, key) {
  const value = env[key];
  if (typeof value !== 'string' || !value || value.trim() !== value) {
    throw new Error(`${key} must be explicitly configured without surrounding whitespace`);
  }
  return value;
}

export function prepareDeploy(source, env) {
  const project = requireValue(env, 'FIREBASE_PROJECT_ID');
  if (project !== firebaseEnvironments.homologacao.projectId) {
    throw new Error('Automatic deployment must target the registered homologacao project');
  }

  const provider = requireValue(env, 'GCP_WORKLOAD_IDENTITY_PROVIDER');
  if (!/^projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(provider)) {
    throw new Error('Invalid workload identity provider resource');
  }

  const account = requireValue(env, 'GCP_DEPLOY_SERVICE_ACCOUNT');
  if (!/^[a-z0-9-]+@[a-z][a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(account)) {
    throw new Error('Invalid deployment service account email');
  }

  if (!Array.isArray(source?.functions) || !source.functions.some((entry) => entry?.source === 'functions') ||
      source.firestore?.rules !== 'firestore.rules' || source.firestore?.indexes !== 'firestore.indexes.json' ||
      Object.hasOwn(source, 'hosting')) {
    throw new Error('Firebase configuration must declare the backend and omit Hosting');
  }

  return project;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const project = prepareDeploy(JSON.parse(readFileSync('firebase.json', 'utf8')), process.env);
    console.log(`Backend deployment validated for ${project}.`);
  } catch (error) {
    console.error(`Deployment configuration rejected: ${error.message}`);
    process.exitCode = 1;
  }
}
