export type ReportFacetOption = {key: string; label: string};

type ReportFilterRecord = {
  amendment: string;
  year?: number;
  source: string;
  actionCode?: string;
  budgetUnit?: string;
  beneficiary: string;
  beneficiaryRole?: string;
  documentCode?: string;
  officialClassification?: boolean;
  detail: string;
};

type ReportFilterAmendment = {
  amendment: string;
  essential?: {year: number; budgetUnits?: readonly string[]};
  programIdentities?: readonly {key: string; code: string; name: string | null}[];
  lastPaymentDate?: string | null;
  rows: readonly ReportFilterRecord[];
};

export const emptyReportFilters = {program: 'all', action: 'all', locality: 'all', ministry: 'all'};
type ReportFilters = typeof emptyReportFilters;

export function normalizeReportText(text: string) {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
}

function localityLabel(value: string | undefined) {
  const label = (value || '').replace(/\s+/g, ' ').trim();
  const key = normalizeReportText(label);
  if (!key || /^(?:all|unidentified|nao informad[ao](?: pela fonte)?|nao disponivel|sem informacao|nao se aplica|n\/a|—|-|null)$/.test(key)) return null;
  if (!/\p{L}/u.test(label)) return null;
  return {key, label};
}

function pageFacets(row: ReportFilterAmendment) {
  const year = row.essential?.year ?? Number(row.amendment.slice(0, 4));
  const program = (row.programIdentities || []).map(({key, name, code}) => ({
    key, label: [name || 'Nome não informado', code].filter(Boolean).join(' · '),
  }));
  const action: ReportFacetOption[] = [];
  const locality: ReportFacetOption[] = [];
  const units = new Set(row.essential?.budgetUnits || []);
  for (const record of row.rows) {
    if (record.amendment !== row.amendment || (record.year !== undefined && record.year !== year)) continue;
    const code = record.actionCode?.trim().toUpperCase();
    if (code && /^[A-Z0-9]{4}$/.test(code)) action.push({key: code, label: code});
    if (record.budgetUnit) units.add(record.budgetUnit);

    // These labels are part of the published Portal and Parcerias rows.
    // A beneficiary of an execution document does not identify its locality.
    let labels: (string | undefined)[] = [];
    if (record.source === 'transparencia' && record.officialClassification && !record.documentCode && record.beneficiaryRole !== 'execution') {
      labels = [record.beneficiary, /(?:^|\. )Localidade:\s*(.*?)\.?$/.exec(record.detail)?.[1]];
    } else if (record.source === 'parcerias' && record.beneficiaryRole === 'indication') {
      labels = [/(?:^|\. )Município:\s*(.+?); UF:/.exec(record.detail)?.[1]];
    }
    for (const label of labels) {
      const option = localityLabel(label);
      if (option) locality.push(option);
    }
  }
  const ministry = [...units].map(unit => unit.trim()).filter(unit => /^\d{5}$/.test(unit))
    .map(unit => ({key: `${unit.slice(0, 2)}000`, unit}));
  return {program, action, locality, ministry};
}

export function filterAmendmentReportPage<T extends ReportFilterAmendment>(rows: readonly T[], filters: ReportFilters, paymentDateFrom = '', paymentDateTo = '') {
  const programs = new Map<string, ReportFacetOption>();
  const actions = new Map<string, ReportFacetOption>();
  const localities = new Map<string, ReportFacetOption>();
  const ministries = new Map<string, Set<string>>();
  const matches = (selected: string, options: readonly {key: string}[]) =>
    selected === 'all' || (selected === 'unidentified' ? !options.length : options.some(option => option.key === selected));
  const visible = rows.filter(row => {
    const {program, action, locality, ministry} = pageFacets(row);
    for (const option of program) if (!programs.has(option.key)) programs.set(option.key, option);
    for (const option of action) if (!actions.has(option.key)) actions.set(option.key, option);
    for (const option of locality) if (!localities.has(option.key)) localities.set(option.key, option);
    for (const {key, unit} of ministry) {
      const units = ministries.get(key) || new Set<string>();
      units.add(unit);
      ministries.set(key, units);
    }
    const paymentDate = row.lastPaymentDate?.slice(0, 10) || '';
    return (!paymentDateFrom || (paymentDate !== '' && paymentDate >= paymentDateFrom))
      && (!paymentDateTo || (paymentDate !== '' && paymentDate <= paymentDateTo))
      && matches(filters.program, program) && matches(filters.action, action)
      && matches(filters.locality, locality) && matches(filters.ministry, ministry);
  });
  const sorted = (options: Map<string, ReportFacetOption>) => [...options.values()]
    .sort((left, right) => left.label.localeCompare(right.label, 'pt-BR'));
  return {
    rows: visible,
    options: {
      program: sorted(programs),
      action: sorted(actions),
      locality: sorted(localities),
      ministry: [...ministries].sort(([left], [right]) => left.localeCompare(right))
        .map(([key, units]) => ({key, label: `Órgão ${key} · UO ${[...units].sort().join(', ')}`})),
    },
  };
}
