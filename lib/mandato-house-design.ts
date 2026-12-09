/** Existing housePosition response; no new calculation or write endpoint. */
export interface HousePosition {
  year: number; executionYear: number; currentExecution: boolean;
  status: "available" | "unavailable"; coverage: "confirmed" | "unavailable";
  rank: number | null; totalDeputies: number | null; state: string | null;
  paidPercentage: number | null; houseAveragePercentage: null; stateAveragePercentage: null;
  houseAveragePaid: number | null; stateAveragePaid: number | null;
  quota: number | null; committedAwaitingPayment: number | null; projectedRank: number | null;
  sourcePublishedAt: string | null; checkedAt: string; quotaGeneratedAt?: string | null;
  rankingBasis: "PUBLISHED_RP6_PAID_INCLUDING_REMAINS";
  universe: { definition: "CURRENT_DEPUTIES_EXACT_NAME"; expected: number; matched: number; excludedAuthors: number } | null;
  scenario: { kind: "SIMULATION"; additionalPaid: number; projectedPaid: number; rank: number } | null;
  provenance: { archive: { url: string; etag: string; memberHash: string }; chamber: { urls: string[]; checkedAt: string; sha256: string } } | null;
}
export interface HouseSource { housePosition(input: { action: "housePosition"; year: number }): Promise<HousePosition> }
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const monetary = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Number.isSafeInteger(Math.round(v * 100));
const stamp = (v: unknown): v is string => typeof v === "string" && /(?:Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v));
const nullableStamp = (v: unknown) => v === null || stamp(v);
const ufs = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
export function officialHouseLink(value: string, kind: "archive" | "chamber"): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.port === "" && url.hostname === (kind === "archive" ? "dadosabertos-download.cgu.gov.br" : "dadosabertos.camara.leg.br") ? url.href : null;
  } catch { return null; }
}
export function validHousePosition(v: HousePosition, year: number): boolean {
  try {
    if (v.year !== year || !integer(v.executionYear) || v.executionYear < 2009 || typeof v.currentExecution !== "boolean" || v.currentExecution !== (v.year === v.executionYear) || !stamp(v.checkedAt) || !nullableStamp(v.sourcePublishedAt) || !(v.quotaGeneratedAt === undefined || nullableStamp(v.quotaGeneratedAt)) || v.rankingBasis !== "PUBLISHED_RP6_PAID_INCLUDING_REMAINS" || v.houseAveragePercentage !== null || v.stateAveragePercentage !== null) return false;
    if (v.status === "unavailable") return v.coverage === "unavailable" && [v.rank, v.totalDeputies, v.state, v.paidPercentage, v.houseAveragePaid, v.stateAveragePaid, v.quota, v.committedAwaitingPayment, v.projectedRank, v.universe, v.scenario, v.provenance].every(value => value === null);
    if (v.status !== "available" || v.coverage !== "confirmed" || !v.currentExecution || !integer(v.totalDeputies) || v.totalDeputies < 500 || !integer(v.rank) || v.rank < 1 || v.rank > v.totalDeputies || !ufs.has(v.state!) || typeof v.paidPercentage !== "number" || !Number.isFinite(v.paidPercentage) || !monetary(v.quota) || v.quota <= 0 || !monetary(v.houseAveragePaid) || !monetary(v.stateAveragePaid) || !monetary(v.committedAwaitingPayment) || v.committedAwaitingPayment < 0 || !stamp(v.sourcePublishedAt) || !stamp(v.quotaGeneratedAt)) return false;
    const u = v.universe, s = v.scenario, p = v.provenance;
    if (!u || u.definition !== "CURRENT_DEPUTIES_EXACT_NAME" || u.expected !== v.totalDeputies || u.matched !== u.expected || !integer(u.excludedAuthors) || !s || s.kind !== "SIMULATION" || !monetary(s.additionalPaid) || s.additionalPaid < 0 || !monetary(s.projectedPaid) || s.additionalPaid !== v.committedAwaitingPayment || !integer(s.rank) || s.rank < 1 || s.rank > v.rank || v.projectedRank !== s.rank) return false;
    return !!p && !!officialHouseLink(p.archive.url, "archive") && typeof p.archive.etag === "string" && p.archive.etag.length > 0 && /^[a-f\d]{64}$/i.test(p.archive.memberHash) && Array.isArray(p.chamber.urls) && p.chamber.urls.length > 0 && p.chamber.urls.length <= 6 && p.chamber.urls.every(url => !!officialHouseLink(url, "chamber")) && stamp(p.chamber.checkedAt) && /^[a-f\d]{64}$/i.test(p.chamber.sha256);
  } catch { return false; }
}
export function houseFailure(error: unknown) {
  const e = error as { code?: string; reason?: string; details?: { reason?: string } };
  const reason = e?.details?.reason || e?.reason || e?.code?.replace("functions/", "");
  return { denied: ["AUTH_REQUIRED", "ACTION_FORBIDDEN", "permission-denied", "unauthenticated"].includes(reason || ""), message: "Não foi possível confirmar a comparação da Câmara. Tente novamente; falha da fonte não indica execução zero." };
}
