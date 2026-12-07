/** C06 v1, existing mandatoLegislative getProduction projection. */
export type LegislativeHouse = "camara" | "senado";
export type LegislativeRelation = "author" | "rapporteur";
export interface ProductionQuery { year: number; relation: LegislativeRelation; page: number; commission?: string; phase?: string }
export interface OfficialProposition {
  id: string; kind: "OFFICIAL_PROPOSITION"; relation: LegislativeRelation; year: number; title: string; summary: string; url: string;
  commission: string | null; commissionLabel: string | null; phase: string | null; phaseLabel: string | null; sourceUpdatedAt: string | null; detailAvailable: boolean;
  relationshipStartedAt?: string | null; relationshipEndedAt?: string | null; relationshipStatus?: "ended" | "published";
}
export interface ProductionPage {
  version: 1; kind: "OFFICIAL_PRODUCTION"; year: number; relation: LegislativeRelation; source: LegislativeHouse; parliamentarianId: string;
  rows: OfficialProposition[]; page: number; hasMore: boolean; coverage: "confirmed_page" | "partial" | "unavailable"; supported: boolean;
  filterScope: "PROVIDER_PAGE" | "SOURCE_QUERY"; total: null; loaded: number; matched: number; unverified: number; fromCache: boolean; stale: boolean;
  checkedAt: string; evidenceRunId: string;
}
export interface LegislativeSource { getProduction(input: ProductionQuery & { version: 1; action: "getProduction" }): Promise<ProductionPage> }
export interface LegislativeScope { uid: string; tenantId: string; identityKey: string; house: LegislativeHouse; parliamentarianId: string; permissions: readonly string[]; years: readonly number[] }
const numeric = (value: unknown): value is string => typeof value === "string" && /^\d{1,18}$/.test(value);
const nullableText = (value: unknown, max = 1000) => value === null || typeof value === "string" && value.length <= max;
export const validProductionDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d{1,7})?)?(?:Z|[+-]\d\d:\d\d)?)?$/.test(value)) return false;
  const day = value.slice(0, 10), date = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(Date.parse(value)) && date.toISOString().slice(0, 10) === day;
};
export function productionDate(value: string | null | undefined): string {
  if (!value || !validProductionDate(value)) return "Não informada";
  if (/(Z|[+-]\d\d:\d\d)$/.test(value)) return `${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value))} · Brasília`;
  const day = value.slice(0, 10).split("-").reverse().join("/");
  return value.length === 10 ? day : `${day}, ${value.slice(11, 16)} · fuso não informado pela fonte`;
}
export function officialPropositionLink(row: Pick<OfficialProposition, "id" | "url">, house: LegislativeHouse): string | null {
  try {
    const url = new URL(row.url);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    if (house === "camara") { const id = /^camara-(\d{1,18})$/.exec(row.id)?.[1]; return id && url.hostname === "www.camara.leg.br" && url.pathname === `/propostas-legislativas/${id}` && !url.search ? url.href : null; }
    const id = /^senado-(\d{1,18})(?::\d{1,18})?$/.exec(row.id)?.[1];
    return id && url.hostname === "legis.senado.leg.br" && url.pathname === "/dadosabertos/processo" && url.searchParams.size === 1 && url.searchParams.get("idProcesso") === id ? url.href : null;
  } catch { return null; }
}
export function validProductionQuery(q: ProductionQuery, scope: Pick<LegislativeScope, "years" | "house">): boolean {
  return Number.isInteger(q.year) && q.year >= 1990 && q.year <= new Date().getUTCFullYear() && scope.years.includes(q.year) && Number.isInteger(q.page) && q.page >= 1 && q.page <= 100 &&
    ["author", "rapporteur"].includes(q.relation) && (q.commission === undefined || numeric(q.commission)) && (q.phase === undefined || typeof q.phase === "string" && (scope.house === "camara" ? /^\d{1,8}$/ : /^[A-Z0-9]{1,20}$/).test(q.phase));
}
export function validProductionPage(v: ProductionPage, q: ProductionQuery, scope: LegislativeScope): boolean {
  try {
    if (v.version !== 1 || v.kind !== "OFFICIAL_PRODUCTION" || v.source !== scope.house || v.parliamentarianId !== scope.parliamentarianId || v.year !== q.year || v.relation !== q.relation || v.page !== q.page || v.total !== null || !["confirmed_page", "partial", "unavailable"].includes(v.coverage) || v.filterScope !== (scope.house === "camara" ? "PROVIDER_PAGE" : "SOURCE_QUERY") || ![v.hasMore, v.supported, v.fromCache, v.stale].every(x => typeof x === "boolean") || !Array.isArray(v.rows) || v.rows.length > 20 || new Set(v.rows.map(r => r.id)).size !== v.rows.length) return false;
    if (![v.loaded, v.matched, v.unverified].every(x => Number.isSafeInteger(x) && x >= 0 && x <= 20) || v.matched !== v.rows.length || v.matched > v.loaded || v.unverified > v.loaded || !validProductionDate(v.checkedAt) || !/(Z|[+-]\d\d:\d\d)$/.test(v.checkedAt) || !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(v.evidenceRunId)) return false;
    if (!v.supported && (scope.house !== "camara" || q.relation !== "rapporteur" || v.rows.length || v.loaded || v.hasMore) || v.stale && v.coverage !== "partial" || v.unverified > 0 && v.coverage !== "partial" || v.coverage === "confirmed_page" && !v.supported) return false;
    return v.rows.every(r => r.kind === "OFFICIAL_PROPOSITION" && (!q.commission || r.commission === q.commission) && (!q.phase || r.phase === q.phase) && r.year === q.year && r.relation === q.relation && typeof r.title === "string" && !!r.title.trim() && r.title.length <= 300 && typeof r.summary === "string" && r.summary.length <= 1200 && !!officialPropositionLink(r, v.source) &&
      (r.commission === null || numeric(r.commission)) && (r.phase === null || typeof r.phase === "string" && /^[A-Z0-9]{1,20}$/.test(r.phase)) && nullableText(r.commissionLabel, 300) && nullableText(r.phaseLabel) && typeof r.detailAvailable === "boolean" &&
      (r.sourceUpdatedAt === null || validProductionDate(r.sourceUpdatedAt)) && [r.relationshipStartedAt, r.relationshipEndedAt].every(d => d === undefined || d === null || validProductionDate(d)) && (r.relationshipStatus === undefined || ["ended", "published"].includes(r.relationshipStatus)));
  } catch { return false; }
}
export function legislativeFailure(error: unknown) {
  const e = error as { code?: string; reason?: string; details?: { reason?: string } };
  const reason = e?.details?.reason || e?.reason || e?.code?.replace("functions/", "");
  const denied = ["AUTH_REQUIRED", "ACTION_FORBIDDEN", "permission-denied", "unauthenticated"].includes(reason || "");
  const limited = ["RATE_LIMITED", "resource-exhausted"].includes(reason || "");
  return { denied, limited, message: denied ? "Seu acesso à produção legislativa não está disponível." : limited ? "Aguarde dez segundos antes de outra consulta externa." : ["POLICY_UNAVAILABLE", "failed-precondition"].includes(reason || "") ? "O Legislativo ou a governança do gabinete ainda não está disponível neste ambiente." : reason === "aborted" ? "Há uma consulta em andamento ou a identidade mudou. Consulte novamente após a conclusão." : "Não foi possível confirmar a consulta legislativa. Falha de fonte não confirma ausência de proposições." };
}
