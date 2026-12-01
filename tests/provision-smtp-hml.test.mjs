import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { credentialDocument, firestoreBody, NAME, PATH, PROJECT, validKey, writeUrl } from '../scripts/provision-smtp-hml.mjs';
const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const { readFirestoreIntegrationCredential } = requireFunctions('./lib/integration-credentials.js');

test('SMTP provisioning produces a versioned envelope readable by the HML contract', () => {
  const key = randomBytes(32).toString('base64');
  const password = 'synthetic-test-password';
  const doc = credentialDocument(password, key);
  assert.equal(PATH, `integrationCredentials/${NAME}`);
  assert.deepEqual({ projectId: doc.projectId, scope: doc.scope, enabled: doc.enabled },
    { projectId: PROJECT, scope: 'platform', enabled: true });
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), Buffer.from(doc.encrypted.iv, 'base64'));
  decipher.setAAD(Buffer.from(`integration-credentials:${PROJECT}:${NAME}:${doc.version}`));
  decipher.setAuthTag(Buffer.from(doc.encrypted.tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(doc.encrypted.ciphertext, 'base64')), decipher.final()]);
  assert.deepEqual(JSON.parse(plain.toString()), { value: password });
  assert.equal(JSON.stringify(doc).includes(password), false);
  assert.notEqual(credentialDocument(password, key).version, doc.version);
  const rest = firestoreBody(doc);
  assert.equal(rest.name, `projects/${PROJECT}/databases/(default)/documents/${PATH}`);
  assert.equal(rest.fields.projectId.stringValue, PROJECT);
  assert.equal(rest.fields.enabled.booleanValue, true);
  assert.equal(rest.fields.encrypted.mapValue.fields.ciphertext.stringValue, doc.encrypted.ciphertext);
  assert.equal(JSON.stringify(rest).includes(password), false);
});

test('Firestore writes require an absent document or the observed update time', () => {
  const create = new URL(writeUrl());
  assert.equal(create.searchParams.get('currentDocument.exists'), 'false');
  const rotate = new URL(writeUrl('2026-12-01T13:00:00Z'));
  assert.equal(rotate.searchParams.get('currentDocument.updateTime'), '2026-12-01T13:00:00Z');
  assert.equal(rotate.searchParams.has('currentDocument.exists'), false);
});

test('SMTP envelope satisfies the runtime reader and rejects a different key', async () => {
  const key = randomBytes(32).toString('base64');
  const doc = credentialDocument('synthetic-test-password', key);
  const readDocument = async path => path === PATH ? doc : undefined;
  const result = await readFirestoreIntegrationCredential(NAME, {
    projectId: PROJECT, readDocument, encryptionKey: () => key,
  });
  assert.equal(result.value, 'synthetic-test-password');
  assert.equal(result.provenance.version, doc.version);
  await assert.rejects(readFirestoreIntegrationCredential(NAME, {
    projectId: PROJECT, readDocument, encryptionKey: () => randomBytes(32).toString('base64'),
  }), { code: 'failed-precondition' });
});

test('SMTP provisioning refuses missing passwords and invalid protection keys', () => {
  const key = randomBytes(32).toString('base64');
  assert.equal(validKey(key), true);
  assert.equal(validKey(randomBytes(31).toString('base64')), false);
  assert.throws(() => credentialDocument('', key), /senha SMTP/);
  assert.throws(() => credentialDocument('synthetic', 'invalid'), /chave de proteção/);
});
