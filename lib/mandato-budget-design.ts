import type { HouseSource } from "./mandato-house-design";
/** C05 v1 read projection of unifiedSearch. Never recalculates domain aggregates. */
export const budgetKeys = ["budget", "indications", "committed", "settled", "paid"] as const;
export const budgetLabels: Record<string, string> = { budget: "Dotação", indications: "Indicações", committed: "Empenhado", settled: "Liquidado", paid: "Pago total", paidInYear: "Pago no exercício", remainsPaid: "Restos pagos" };
export const coverageLabels = { confirmed: "Confirmado", partial: "Cobertura parcial", unavailable: "Indisponível", conflict: "Em conflito" };
export type Coverage = keyof typeof coverageLabels;
export const bandLabels = { conflict: "Em conflito", paid: "Com pagamento", committed_unpaid: "Empenhadas sem pagamento", budget_uncommitted: "Dotação sem empenho", unconfirmed: "Sem confirmação suficiente" };
export type Band = keyof typeof bandLabels;
export interface BudgetMetric { key: string; amount: number | null; knownAmount: number | null; coverage: Coverage; contributions?: { amendment: string; amount: number | null; coverage: Coverage }[] }
export interface BudgetGroup { uf?: string; municipality?: string; name?: string; year?: number; code?: string; amendments: number; ufOnlyRecords?: number; metrics: BudgetMetric[] }
export interface BudgetExtensions {
  version: 2;
  attentionIndications: { version: 1; basis: "MAX_CONFIRMED_INDIVIDUAL_BALANCE"; limit: 5; eligible: number; items: { amendment: string; priority: number; excessIndication: { amount: number | null; coverage: Coverage }; indicatedNotCommitted: { amount: number | null; coverage: Coverage } }[] };
  ministerialAxes: { version: 1; basis: "SIOP_BUDGET_ORGAN"; options: { key: string; year: number; code: string; name: string }[]; unclassifiedAmendments: number };
  budgetStageProgress: { version: 1; basis: "DOTATION"; stages: { key: string; coverage: Coverage; ratePercent: number | null; reason: "CALCULATED" | "NO_COMPARABLE_AMENDMENTS" | "CONFLICT" | "INCOMPLETE_COVERAGE" | "NO_POSITIVE_BASE" }[] };
  temporalExecution: { version: 1; year: number | null; years?: number[]; basis: "CUMULATIVE_PAID_OVER_MONTHLY_DOTATION"; series: { key: "mandate" | "caucus" | "chamber"; status: "unavailable"; reason: string; year?: number; points: { month: number; paid: number | null; budget: number | null; ratePercent: number | null; coverage: Coverage }[] }[] };
}
export interface BudgetSummary {
  version: 1; year: number; amendments: number; scopeComplete: boolean; metrics: BudgetMetric[];
  extensions: BudgetExtensions;
  bands: { version: 1; precedence: Band[]; counts: Record<Band, number>; assignments: { amendment: string; band: Band; reason: string; hasPositivePaidAmount: boolean | null }[] };
  funnel: { version: 1; stages: BudgetMetric[]; comparisons: { base: string; key: string; total: number; amendments: string[]; numerator: number | null; denominator: number | null; ratePercent: number | null; reason: string }[] };
  territory: { version: 1; basis: "MUNICIPAL_PARCELS"; withoutStateProjection: number; states: BudgetGroup[] };
  municipalTerritory: { version: 1; basis: "MUNICIPAL_PARCELS"; withoutMunicipalProjection: number; municipalities: BudgetGroup[] };
  ministries: { version: 1; basis: "BUDGET_ORGAN"; unclassifiedAmendments: number; organs: BudgetGroup[] };
}
export interface BudgetResponse { executiveSummary: BudgetSummary; generatedAt: number | null; partial: boolean; stale: boolean }
export interface BudgetSource extends HouseSource { unifiedSearch(input: { action: "unifiedSearch"; filter: { year: number; page: 1; programKey: "all" } }): Promise<BudgetResponse> }
export interface BudgetScope { uid: string; tenantId: string; identityKey: string; canRead: boolean; years: number[] }
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const amount = (value: unknown) => value === null || typeof value === "number" && Number.isFinite(value) && Number.isSafeInteger(Math.round(value * 100));
const code = (value: string, year: number) => typeof value === "string" && /^\d{12}$/.test(value) && value.startsWith(String(year));
const ufs = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
function metric(value: BudgetMetric, global: boolean, complete: boolean) {
  return value && typeof value.key === "string" && Object.hasOwn(coverageLabels, value.coverage) && amount(value.amount) && amount(value.knownAmount) &&
    (value.coverage !== "unavailable" || value.knownAmount === null) &&
    (value.amount === null || global && complete && value.coverage === "confirmed" && value.amount === value.knownAmount) &&
    (value.coverage !== "confirmed" || !global || complete && value.amount !== null);
}
export function validBudgetResponse(value: BudgetResponse, year: number): boolean {
  try {
    const s = value.executiveSummary;
    if (s.version !== 1 || s.year !== year || !count(s.amendments) || typeof s.scopeComplete !== "boolean" || typeof value.partial !== "boolean" || typeof value.stale !== "boolean" ||
      !(value.generatedAt === null || typeof value.generatedAt === "number" && Number.isFinite(value.generatedAt) && value.generatedAt > 0 && Number.isFinite(new Date(value.generatedAt).getTime()))) return false;
    if (!s.extensions || s.extensions.version !== 2 || !s.extensions.attentionIndications || s.extensions.attentionIndications.version !== 1 || s.extensions.attentionIndications.basis !== "MAX_CONFIRMED_INDIVIDUAL_BALANCE" || s.extensions.attentionIndications.limit !== 5 || !count(s.extensions.attentionIndications.eligible) || !Array.isArray(s.extensions.attentionIndications.items) || s.extensions.attentionIndications.items.length > 5 || !s.extensions.attentionIndications.items.every(item => code(item.amendment, year) && Number.isFinite(item.priority) && item.priority > 0 && [item.excessIndication, item.indicatedNotCommitted].every(balance => Object.hasOwn(coverageLabels, balance.coverage) && amount(balance.amount) && (balance.coverage === "confirmed" || balance.amount === null)))) return false;
    if (s.extensions.ministerialAxes.version !== 1 || s.extensions.ministerialAxes.basis !== "SIOP_BUDGET_ORGAN" || !count(s.extensions.ministerialAxes.unclassifiedAmendments) || !Array.isArray(s.extensions.ministerialAxes.options) || !s.extensions.ministerialAxes.options.every(option => option.year === year && option.key === `${option.year}:${option.code}` && /^\d{5}$/.test(option.code) && typeof option.name === "string" && !!option.name.trim())) return false;
    const progress = s.extensions.budgetStageProgress;
    const progressKeys = ["budget", "indications", "committed", "paid"];
    if (progress.version !== 1 || progress.basis !== "DOTATION" || !Array.isArray(progress.stages) || progress.stages.length !== progressKeys.length || !progress.stages.every((stage, index) => stage.key === progressKeys[index] && Object.hasOwn(coverageLabels, stage.coverage) && ["CALCULATED", "NO_COMPARABLE_AMENDMENTS", "CONFLICT", "INCOMPLETE_COVERAGE", "NO_POSITIVE_BASE"].includes(stage.reason) && (stage.reason === "CALCULATED" ? typeof stage.ratePercent === "number" && Number.isFinite(stage.ratePercent) : stage.ratePercent === null))) return false;
    const temporal = s.extensions.temporalExecution;
    if (temporal.version !== 1 || temporal.year !== year || temporal.basis !== "CUMULATIVE_PAID_OVER_MONTHLY_DOTATION" || !Array.isArray(temporal.series) || temporal.series.length !== 3 || !["mandate", "caucus", "chamber"].every(key => temporal.series.some(series => series.key === key && series.status === "unavailable" && typeof series.reason === "string" && Array.isArray(series.points)))) return false;
    if (!Array.isArray(s.metrics) || new Set(s.metrics.map(m => m.key)).size !== s.metrics.length || !budgetKeys.every(key => s.metrics.some(m => m.key === key)) || !s.metrics.every(m => metric(m, true, s.scopeComplete))) return false;
    for (const m of s.metrics) if (!Array.isArray(m.contributions) || (m.contributions.length !== s.amendments || new Set(m.contributions.map(c => c.amendment)).size !== s.amendments || !m.contributions.every(c => code(c.amendment, year) && amount(c.amount) && Object.hasOwn(coverageLabels, c.coverage)))) return false;
    const b = s.bands;
    if (b.version !== 1 || JSON.stringify(b.precedence) !== JSON.stringify(Object.keys(bandLabels)) || !Object.keys(bandLabels).every(k => count(b.counts[k as Band])) || Object.values(b.counts).reduce((sum, n) => sum + n, 0) !== s.amendments || b.assignments.length !== s.amendments || new Set(b.assignments.map(a => a.amendment)).size !== s.amendments) return false;
    if (!b.assignments.every(a => code(a.amendment, year) && Object.hasOwn(bandLabels, a.band) && typeof a.reason === "string" && (a.hasPositivePaidAmount === null || typeof a.hasPositivePaidAmount === "boolean")) || !b.precedence.every(k => b.assignments.filter(a => a.band === k).length === b.counts[k])) return false;
    if (s.funnel.version !== 1 || s.funnel.stages.length !== 5 || !budgetKeys.every((key, i) => { const stage = s.funnel.stages[i], m = s.metrics.find(m => m.key === key)!; return stage.key === key && stage.amount === m.amount && stage.knownAmount === m.knownAmount && stage.coverage === m.coverage; })) return false;
    const pairs = [["budget", "indications"], ["indications", "committed"], ["committed", "paid"]];
    if (s.funnel.comparisons.length !== 3 || !s.funnel.comparisons.every((c, i) => c.base === pairs[i][0] && c.key === pairs[i][1] && c.total === s.amendments && Array.isArray(c.amendments) && new Set(c.amendments).size === c.amendments.length && c.amendments.every(id => code(id, year)) && amount(c.numerator) && amount(c.denominator) && ["CALCULATED", "NO_COMPARABLE_AMENDMENTS", "INCOMPLETE_COVERAGE", "NO_POSITIVE_BASE"].includes(c.reason) && (c.reason === "CALCULATED" ? s.scopeComplete && c.amendments.length === s.amendments && c.denominator !== null && c.denominator > 0 && c.numerator !== null && typeof c.ratePercent === "number" && Number.isFinite(c.ratePercent) : c.ratePercent === null))) return false;
    if (s.territory.version !== 1 || s.territory.basis !== "MUNICIPAL_PARCELS" || !count(s.territory.withoutStateProjection) || s.municipalTerritory.version !== 1 || s.municipalTerritory.basis !== "MUNICIPAL_PARCELS" || !count(s.municipalTerritory.withoutMunicipalProjection) || s.ministries.version !== 1 || s.ministries.basis !== "BUDGET_ORGAN" || !count(s.ministries.unclassifiedAmendments)) return false;
    for (const [kind, groups] of [["uf", s.territory.states], ["municipality", s.municipalTerritory.municipalities], ["organ", s.ministries.organs]] as const) {
      if (!Array.isArray(groups) || new Set(groups.map(g => kind === "uf" ? g.uf : kind === "municipality" ? `${g.uf}:${g.municipality}` : `${g.year}:${g.code}`)).size !== groups.length) return false;
      for (const g of groups) if (!count(g.amendments) || (kind !== "organ" ? !ufs.has(g.uf!) || kind === "municipality" && !g.municipality?.trim() : g.year !== year || !g.name?.trim() || !/^\d{5}$/.test(g.code!)) || !Array.isArray(g.metrics) || !g.metrics.every(m => metric(m, false, false) && m.amount === null && m.coverage !== "confirmed")) return false;
    }
    return true;
  } catch { return false; }
}
export const money = (value: number | null) => value === null ? "Não disponível" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
export function budgetFailure(error: unknown) {
  const e = error as { reason?: string; code?: string; details?: { reason?: string } };
  const reason = e?.details?.reason || e?.reason || e?.code?.replace("functions/", "");
  const denied = ["AUTH_REQUIRED", "ACTION_FORBIDDEN", "permission-denied", "unauthenticated"].includes(reason || "");
  return { denied, message: denied ? "Seu acesso ao resumo orçamentário não está disponível." : "Não foi possível consultar um resumo válido. Tente novamente; ausência de dados não significa execução zero." };
}
