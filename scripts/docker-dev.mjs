#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { readFile, writeFile, rm, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const project = 'demo-campanha-local';
const marker = '/tmp/campanha-demo-ready';
const configPath = '.docker-firebase.json';
const children = new Set();
let stopping = false;

// Do not inherit cloud credentials, Firebase deployment settings or host Vite overrides.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(?:GOOGLE_|GCLOUD_|CLOUDSDK_|FIREBASE_|FIRESTORE_|VITE_)/.test(key)));
Object.assign(env, {
  CI: 'true', FIREBASE_CLI_DISABLE_UPDATE_CHECK: 'true',
  GCLOUD_PROJECT: project, GOOGLE_CLOUD_PROJECT: project,
  FIREBASE_CONFIG: JSON.stringify({ projectId: project }),
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  // Fail credential discovery locally instead of consulting a metadata service.
  GCE_METADATA_HOST: '127.0.0.1:9',
});

function start(command, args) {
  const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', detached: true });
  children.add(child);
  child.once('exit', () => children.delete(child));
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} terminou (${signal ?? code}).`));
    });
  });
  // Background failures are handled by the supervising race below.
  done.catch(() => {});
  return { child, done };
}

async function shutdown() {
  stopping = true;
  await rm(marker, { force: true });
  for (const child of children) {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already exited */ }
  }
  const timer = setTimeout(() => {
    for (const child of children) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already exited */ }
    }
  }, 20000);
  timer.unref();
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { void shutdown(); });
}

async function probe() {
  const responses = await Promise.all([
    fetch(`http://127.0.0.1:9099/emulator/v1/projects/${project}/config`, { signal: AbortSignal.timeout(3000) }),
    fetch(`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/tenants?pageSize=1`, {
      headers: { Authorization: 'Bearer owner' }, signal: AbortSignal.timeout(3000),
    }),
    // A CORS preflight exercises function routing without invoking business operations.
    fetch(`http://127.0.0.1:5001/${project}/southamerica-east1/createPerson`, {
      method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5173', 'Access-Control-Request-Method': 'POST' },
      signal: AbortSignal.timeout(5000),
    }),
  ]);
  if (responses.some(response => !response.ok)) throw new Error('Emuladores ainda não estão prontos.');
}

async function waitUntilReady() {
  const deadline = Date.now() + 10 * 60 * 1000;
  while (!stopping && Date.now() < deadline) {
    try { await probe(); return; } catch { await delay(2000); }
  }
  throw new Error('Prazo de inicialização dos emuladores excedido ou encerramento solicitado.');
}

async function secretNames(directory) {
  const names = new Set();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      for (const name of await secretNames(path)) names.add(name);
    } else if (entry.name.endsWith('.ts')) {
      const source = await readFile(path, 'utf8');
      for (const match of source.matchAll(/defineSecret\(\s*['"]([A-Z_0-9]+)['"]\s*\)/g)) names.add(match[1]);
    }
  }
  return names;
}

async function main() {
  const mode = process.argv[2];
  if (mode === 'health') {
    await access(marker);
    await probe();
    return;
  }
  if (mode === 'frontend') {
    env.VITE_USE_EMULATORS = 'true';
    await start('node', ['node_modules/vite/bin/vite.js', '--config', 'vite.firebase.config.ts', '--host', '0.0.0.0', '--port', '5173', '--strictPort']).done;
    return;
  }
  if (mode !== 'emulators') throw new Error('Use emulators, frontend ou health.');
  await rm(marker, { force: true });
  // This config deliberately never reads firebase.json or .firebaserc (production).
  await writeFile(configPath, JSON.stringify({
    functions: [{ source: 'functions', codebase: 'default', runtime: 'nodejs22' }],
    firestore: { rules: 'firestore.rules', indexes: 'firestore.indexes.json' },
    emulators: {
      auth: { host: '0.0.0.0', port: 9099 },
      firestore: { host: '0.0.0.0', port: 8080 },
      functions: { host: '0.0.0.0', port: 5001 },
      ui: { enabled: true, host: '0.0.0.0', port: 4000 },
      hub: { host: '0.0.0.0', port: 4400 },
      logging: { host: '0.0.0.0', port: 4500 },
      singleProjectMode: true,
    },
  }, null, 2));
  // Empty local placeholders prevent Secret Manager lookups and interactive prompts.
  const names = await secretNames('functions/src');
  await writeFile('functions/.secret.local', [...names].sort().map(name => `${name}=`).join('\n') + '\n', { mode: 0o600 });
  const emulator = start('node', ['node_modules/firebase-tools/lib/bin/firebase.js', 'emulators:start', '--only', 'auth,firestore,functions', '--config', configPath, '--project', project, '--non-interactive']);
  const unexpectedExit = emulator.done.then(() => { throw new Error('Emuladores encerrados durante a inicialização.'); });
  await Promise.race([waitUntilReady(), unexpectedExit]);
  const seed = start('node', ['scripts/seed-dev.mjs']);
  const seedTimer = setTimeout(() => {
    try { process.kill(-seed.child.pid, 'SIGTERM'); } catch { /* already exited */ }
  }, 120000);
  try { await Promise.race([seed.done, unexpectedExit]); } finally { clearTimeout(seedTimer); }
  if (stopping) return;
  await writeFile(marker, project);
  console.log('\nDemo pronta: http://127.0.0.1:5173/painel — UI: http://127.0.0.1:4000');
  await emulator.done;
}

try {
  await main();
} catch (error) {
  if (!stopping) {
    console.error(error.message);
    process.exitCode = 1;
  }
} finally {
  // Health runs in a separate process and must never remove the readiness marker.
  if (process.argv[2] !== 'health') await shutdown();
}
