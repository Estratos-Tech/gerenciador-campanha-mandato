import { sourceIds, type IntegrationHealth, type IntegrationSource } from "../../lib/mandato-integrations-design";

export function createIntegrationsFixture(scenario = "") {
  let revision: string | null = scenario === "initial" ? null : "synthetic-revision-1";
  let credential: "configured" | "not_configured" = scenario === "initial" ? "not_configured" : "configured";
  const counts = { reads: 0, saves: 0, tests: 0 };
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  const wait = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));
  const reject = (reason: string): never => { throw { reason }; };
  function health(year: number): IntegrationHealth {
    return { version: 1, year, graphqlRevision: scenario === "reader" ? null : revision,
      sources: sourceIds.map((source) => ({ source,
        credential: source === "siop_soap" ? "not_supported" : source === "siop_graphql" ? credential : "not_required",
        lastAttempt: source === "siop_soap" || scenario === "empty" ? null : { status: source === "siop_graphql" ? "error" : source === "parcerias" ? "partial" : "ok", checkedAt: `${year}-06-18T13:40:00Z` },
        lastGoodSnapshot: source === "siop_soap" || scenario === "empty" ? null : { successAt: `${year}-06-17T12:00:00Z`, sourcePublishedAt: source === "parcerias" ? null : `${year}-06-16` },
      })) };
  }
  const source: IntegrationSource = {
    async getHealth(input) {
      counts.reads++; emit(); await wait(scenario === "slow" ? 500 : scenario === "year-race" && input.year === new Date().getUTCFullYear() ? 900 : 100);
      if (["AUTH_REQUIRED", "ACTION_FORBIDDEN", "POLICY_UNAVAILABLE", "DEPENDENCY_UNAVAILABLE"].includes(scenario)) reject(scenario);
      const value = health(input.year);
      if (scenario === "malformed") value.sources.pop();
      return value;
    },
    async testConnection(input) {
      counts.tests++; emit(); await wait(250);
      if (input.revision !== revision) reject("REVISION_CONFLICT");
      if (scenario === "rate-limited") reject("RATE_LIMITED");
      if (scenario === "test-denied") reject("ACTION_FORBIDDEN");
      return { version: 1, source: "siop_graphql", year: input.year, revision: input.revision,
        status: scenario === "provider-error" ? "provider_error" : "ok", checkedAt: new Date().toISOString() };
    },
    async saveCredentials(input) {
      counts.saves++; emit(); await wait(scenario === "save-slow" ? 650 : 200);
      if (scenario === "conflict" || input.revision !== revision) reject("REVISION_CONFLICT");
      if (scenario === "collection") reject("COLLECTION_IN_PROGRESS");
      if (scenario === "save-denied") reject("ACTION_FORBIDDEN");
      if (input.credential.method === "clear" && input.activateEnriched) reject("INVALID_REQUEST");
      if (input.credential.method !== "clear" && !input.activateEnriched) reject("SOURCE_MODE_REQUIRED");
      revision = `synthetic-revision-${counts.saves + 1}`;
      credential = input.credential.method === "clear" ? "not_configured" : "configured";
      // Retain only sanitised state and counters, never the submitted credential.
      if (scenario === "uncertain") reject("UNKNOWN");
      return { version: 1, source: "siop_graphql", revision, credential };
    },
  };
  return { source, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    snapshot: () => `${counts.reads}:${counts.saves}:${counts.tests}`, metrics: () => ({ ...counts }) };
}
