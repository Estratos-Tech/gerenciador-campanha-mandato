import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { fillAccountantWorkbook } from '../lib/accountant-workbook.ts';

const expense = (patch = {}) => ({
  id: 'fixture', description: 'Documento de teste', category: 'Serviços',
  quantity: 1, unitValue: 100, totalValue: 100, vehicleRentalValue: 0,
  phase1Value: 40, phase2Value: 60, contractedPeopleCount: 0,
  status: 'committed', dueDate: '2026-10-31', ...patch,
});
const rows = sheet => {
  const headers = sheet.getRow(1).values.slice(1);
  return Array.from({ length: sheet.rowCount - 1 }, (_, i) =>
    Object.fromEntries(headers.map((h, j) => [h, sheet.getRow(i + 2).getCell(j + 1).value])));
};
const sum = (data, key) => data.reduce((n, row) => n + Number(row[key] || 0), 0);

test('XLSX reaberto concilia despesa e pagamento sem repetir parcelas', async () => {
  const workbook = new ExcelJS.Workbook();
  fillAccountantWorkbook(workbook, [
    expense({ id: 'partial', phase1Paid: true }),
    expense({ id: 'full', status: 'paid', phase1Paid: true, phase2Paid: true }),
    expense({ id: 'future', status: 'planned' }),
    expense({ id: 'cancel', status: 'canceled' }),
    expense({ id: 'budget', isBudgetEnvelope: true }),
  ], [], 2026);
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = reopened.getWorksheet('Lançamentos');
  const data = rows(sheet);
  assert.equal(data.length, 3);
  assert.equal(sum(data, 'Valor do Gasto'), 200);
  assert.equal(sum(data, 'Valor total do Documento'), 200);
  assert.equal(sum(data, 'Valor do Documento de Pagamento'), 140);
  assert.ok(data.every(row => row['Data Emissão/Contratação'] === ''));
  assert.ok(sheet.autoFilter);
  assert.equal(sheet.views[0].ySplit, 1);
});

test('combustível mantém gasto e pagamento únicos; texto não se transforma em fórmula', async () => {
  const workbook = new ExcelJS.Workbook();
  fillAccountantWorkbook(workbook, [expense({ description: '=1+1' })], [{
    id: 'fuel', date: '2026-10-20', vehiclePlate: 'TESTE', vehicleLink: 'Cedido',
    contractLinked: '', invoiceNumber: '001', totalValue: 35.25, phase: '1',
  }], 2026);
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  const data = rows(reopened.getWorksheet('Lançamentos'));
  assert.equal(sum(data, 'Valor do Gasto'), 135.25);
  assert.equal(sum(data, 'Valor do Documento de Pagamento'), 35.25);
  assert.equal(data[0]['Descrição'], '=1+1');
  assert.equal(data[0]['Número Documento'], '');
});
