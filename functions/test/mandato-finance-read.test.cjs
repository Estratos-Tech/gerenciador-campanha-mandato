const { test } = require('node:test');
const assert = require('node:assert/strict');
const { projectFinanceExpense, matchesFinanceExpense, FinanceDataError } = require('../lib/mandato-finance-read');

const row = { tenantId: 'cabinet-a', description: 'Material', category: 'Serviços', supplier: 'Fornecedor',
  status: 'planned', forecastFunding: 'outside_campaign', phase1Value: 30, phase2Value: 20,
  totalValue: 50, source: 'manual', createdBy: 'private-uid', importReference: 'private-import' };
const filter = (status = 'all', search = '', period = null) => ({ status, search, period });

test('projeção financeira remove campos internos e vincula revisão à versão real', () => {
  const first = projectFinanceExpense('cabinet-a', 'expense-1', row, '2026-12-08T12:00:00Z');
  const next = projectFinanceExpense('cabinet-a', 'expense-1', row, '2026-12-08T12:00:01Z');
  assert.equal(first.values.totalValue, 50);
  assert.equal(first.values.dueDate, undefined);
  assert.equal(first.createdAt, null);
  assert.equal(first.provenance.source, 'manual');
  assert.equal(JSON.stringify(first).includes('private-uid'), false);
  assert.equal(JSON.stringify(first).includes('private-import'), false);
  assert.notEqual(first.revision, next.revision);
  assert.notEqual(
    projectFinanceExpense('cabinet-a', 'expense-1', row, { seconds: 1796731200, nanoseconds: 100 }).revision,
    projectFinanceExpense('cabinet-a', 'expense-1', row, { seconds: 1796731200, nanoseconds: 200 }).revision,
  );
});

test('dados de outro gabinete e total incoerente não viram leitura financeira válida', () => {
  assert.throws(() => projectFinanceExpense('cabinet-b', 'expense-1', row, '2026-12-08T12:00:00Z'), FinanceDataError);
  assert.throws(() => projectFinanceExpense('cabinet-a', 'expense-1', { ...row, totalValue: 40 }, '2026-12-08T12:00:00Z'), FinanceDataError);
  assert.throws(() => projectFinanceExpense('cabinet-a', 'expense-1', row, null), FinanceDataError);
});

test('previsão fora da campanha, busca e período são filtrados sem alterar exportação global', () => {
  assert.equal(matchesFinanceExpense(row, filter('planned')), false);
  assert.equal(matchesFinanceExpense(row, filter('outside_campaign')), true);
  assert.equal(matchesFinanceExpense(row, filter('all', 'fornecedor')), true);
  assert.equal(matchesFinanceExpense(row, filter('all', 'não existe')), false);
  assert.equal(matchesFinanceExpense(row, filter('all', '', { dateBasis: 'dueDate', start: '2026-12-01', end: '2026-12-31' })), false);
  assert.equal(matchesFinanceExpense({ ...row, status: 'committed', forecastFunding: 'campaign' }, filter('planned')), true);
  assert.equal(matchesFinanceExpense({ ...row, phase1Paid: true, phase2Paid: true }, filter('outside_campaign')), false);
  assert.equal(matchesFinanceExpense(row, filter()), true);
});
