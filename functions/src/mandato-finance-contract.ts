/** Local v1 contract only. Not wired to a Callable or the executable C02 catalogue. */
import { isCursorDocumentId, isCursorToken } from './mandato-page-cursor';

type RecordValue = Record<string, unknown>;
export type FinanceResource = 'expenses' | 'fuel' | 'vehicles' | 'contractors' | 'duplicates';
export type FinancePeriod = { dateBasis: 'dueDate' | 'paymentDate'; start: string; end: string } | null;
export type FinanceFilter = { search: string; status: 'all' | 'planned' | 'outside_campaign' | 'committed' | 'paid' | 'canceled'; period: FinancePeriod };
export interface FinanceExpenseValues {
  description: string; category: string; partyType: 'PF' | 'PJ'; supplier: string;
  cpfCnpj: string; pixKeyType: string; pixKey: string; quantity: number; unitValue: number;
  vehicleRentalValue: number; phase1Value: number; phase2Value: number;
  contractedPeopleCount: number; status: 'planned' | 'committed' | 'paid' | 'canceled';
  forecastFunding: 'campaign' | 'outside_campaign'; phase1Paid: boolean; phase2Paid: boolean;
  dueDate: string; paymentDate: string; paymentMethod: string; invoiceNumber: string;
  receiptUrl: string; notes: string;
}
export interface FinanceFuelValues {
  date: string; vehiclePlate: string; vehicleLink: 'Cedido' | 'Locado'; contractLinked: string;
  driver: string; stationName: string; stationCnpj: string; invoiceNumber: string;
  liters: number; valuePerLiter: number; totalValue: number; paymentMethod: string;
  phase: '1' | '2'; receiptUrl: string; notes: string;
}
export interface FinanceVehicleValues {
  plate: string; model: string; owner: string; link: 'Cedido' | 'Locado'; contractNumber: string;
  startDate: string; endDate: string; driver: string; rentalValue: number; notes: string;
}
export interface FinanceSettingsValues {
  phase1Budget: number; phase2Budget: number; personnelLimit: number;
  vehicleRentalPercentLimit: number; fuelLimit: number;
}
export const FINANCE_DEFAULT_CATEGORIES = [
  'Cabos eleitorais', 'Pessoal - Contrato PF', 'Serviços de Terceiros (PJ)',
  'Material de Campanha', 'Locação de imóvel', 'Locação de veículos',
  'Impulsionamento', 'Combustível', 'Outros',
] as const;
type Base = { version: 1; tenantId: string };
type Mutation = { operationId: string; expectedRevision: string | null };
export type MandatoFinanceRequest = Base & (
  | { action: 'list'; resource: FinanceResource; purpose: 'display' | 'accountantExport'; pageSize: number; cursor?: string; filter: FinanceFilter }
  | { action: 'summary' | 'getSettings' }
  | { action: 'inspectOperation'; operationId: string }
  | ({ action: 'saveExpense'; id: string | null; values: FinanceExpenseValues } & Mutation)
  | ({ action: 'createFuel'; expectedRevision: null; values: FinanceFuelValues } & Mutation)
  | ({ action: 'createVehicle'; expectedRevision: null; values: FinanceVehicleValues } & Mutation)
  | ({ action: 'saveSettings'; values: FinanceSettingsValues } & Mutation)
  | ({ action: 'addCategory'; name: string } & Mutation)
);
export class FinanceContractError extends Error {
  readonly reason = 'INVALID_REQUEST';
  constructor() { super('Requisição financeira inválida.'); }
}
const fail = (): never => { throw new FinanceContractError(); };
function object(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail();
  return value as RecordValue;
}
function keys(value: RecordValue, allowed: readonly string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) fail();
}
function text(value: unknown, max: number, empty = false): string {
  if (typeof value !== 'string' || value.length > max || [...value].some(char => {
    const code = char.charCodeAt(0);
    return code < 32 && ![9, 10, 13].includes(code);
  })) fail();
  const result = (value as string).trim();
  if (!empty && !result) fail();
  return result;
}
function number(value: unknown, max = 1_000_000_000, precision = 2): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max ||
      Math.abs(value * 10 ** precision - Math.round(value * 10 ** precision)) > 0.00001) fail();
  return value as number;
}
function choice<T extends string>(value: unknown, options: readonly T[]): T {
  if (typeof value !== 'string' || !options.includes(value as T)) fail();
  return value as T;
}
function bool(value: unknown): boolean { if (typeof value !== 'boolean') fail(); return value as boolean; }
function date(value: unknown, optional = false): string {
  if (optional && value === '') return '';
  if (typeof value !== 'string' || !/^(?:19|[2-9]\d)\d{2}-\d{2}-\d{2}$/.test(value)) fail();
  const result = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(result.getTime()) || result.toISOString().slice(0, 10) !== value) fail();
  return value as string;
}
function url(value: unknown): string {
  const result = text(value, 2000, true);
  if (result) {
    try { const parsed = new URL(result); if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail(); }
    catch { fail(); }
  }
  return result;
}
function documentId(value: unknown): string { if (!isCursorDocumentId(value)) fail(); return value as string; }
function revision(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{16,256}$/.test(value)) fail();
  return value as string;
}
function operationId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) fail();
  return (value as string).toLowerCase();
}
const defaultFilter: FinanceFilter = { search: '', status: 'all', period: null };
function filter(value: unknown): FinanceFilter {
  if (value === undefined) return { ...defaultFilter };
  const v = object(value); keys(v, ['search', 'status', 'period']);
  let period: FinancePeriod = null;
  if (v.period !== undefined && v.period !== null) {
    const p = object(v.period); keys(p, ['dateBasis', 'start', 'end']);
    period = { dateBasis: choice(p.dateBasis, ['dueDate', 'paymentDate']), start: date(p.start), end: date(p.end) };
    if (period.start > period.end) fail();
  }
  return { search: v.search === undefined ? '' : text(v.search, 200, true),
    status: v.status === undefined ? 'all' : choice(v.status, ['all', 'planned', 'outside_campaign', 'committed', 'paid', 'canceled']), period };
}
function expense(value: unknown): FinanceExpenseValues {
  const v = object(value);
  keys(v, ['description', 'category', 'partyType', 'supplier', 'cpfCnpj', 'pixKeyType', 'pixKey', 'quantity', 'unitValue', 'vehicleRentalValue', 'phase1Value', 'phase2Value', 'contractedPeopleCount', 'status', 'forecastFunding', 'phase1Paid', 'phase2Paid', 'dueDate', 'paymentDate', 'paymentMethod', 'invoiceNumber', 'receiptUrl', 'notes']);
  const result: FinanceExpenseValues = {
    description: text(v.description, 500), category: text(v.category, 80), partyType: choice(v.partyType, ['PF', 'PJ']),
    supplier: text(v.supplier, 200, true), cpfCnpj: text(v.cpfCnpj, 32, true), pixKeyType: text(v.pixKeyType, 32, true), pixKey: text(v.pixKey, 200, true),
    quantity: number(v.quantity, 1_000_000, 4), unitValue: number(v.unitValue, 1_000_000_000, 4), vehicleRentalValue: number(v.vehicleRentalValue),
    phase1Value: number(v.phase1Value), phase2Value: number(v.phase2Value), contractedPeopleCount: number(v.contractedPeopleCount, 1_000_000, 0),
    status: choice(v.status, ['planned', 'committed', 'paid', 'canceled']), forecastFunding: choice(v.forecastFunding, ['campaign', 'outside_campaign']),
    phase1Paid: bool(v.phase1Paid), phase2Paid: bool(v.phase2Paid), dueDate: date(v.dueDate, true), paymentDate: date(v.paymentDate, true),
    paymentMethod: text(v.paymentMethod, 80, true), invoiceNumber: text(v.invoiceNumber, 80, true), receiptUrl: url(v.receiptUrl), notes: text(v.notes, 2000, true),
  };
  const total = result.phase1Value + result.phase2Value;
  if (result.quantity <= 0 || total <= 0 || total > 1_000_000_000 || result.vehicleRentalValue > total ||
      (result.unitValue > 0 && Math.abs(result.quantity * result.unitValue - total) > 0.010000001)) fail();
  if (result.status === 'planned' && (result.phase1Paid || result.phase2Paid || result.paymentDate || result.paymentMethod)) fail();
  if (result.status === 'paid' && (!result.paymentDate || !(result.phase1Paid || result.phase2Paid))) fail();
  return result;
}
function fuel(value: unknown): FinanceFuelValues {
  const v = object(value); keys(v, ['date', 'vehiclePlate', 'vehicleLink', 'contractLinked', 'driver', 'stationName', 'stationCnpj', 'invoiceNumber', 'liters', 'valuePerLiter', 'totalValue', 'paymentMethod', 'phase', 'receiptUrl', 'notes']);
  const result: FinanceFuelValues = {
    date: date(v.date), vehiclePlate: text(v.vehiclePlate, 32).toUpperCase(), vehicleLink: choice(v.vehicleLink, ['Cedido', 'Locado']),
    contractLinked: text(v.contractLinked, 160, true), driver: text(v.driver, 200, true), stationName: text(v.stationName, 200, true), stationCnpj: text(v.stationCnpj, 32, true), invoiceNumber: text(v.invoiceNumber, 80),
    liters: number(v.liters, 1_000_000, 4), valuePerLiter: number(v.valuePerLiter, 1_000_000, 4), totalValue: number(v.totalValue),
    paymentMethod: text(v.paymentMethod, 80, true), phase: choice(v.phase, ['1', '2']), receiptUrl: url(v.receiptUrl), notes: text(v.notes, 2000, true),
  };
  if (!result.totalValue) fail();
  return result;
}
function vehicle(value: unknown): FinanceVehicleValues {
  const v = object(value); keys(v, ['plate', 'model', 'owner', 'link', 'contractNumber', 'startDate', 'endDate', 'driver', 'rentalValue', 'notes']);
  const result: FinanceVehicleValues = {
    plate: text(v.plate, 32).toUpperCase(), model: text(v.model, 160), owner: text(v.owner, 200), link: choice(v.link, ['Cedido', 'Locado']),
    contractNumber: text(v.contractNumber, 120, true), startDate: date(v.startDate, true), endDate: date(v.endDate, true),
    driver: text(v.driver, 200, true), rentalValue: number(v.rentalValue), notes: text(v.notes, 2000, true),
  };
  if (result.startDate && result.endDate && result.startDate > result.endDate) fail();
  return result;
}
function settings(value: unknown): FinanceSettingsValues {
  const v = object(value); keys(v, ['phase1Budget', 'phase2Budget', 'personnelLimit', 'vehicleRentalPercentLimit', 'fuelLimit']);
  return { phase1Budget: number(v.phase1Budget), phase2Budget: number(v.phase2Budget), personnelLimit: number(v.personnelLimit, 1_000_000, 0), vehicleRentalPercentLimit: number(v.vehicleRentalPercentLimit, 100, 4), fuelLimit: number(v.fuelLimit) };
}
export function parseMandatoFinanceRequest(value: unknown): MandatoFinanceRequest {
  const v = object(value);
  if (v.version !== 1) fail();
  const base: Base = { version: 1, tenantId: documentId(v.tenantId) };
  const common = ['version', 'tenantId', 'action'];
  if (v.action === 'summary' || v.action === 'getSettings') { keys(v, common); return { ...base, action: v.action }; }
  if (v.action === 'inspectOperation') {
    keys(v, [...common, 'operationId']); return { ...base, action: v.action, operationId: operationId(v.operationId) };
  }
  if (v.action === 'list') {
    keys(v, [...common, 'resource', 'purpose', 'pageSize', 'cursor', 'filter']);
    const resource = choice(v.resource, ['expenses', 'fuel', 'vehicles', 'contractors', 'duplicates']);
    const purpose = v.purpose === undefined ? 'display' : choice(v.purpose, ['display', 'accountantExport']);
    const pageSize = v.pageSize === undefined ? 50 : number(v.pageSize, 100, 0);
    if (!pageSize || (v.cursor !== undefined && !isCursorToken(v.cursor))) fail();
    if (purpose === 'accountantExport' && !['expenses', 'fuel'].includes(resource)) fail();
    const f = filter(v.filter);
    if (resource !== 'expenses' && (f.status !== 'all' || f.period !== null)) fail();
    if (purpose === 'accountantExport' && (f.search || f.status !== 'all' || f.period !== null)) fail();
    return { ...base, action: 'list', resource, purpose, pageSize, ...(v.cursor === undefined ? {} : { cursor: v.cursor as string }), filter: f };
  }
  const mutation = { operationId: operationId(v.operationId), expectedRevision: revision(v.expectedRevision) };
  if (v.action === 'saveExpense') {
    keys(v, [...common, 'operationId', 'expectedRevision', 'id', 'values']);
    const id = v.id === null ? null : documentId(v.id);
    if ((id === null) !== (mutation.expectedRevision === null)) fail();
    return { ...base, ...mutation, action: v.action, id, values: expense(v.values) };
  }
  if (v.action === 'createFuel' || v.action === 'createVehicle') {
    keys(v, [...common, 'operationId', 'expectedRevision', 'values']); if (mutation.expectedRevision !== null) fail();
    return v.action === 'createFuel' ? { ...base, operationId: mutation.operationId, expectedRevision: null, action: v.action, values: fuel(v.values) }
      : { ...base, operationId: mutation.operationId, expectedRevision: null, action: v.action, values: vehicle(v.values) };
  }
  if (v.action === 'saveSettings') {
    keys(v, [...common, 'operationId', 'expectedRevision', 'values']); return { ...base, ...mutation, action: v.action, values: settings(v.values) };
  }
  if (v.action === 'addCategory') {
    keys(v, [...common, 'operationId', 'expectedRevision', 'name']);
    return { ...base, ...mutation, action: v.action, name: text(v.name, 80).replace(/\s+/g, ' ') };
  }
  return fail();
}

export interface FinanceRecordMeta { id: string; revision: string; createdAt: string | null; updatedAt: string | null }
export type FinanceExpenseDTO = FinanceRecordMeta & {
  values: Partial<FinanceExpenseValues> & { totalValue?: number };
  provenance: { source: 'manual' | 'spreadsheet_2026' | 'accountant_export' | 'contract_platform' | null;
    contractId: string | null; contractorId: string | null; accountingIdentifier: string | null;
    isBudgetEnvelope: boolean | null; bankDocument: string | null };
};
export type FinanceFuelDTO = FinanceRecordMeta & { values: Partial<FinanceFuelValues>; accountingIdentifier: string | null; bankDocument: string | null };
export type FinanceVehicleDTO = FinanceRecordMeta & { values: Partial<FinanceVehicleValues>; active: boolean | null };
export type FinanceContractorDTO = FinanceRecordMeta & {
  values: { active?: boolean; normalizedName?: string; name?: string; partyType?: 'PF' | 'PJ'; cpfCnpj?: string;
    role?: 'Cabo Eleitoral' | 'Coordenador' | 'Prestador PJ' | 'Locação' | 'Combustível' | 'Outro';
    contractId?: string; contractType?: string; contractStatus?: string; firstDue?: string; firstValue?: number;
    firstPaid?: boolean; secondDue?: string; secondValue?: number; secondPaid?: boolean; totalValue?: number;
    expenseId?: string; source?: 'spreadsheet_2026' | 'accountant_export' | 'contract_platform'; notes?: string };
};
export type FinanceDuplicateDTO = FinanceRecordMeta & {
  status: 'pending' | 'approved_duplicate' | 'rejected_duplicate'; incomingName: string;
  incomingCpfCnpj: string | null; incomingContractId: string; possibleContractorId: string;
  possibleName: string; similarity: number; reviewedAt: string | null;
};
export interface FinanceReadMeta { version: 1; tenantId: string; observedAt: string; consistency: 'live'; warnings: string[] }
export type FinancePage<R extends FinanceResource> = FinanceReadMeta & {
  resource: R; purpose: 'display' | 'accountantExport'; filter: FinanceFilter; nextCursor: string | null;
  items: Array<({expenses: FinanceExpenseDTO; fuel: FinanceFuelDTO; vehicles: FinanceVehicleDTO;
    contractors: FinanceContractorDTO; duplicates: FinanceDuplicateDTO})[R]>;
};
export type FinanceSettingsDTO = FinanceReadMeta & {
  revision: string | null; stored: boolean; values: FinanceSettingsValues; categories: string[];
};
export type FinanceSummaryDTO = FinanceReadMeta & {
  scope: 'tenant-global'; scannedCounts: Record<FinanceResource, number>;
  totals: { total: number; phase1: number; phase2: number; paid: number; people: number; vehicleRental: number; fuel: number };
  forecasts: { total: number; campaign: number; outsideCampaign: number };
  categorySummary: Array<{ category: string; value: number }>;
  upcoming: FinanceExpenseDTO[]; settings: { stored: boolean; revision: string | null; values: FinanceSettingsValues };
};
export interface FinanceReceipt {
  version: 1; tenantId: string; operationId: string; action: 'saveExpense' | 'createFuel' | 'createVehicle' | 'saveSettings' | 'addCategory';
  status: 'confirmed'; resource: 'expenses' | 'fuel' | 'vehicles' | 'settings'; id: string;
  revision: null; confirmedAt: string;
}
export type FinanceOperationResult = FinanceReceipt | { version: 1; tenantId: string; operationId: string; status: 'unknown' };
