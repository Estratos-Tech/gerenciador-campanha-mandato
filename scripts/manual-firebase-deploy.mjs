import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { resolveFirebaseConfig } from '../lib/firebase-config.mjs';
import { resolveAppCheckSiteKey } from '../lib/firebase-app-check-config.mjs';

const root = resolve(import.meta.dirname, '..');
const deployments = {
  homologacao: {
    project: 'campanha-ulissis-lima-hml',
    webConfig: 'HOMOLOG_FIREBASE_WEB_CONFIG',
    allowedSites: ['campanha-ulissis-lima-hml', 'gerenciador-campanha-hml'],
  },
  producao: {
    project: 'campanha-ulissis-lima',
    webConfig: 'PROD_FIREBASE_WEB_CONFIG',
    allowedSites: ['campanha-ulissis-lima', 'gerenciador-campanha-mandato'],
  },
};

function required(env, key) {
  const value = env[key];
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
    throw new Error(`${key} must be explicitly set in the environment file or shell.`);
  }
  return value;
}

function parseJson(value, key) {
  try { return JSON.parse(value); } catch { throw new Error(`${key} must be valid JSON.`); }
}

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status ?? 'unknown'}.`);
}

function prepareFirebaseConfig(environment, deployment, env) {
  const source = parseJson(readFileSync(resolve(root, 'firebase.json'), 'utf8'), 'firebase.json');
  const entries = Array.isArray(source.hosting) ? source.hosting : [source.hosting];
  if (!entries.length || entries.some(entry => !entry || typeof entry !== 'object' || Array.isArray(entry))) {
    throw new Error('firebase.json must contain Hosting configuration.');
  }
  const templates = entries.map(entry => {
    const template = structuredClone(entry);
    delete template.site;
    delete template.target;
    return template;
  });
  if (templates.some(template => !isDeepStrictEqual(template, templates[0]))) {
    throw new Error('Hosting templates differ; manual deploy requires an explicit template review.');
  }

  const sites = parseJson(required(env, 'FIREBASE_HOSTING_SITES'), 'FIREBASE_HOSTING_SITES');
  if (!Array.isArray(sites) || sites.length === 0 || new Set(sites).size !== sites.length ||
      sites.some(site => typeof site !== 'string' || !deployment.allowedSites.includes(site))) {
    throw new Error(`FIREBASE_HOSTING_SITES must be a nonempty unique subset of the approved ${environment} sites.`);
  }
  return { ...source, hosting: sites.map(site => ({ ...structuredClone(templates[0]), site })) };
}

export function deploy(environment, env = process.env) {
  const deployment = deployments[environment];
  if (!deployment) throw new Error('Usage: node scripts/manual-firebase-deploy.mjs homologacao|producao');

  const webConfig = parseJson(required(env, deployment.webConfig), deployment.webConfig);
  if (!webConfig || typeof webConfig !== 'object' || Array.isArray(webConfig) || webConfig.projectId !== deployment.project) {
    throw new Error(`${deployment.webConfig} must identify ${deployment.project}.`);
  }
  const appCheckSiteKey = resolveAppCheckSiteKey(required(env, 'VITE_APP_CHECK_SITE_KEY'));
  const firebaseEnv = {
    ...env,
    VITE_DEPLOY_ENVIRONMENT: environment,
    VITE_FIREBASE_CONFIG: JSON.stringify(webConfig),
    VITE_APP_CHECK_SITE_KEY: appCheckSiteKey,
  };
  resolveFirebaseConfig({ ...firebaseEnv, DEV: false });

  const config = prepareFirebaseConfig(environment, deployment, env);
  const configPath = resolve(root, `firebase.manual-${environment}.json`);
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, { flag: 'w' });

  try {
    console.log(`Building for ${environment} (${deployment.project}).`);
    run('npm', ['run', 'check:deploy'], firebaseEnv);

    const targetsResult = spawnSync(process.execPath, ['scripts/firebase-deploy-targets.mjs'], {
      cwd: root,
      env: firebaseEnv,
      encoding: 'utf8',
    });
    if (targetsResult.error) throw targetsResult.error;
    if (targetsResult.status !== 0 || !targetsResult.stdout.trim()) {
      throw new Error('Could not derive explicit deployment targets from compiled Functions.');
    }

    console.log(`Deploying Hosting, Functions, Firestore rules and indexes to ${deployment.project}.`);
    run('npm', [
      'exec', 'firebase', '--', 'deploy',
      '--project', deployment.project,
      '--config', configPath,
      '--only', targetsResult.stdout.trim(),
      '--interactive',
    ], firebaseEnv);
  } finally {
    if (existsSync(configPath)) unlinkSync(configPath);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { deploy(process.argv[2]); }
  catch (error) { console.error(`Manual deploy stopped: ${error.message}`); process.exitCode = 1; }
}
