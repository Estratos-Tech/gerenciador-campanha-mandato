import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepareDeploy } from './prepare-deploy.mjs';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const source = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const environment = (production = false) => {
  const deployment = production ? 'producao' : 'homologacao';
  const target = firebaseEnvironments[deployment];
  const project = target.projectId;
  return {
    VITE_DEPLOY_ENVIRONMENT: deployment,
    FIREBASE_PROJECT_ID: project,
    FIREBASE_HOSTING_SITES: '["explicit-site-one","explicit-site-two"]',
    FIREBASE_APP_CHECK_SITE_KEY: 'public-app-check-site-key-for-tests',
    FIREBASE_WEB_CONFIG: JSON.stringify({
      projectId: project,
      apiKey: 'public-api-key',
      authDomain: `${project}.firebaseapp.com`,
      appId: `1:${target.projectNumber}:web:abc`,
      storageBucket: `${project}.firebasestorage.app`,
      messagingSenderId: target.projectNumber,
    }),
    GCP_WORKLOAD_IDENTITY_PROVIDER: `projects/${target.projectNumber}/locations/global/workloadIdentityPools/github/providers/github`,
    GCP_DEPLOY_SERVICE_ACCOUNT: `deploy@${project}.iam.gserviceaccount.com`,
  };
};

for (const production of [false, true]) {
  test(`prepares ${production ? 'production' : 'homologacao'} with explicit sites and unchanged template`, () => {
    const original = structuredClone(source);
    const result = prepareDeploy(source, environment(production));
    assert.deepEqual(result.sites, ['explicit-site-one', 'explicit-site-two']);
    assert.equal(result.appCheckSiteKey, environment(production).FIREBASE_APP_CHECK_SITE_KEY);
    assert.equal(result.config.hosting.length, 2);
    const template = structuredClone(source.hosting[0]);
    delete template.site;
    for (const [index, hosting] of result.config.hosting.entries()) {
      assert.deepEqual(hosting, { ...template, site: result.sites[index] });
      assert.equal(hosting.target, undefined);
    }
    for (const key of ['functions', 'firestore', 'storage']) assert.deepEqual(result.config[key], source[key]);
    assert.deepEqual(source, original);
  });
}

for (const key of Object.keys(environment())) {
  test(`rejects missing ${key}`, () => {
    const env = environment();
    delete env[key];
    assert.throws(() => prepareDeploy(source, env));
  });
}

const invalidCases = [
  ['unknown environment', { VITE_DEPLOY_ENVIRONMENT: 'staging' }],
  ['homologacao production project', { ...environment(true), VITE_DEPLOY_ENVIRONMENT: 'homologacao' }],
  ['production unknown project', { VITE_DEPLOY_ENVIRONMENT: 'producao' }],
  ['project mismatch', { FIREBASE_WEB_CONFIG: JSON.stringify({ projectId: 'different-project' }) }],
  ['bad web JSON', { FIREBASE_WEB_CONFIG: '{broken' }],
  ['web array', { FIREBASE_WEB_CONFIG: '[]' }],
  ['missing web fields', { FIREBASE_WEB_CONFIG: '{"projectId":"campanha-homologacao"}' }],
  ['empty sites', { FIREBASE_HOSTING_SITES: '[]' }],
  ['duplicate sites', { FIREBASE_HOSTING_SITES: '["same","same"]' }],
  ['site object', { FIREBASE_HOSTING_SITES: '{}' }],
  ['invalid sites JSON', { FIREBASE_HOSTING_SITES: 'not-json' }],
  ['site injection', { FIREBASE_HOSTING_SITES: '["site\\nother"]' }],
  ['non-string site', { FIREBASE_HOSTING_SITES: '[123]' }],
  ['invalid project', { FIREBASE_PROJECT_ID: '--project' }],
  ['demo project', { FIREBASE_PROJECT_ID: 'demo-campanha-local' }],
  ['invalid provider', { GCP_WORKLOAD_IDENTITY_PROVIDER: 'provider' }],
  ['invalid account', { GCP_DEPLOY_SERVICE_ACCOUNT: 'not-an-email' }],
  ['blank App Check key', { FIREBASE_APP_CHECK_SITE_KEY: ' ' }],
  ['short App Check key', { FIREBASE_APP_CHECK_SITE_KEY: 'short' }],
  ['App Check env injection', { FIREBASE_APP_CHECK_SITE_KEY: 'public-site-key-for-test\nOTHER=value' }],
];
for (const [name, patch] of invalidCases) {
  test(`rejects ${name}`, () => assert.throws(() => prepareDeploy(source, { ...environment(), ...patch })));
}

for (const field of ['authDomain', 'storageBucket']) {
  for (const host of [
    'campanha-ulissis-lima.firebaseapp.com',
    'campanha-ulissis-lima.web.app',
    'campanha-ulissis-lima.firebasestorage.app',
    'campanha-ulissis-lima.appspot.com',
    'HTTPS://CAMPANHA-ULISSIS-LIMA.FIREBASEAPP.COM./path',
    'gs://campanha-ulissis-lima.appspot.com',
    'sub.campanha-ulissis-lima.firebaseapp.com',
  ]) {
    test(`rejects homologacao production ${field}: ${host}`, () => {
      const env = environment();
      const config = { ...JSON.parse(env.FIREBASE_WEB_CONFIG), [field]: host };
      env.FIREBASE_WEB_CONFIG = JSON.stringify(config);
      assert.throws(() => prepareDeploy(source, env), /homologacao/);
    });
  }
}

test('rejects divergent Hosting templates rather than silently losing settings', () => {
  const changed = structuredClone(source);
  changed.hosting[1].public = 'different-build';
  assert.throws(() => prepareDeploy(changed, environment()), /templates differ/);
});

test('accepts object Hosting template, removes target, and rejects missing template', () => {
  const config = { ...source, hosting: { ...source.hosting[0], target: 'old-target' } };
  assert.equal(prepareDeploy(config, environment()).config.hosting[0].target, undefined);
  assert.throws(() => prepareDeploy({ ...source, hosting: [] }, environment()));
  assert.throws(() => prepareDeploy({ ...source, hosting: undefined }, environment()));
});

test('CLI generates config, exports compact public config, and logs only safe summary', () => {
  const directory = mkdtempSync(join(tmpdir(), 'prepare-deploy-'));
  try {
    writeFileSync(join(directory, 'firebase.json'), JSON.stringify(source));
    const env = { ...process.env, ...environment(), GITHUB_SHA: 'a'.repeat(40), GITHUB_ENV: join(directory, 'env'), GITHUB_STEP_SUMMARY: join(directory, 'summary') };
    const script = fileURLToPath(new URL('./prepare-deploy.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [script], { cwd: directory, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(readFileSync(join(directory, 'firebase.ci.json'), 'utf8')).hosting[0].site, 'explicit-site-one');
    assert.equal(readFileSync(env.GITHUB_ENV, 'utf8'), `VITE_FIREBASE_CONFIG=${env.FIREBASE_WEB_CONFIG}\nVITE_APP_CHECK_SITE_KEY=${env.FIREBASE_APP_CHECK_SITE_KEY}\n`);
    assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /Storage is excluded/);
    assert.match(result.stdout, new RegExp(env.GITHUB_SHA));
    assert.doesNotMatch(result.stdout, /public-api-key|public-app-check-site-key-for-tests|gserviceaccount|workloadIdentityPools/);
    // JSON whitespace and embedded newlines must not create workflow env entries.
    const config = { ...JSON.parse(env.FIREBASE_WEB_CONFIG), extra: '\nINJECTED=value\n' };
    writeFileSync(env.GITHUB_ENV, '');
    const pretty = spawnSync(process.execPath, [script], {
      cwd: directory,
      env: { ...env, FIREBASE_WEB_CONFIG: JSON.stringify(config, null, 2) },
      encoding: 'utf8',
    });
    assert.equal(pretty.status, 0, pretty.stderr);
    assert.equal(readFileSync(env.GITHUB_ENV, 'utf8'), `VITE_FIREBASE_CONFIG=${JSON.stringify(config)}\nVITE_APP_CHECK_SITE_KEY=${env.FIREBASE_APP_CHECK_SITE_KEY}\n`);
    rmSync(join(directory, 'firebase.ci.json'));
    const failed = spawnSync(process.execPath, [script], { cwd: directory, env: { ...env, FIREBASE_PROJECT_ID: '' }, encoding: 'utf8' });
    assert.equal(failed.status, 1);
    assert.throws(() => readFileSync(join(directory, 'firebase.ci.json')));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('workflow passes the environment public App Check key through the validated preflight before build', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci-deploy.yml', import.meta.url), 'utf8');
  assert.match(workflow, /FIREBASE_APP_CHECK_SITE_KEY:\s*\$\{\{ vars\.FIREBASE_APP_CHECK_SITE_KEY \}\}/);
  assert.ok(workflow.indexOf('run: node scripts/prepare-deploy.mjs') < workflow.indexOf('run: npm run check:deploy'));
  assert.doesNotMatch(workflow, /FIREBASE_APPCHECK_DEBUG_TOKEN|APP_CHECK_DEBUG_TOKEN/);
});
