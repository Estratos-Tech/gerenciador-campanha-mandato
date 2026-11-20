import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { resolveFirebaseConfig } from '../lib/firebase-config.mjs';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const PRODUCTION_PROJECT = firebaseEnvironments.producao.projectId;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const requireValue = (env, key) => {
  const value = env[key];
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
    throw new Error(`${key} must be explicitly configured without surrounding whitespace`);
  }
  return value;
};
const parse = (value, key) => {
  try { return JSON.parse(value); } catch { throw new Error(`${key} must be valid JSON`); }
};

export function prepareFirebaseTarget(source, env) {
  const environment = requireValue(env, 'VITE_DEPLOY_ENVIRONMENT');
  if (!['homologacao', 'producao'].includes(environment)) throw new Error('Invalid deployment environment');
  const project = requireValue(env, 'FIREBASE_PROJECT_ID');
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || project.startsWith('demo-')) {
    throw new Error('Invalid deployment project ID');
  }
  if (environment === 'homologacao' && project === PRODUCTION_PROJECT) throw new Error('Homologacao cannot target production');
  if (environment === 'producao' && project !== PRODUCTION_PROJECT) throw new Error('Producao must target the known production project');
  const sites = parse(requireValue(env, 'FIREBASE_HOSTING_SITES'), 'FIREBASE_HOSTING_SITES');
  if (!Array.isArray(sites) || sites.length === 0 || sites.some((site) => typeof site !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(site)) || new Set(sites).size !== sites.length) {
    throw new Error('FIREBASE_HOSTING_SITES must be a nonempty JSON array of unique valid site IDs');
  }
  if (sites.some(site => !firebaseEnvironments[environment].hostingSites.includes(site))) throw new Error('Hosting sites must belong to the selected environment');
  let webConfig = parse(requireValue(env, 'FIREBASE_WEB_CONFIG'), 'FIREBASE_WEB_CONFIG');
  if (!object(webConfig) || webConfig.projectId !== project) throw new Error('Web config projectId must equal FIREBASE_PROJECT_ID');
  for (const key of ['apiKey', 'authDomain', 'appId']) {
    if (typeof webConfig[key] !== 'string' || !webConfig[key].trim() || /[\r\n]/.test(webConfig[key])) throw new Error(`Web config requires ${key}`);
  }
  // Enforce the frontend's host protections before building or authenticating,
  // rather than waiting for the deployed application to reject its config.
  webConfig = resolveFirebaseConfig({
    VITE_DEPLOY_ENVIRONMENT: environment,
    VITE_FIREBASE_CONFIG: JSON.stringify(webConfig),
  }).firebaseConfig;
  if (!object(source)) throw new Error('Firebase config must be an object');
  const entries = Array.isArray(source.hosting) ? source.hosting : [source.hosting];
  if (!entries.length || entries.some((entry) => !object(entry))) throw new Error('Missing Hosting configuration template');
  const templates = entries.map((entry) => {
    const template = structuredClone(entry);
    delete template.site;
    delete template.target;
    return template;
  });
  if (templates.some((template) => !isDeepStrictEqual(template, templates[0]))) throw new Error('Hosting templates differ; explicit template selection is required');
  return {
    config: { ...structuredClone(source), hosting: sites.map((site) => ({ ...structuredClone(templates[0]), site })) },
    project, sites, environment, webConfig,
  };
}

export function prepareDeploy(source, env) {
  const prepared = prepareFirebaseTarget(source, env);
  const { project } = prepared;
  const provider = requireValue(env, 'GCP_WORKLOAD_IDENTITY_PROVIDER');
  if (!/^projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(provider)) throw new Error('Invalid workload identity provider resource');
  const account = requireValue(env, 'GCP_DEPLOY_SERVICE_ACCOUNT');
  if (!/^[a-z0-9-]+@[a-z][a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(account)) throw new Error('Invalid deployment service account email');
  if (!provider.startsWith(`projects/${firebaseEnvironments[prepared.environment].projectNumber}/`)) throw new Error('Workload identity provider must belong to the selected project');
  if (!account.endsWith(`@${project}.iam.gserviceaccount.com`)) throw new Error('Deployment account must belong to the selected project');
  return prepared;
}

export function main(env = process.env) {
  const sha = env.GITHUB_SHA || 'local';
  if (!/^(?:[a-f0-9]{40}|local)$/.test(sha)) throw new Error('Invalid SHA');
  const prepared = prepareDeploy(JSON.parse(readFileSync('firebase.json', 'utf8')), env);
  writeFileSync('firebase.ci.json', `${JSON.stringify(prepared.config, null, 2)}\n`);
  if (env.GITHUB_ENV) {
    // Compact JSON keeps public config on one line; never export credentials or tokens.
    writeFileSync(env.GITHUB_ENV, `VITE_FIREBASE_CONFIG=${JSON.stringify(prepared.webConfig)}\n`, { flag: 'a' });
  }
  const summary = `Deployment prepared: ${prepared.environment}; SHA: ${sha}; project: ${prepared.project}; sites: ${prepared.sites.join(', ')}. Storage rules are included; no data or credentials are copied.\n`;
  console.log(summary.trim());
  if (env.GITHUB_STEP_SUMMARY) writeFileSync(env.GITHUB_STEP_SUMMARY, summary, { flag: 'a' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(`Deployment configuration rejected: ${error.message}`); process.exitCode = 1; }
}
