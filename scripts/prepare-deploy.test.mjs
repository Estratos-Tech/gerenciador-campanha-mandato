import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { prepareDeploy } from './prepare-deploy.mjs';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const project = firebaseEnvironments.homologacao.projectId;
const config = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const env = {
  FIREBASE_PROJECT_ID: project,
  GCP_WORKLOAD_IDENTITY_PROVIDER: 'projects/123/locations/global/workloadIdentityPools/example/providers/github',
  GCP_DEPLOY_SERVICE_ACCOUNT: 'backend-deploy@example.iam.gserviceaccount.com',
};

test('validates the actual backend config without requiring browser variables', () => {
  assert.equal(prepareDeploy(config, env), project);
});

test('rejects production, demo, other and unset project IDs', () => {
  for (const value of [firebaseEnvironments.producao.projectId, 'demo-campanha-bb', 'another-hml-project', undefined]) {
    assert.throws(() => prepareDeploy(config, { ...env, FIREBASE_PROJECT_ID: value }), /FIREBASE_PROJECT_ID|homologacao/);
  }
});

test('rejects missing or malformed federated identity configuration', () => {
  assert.throws(() => prepareDeploy(config, { ...env, GCP_WORKLOAD_IDENTITY_PROVIDER: '' }), /PROVIDER/);
  assert.throws(() => prepareDeploy(config, { ...env, GCP_WORKLOAD_IDENTITY_PROVIDER: 'external' }), /provider/);
  assert.throws(() => prepareDeploy(config, { ...env, GCP_DEPLOY_SERVICE_ACCOUNT: 'admin@example.com' }), /account/);
});

test('rejects Hosting and incomplete backend configuration', () => {
  for (const invalid of [{ ...config, hosting: [] }, { ...config, functions: [] }, { ...config, firestore: {} }]) {
    assert.throws(() => prepareDeploy(invalid, env), /backend/);
  }
});

test('workflow validates before authenticating and only deploys selected targets', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci-deploy.yml', import.meta.url), 'utf8');
  assert.match(workflow, /needs: \[validate, integration\]/);
  assert.match(workflow, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/developer'/);
  assert.ok(workflow.indexOf('node scripts/prepare-deploy.mjs') < workflow.indexOf('google-github-actions/auth@'));
  assert.match(workflow, /--config firebase\.json --only "\$targets" --non-interactive/);
});
