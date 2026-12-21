const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  effectiveUmbrellaPayer,
  scheduleUmbrellaPayer,
} = require("../lib/mandato-umbrella-billing");
test("responsabilidade financeira muda somente na competência futura e preserva histórico", () => {
  const at = Date.parse("2026-12-20T12:00:00Z");
  const first = scheduleUmbrellaPayer(undefined, "head", at);
  assert.equal(first.effectiveCompetence, "2027-01");
  assert.equal(effectiveUmbrellaPayer(first.terms, "member", "2026-12"), "member");
  assert.equal(effectiveUmbrellaPayer(first.terms, "member", "2027-01"), "head");
  const second = scheduleUmbrellaPayer(first.terms, "member", Date.parse("2027-01-20T12:00:00Z"));
  assert.equal(effectiveUmbrellaPayer(second.terms, "member", "2027-01"), "head");
  assert.equal(effectiveUmbrellaPayer(second.terms, "member", "2027-02"), "member");
});
