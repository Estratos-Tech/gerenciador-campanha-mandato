const { test } = require('node:test');
const assert = require('node:assert/strict');
const { manageAmendments, pollAmendments, publicRefreshProgress } = require('../lib/amendments.js');

test('atualização manual tem memória da rotina agendada e concorrência limitada', () => {
  assert.equal(manageAmendments.__endpoint.availableMemoryMb, pollAmendments.__endpoint.availableMemoryMb);
  assert.equal(manageAmendments.__endpoint.availableMemoryMb, 1024);
  assert.equal(manageAmendments.__endpoint.concurrency, 4);
});

test('progresso interrompido por queda da instância não permanece em execução', () => {
  const progress = { status: 'running', source: 'fnas', year: 2026, completed: 8, total: 23 };
  const expired = publicRefreshProgress({ lockUntil: { toMillis: () => Date.now() - 1000 }, refreshProgress: progress });
  assert.equal(expired.status, 'error');
  assert.match(expired.statusLabel, /interrompida/);
  const active = publicRefreshProgress({ lockUntil: { toMillis: () => Date.now() + 60_000 }, refreshProgress: progress });
  assert.equal(active.status, 'running');
});
