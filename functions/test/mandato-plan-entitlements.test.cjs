const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readMandatoPlanCeiling, effectiveTerms } = require("../lib/mandato-plan-entitlements");
const now = Date.parse("2026-12-21T12:00:00Z");
function fixture() {
  const agreement = { revision: 4, dueDay: 10, terms: [
    { planId: "current", planRevision: 1, effectiveCompetence: "2026-01", monthlyAmountCents: 10000, permissionIds: ["gabinete.equipe.read"] },
    { planId: "future", planRevision: 1, effectiveCompetence: "2027-01", monthlyAmountCents: 20000, permissionIds: ["gabinete.equipe.read", "orcamento.emendas.read"] },
  ] };
  const documents = new Map([
    ["mandatoBillingAgreements/cabinet", agreement],
    ["mandatoPlans/current", { revision: 2, status: "active", monthlyAmountCents: 50000, permissionIds: ["gabinete.equipe.read", "umbrella.manage"] }],
    ["mandatoPlans/future", { revision: 3, status: "active", permissionIds: ["orcamento.emendas.read"] }],
  ]);
  const db = { doc: path => path };
  const tx = { get: async path => ({ data: () => documents.get(path) }) };
  return { agreement, documents, read: () => readMandatoPlanCeiling(db, tx, "cabinet", { platformBillingVersion: 1 }, now) };
}
test("catálogo atualiza teto automaticamente sem reescrever acordo nem antecipar preço", async () => {
  const f = fixture(), original = structuredClone(f.agreement);
  assert.ok((await f.read()).has("umbrella.manage"));
  assert.ok(!(await f.read()).has("orcamento.emendas.read"));
  f.documents.get("mandatoPlans/current").permissionIds = ["orcamento.emendas.read"];
  const updated = await f.read();
  assert.ok(!updated.has("umbrella.manage"));
  assert.ok(!updated.has("gabinete.equipe.read"));
  assert.ok(updated.has("orcamento.emendas.read"));
  assert.deepEqual(f.agreement, original);
  assert.equal(effectiveTerms(f.agreement.terms, "2026-12").monthlyAmountCents, 10000);
});
test("antecipação seleciona catálogo do plano futuro e preserva competência comercial", async () => {
  const f = fixture();
  f.agreement.earlyAccess = { planId: "future", planRevision: 1, effectiveCompetence: "2027-01", activatedAt: "2026-12-20T12:00:00Z" };
  assert.ok((await f.read()).has("orcamento.emendas.read"));
  assert.ok(!(await f.read()).has("umbrella.manage"));
  assert.equal(effectiveTerms(f.agreement.terms, "2026-12").planId, "current");
});
test("plano arquivado mantém contratos existentes; catálogo ausente ou corrompido falha fechado", async () => {
  const f = fixture(), plan = f.documents.get("mandatoPlans/current");
  plan.status = "archived";
  assert.ok((await f.read()).has("umbrella.manage"));
  for (const invalid of [undefined, {...plan, permissionIds: ["platform.admin"]}, {...plan, permissionIds: null}, {...plan, revision: 0}]) {
    f.documents.set("mandatoPlans/current", invalid);
    await assert.rejects(f.read(), error => error.details?.reason === "POLICY_UNAVAILABLE");
  }
});
