import { createHash } from 'node:crypto';
import type { FinanceExpenseDTO, FinanceFilter } from './mandato-finance-contract';

type Row = Record<string, unknown>;

export class FinanceDataError extends Error {
  readonly reason = 'DATA_INCOMPATIBLE';
  constructor() { super('Registro financeiro incompatível.'); }
}

const fail = (): never => { throw new FinanceDataError(); };
const optionalString = (value: unknown) => value === undefined ? undefined : typeof value === 'string' ? value : fail();
const optionalNumber = (value: unknown) => value === undefined ? undefined : typeof value === 'number' && Number.isFinite(value) ? value : fail();
const optionalBoolean = (value: unknown) => value === undefined ? undefined : typeof value === 'boolean' ? value : fail();

function iso(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : fail();
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof value.toDate === 'function') {
    const date = value.toDate();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : fail();
  }
  return fail();
}

/** Binds a revision to the Firestore update version, including changes by legacy writers. */
export function financeRevision(tenantId: string, collection: string, id: string, updateTime: unknown): string {
  const firestoreTime = updateTime && typeof updateTime === 'object' ? updateTime as { seconds?: unknown; nanoseconds?: unknown } : null;
  const version = firestoreTime && Number.isSafeInteger(firestoreTime.seconds) &&
    Number.isInteger(firestoreTime.nanoseconds) && (firestoreTime.nanoseconds as number) >= 0 &&
    (firestoreTime.nanoseconds as number) < 1_000_000_000
    ? `${firestoreTime.seconds}.${String(firestoreTime.nanoseconds).padStart(9, '0')}` : iso(updateTime);
  if (!version) fail();
  return createHash('sha256').update(JSON.stringify([tenantId, collection, id, version])).digest('base64url');
}

const expenseFields = ['description', 'category', 'partyType', 'supplier', 'cpfCnpj', 'pixKeyType', 'pixKey',
  'quantity', 'unitValue', 'totalValue', 'vehicleRentalValue', 'phase1Value', 'phase2Value',
  'contractedPeopleCount', 'status', 'forecastFunding', 'phase1Paid', 'phase2Paid', 'dueDate',
  'paymentDate', 'paymentMethod', 'invoiceNumber', 'receiptUrl', 'notes'] as const;

export function projectFinanceExpense(tenantId: string, id: string, row: Row, updateTime: unknown): FinanceExpenseDTO {
  if (row.tenantId !== tenantId || !['planned', 'committed', 'paid', 'canceled'].includes(String(row.status))) fail();
  const values: Row = {};
  for (const field of expenseFields) {
    const value = row[field];
    if (value === undefined) continue;
    values[field] = ['quantity', 'unitValue', 'totalValue', 'vehicleRentalValue', 'phase1Value', 'phase2Value', 'contractedPeopleCount'].includes(field)
      ? optionalNumber(value) : ['phase1Paid', 'phase2Paid'].includes(field) ? optionalBoolean(value) : optionalString(value);
  }
  if (typeof values.description !== 'string' || typeof values.category !== 'string' ||
      typeof values.phase1Value !== 'number' || typeof values.phase2Value !== 'number' ||
      typeof values.totalValue !== 'number') fail();
  if (Math.abs((values.phase1Value as number) + (values.phase2Value as number) - (values.totalValue as number)) > 0.010000001) fail();
  const provenance = {
    source: ['manual', 'spreadsheet_2026', 'accountant_export', 'contract_platform'].includes(String(row.source))
      ? row.source as FinanceExpenseDTO['provenance']['source'] : row.source == null ? null : fail(),
    contractId: optionalString(row.contractId) ?? null, contractorId: optionalString(row.contractorId) ?? null,
    accountingIdentifier: optionalString(row.accountingIdentifier) ?? null,
    isBudgetEnvelope: optionalBoolean(row.isBudgetEnvelope) ?? null,
    bankDocument: optionalString(row.bankDocument) ?? null,
  };
  return { id, revision: financeRevision(tenantId, 'campaignExpenses', id, updateTime),
    createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
    values: values as FinanceExpenseDTO['values'], provenance };
}

export function matchesFinanceExpense(row: Row, filter: FinanceFilter): boolean {
  if (typeof row.phase1Value !== 'number' || !Number.isFinite(row.phase1Value) ||
      typeof row.phase2Value !== 'number' || !Number.isFinite(row.phase2Value) ||
      !['planned', 'committed', 'paid', 'canceled'].includes(String(row.status))) fail();
  const phase1 = row.phase1Value as number;
  const phase2 = row.phase2Value as number;
  const forecast = row.status !== 'canceled' &&
    (row.phase1Paid !== true ? phase1 : 0) +
    (row.phase2Paid !== true ? phase2 : 0) > 0;
  if (filter.status === 'planned' && (!forecast || row.forecastFunding === 'outside_campaign')) return false;
  if (filter.status === 'outside_campaign' && (!forecast || row.forecastFunding !== 'outside_campaign')) return false;
  if (!['all', 'planned', 'outside_campaign'].includes(filter.status) && row.status !== filter.status) return false;
  if (filter.period) {
    const value = row[filter.period.dateBasis];
    if (typeof value !== 'string' || value < filter.period.start || value > filter.period.end) return false;
  }
  const query = filter.search.toLocaleLowerCase('pt-BR');
  return !query || ['description', 'supplier', 'category'].some(field =>
    typeof row[field] === 'string' && (row[field] as string).toLocaleLowerCase('pt-BR').includes(query));
}
