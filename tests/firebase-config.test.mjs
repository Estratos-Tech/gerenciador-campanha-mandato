import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFirebaseConfig } from '../lib/firebase-config.mjs';

const staging = { apiKey: 'public-key', authDomain: 'staging.firebaseapp.com', projectId: 'staging', appId: 'app-id' };
const resolve = (config = staging, env = {}) => resolveFirebaseConfig({ VITE_FIREBASE_CONFIG: JSON.stringify(config), ...env });

test('ordinary builds retain production fallback; local development uses fictitious emulator config', () => {
  const legacy = resolveFirebaseConfig({});
  assert.equal(legacy.firebaseConfig.projectId, 'campanha-ulissis-lima');
  assert.equal(legacy.useEmulators, false);
  const local = resolveFirebaseConfig({ DEV: true });
  assert.equal(local.useEmulators, true);
  assert.equal(local.firebaseConfig.projectId, 'demo-campanha-local');
  assert.match(local.firebaseConfig.apiKey, /^fake-/);
  assert.ok(!JSON.stringify(local).includes('campanha-ulissis-lima'));
  assert.equal(resolveFirebaseConfig({ DEV: true, VITE_USE_EMULATORS: 'false' }).firebaseConfig.projectId, legacy.firebaseConfig.projectId);
  assert.equal(resolve(staging, { DEV: true }).firebaseConfig.projectId, 'demo-campanha-local');
  assert.deepEqual(resolve(staging, { DEV: true, VITE_USE_EMULATORS: 'false' }).firebaseConfig, staging);
  const preview = resolveFirebaseConfig({}, '127.0.0.1');
  assert.equal(preview.useEmulators, true);
  assert.equal(preview.firebaseConfig.projectId, 'demo-campanha-local');
  assert.equal(resolveFirebaseConfig({ VITE_USE_EMULATORS: 'false' }, 'localhost').useEmulators, false);
});

test('deployments require explicit JSON even in dev and reject unknown/empty deployment labels', () => {
  for (const deployment of ['homologacao', 'producao']) {
    for (const raw of [undefined, '', '   ']) {
      assert.throws(() => resolveFirebaseConfig({ DEV: true, VITE_DEPLOY_ENVIRONMENT: deployment, VITE_FIREBASE_CONFIG: raw }), /required/);
    }
  }
  for (const label of ['', 'production', 'homologação', ' homologacao']) {
    assert.throws(() => resolve(staging, { VITE_DEPLOY_ENVIRONMENT: label }), /VITE_DEPLOY_ENVIRONMENT/);
  }
});

test('JSON must be an object with required nonempty strings and valid optional strings', () => {
  for (const raw of ['', '{', 'null', '[]', 'true', '42', '"text"']) {
    assert.throws(() => resolveFirebaseConfig({ VITE_FIREBASE_CONFIG: raw }), /VITE_FIREBASE_CONFIG/);
  }
  for (const key of ['apiKey', 'authDomain', 'projectId', 'appId']) {
    const missing = { ...staging };
    delete missing[key];
    assert.throws(() => resolve(missing), new RegExp(key));
    for (const value of ['', '  ', null, 123, {}, []]) {
      assert.throws(() => resolve({ ...staging, [key]: value }), new RegExp(key));
    }
  }
  for (const key of ['storageBucket', 'messagingSenderId']) {
    for (const value of ['', '  ', null, 123, {}, []]) {
      assert.throws(() => resolve({ ...staging, [key]: value }), new RegExp(key));
    }
  }
  assert.deepEqual(resolve({ ...staging, apiKey: ' public-key ', ignored: 'value' }).firebaseConfig, staging);
});

test('homologacao never uses production project, auth domains or storage buckets', () => {
  const env = { VITE_DEPLOY_ENVIRONMENT: 'homologacao', DEV: true, VITE_USE_EMULATORS: 'true' };
  const result = resolve(staging, env);
  assert.deepEqual(result.firebaseConfig, staging);
  assert.equal(result.useEmulators, false);
  assert.equal(result.firebaseConfig.storageBucket, undefined);
  assert.throws(() => resolve({ ...staging, projectId: ' campanha-ulissis-lima ' }, env), /homologacao/);
  for (const host of ['campanha-ulissis-lima.firebaseapp.com', 'campanha-ulissis-lima.web.app', 'campanha-ulissis-lima.firebasestorage.app', 'campanha-ulissis-lima.appspot.com']) {
    for (const key of ['authDomain', 'storageBucket']) {
      for (const value of [host, `HTTPS://${host.toUpperCase()}/`, `gs://${host}/`, `sub.${host}`]) {
        assert.throws(() => resolve({ ...staging, [key]: value }, env), /homologacao/);
      }
    }
  }
});

test('producao requires the known production project and ignores emulator flags', () => {
  const env = { VITE_DEPLOY_ENVIRONMENT: 'producao', DEV: true, VITE_USE_EMULATORS: 'true' };
  assert.throws(() => resolve(staging, env), /producao must target/);
  const production = resolveFirebaseConfig({}).firebaseConfig;
  const result = resolve(production, env);
  assert.deepEqual(result.firebaseConfig, production);
  assert.equal(result.useEmulators, false);
});
