import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firebaseSecretSetArguments } from './firebase-secret-set.mjs';

test('seleciona explicitamente HML, produção ou outro projeto', () => {
  assert.deepEqual(firebaseSecretSetArguments(['MANDATE_ALERT_SMTP_PASSWORD', '--env', 'homologacao']).args,
    ['functions:secrets:set', 'MANDATE_ALERT_SMTP_PASSWORD', '--project', 'campanha-ulissis-lima-hml']);
  assert.deepEqual(firebaseSecretSetArguments(['OUTRO_SEGREDO', '--env', 'producao']).args,
    ['functions:secrets:set', 'OUTRO_SEGREDO', '--project', 'campanha-ulissis-lima']);
  assert.deepEqual(firebaseSecretSetArguments(['OUTRO_SEGREDO', '--project', 'outro-projeto-123']).args,
    ['functions:secrets:set', 'OUTRO_SEGREDO', '--project', 'outro-projeto-123']);
});

test('não escolhe produção por padrão nem aceita destino ambíguo', () => {
  for (const args of [[], ['SEGREDO'], ['SEGREDO', '--env', 'inexistente'],
    ['SEGREDO', '--env', 'homologacao', '--project', 'outro-projeto-123'],
    ['SEGREDO', '--project', 'invalido/123']])
    assert.throws(() => firebaseSecretSetArguments(args));
});
