import type { Unified } from '../app/amendments-types';
import type { BeneficiaryProfile } from '../app/amendments-beneficiary-profile';
export interface BeneficiarySource {
  context(): Promise<{ name: string; years: number[] }>;
  profile(cnpj: string, year: number): Promise<BeneficiaryProfile>;
}
export const beneficiaryMetrics = [['indicated','Indicado ao CNPJ'],['proposals','Em propostas vigentes'],['committed','Empenhado ao CNPJ'],['transfers','Repasses publicados'],['paid','Pago atribuído'],['received','Recebido em conta']] as const;
export const beneficiaryCoverage = {confirmed:'Confirmado para o CNPJ',partial:'Cobertura parcial',unavailable:'Informação indisponível'};
export function beneficiaryRows(profiles: BeneficiaryProfile[]) {
  return profiles.flatMap(profile => profile.amendments.flatMap(item => item.records.map(record => ({ ...record, amendment: item.amendment, year: item.year }))));
}
export type BeneficiaryFilters = { search:string; years:string[]; amendments:string[]; sources:string[]; statuses:string[]; roles:string[]; municipalities:string[] };
const foldBeneficiarySearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g,'');
export function filterBeneficiaryRows(rows: ReturnType<typeof beneficiaryRows>, filters: BeneficiaryFilters) {
  const query=foldBeneficiarySearch(filters.search);
  return rows.filter(row => (!filters.years.length||filters.years.includes(String(row.year))) && (!filters.amendments.length||filters.amendments.includes(row.amendment)) && (!filters.sources.length||filters.sources.includes(row.source)) && (!filters.statuses.length||filters.statuses.includes(row.status||'')) && (!filters.roles.length||filters.roles.includes(row.role||'')) && (!filters.municipalities.length||filters.municipalities.includes(row.municipality||'')) && (!query||foldBeneficiarySearch([row.year,row.amendment,row.source,row.status,row.role,row.proposalNumber,row.name,row.object,row.municipality,row.amountLabel].join(' ')).includes(query)));
}
export function validBeneficiaryProfile(value: BeneficiaryProfile, cnpj: string, year: number): boolean {
  return !!value && value.cnpj === cnpj && value.year === year && ['materialized','not_collected'].includes(value.scopeStatus) && typeof value.scopePartial === 'boolean' && Array.isArray(value.amendments) && value.amendments.every(item => item.year === year && typeof item.amendment === 'string' && Array.isArray(item.records) && item.records.every(row => typeof row.id === 'string' && typeof row.source === 'string' && (row.amount === null || typeof row.amount === 'number' && Number.isFinite(row.amount)))) && (!value.summary || beneficiaryMetrics.every(([key]) => {const m=value.summary![key];return !!m && ['confirmed','partial','unavailable'].includes(m.coverage) && typeof m.note === 'string' && (m.amount === null || typeof m.amount === 'number' && Number.isFinite(m.amount));}));
}

/** Progressive numeric CNPJ mask; requests continue to carry only digits. */
export function maskBeneficiaryCnpj(value: string): string {
  return value.replace(/\D/g, '').slice(0,14).replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2}\.\d{3})(\d)/, '$1.$2').replace(/(\.\d{3})(\d)/, '$1/$2').replace(/(\/\d{4})(\d)/, '$1-$2');
}
export function groupBeneficiaryAmendments(rows: ReturnType<typeof beneficiaryRows>) {
  const groups=new Map<string,{amendment:string;year:number;records:typeof rows}>();
  for(const record of rows){const key=`${record.year}:${record.amendment}`;let group=groups.get(key);if(!group){group={amendment:record.amendment,year:record.year,records:[]};groups.set(key,group);}group.records.push(record);}
  return [...groups.values()];
}

/** Adapt the published CNPJ slice without inventing full-amendment totals. */
export function beneficiaryAmendmentCardRow(group: ReturnType<typeof groupBeneficiaryAmendments>[number], cnpj: string): Unified {
  return {
    id: `${group.year}:${group.amendment}`, amendment: group.amendment,
    rows: group.records.map(record => ({
      id: record.id, source: record.source, amendment: group.amendment, year: group.year,
      beneficiary: record.name, beneficiaryDocument: cnpj, beneficiaryRole: record.role ?? undefined,
      proposalNumber: record.proposalNumber ?? undefined, status: record.status ?? '',
      object: record.object ?? undefined, municipality: record.municipality ?? undefined,
      date: record.date ?? '', amount: record.amount, detail: record.amountLabel ?? '', payment: false,
      publishedLink: { amountLabel: record.amountLabel },
    })),
    essential: { rp: null, year: group.year, amendment: group.amendment, budgetUnits: [],
      beneficiaries: [...new Set(group.records.map(record => record.name).filter(Boolean))],
      commitments: [], liquidations: [], payments: [], totalPaid: null,
      clientAttributedPaid: null, clientAttributionStatus: 'not_confirmed' },
    paymentStatus: '', paid: null, committed: null, settled: null, conflicts: [],
  };
}
