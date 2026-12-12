import { firebaseEnvironments } from './firebase-environments.mjs';
import {assistantEmulatorConfig} from './assistant-emulator-config.mjs';

export function isLocalHostname(hostname = '') {
  const host = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./.test(host);
}

/** Resolve only explicit, remote Firebase configuration. No production fallback. */
export function resolveFirebaseConfig(env, hostname = '') {
  if(env.VITE_ASSISTANT_EMULATOR!==undefined&&env.VITE_ASSISTANT_EMULATOR!=='false'){
    let config;try{config=JSON.parse(env.VITE_FIREBASE_CONFIG);}catch{throw Error('Explicit local assistant configuration required.');}
    if(env.VITE_ASSISTANT_EMULATOR!=='true'||env.DEV!==true||hostname!=='127.0.0.1'||env.VITE_DEPLOY_ENVIRONMENT&&env.VITE_DEPLOY_ENVIRONMENT!=='homologacao'||env.VITE_USE_EMULATORS&&env.VITE_USE_EMULATORS!=='false'||!config||Object.keys(config).length!==Object.keys(assistantEmulatorConfig).length||Object.entries(assistantEmulatorConfig).some(([key,value])=>config[key]!==value))throw Error('Assistant emulators require explicit development mode, loopback and the fixed demo project.');
    return {firebaseConfig:{...assistantEmulatorConfig},environment:'emulador-local',useEmulators:true};
  }
  const environment = env.VITE_DEPLOY_ENVIRONMENT ?? 'homologacao';
  const target = firebaseEnvironments[environment];
  if (!Object.hasOwn(firebaseEnvironments, environment)) {
    throw new Error('VITE_DEPLOY_ENVIRONMENT must be homologacao or producao.');
  }
  if ((env.DEV === true || isLocalHostname(hostname)) && environment !== 'homologacao') {
    throw new Error('Local development must use remote homologacao, never producao.');
  }
  if (env.VITE_USE_EMULATORS !== undefined && env.VITE_USE_EMULATORS !== 'false') {
    throw new Error('Firebase emulators are not supported by the application.');
  }
  const raw = env.VITE_FIREBASE_CONFIG;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('VITE_FIREBASE_CONFIG JSON is required; configure the remote Firebase web app.');
  }
  let config;
  try { config = JSON.parse(raw); } catch { throw new Error('VITE_FIREBASE_CONFIG must be valid JSON.'); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('VITE_FIREBASE_CONFIG must be a JSON object.');
  }
  const fields = ['apiKey', 'authDomain', 'projectId', 'appId', 'storageBucket', 'messagingSenderId'];
  for (const field of fields) {
    if (typeof config[field] !== 'string' || !config[field].trim() || /[\r\n]/.test(config[field])) {
      throw new Error(`VITE_FIREBASE_CONFIG.${field} must be a nonempty string.`);
    }
  }
  config = Object.fromEntries(fields.map(field => [field, config[field].trim()]));
  if (config.projectId !== target.projectId) {
    throw new Error(`${environment} must target Firebase project ${target.projectId}.`);
  }
  if (config.authDomain !== `${target.projectId}.firebaseapp.com`) {
    throw new Error(`${environment} authDomain must belong to its Firebase project.`);
  }
  if (![`${target.projectId}.firebasestorage.app`, `${target.projectId}.appspot.com`].includes(config.storageBucket)) {
    throw new Error(`${environment} storageBucket must belong to its Firebase project.`);
  }
  if (config.messagingSenderId !== target.projectNumber || !config.appId.startsWith(`1:${target.projectNumber}:web:`) ||
      !/^1:\d+:web:[a-zA-Z0-9]+$/.test(config.appId)) {
    throw new Error(`${environment} appId and messagingSenderId must belong to its Firebase project.`);
  }
  return { firebaseConfig: config, environment, useEmulators: false };
}

/** Public metadata only: bind the opaque Auth API key to the selected project. */
export async function verifyFirebaseAuthProject(config, request = fetch) {
  const url = new URL('https://identitytoolkit.googleapis.com/v1/projects');
  url.searchParams.set('key', config.apiKey);
  const response = await request(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Remote Firebase Auth configuration is unavailable (HTTP ${response.status}).`);
  const metadata = await response.json();
  if (String(metadata.projectId) !== config.messagingSenderId) {
    throw new Error('Firebase Auth API key belongs to a different project; configuration rejected.');
  }
}
