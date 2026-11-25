import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLocalHostname, resolveFirebaseConfig, verifyFirebaseAuthProject } from '../lib/firebase-config.mjs';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const configFor = (environment) => {
  const { projectId, projectNumber } = firebaseEnvironments[environment];
  return {
    apiKey: 'unit-test-public-key',
    projectId,
    authDomain: `${projectId}.firebaseapp.com`,
    storageBucket: `${projectId}.firebasestorage.app`,
    messagingSenderId: projectNumber,
    appId: `1:${projectNumber}:web:fixture`,
  };
};
const resolve = (environment = 'homologacao', patch = {}, config = configFor(environment), hostname = '') => resolveFirebaseConfig({
  VITE_DEPLOY_ENVIRONMENT: environment,
  VITE_FIREBASE_CONFIG: JSON.stringify(config),
  ...patch,
}, hostname);

test('default is remote homologacao and missing configuration fails without fallback', () => {
  assert.throws(() => resolveFirebaseConfig({}), /required/);
  const result = resolveFirebaseConfig({
    DEV: true,
    VITE_FIREBASE_CONFIG: JSON.stringify(configFor('homologacao')),
  }, 'localhost');
  assert.equal(result.environment, 'homologacao');
  assert.equal(result.useEmulators, false);
  assert.deepEqual(result.firebaseConfig, configFor('homologacao'));
});

test('local development and loopback previews cannot use production', () => {
  assert.throws(() => resolve('producao', { DEV: true }), /Local development/);
  for (const host of ['localhost', 'LOCALHOST.', 'work.localhost', '127.0.0.1', '127.0.0.2', '::1', '[::1]']) {
    assert.ok(isLocalHostname(host));
    assert.throws(() => resolve('producao', {}, configFor('producao'), host), /Local development/);
  }
  assert.equal(resolve('producao', {}, configFor('producao'), 'gerenciador-campanha-mandato.web.app').environment, 'producao');
});

test('application rejects emulator switches, unknown environments and fake projects', () => {
  for (const value of ['true', '1', '', 'TRUE']) {
    assert.throws(() => resolve('homologacao', { VITE_USE_EMULATORS: value }), /emulators/);
  }
  assert.equal(resolve('homologacao', { VITE_USE_EMULATORS: 'false' }).useEmulators, false);
  for (const value of ['', 'production', 'toString', '__proto__']) {
    assert.throws(() => resolveFirebaseConfig({ VITE_DEPLOY_ENVIRONMENT: value }), /VITE_DEPLOY_ENVIRONMENT/);
  }
  assert.throws(() => resolve('homologacao', {}, {
    ...configFor('homologacao'),
    projectId: 'demo-campanha-local',
  }), /must target/);
});

test('local Functions emulator requires development, homologacao and loopback', () => {
  assert.equal(resolve('homologacao', { DEV: true, VITE_USE_FUNCTIONS_EMULATOR: 'true' }, configFor('homologacao'), 'localhost').useFunctionsEmulator, true);
  assert.equal(resolve('homologacao', { DEV: true, VITE_USE_FUNCTIONS_EMULATOR: 'false' }).useFunctionsEmulator, false);
  for (const value of ['', '1', 'TRUE']) {
    assert.throws(() => resolve('homologacao', { VITE_USE_FUNCTIONS_EMULATOR: value }), /must be true or false/);
  }
  assert.throws(() => resolve('homologacao', { VITE_USE_FUNCTIONS_EMULATOR: 'true' }), /Local Functions/);
  assert.throws(() => resolve('producao', { DEV: true, VITE_USE_FUNCTIONS_EMULATOR: 'true' }), /Local development/);
  assert.throws(() => resolve('homologacao', { DEV: true, VITE_USE_FUNCTIONS_EMULATOR: 'true' }, configFor('homologacao'), 'example.com'), /Local Functions/);
});

test('explicit JSON requires all public app fields and never forwards extra fields', () => {
  for (const raw of ['', '{', 'null', '[]', 'true', '42', '"text"']) {
    assert.throws(() => resolveFirebaseConfig({ VITE_FIREBASE_CONFIG: raw }));
  }
  for (const field of ['apiKey', 'authDomain', 'projectId', 'appId', 'storageBucket', 'messagingSenderId']) {
    for (const value of [undefined, '', ' ', null, 123, {}, [], 'value\nOTHER=x']) {
      assert.throws(() => resolve('homologacao', {}, {
        ...configFor('homologacao'),
        [field]: value,
      }), new RegExp(field));
    }
  }
  assert.deepEqual(resolve('homologacao', {}, {
    ...configFor('homologacao'),
    extra: 'not-forwarded',
  }).firebaseConfig, configFor('homologacao'));
});

test('every project identity, Auth host, Storage bucket and app ID stays in its environment', () => {
  for (const environment of ['homologacao', 'producao']) {
    const other = configFor(environment === 'homologacao' ? 'producao' : 'homologacao');
    for (const field of ['projectId', 'authDomain', 'storageBucket', 'messagingSenderId', 'appId']) {
      assert.throws(() => resolve(environment, {}, {
        ...configFor(environment),
        [field]: other[field],
      }));
    }
    for (const field of ['authDomain', 'storageBucket']) {
      for (const value of ['localhost:9099', '127.0.0.1:8080', 'https://campanha-ulissis-lima.web.app', 'other-project.appspot.com']) {
        assert.throws(() => resolve(environment, {}, {
          ...configFor(environment),
          [field]: value,
        }));
      }
    }
    const project = configFor(environment).projectId;
    assert.equal(resolve(environment, {}, {
      ...configFor(environment),
      storageBucket: `${project}.appspot.com`,
    }).useEmulators, false);
  }
});

test('opaque Auth keys are checked against public project metadata before SDK initialization', async () => {
  const config = configFor('homologacao');
  await verifyFirebaseAuthProject(config, async () => Response.json({ projectId: config.messagingSenderId }));
  await assert.rejects(() => verifyFirebaseAuthProject(config, async () => Response.json({
    projectId: firebaseEnvironments.producao.projectNumber,
  })), /different project/);
  await assert.rejects(() => verifyFirebaseAuthProject(config, async () => Response.json({})), /different project/);
});

test('unavailable Auth metadata fails closed without accepting fallback or cached identity', async () => {
  await assert.rejects(() => verifyFirebaseAuthProject(configFor('homologacao'), async () => new Response('', { status: 403 })), /HTTP 403/);
  await assert.rejects(() => verifyFirebaseAuthProject(configFor('homologacao'), async () => {
    throw new Error('network unavailable');
  }), /network unavailable/);
});
