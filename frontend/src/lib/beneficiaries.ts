export type Company = {
  cnpj: string; legalName: string; tradeName: string | null; registrationStatus: string | null;
  municipality: string | null; state: string | null; address: string | null; primaryActivity: string | null;
  legalNature: string | null; openedAt: string | null; sourceName: string; sourceUrl: string; checkedAt: string; stale: boolean;
};
export type BeneficiaryMetric = { amount: number | null; coverage: 'confirmed' | 'partial' | 'unavailable'; note: string };
export type BeneficiaryProfile = {
  cnpj: string; year: number; company: Company | null; companyStatus: string; companyMessage: string;
  scopeStatus: string; scopePartial: boolean; scopeGeneratedAt: string | null;
  summary?: Record<'indicated' | 'proposals' | 'committed' | 'transfers' | 'paid' | 'received', BeneficiaryMetric>;
  amendments: { amendment: string; year: number; records: { id: string; source: string; role: string | null;
    name: string; proposalNumber: string | null; status: string | null; object: string | null;
    municipality: string | null; date: string | null; amount: number | null; amountLabel: string | null }[] }[];
};

// Filtering and aggregation preserved from the legacy beneficiary contract.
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



export type MultiYearBeneficiaryProfile = BeneficiaryProfile & {
  selectedYears: number[];
  failedYears: number[];
  yearsWithoutSnapshot: number[];
  yearSnapshots: { year: number; generatedAt: string | null; partial: boolean; status: string }[];
};

const metricKeys = ['indicated', 'proposals', 'committed', 'transfers', 'paid', 'received'] as const;

/** Soma somente a mesma etapa financeira, uma vez por exercício consultado. */
export function combineBeneficiaryYears(
  profiles: BeneficiaryProfile[],
  selectedYears: number[],
  failedYears: number[] = [],
): MultiYearBeneficiaryProfile | null {
  if (!profiles.length) return null;
  const years = [...new Set(selectedYears)].sort((a, b) => b - a);
  const valid = [...new Map(profiles.filter(profile => years.includes(profile.year) && profile.cnpj === profiles[0].cnpj).map(profile => [profile.year, profile])).values()];
  if (!valid.length) return null;
  const ordered = [...valid].sort((a, b) => b.year - a.year);
  const latest = ordered[0];
  const yearsWithoutSnapshot = ordered.filter(profile => profile.scopeStatus === 'not_collected').map(profile => profile.year);
  const incomplete = failedYears.length > 0 || yearsWithoutSnapshot.length > 0 || ordered.length !== years.length || ordered.some(profile => profile.scopePartial);
  const summary = Object.fromEntries(metricKeys.map(key => {
    const available = ordered.map(profile => ({ year: profile.year, metric: profile.summary?.[key] })).filter(entry => entry.metric?.amount !== null && entry.metric?.amount !== undefined);
    const missing = years.filter(year => !available.some(entry => entry.year === year));
    const amount = available.length ? available.reduce((total, entry) => total + (entry.metric?.amount ?? 0), 0) : null;
    const partial = incomplete || missing.length > 0 || available.some(entry => entry.metric?.coverage !== 'confirmed');
    const coverage = amount === null ? 'unavailable' : partial ? 'partial' : 'confirmed';
    const note = `Soma da mesma etapa para este CNPJ nos exercícios selecionados. ${available.length ? `Valor publicado em ${available.map(entry => entry.year).join(', ')}.` : 'Nenhum valor atribuível publicado.'}${missing.length ? ` Sem valor atribuível em ${missing.join(', ')}; isso não equivale a zero.` : ''}${failedYears.length ? ` Consulta indisponível em ${failedYears.join(', ')}.` : ''} Etapas financeiras e fontes alternativas não são somadas entre si.`;
    return [key, { amount, coverage, note }];
  })) as BeneficiaryProfile['summary'];
  return {
    ...latest,
    company: ordered.find(profile => profile.company)?.company ?? null,
    companyMessage: ordered.find(profile => profile.company)?.companyMessage ?? latest.companyMessage,
    summary,
    amendments: ordered.flatMap(profile => profile.amendments),
    scopePartial: incomplete || ordered.some(profile => profile.scopePartial),
    scopeStatus: ordered.every(profile => profile.scopeStatus === 'not_collected') ? 'not_collected' : 'materialized',
    selectedYears: years,
    failedYears: [...failedYears].sort((a, b) => b - a),
    yearsWithoutSnapshot,
    yearSnapshots: ordered.map(profile => ({ year: profile.year, generatedAt: profile.scopeGeneratedAt, partial: profile.scopePartial, status: profile.scopeStatus })),
  };
}
