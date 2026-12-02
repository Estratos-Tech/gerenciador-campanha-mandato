import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProtectedInlabsCredentials } from '../scripts/local-preview/protected-inlabs-credentials.mjs';

test('configuração protegida sobrevive ao processo lógico sem devolver valores privados', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mandato-protected-test-'));
  const file = join(dir, 'access.protected');
  const seal = async text => Buffer.from(text).toString('base64');
  const unseal = async text => Buffer.from(text, 'base64').toString('utf8');
  const options = { file, env: {}, seal, unseal };
  try {
    const first = createProtectedInlabsCredentials(options);
    assert.equal(first.status().configured, false);
    await first.configure({ email: 'operator@example.test', password: 'synthetic-only' });
    assert.doesNotMatch(await readFile(file, 'utf8'), /operator@example|synthetic-only/);
    const restarted = createProtectedInlabsCredentials(options);
    assert.equal(restarted.status().configured, true);
    assert.deepEqual(await restarted.get(), { email: 'operator@example.test', password: 'synthetic-only' });
    assert.doesNotMatch(JSON.stringify(restarted.status()), /operator@example|synthetic-only/);
    await restarted.clear(); assert.equal(restarted.status().configured, false);
  } finally { await unlink(file).catch(() => {}); await rmdir(dir); }
});

test('variáveis protegidas têm precedência e configuração incompleta não reutiliza segredo anterior', async () => {
  const provider = createProtectedInlabsCredentials({ env: { INLABS_EMAIL: 'operator@example.test' }, file: join(tmpdir(), 'must-not-be-read'), unseal: async () => { throw Error('Must not fall back'); } });
  assert.equal(provider.status().configured, false);
  await assert.rejects(provider.get(), /configura|indisponível/i);
});
