import { AmendmentRow, normalize } from './amendments-core';

export type FinancialPhase = 'COMMITMENT' | 'LIQUIDATION' | 'PAYMENT' | 'OTHER';

export type FinancialDocumentIdentity = {
  key: string;
  year: number;
  managementUnit: string;
  management: string;
  documentType: string;
  documentNumber: string;
  documentCode: string;
};

export type FinancialFactEvidence = {
  source: string;
  sourceRecordId: string;
  amendment: string;
  status: string;
  date: string;
  amount: number | null;
  documentCode: string;
};

export type CanonicalFinancialFact = FinancialDocumentIdentity & {
  factId: string;
  phase: FinancialPhase;
  amendments: string[];
  sources: string[];
  sourceRecords: FinancialFactEvidence[];
  amount: number | null;
  amountConflict: boolean;
};

const documentPattern = /^(\d{6})(\d{5})(\d{4})([A-Z]{2})(\d{6})$/i;

export function parseFinancialDocumentCode(value: unknown): FinancialDocumentIdentity | null {
  const documentCode = String(value || '').trim().toUpperCase();
  const match = documentCode.match(documentPattern);
  if (!match) return null;
  const [, managementUnit, management, year, documentType, documentNumber] = match;
  return {
    key: `${year}|${managementUnit}|${management}|${documentType}|${documentNumber}`,
    year: Number(year),
    managementUnit,
    management,
    documentType,
    documentNumber,
    documentCode,
  };
}

export function financialPhase(row: Pick<AmendmentRow, 'status' | 'payment'>, documentType: string): FinancialPhase {
  const status = normalize(row.status);
  if (documentType === 'OB' || row.payment || status.includes('pagamento')) return 'PAYMENT';
  if (status.includes('liquidacao') || status.includes('liquidado')) return 'LIQUIDATION';
  if (documentType === 'NE' || status.includes('empenho')) return 'COMMITMENT';
  return 'OTHER';
}

export function canonicalizeFinancialFacts(rows: readonly AmendmentRow[]): CanonicalFinancialFact[] {
  const facts = new Map<string, CanonicalFinancialFact>();
  for (const row of rows) {
    const identity = parseFinancialDocumentCode(row.documentCode);
    if (!identity) continue;
    const evidence: FinancialFactEvidence = {
      source: row.source,
      sourceRecordId: row.id,
      amendment: row.amendment,
      status: row.status,
      date: row.date,
      amount: row.amount,
      documentCode: identity.documentCode,
    };
    const current = facts.get(identity.key);
    if (!current) {
      facts.set(identity.key, {
        ...identity,
        factId: identity.key,
        phase: financialPhase(row, identity.documentType),
        amendments: [row.amendment],
        sources: [row.source],
        sourceRecords: [evidence],
        amount: row.amount,
        amountConflict: false,
      });
      continue;
    }
    if (!current.sourceRecords.some(record => record.source === row.source && record.sourceRecordId === row.id)) {
      current.sourceRecords.push(evidence);
    }
    if (!current.sources.includes(row.source)) current.sources.push(row.source);
    if (!current.amendments.includes(row.amendment)) current.amendments.push(row.amendment);
    const phases = new Set([current.phase, financialPhase(row, identity.documentType)]);
    if (phases.has('PAYMENT')) current.phase = 'PAYMENT';
    else if (phases.has('LIQUIDATION')) current.phase = 'LIQUIDATION';
    else if (phases.has('COMMITMENT')) current.phase = 'COMMITMENT';
    const amounts = [...new Set(current.sourceRecords.map(record => record.amount).filter((amount): amount is number => typeof amount === 'number'))];
    current.amountConflict = amounts.length > 1;
    current.amount = amounts.length === 1 ? amounts[0] : null;
  }
  return [...facts.values()].sort((a, b) => a.key.localeCompare(b.key));
}
