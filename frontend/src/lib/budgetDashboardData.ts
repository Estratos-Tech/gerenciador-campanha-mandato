export type CoverageState = "confirmed" | "partial" | "conflict" | "unavailable";

export type BandKey =
  | "conflict"
  | "paid"
  | "committed_unpaid"
  | "budget_uncommitted"
  | "unconfirmed";

export interface MetricContribution {
  amendment: string;
  organKey: string;
  organName: string;
  title: string;
  municipality: string;
  uf: string;
  amount: number | null;
  knownAmount?: number | null;
  coverage: CoverageState;
}

export interface BudgetMetric {
  key: "budget" | "indications" | "committed" | "paid";
  amount: number | null;
  knownAmount?: number | null;
  coverage: CoverageState;
  contributions: MetricContribution[];
}

export interface BandAssignment {
  amendment: string;
  title: string;
  organKey: string;
  organName: string;
  organShortName: string;
  municipality: string;
  uf: string;
  band: BandKey;
  coverage: CoverageState;
  budget: number | null;
  committed: number | null;
  paid: number | null;
}

export interface SelectableAmendment {
  amendment: string;
  shortCode: string;
  title: string;
  organKey: string;
  organName: string;
  organShortName: string;
  municipality: string;
  uf: string;
  budget: number | null;
  committed: number | null;
  paid: number | null;
  band: BandKey;
  hasAlert: boolean;
}

export interface OrganGroup {
  year: number;
  code: string;
  key: string;
  name: string;
  shortName: string;
  metrics: {
    key: "budget" | "indications" | "committed" | "paid";
    amount: number | null;
    knownAmount?: number | null;
    coverage: CoverageState;
  }[];
  amendmentCount: number;
  amendmentCodes?: string[];
}

export interface MunicipalGroup {
  uf: string;
  municipality: string;
  metrics: {
    key: "budget" | "indications" | "committed" | "paid";
    amount: number | null;
    knownAmount?: number | null;
    coverage: CoverageState;
  }[];
  paidPct: number;
  committedPct: number;
  analysisPct: number;
}

export interface BudgetStageProgress {
  numerator?: number | null;
  denominator?: number | null;
  comparableAmendments?: number;
  totalAmendments?: number;
  partial?: boolean;
  key: "budget" | "indications" | "committed" | "paid";
  label: string;
  ratePercent: number | null;
  coverage: CoverageState;
  reason: "CALCULATED" | "UNAVAILABLE";
}

export interface AttentionIndicationItem {
  amendment: string;
  title: string;
  organName: string;
  excessIndication: {
    amount: number | null;
    coverage: CoverageState;
  };
  indicatedNotCommitted: {
    amount: number | null;
    coverage: CoverageState;
  };
}

export interface TemporalPoint {
  month: string;
  mandato: number | null;
  bancada: number | null;
  camara: number | null;
  observedAt?: number;
  comparableAmendments?: number;
}

export interface BudgetResponse {
  year: number;
  generatedAt: number | null;
  partial: boolean;
  stale: boolean;
  executiveSummary: {
    amendments: number;
    scopeComplete: boolean;
    metrics: BudgetMetric[];
    bands: {
      counts: Record<BandKey, number>;
      assignments: BandAssignment[];
      committedAwaitingPayment: {
        amount: number | null;
        coverage: CoverageState;
        reason?: string;
      };
    };
    ministries: {
      organs: OrganGroup[];
    };
    municipalTerritory: {
      municipalities: MunicipalGroup[];
    };
    extensions: {
      ministerialAxes: {
        options: { key: string; code: string; name: string; shortName: string }[];
      };
      retention?: { ratePercent: number | null; comparableAmendments: number; totalAmendments: number; partial: boolean };
      budgetStageProgress: {
        stages: BudgetStageProgress[];
      };
      temporalExecution: {
        available: boolean;
        observed?: boolean;
        excludedMonths?: number[];
        reason: "MONTHLY_HISTORY_MATERIALIZED" | "MONTHLY_HISTORY_NOT_MATERIALIZED" | "NO_COMPARABLE_SNAPSHOT";
        series: TemporalPoint[];
      };
      attentionIndications: {
        eligible: number;
        items: AttentionIndicationItem[];
      };
    };
  };
}

export interface HousePosition {
  year: number;
  status: "available" | "partial" | "unavailable";
  message?: string;
  sourcePublishedAt?: string | null;
  houseAveragePaid?: number | null;
  stateAveragePaid?: number | null;
  rank: number;
  totalDeputies: number;
  paidPercentage: number | null;
  houseAveragePercentage: number | null;
  stateAveragePercentage: number | null;
  committedAwaitingPayment: number;
  scenario: {
    rank: number;
    gain: number;
  } | null;
}

export const bandLabels: Record<BandKey, string> = {
  conflict: "Em conflito",
  paid: "Com pagamento",
  committed_unpaid: "Empenhadas sem pagamento",
  budget_uncommitted: "Dotação sem empenho",
  unconfirmed: "Sem confirmação suficiente",
};

export const bandColors: Record<BandKey, string> = {
  conflict: "bg-light-error dark:bg-dark-error",
  paid: "bg-light-secondary dark:bg-dark-secondary",
  committed_unpaid: "prime-gradient",
  budget_uncommitted: "bg-light-tertiary dark:bg-dark-tertiary",
  unconfirmed: "bg-light-outline-variant dark:bg-dark-outline-variant",
};

export const coverageLabels: Record<CoverageState, string> = {
  confirmed: "Confirmado",
  partial: "Cobertura parcial",
  conflict: "Conflito entre fontes",
  unavailable: "Indisponível",
};

export const budgetLabels: Record<string, string> = {
  budget: "Dotação (LOA)",
  indications: "Indicações",
  committed: "Empenhado",
  paid: "Pago",
};

export function coverageText(coverage: CoverageState | string | undefined): string {
  return coverageLabels[(coverage ?? "unavailable") as CoverageState] ?? "Indisponível";
}

export function money(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "Indisponível";
  }
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function percent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "Indisponível";
  }
  return `${new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value)}%`;
}

export function shortCode(value: string): string {
  if (value.startsWith("EM-")) return value;
  return `EM-${value.slice(0, 4)}-${value.slice(-4)}`;
}

interface RawAmendmentSeed {
  amendment: string;
  title: string;
  organCode: string;
  organName: string;
  shortOrgan: string;
  municipality: string;
  uf: string;
  budget: number | null;
  budgetCov: CoverageState;
  indications: number | null;
  indicationsCov: CoverageState;
  committed: number | null;
  committedCov: CoverageState;
  paid: number | null;
  paidCov: CoverageState;
  forceBand?: BandKey;
}

const RAW_AMENDMENTS_2026: RawAmendmentSeed[] = [
  {
    amendment: "202641200018",
    title: "Custeio MAC e Equipamentos — Santa Casa de Campinas",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "Campinas",
    uf: "SP",
    budget: 2500000,
    budgetCov: "confirmed",
    indications: 2500000,
    indicationsCov: "confirmed",
    committed: 2500000,
    committedCov: "confirmed",
    paid: 2500000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200024",
    title: "Pavimentação Urbana e Recapeamento — Ribeirão Preto",
    organCode: "56000",
    organName: "Ministério das Cidades",
    shortOrgan: "Cidades",
    municipality: "Ribeirão Preto",
    uf: "SP",
    budget: 3200000,
    budgetCov: "confirmed",
    indications: 3200000,
    indicationsCov: "confirmed",
    committed: 3200000,
    committedCov: "confirmed",
    paid: 0,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200031",
    title: "Custeio MAC — Irmandade da Santa Casa de Sorocaba",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "Sorocaba",
    uf: "SP",
    budget: 1850000,
    budgetCov: "confirmed",
    indications: 1850000,
    indicationsCov: "confirmed",
    committed: 1850000,
    committedCov: "confirmed",
    paid: 1850000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200045",
    title: "Laboratório de Tecnologia e Inovação — IFSP São Carlos",
    organCode: "26000",
    organName: "Ministério da Educação (FNDE)",
    shortOrgan: "Educação (FNDE)",
    municipality: "São Carlos",
    uf: "SP",
    budget: 2180000,
    budgetCov: "confirmed",
    indications: 2180000,
    indicationsCov: "confirmed",
    committed: 2180000,
    committedCov: "confirmed",
    paid: 0,
    paidCov: "partial",
  },
  {
    amendment: "202641200052",
    title: "Patrulha Mecanizada Agrícola — Prefeitura de Bauru",
    organCode: "22000",
    organName: "Ministério da Agricultura (MAPA)",
    shortOrgan: "Agricultura (MAPA)",
    municipality: "Bauru",
    uf: "SP",
    budget: 1450000,
    budgetCov: "confirmed",
    indications: 1450000,
    indicationsCov: "confirmed",
    committed: 0,
    committedCov: "confirmed",
    paid: 0,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200067",
    title: "Macrodrenagem Urbana e Contenção — Prefeitura de Marília",
    organCode: "53000",
    organName: "Ministério da Integração e Desenv. Regional",
    shortOrgan: "Integração (MIDR)",
    municipality: "Marília",
    uf: "SP",
    budget: 2300000,
    budgetCov: "confirmed",
    indications: 2480000, // Excesso acima da dotação (conflito)
    indicationsCov: "conflict",
    committed: 0,
    committedCov: "conflict",
    paid: 0,
    paidCov: "confirmed",
    forceBand: "conflict",
  },
  {
    amendment: "202641200073",
    title: "Equipamentos Hospital Regional Sul (Tomógrafo & UTI)",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "Ribeirão Preto",
    uf: "SP",
    budget: 2800000,
    budgetCov: "confirmed",
    indications: 2980000, // Excesso acima da dotação + não empenhado
    indicationsCov: "conflict",
    committed: 2100000,
    committedCov: "confirmed",
    paid: 0,
    paidCov: "confirmed",
    forceBand: "conflict",
  },
  {
    amendment: "202641200081",
    title: "Ampliação UBS Jardim das Flores & Saúde Bucal",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "São José dos Campos",
    uf: "SP",
    budget: 1400000,
    budgetCov: "confirmed",
    indications: 1400000,
    indicationsCov: "confirmed",
    committed: 0,
    committedCov: "confirmed",
    paid: 0,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200094",
    title: "Creche Proinfância Tipo 1 — Zona Norte de Guarulhos",
    organCode: "26000",
    organName: "Ministério da Educação (FNDE)",
    shortOrgan: "Educação (FNDE)",
    municipality: "Guarulhos",
    uf: "SP",
    budget: 2450000,
    budgetCov: "confirmed",
    indications: 2450000,
    indicationsCov: "confirmed",
    committed: 2450000,
    committedCov: "confirmed",
    paid: 1850000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200102",
    title: "Recapeamento Viário Corredor Sul — Campinas",
    organCode: "56000",
    organName: "Ministério das Cidades",
    shortOrgan: "Cidades",
    municipality: "Campinas",
    uf: "SP",
    budget: 3200000,
    budgetCov: "confirmed",
    indications: 3200000,
    indicationsCov: "confirmed",
    committed: 3200000,
    committedCov: "confirmed",
    paid: 3200000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200115",
    title: "Atenção Primária & Frota SAMU — Região de Franca",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "Franca",
    uf: "SP",
    budget: 1950000,
    budgetCov: "confirmed",
    indications: 1950000,
    indicationsCov: "confirmed",
    committed: 1950000,
    committedCov: "confirmed",
    paid: 1950000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200128",
    title: "Modernização de Escolas Técnicas Estaduais — ABC",
    organCode: "26000",
    organName: "Ministério da Educação (FNDE)",
    shortOrgan: "Educação (FNDE)",
    municipality: "Santo André",
    uf: "SP",
    budget: 1620000,
    budgetCov: "confirmed",
    indications: 1620000,
    indicationsCov: "confirmed",
    committed: 1200000,
    committedCov: "confirmed",
    paid: 640000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200134",
    title: "Pavimentação & Iluminação LED — Zona Leste Sorocaba",
    organCode: "56000",
    organName: "Ministério das Cidades",
    shortOrgan: "Cidades",
    municipality: "Sorocaba",
    uf: "SP",
    budget: 1900000,
    budgetCov: "confirmed",
    indications: 1900000,
    indicationsCov: "confirmed",
    committed: 950000,
    committedCov: "confirmed",
    paid: 950000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200149",
    title: "Consórcio Intermunicipal Alta Mogiana — Estradas Vicinais",
    organCode: "22000",
    organName: "Ministério da Agricultura (MAPA)",
    shortOrgan: "Agricultura (MAPA)",
    municipality: "Franca",
    uf: "SP",
    budget: 1650000,
    budgetCov: "confirmed",
    indications: 1650000,
    indicationsCov: "confirmed",
    committed: 1650000,
    committedCov: "confirmed",
    paid: 0,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200156",
    title: "Oncologia & Radioterapia — Hospital de Amor / Interior",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "Barretos",
    uf: "SP",
    budget: 2600000,
    budgetCov: "confirmed",
    indications: 2600000,
    indicationsCov: "confirmed",
    committed: 2600000,
    committedCov: "confirmed",
    paid: 2600000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200163",
    title: "Saneamento & Abastecimento Rural — Vale do Ribeira",
    organCode: "53000",
    organName: "Ministério da Integração e Desenv. Regional",
    shortOrgan: "Integração (MIDR)",
    municipality: "Registro",
    uf: "SP",
    budget: 1100000,
    budgetCov: "confirmed",
    indications: null,
    indicationsCov: "unavailable",
    committed: null,
    committedCov: "unavailable",
    paid: null,
    paidCov: "unavailable",
    forceBand: "unconfirmed",
  },
  {
    amendment: "202641200171",
    title: "Custeio Média Complexidade — Santa Casa de Piracicaba",
    organCode: "36000",
    organName: "Ministério da Saúde (FNS)",
    shortOrgan: "Saúde (FNS)",
    municipality: "Piracicaba",
    uf: "SP",
    budget: 1750000,
    budgetCov: "confirmed",
    indications: 1750000,
    indicationsCov: "confirmed",
    committed: 1750000,
    committedCov: "confirmed",
    paid: 1750000,
    paidCov: "confirmed",
  },
  {
    amendment: "202641200188",
    title: "Transporte Escolar Acessível (Caminho da Escola)",
    organCode: "26000",
    organName: "Ministério da Educação (FNDE)",
    shortOrgan: "Educação (FNDE)",
    municipality: "Jundiaí",
    uf: "SP",
    budget: 1940000,
    budgetCov: "confirmed",
    indications: 1940000,
    indicationsCov: "confirmed",
    committed: 1940000,
    committedCov: "confirmed",
    paid: 940000,
    paidCov: "confirmed",
  },
];

function classifyBand(seed: RawAmendmentSeed): BandKey {
  if (seed.forceBand) return seed.forceBand;
  if (
    seed.budgetCov === "conflict" ||
    seed.indicationsCov === "conflict" ||
    seed.committedCov === "conflict" ||
    seed.paidCov === "conflict"
  ) {
    return "conflict";
  }
  if (seed.paid != null && seed.paid > 0) return "paid";
  if (seed.committed != null && seed.committed > 0) return "committed_unpaid";
  if (seed.budget != null && seed.budget > 0 && seed.committedCov === "confirmed") {
    return "budget_uncommitted";
  }
  return "unconfirmed";
}

function buildScaledSeeds(yearNum: number): RawAmendmentSeed[] {
  const factor = yearNum === 2024 ? 0.86 : yearNum === 2025 ? 0.94 : 1;
  const yearPrefix = String(yearNum);

  return RAW_AMENDMENTS_2026.map((seed) => {
    const scaleVal = (v: number | null) =>
      v === null ? null : Math.round((v * factor) / 1000) * 1000;

    // Em 2024/2025 parte maior já foi paga e menos pendências
    const paidBoost =
      yearNum === 2024 && seed.committed && (seed.paid ?? 0) === 0
        ? Math.round((seed.committed * 0.85 * factor) / 1000) * 1000
        : yearNum === 2025 && seed.committed && (seed.paid ?? 0) === 0
        ? Math.round((seed.committed * 0.45 * factor) / 1000) * 1000
        : scaleVal(seed.paid);

    return {
      ...seed,
      amendment: `${yearPrefix}${seed.amendment.slice(4)}`,
      budget: scaleVal(seed.budget),
      indications: scaleVal(seed.indications),
      committed: scaleVal(seed.committed),
      paid: paidBoost,
    };
  });
}

export function getSelectableAmendments(yearNum: number): SelectableAmendment[] {
  return buildScaledSeeds(yearNum).map((seed) => {
    const hasExcess =
      seed.budget !== null && seed.indications !== null && seed.indications > seed.budget;
    const hasUncommitted =
      seed.indications !== null &&
      seed.committed !== null &&
      seed.indications > seed.committed;
    return {
      amendment: seed.amendment,
      shortCode: shortCode(seed.amendment),
      title: seed.title,
      organKey: `${yearNum}:${seed.organCode}`,
      organName: seed.organName,
      organShortName: seed.shortOrgan,
      municipality: seed.municipality,
      uf: seed.uf,
      budget: seed.budget,
      committed: seed.committed,
      paid: seed.paid,
      band: classifyBand(seed),
      hasAlert: Boolean(hasExcess || hasUncommitted),
    };
  });
}

export function getBudgetSnapshot(
  yearNum: number,
  generatedAt = Date.UTC(2026, 11, 10, 14, 15, 0),
  selectedAmendments?: string[]
): { response: BudgetResponse; position: HousePosition } {
  const allSeeds = buildScaledSeeds(yearNum);
  const selectedSet = selectedAmendments ? new Set(selectedAmendments) : null;
  const scaledSeeds = selectedSet
    ? allSeeds.filter((seed) => selectedSet.has(seed.amendment))
    : allSeeds;

  const assignments: BandAssignment[] = scaledSeeds.map((seed) => ({
    amendment: seed.amendment,
    title: seed.title,
    organKey: `${yearNum}:${seed.organCode}`,
    organName: seed.organName,
    organShortName: seed.shortOrgan,
    municipality: seed.municipality,
    uf: seed.uf,
    band: classifyBand(seed),
    coverage:
      seed.committedCov === "conflict" || seed.indicationsCov === "conflict"
        ? "conflict"
        : seed.paidCov === "unavailable" || seed.committedCov === "unavailable"
        ? "unavailable"
        : seed.paidCov === "partial"
        ? "partial"
        : "confirmed",
    budget: seed.budget,
    committed: seed.committed,
    paid: seed.paid,
  }));

  const bandCounts: Record<BandKey, number> = {
    conflict: 0,
    paid: 0,
    committed_unpaid: 0,
    budget_uncommitted: 0,
    unconfirmed: 0,
  };
  for (const item of assignments) {
    bandCounts[item.band] += 1;
  }

  const buildMetric = (
    key: "budget" | "indications" | "committed" | "paid"
  ): BudgetMetric => {
    const contributions: MetricContribution[] = scaledSeeds.map((s) => {
      const val =
        key === "budget"
          ? s.budget
          : key === "indications"
          ? s.indications
          : key === "committed"
          ? s.committed
          : s.paid;
      const cov =
        key === "budget"
          ? s.budgetCov
          : key === "indications"
          ? s.indicationsCov
          : key === "committed"
          ? s.committedCov
          : s.paidCov;
      return {
        amendment: s.amendment,
        organKey: `${yearNum}:${s.organCode}`,
        organName: s.organName,
        title: s.title,
        municipality: s.municipality,
        uf: s.uf,
        amount: val,
        knownAmount: val,
        coverage: cov,
      };
    });

    const knownTotal = contributions.reduce(
      (acc, c) => acc + (c.amount ?? 0),
      0
    );
    const hasPartialOrUnavailable = contributions.some(
      (c) => c.coverage === "unavailable" || c.coverage === "partial"
    );
    const hasConflict = contributions.some((c) => c.coverage === "conflict");

    return {
      key,
      amount: knownTotal,
      knownAmount: knownTotal,
      coverage: hasConflict
        ? "partial"
        : hasPartialOrUnavailable
        ? "partial"
        : "confirmed",
      contributions,
    };
  };

  const budgetMetric = buildMetric("budget");
  const indicationsMetric = buildMetric("indications");
  const committedMetric = buildMetric("committed");
  const paidMetric = buildMetric("paid");
  const metrics = [budgetMetric, indicationsMetric, committedMetric, paidMetric];

  const organOrder = ["36000", "56000", "26000", "22000", "53000"];
  const organs: OrganGroup[] = organOrder
    .map((code): OrganGroup | null => {
      const items = scaledSeeds.filter((s) => s.organCode === code);
      if (!items.length) return null;
      const sumField = (
        getter: (s: RawAmendmentSeed) => number | null,
        covGetter: (s: RawAmendmentSeed) => CoverageState
      ) => {
        const total = items.reduce((a, b) => a + (getter(b) ?? 0), 0);
        const partial = items.some((x) => covGetter(x) !== "confirmed");
        return {
          amount: total,
          knownAmount: total,
          coverage: (partial ? "partial" : "confirmed") as CoverageState,
        };
      };
      return {
        year: yearNum,
        code,
        key: `${yearNum}:${code}`,
        name: items[0].organName,
        shortName: items[0].shortOrgan,
        amendmentCount: items.length,
        metrics: [
          { key: "budget" as const, ...sumField((x) => x.budget, (x) => x.budgetCov) },
          {
            key: "indications" as const,
            ...sumField((x) => x.indications, (x) => x.indicationsCov),
          },
          { key: "committed" as const, ...sumField((x) => x.committed, (x) => x.committedCov) },
          { key: "paid" as const, ...sumField((x) => x.paid, (x) => x.paidCov) },
        ],
      };
    })
    .filter((o): o is OrganGroup => o !== null);

  // Munícipios agregados dinamicamente (top 4 por dotação / pago)
  const cityMap = new Map<
    string,
    { municipality: string; uf: string; budget: number; committed: number; paid: number; partial: boolean }
  >();
  for (const s of scaledSeeds) {
    const k = `${s.uf}:${s.municipality}`;
    const curr = cityMap.get(k) ?? {
      municipality: s.municipality,
      uf: s.uf,
      budget: 0,
      committed: 0,
      paid: 0,
      partial: false,
    };
    curr.budget += s.budget ?? 0;
    curr.committed += s.committed ?? 0;
    curr.paid += s.paid ?? 0;
    if (s.paidCov !== "confirmed" || s.committedCov !== "confirmed") curr.partial = true;
    cityMap.set(k, curr);
  }
  const municipalities: MunicipalGroup[] = Array.from(cityMap.values())
    .sort((a, b) => b.paid - a.paid || b.budget - a.budget)
    .slice(0, 4)
    .map((m) => {
      const denom = Math.max(1, m.budget);
      const paidPct = Math.round((m.paid / denom) * 100);
      const committedUnpaid = Math.max(0, m.committed - m.paid);
      const committedPct = Math.round((committedUnpaid / denom) * 100);
      const analysisPct = Math.max(0, 100 - paidPct - committedPct);
      return {
        uf: m.uf,
        municipality: m.municipality,
        paidPct,
        committedPct,
        analysisPct,
        metrics: [
          { key: "budget", amount: m.budget, knownAmount: m.budget, coverage: "confirmed" },
          {
            key: "committed",
            amount: m.committed,
            knownAmount: m.committed,
            coverage: m.partial ? "partial" : "confirmed",
          },
          {
            key: "paid",
            amount: m.paid,
            knownAmount: m.paid,
            coverage: m.partial ? "partial" : "confirmed",
          },
        ],
      };
    });

  const totalBudget = Math.max(1, budgetMetric.amount ?? 1);
  const stages: BudgetStageProgress[] = [
    {
      key: "budget",
      label: "Autorizado (LOA)",
      ratePercent: 100,
      coverage: budgetMetric.coverage,
      reason: "CALCULATED",
    },
    {
      key: "indications",
      label: "Indicações Formalizadas",
      ratePercent: Number((((indicationsMetric.amount ?? 0) / totalBudget) * 100).toFixed(1)),
      coverage: indicationsMetric.coverage,
      reason: "CALCULATED",
    },
    {
      key: "committed",
      label: "Empenhado",
      ratePercent: Number((((committedMetric.amount ?? 0) / totalBudget) * 100).toFixed(1)),
      coverage: committedMetric.coverage,
      reason: "CALCULATED",
    },
    {
      key: "paid",
      label: "Pago",
      ratePercent: Number((((paidMetric.amount ?? 0) / totalBudget) * 100).toFixed(1)),
      coverage: paidMetric.coverage,
      reason: "CALCULATED",
    },
  ];

  // Indicações que pedem atenção: excesso sobre dotação OU indicado ainda não empenhado
  const attentionItems: AttentionIndicationItem[] = scaledSeeds
    .map((s) => {
      const excess =
        s.budget !== null && s.indications !== null && s.indications > s.budget
          ? s.indications - s.budget
          : null;
      const notCommitted =
        s.indications !== null && s.committed !== null && s.indications > s.committed
          ? s.indications - s.committed
          : null;
      if (excess === null && (notCommitted === null || notCommitted <= 0)) {
        return null;
      }
      return {
        amendment: s.amendment,
        title: s.title,
        organName: s.shortOrgan,
        excessIndication: {
          amount: excess,
          coverage: excess !== null ? "confirmed" : "unavailable",
        },
        indicatedNotCommitted: {
          amount: notCommitted && notCommitted > 0 ? notCommitted : null,
          coverage: notCommitted && notCommitted > 0 ? s.committedCov : "unavailable",
        },
      };
    })
    .filter((item): item is AttentionIndicationItem => item !== null)
    .sort(
      (a, b) =>
        (b.excessIndication.amount ?? 0) - (a.excessIndication.amount ?? 0) ||
        (b.indicatedNotCommitted.amount ?? 0) - (a.indicatedNotCommitted.amount ?? 0)
    );

  const committedTotal = committedMetric.amount ?? 0;
  const paidTotal = paidMetric.amount ?? 0;
  const committedAwaiting = Math.max(0, committedTotal - paidTotal);

  const temporalSeries: TemporalPoint[] =
    yearNum === 2026
      ? [
          { month: "Jan", mandato: 2.1, bancada: 4.5, camara: 6.2 },
          { month: "Mar", mandato: 8.4, bancada: 14.2, camara: 19.5 },
          { month: "Mai", mandato: 18.6, bancada: 26.8, camara: 33.4 },
          { month: "Jul", mandato: 29.2, bancada: 36.1, camara: 45.8 },
          { month: "Set", mandato: 38.5, bancada: 45.4, camara: 56.2 },
          { month: "Nov", mandato: 45.8, bancada: 51.9, camara: 65.1 },
          { month: "Dez", mandato: Number((((paidTotal) / totalBudget) * 100).toFixed(1)), bancada: 53.7, camara: 68.5 },
        ]
      : yearNum === 2025
      ? [
          { month: "Jan", mandato: 3.0, bancada: 5.2, camara: 7.1 },
          { month: "Mar", mandato: 14.5, bancada: 18.0, camara: 22.3 },
          { month: "Mai", mandato: 28.4, bancada: 31.2, camara: 37.8 },
          { month: "Jul", mandato: 41.2, bancada: 42.9, camara: 49.4 },
          { month: "Set", mandato: 53.6, bancada: 51.0, camara: 59.1 },
          { month: "Nov", mandato: 61.8, bancada: 57.3, camara: 66.4 },
          { month: "Dez", mandato: 64.9, bancada: 59.8, camara: 70.2 },
        ]
      : [
          { month: "Jan", mandato: 4.2, bancada: 5.5, camara: 7.0 },
          { month: "Mar", mandato: 19.8, bancada: 21.4, camara: 25.0 },
          { month: "Mai", mandato: 38.0, bancada: 35.6, camara: 41.2 },
          { month: "Jul", mandato: 55.4, bancada: 49.0, camara: 55.9 },
          { month: "Set", mandato: 68.9, bancada: 61.2, camara: 66.5 },
          { month: "Nov", mandato: 77.1, bancada: 68.9, camara: 73.1 },
          { month: "Dez", mandato: 81.2, bancada: 72.4, camara: 76.8 },
        ];

  const rank = yearNum === 2024 ? 214 : yearNum === 2025 ? 312 : 480;
  const simulatedRank = yearNum === 2024 ? 78 : yearNum === 2025 ? 104 : 116;

  const position: HousePosition = {
    year: yearNum,
    status: "available",
    rank,
    totalDeputies: 511,
    paidPercentage: Number(((paidTotal / totalBudget) * 100).toFixed(1)),
    houseAveragePercentage: yearNum === 2024 ? 76.8 : yearNum === 2025 ? 70.2 : 68.5,
    stateAveragePercentage: yearNum === 2024 ? 72.4 : yearNum === 2025 ? 59.8 : 53.7,
    committedAwaitingPayment: committedAwaiting,
    scenario: {
      rank: simulatedRank,
      gain: rank - simulatedRank,
    },
  };

  const response: BudgetResponse = {
    year: yearNum,
    generatedAt,
    partial: true,
    stale: false,
    executiveSummary: {
      amendments: scaledSeeds.length,
      scopeComplete: false,
      metrics,
      bands: {
        counts: bandCounts,
        assignments,
        committedAwaitingPayment: {
          amount: committedAwaiting,
          coverage: "partial",
          reason: "RESTOS_PARCIAIS_NO_EXERCICIO",
        },
      },
      ministries: {
        organs,
      },
      municipalTerritory: {
        municipalities,
      },
      extensions: {
        ministerialAxes: {
          options: organs.map((o) => ({
            key: o.key,
            code: o.code,
            name: o.name,
            shortName: o.shortName,
          })),
        },
        budgetStageProgress: {
          stages,
        },
        temporalExecution: {
          available: yearNum !== 2026 ? true : true,
          reason: "MONTHLY_HISTORY_MATERIALIZED",
          series: temporalSeries,
        },
        attentionIndications: {
          eligible: attentionItems.length,
          items: attentionItems,
        },
      },
    },
  };

  return { response, position };
}
