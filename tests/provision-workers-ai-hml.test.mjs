import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { firestoreBody, openConfiguration, PATH, PROJECT, updatedConfiguration, writeUrl } from '../scripts/provision-workers-ai-hml.mjs';

test('cadastra Workers AI em envelope legível pelo assistente e preserva os demais campos', () => {
  const master = randomBytes(32).toString('base64');
  const previous = { enabled: true, phoneNumberId: '123', alertTemplate: 'alerta' };
  const encrypted = updatedConfiguration(previous, 'a'.repeat(32), 'opaque-test-value', master);
  assert.deepEqual(openConfiguration(encrypted, master), { ...previous, accountId: 'a'.repeat(32), aiToken: 'opaque-test-value' });
  assert.equal(JSON.stringify(encrypted).includes('opaque-test-value'), false);
  assert.throws(() => openConfiguration(encrypted, randomBytes(32).toString('base64')), /Não foi possível abrir/);
  assert.equal(PATH, 'whatsappAssistantPrivate/integration');
  assert.equal(PROJECT, 'campanha-ulissis-lima-hml');
});

test('grava somente envelope e revisão com condição da versão observada', () => {
  const master = randomBytes(32).toString('base64');
  const encrypted = updatedConfiguration({}, 'b'.repeat(32), 'opaque-test-value', master);
  const update = new URL(writeUrl('2026-12-01T13:00:00Z'));
  assert.deepEqual(update.searchParams.getAll('updateMask.fieldPaths'), ['encrypted', 'version']);
  assert.equal(update.searchParams.get('currentDocument.updateTime'), '2026-12-01T13:00:00Z');
  assert.equal(firestoreBody(encrypted, 'revision', false).fields.enabled, undefined);
  const create = new URL(writeUrl());
  assert.deepEqual(create.searchParams.getAll('updateMask.fieldPaths'), ['encrypted', 'version', 'enabled']);
  assert.equal(create.searchParams.get('currentDocument.exists'), 'false');
  assert.equal(firestoreBody(encrypted, 'revision', true).fields.enabled.booleanValue, false);
});

test('recusa conta inválida, token vazio e chave diferente sem gravar', () => {
  const master = randomBytes(32).toString('base64');
  assert.throws(() => updatedConfiguration({}, 'invalida', 'opaque-test-value', master), /Account ID/);
  assert.throws(() => updatedConfiguration({}, 'a'.repeat(32), '', master), /token Workers AI/);
  assert.throws(() => updatedConfiguration({}, 'a'.repeat(32), 'opaque-test-value', 'invalid'), /Chave de proteção/);
});
