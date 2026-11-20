import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { prepareMandateDeployment } from '../scripts/prepare-mandate-deploy.mjs';

test('selective preparation refuses production and absent project before creating files', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'mandate-deploy-'));
  try {
    for (const projectId of ['campanha-ulissis-lima', 'other-project', undefined]) assert.throws(() => prepareMandateDeployment({ root, projectId }), /restricted to homologacao/);
    assert.equal(existsSync(resolve(root, '.local')), false);
  } finally { rmSync(root, { recursive: true }); }
});

test('artifact uses the same compiled handler with no unrelated secret parameters or exports', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'mandate-deploy-'));
  try {
    mkdirSync(resolve(root, 'functions/lib'), { recursive: true });
    writeFileSync(resolve(root, 'functions/lib/mandate-entry.js'), 'fixture entry');
    writeFileSync(resolve(root, 'functions/package.json'), JSON.stringify({ main: 'lib/index.js', engines: { node: '22' } }));
    writeFileSync(resolve(root, 'functions/package-lock.json'), '{}');
    writeFileSync(resolve(root, 'functions/.env.campanha-ulissis-lima-hml'), 'DO_NOT_COPY=private\n');
    writeFileSync(resolve(root, 'functions/.secret.local'), 'DO_NOT_COPY=private\n');
    const result = prepareMandateDeployment({ root, projectId: 'campanha-ulissis-lima-hml' });
    const artifact = dirname(resolve(root, result.configPath));
    const config = JSON.parse(readFileSync(resolve(artifact, 'firebase.json')));
    assert.deepEqual(Object.keys(config), ['functions']);
    assert.equal(config.functions[0].codebase, 'default');
    assert.equal(JSON.parse(readFileSync(resolve(artifact, 'source/package.json'))).main, 'lib/mandate-entry.js');
    assert.equal(readFileSync(resolve(artifact, 'source/lib/mandate-entry.js'), 'utf8'), 'fixture entry');
    assert.equal(existsSync(resolve(artifact, 'source/.secret.local')), false);
    assert.equal(readFileSync(resolve(artifact, 'source/.env.campanha-ulissis-lima-hml'), 'utf8'), 'APPLICATION_ORIGIN=https://campanha-ulissis-lima-hml.web.app\n');
    assert.ok(config.functions[0].ignore.includes('node_modules'));
    assert.equal(JSON.parse(readFileSync(resolve(root, 'functions/package.json'))).main, 'lib/index.js');
  } finally { rmSync(root, { recursive: true }); }
  const require = createRequire(import.meta.url);
  const functionsRequire = createRequire(resolve('functions/package.json'));
  const entry = require('../functions/lib/mandate-entry.js');
  assert.deepEqual(Object.keys(entry), ['mandatePublicData']);
  assert.equal(entry.mandatePublicData, require('../functions/lib/mandate-public.js').mandatePublicData);
  assert.equal(functionsRequire('firebase-functions/params').declaredParams.length, 0);
});
