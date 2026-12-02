import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProtectedInlabsCredentials } from '../scripts/local-preview/protected-inlabs-credentials.mjs';

test('DPAPI nativo protege e recupera uma configuração sintética sem senha em argumentos', async () => {
  assert.equal(process.platform, 'win32', 'Integração exclusiva de Windows; não executar no CI Linux.');
  const directory = await mkdtemp(join(tmpdir(), 'mandato-dpapi-test-'));
  const file = join(directory, 'access.protected');
  try {
    const provider = createProtectedInlabsCredentials({ file, env: {} });
    await provider.configure({ email: 'operator@example.test', password: 'synthetic-only' });
    const protectedText = await readFile(file, 'utf8');
    assert.doesNotMatch(protectedText, /operator@example|synthetic-only/);
    assert.deepEqual(await createProtectedInlabsCredentials({ file, env: {} }).get(), { email: 'operator@example.test', password: 'synthetic-only' });
    await provider.clear();
  } finally { await unlink(file).catch(() => {}); await rmdir(directory); }
});
