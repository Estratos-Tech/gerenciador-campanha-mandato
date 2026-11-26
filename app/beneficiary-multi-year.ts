import type { BeneficiaryProfile } from './amendments-beneficiary-profile';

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
