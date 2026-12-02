const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { rejectRetiredResearch } = require('../lib/on-demand-research-policy');

test('operações antigas não coletam, guardam configuração ou enviam boletins', async () => {
  await assert.rejects(rejectRetiredResearch({}), { code: 'unauthenticated' });
  for (const action of ['saveInterests', 'collect', 'getInterests', 'reconcileBulletinDelivery', 'search', 'history', 'analyze']) {
    await assert.rejects(rejectRetiredResearch({ auth: { uid: 'test-user' }, data: { action } }), error => error.code === 'failed-precondition' && /sob demanda/i.test(error.message));
  }
});

test('produto não exporta agendadores de coleta e boletim nem conecta a fila persistente', () => {
  const source = readFileSync(resolve(__dirname, '../src/index.ts'), 'utf8');
  assert.doesNotMatch(source, /export\s*\{[^}]*\bpollLegislativeMonitor\b/s);
  assert.doesNotMatch(source, /export\s+const\s+sendMandateBulletins\b/);
  assert.doesNotMatch(source, /from\s+["']\.\/mandate-bulletins["']/);
});
