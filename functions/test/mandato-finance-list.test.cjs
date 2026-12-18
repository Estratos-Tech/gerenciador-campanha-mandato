const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scanFinanceExpenses, handleMandatoFinanceExpenseList } = require('../lib/mandato-finance-list');
const { parseMandatoFinanceRequest } = require('../lib/mandato-finance-contract');

const key = Buffer.from('finance-list-test-key');
const auth = { tenantId: 'cabinet-a', scope: ['1', '2', 'plan-1', 'orcamento.financeiro.read'] };
const row = (id, patch = {}) => ({ id, tenantId: 'cabinet-a', description: `Despesa ${id}`,
  category: 'Serviços', status: 'committed', phase1Value: 10, phase2Value: 0, totalValue: 10, ...patch });
const request = (patch = {}) => parseMandatoFinanceRequest({ version: 1, tenantId: 'cabinet-a', action: 'list',
  resource: 'expenses', pageSize: 2, ...patch });

function fakeDb(rows) {
  const docs = rows.map(data => ({ id: data.id, data: () => data, updateTime: '2026-12-08T12:00:00Z' }));
  return { collection: name => {
    assert.equal(name, 'campaignExpenses');
    const query = (tenant, after) => ({
      where: (field, op, value) => { assert.deepEqual([field, op], ['tenantId', '==']); return query(value, after); },
      orderBy: () => query(tenant, after),
      startAfter: id => query(tenant, id),
      limit: size => ({ get: async () => ({ docs: docs.filter(doc =>
        (!tenant || doc.data().tenantId === tenant) && (!after || doc.id > after)).slice(0, size) }) }),
    });
    return query();
  } };
}

test('filtro pode produzir página vazia sem encerrar a consulta', async () => {
  const rows = Array.from({ length: 1000 }, (_, index) => row(String(index).padStart(4, '0')));
  const db = fakeDb([...rows, row('1000', { description: 'Alvo' })]);
  const input = request({ filter: { search: 'Alvo' } });
  const first = await scanFinanceExpenses(db, 'user-a', auth, input, key);
  assert.deepEqual(first.items, []);
  assert.ok(first.nextCursor);
  const second = await scanFinanceExpenses(db, 'user-a', auth, request({ filter: { search: 'Alvo' }, cursor: first.nextCursor }), key);
  assert.deepEqual(second.items.map(item => item.id), ['1000']);
  assert.equal(second.nextCursor, null);
});

test('cursor é vinculado a usuário, recorte e revisão de acesso', async () => {
  const db = fakeDb([row('a'), row('b'), row('c')]);
  const first = await scanFinanceExpenses(db, 'user-a', auth, request(), key);
  assert.deepEqual(first.items.map(item => item.id), ['a', 'b']);
  assert.ok(first.nextCursor);
  const second = await scanFinanceExpenses(db, 'user-a', auth, request({ cursor: first.nextCursor }), key);
  assert.deepEqual(second.items.map(item => item.id), ['c']);
  assert.equal(second.nextCursor, null);
  for (const [uid, context, input] of [
    ['user-b', auth, request({ cursor: first.nextCursor })],
    ['user-a', { ...auth, scope: ['9'] }, request({ cursor: first.nextCursor })],
    ['user-a', auth, request({ cursor: first.nextCursor, filter: { search: 'Despesa' } })],
  ]) await assert.rejects(scanFinanceExpenses(db, uid, context, input, key), { code: 'failed-precondition' });
});

test('gate fechado impede qualquer leitura privada', async () => {
  await assert.rejects(handleMandatoFinanceExpenseList(fakeDb([row('a')]), 'user-a', request(), key),
    { code: 'failed-precondition' });
});
