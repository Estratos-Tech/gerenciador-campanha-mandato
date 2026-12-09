import type { LegislativeHouse, LegislativeSource, OfficialProposition, ProductionPage } from "../../lib/mandato-legislative-design";
export function createLegislativeFixture(scenario = "", house: LegislativeHouse = "camara") {
  let reads = 0;
  const source: LegislativeSource = { async getProduction(input) {
    if (input.version !== 1 || input.action !== "getProduction" || Object.keys(input).some(key => !["version", "action", "year", "page", "relation", "commission", "phase"].includes(key))) throw { reason: "INVALID_REQUEST" };
    reads++;
    await new Promise(resolve => setTimeout(resolve, scenario === "slow" || scenario === "year-race" && input.year === 2026 ? 800 : 60));
    if (["AUTH_REQUIRED", "ACTION_FORBIDDEN", "POLICY_UNAVAILABLE", "read-error", "aborted"].includes(scenario)) throw { reason: scenario };
    if (scenario === "rate-limited" && reads === 1) throw { code: "functions/resource-exhausted" };
    const supported = !(house === "camara" && input.relation === "rapporteur");
    const all: OfficialProposition[] = Array.from({ length: scenario === "empty" ? 0 : 23 }, (_, i) => {
      const detail = scenario === "complete" || house === "senado" || i % 4 !== 0;
      return { id: `${house}-${10001 + i}${house === "senado" && input.relation === "rapporteur" ? `:${20001 + i}` : ""}`, kind: "OFFICIAL_PROPOSITION", year: input.year, relation: input.relation,
        title: `PL ${i + 1}/${input.year}`, summary: scenario === "literal-text" && i === 0 ? '<script>window.syntheticInjection=true</script> Texto literal da fonte.' : `Proposição sintética ${i + 1}: estabelece diretrizes de acompanhamento de políticas públicas, transparência e participação social. Texto exclusivamente ilustrativo, sem correspondência com proposição real.`,
        url: house === "camara" ? `https://www.camara.leg.br/propostas-legislativas/${10001 + i}` : `https://legis.senado.leg.br/dadosabertos/processo?idProcesso=${10001 + i}`,
        commission: detail ? house === "senado" && input.commission ? input.commission : i % 2 ? "200" : "100" : null,
        commissionLabel: detail ? i % 2 ? "Comissão de exemplo B" : "Comissão de exemplo A" : null,
        phase: detail ? house === "senado" && input.phase ? input.phase : i % 2 ? "20" : "10" : null,
        phaseLabel: detail ? i % 2 ? "Em análise" : "Aguardando deliberação" : null,
        sourceUpdatedAt: detail ? `${input.year}-11-20T10:30:00` : null, detailAvailable: detail,
        ...(house === "senado" && input.relation === "rapporteur" ? { relationshipStartedAt: `${input.year}-02-01`, relationshipEndedAt: i === 0 ? `${input.year}-10-01` : null, relationshipStatus: i === 0 ? "ended" as const : "published" as const } : {}) };
    });
    const universe = house === "senado" ? all.filter(row => (!input.commission || row.commission === input.commission) && (!input.phase || row.phase === input.phase)) : all;
    const loaded = supported ? universe.slice((input.page - 1) * 20, input.page * 20) : [];
    const rows = house === "camara" ? loaded.filter(row => (!input.commission || row.commission === input.commission) && (!input.phase || row.phase === input.phase)) : loaded;
    const unverified = loaded.filter(row => !row.detailAvailable || input.commission && row.commission === null || input.phase && row.phase === null).length;
    const value: ProductionPage = { version: 1, kind: "OFFICIAL_PRODUCTION", year: input.year, relation: input.relation, source: house, parliamentarianId: "12345", rows, page: input.page,
      hasMore: supported && input.page * 20 < universe.length, coverage: scenario === "stale" || unverified ? "partial" : supported ? "confirmed_page" : "unavailable", supported,
      filterScope: house === "camara" ? "PROVIDER_PAGE" : "SOURCE_QUERY", total: null, loaded: loaded.length, matched: rows.length, unverified, fromCache: scenario === "stale" || scenario === "cache", stale: scenario === "stale", checkedAt: "2026-11-24T15:00:00Z", evidenceRunId: "00000000-0000-4000-8000-000000000001" };
    if (scenario === "malformed") value.total = 23 as unknown as null;
    if (scenario === "wrong-identity") value.parliamentarianId = "777";
    if (scenario === "bad-url" && rows.length) value.rows[0].url = "https://example.invalid/private";
    return value;
  } };
  return { source, metrics: () => ({ reads }) };
}
