import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalInlabsCredentials } from '../scripts/local-preview/inlabs-credentials.mjs';

test('acesso do operador fica só no getter privado em memória e expira', async () => {
  let now = 1000;
  const state = createLocalInlabsCredentials({ now: () => now });
  assert.equal(state.status().configured, false);
  state.configure({ email: 'operator@example.test', password: 'synthetic-test-only' });
  assert.deepEqual(await state.get(), { email: 'operator@example.test', password: 'synthetic-test-only' });
  assert.deepEqual(Object.keys(state.status()).sort(), ['configured', 'expiresAt']);
  assert.doesNotMatch(JSON.stringify(state), /operator@example|synthetic-test/);
  now += 31 * 60_000;
  await assert.rejects(state.get(), /não configurado|expirou/i);
  assert.equal(state.status().configured, false);
});

test('validação, substituição e limpeza não retornam valores privados', async () => {
  const state = createLocalInlabsCredentials();
  assert.throws(() => state.configure({ email: 'invalid', password: 'synthetic-test-only' }), error => !error.message.includes('synthetic'));
  const result = state.configure({ email: 'operator@example.test', password: 'synthetic-test-only' });
  assert.doesNotMatch(JSON.stringify(result), /operator@example|synthetic-test/);
  assert.throws(() => state.configure({ email: 'invalid' }));
  assert.equal(state.status().configured, false);
  await assert.rejects(state.get(), /não configurado|expirou/i);
  state.clear(); await assert.rejects(state.get());
});
