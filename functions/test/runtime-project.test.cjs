const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runtimeProjectId } = require('../lib/runtime-project.js');

test('conta de execução usa o projeto selecionado para publicação', () => {
  assert.equal(runtimeProjectId({ GCLOUD_PROJECT: 'campanha-ulissis-lima' }), 'campanha-ulissis-lima');
  assert.equal(runtimeProjectId({ GCLOUD_PROJECT: 'campanha-ulissis-lima-hml' }), 'campanha-ulissis-lima-hml');
  assert.throws(() => runtimeProjectId({ GCLOUD_PROJECT: 'campanha-ulissis-lima', FIREBASE_PROJECT_ID: 'campanha-ulissis-lima-hml' }), /divergentes/);
  assert.throws(() => runtimeProjectId({ GCLOUD_PROJECT: 'outro-projeto' }), /desconhecido/);
});
