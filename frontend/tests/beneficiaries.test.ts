import test from "node:test";
import assert from "node:assert/strict";
import { combineBeneficiaryYears, validBeneficiaryProfile, filterBeneficiaryRows, beneficiaryRows, groupBeneficiaryAmendments, maskBeneficiaryCnpj, type BeneficiaryProfile } from "../src/lib/beneficiaries";
const fixture = (year = 2026): BeneficiaryProfile => ({ cnpj: "00000000000000", year, company: null, companyStatus: "unavailable", companyMessage: "", scopeStatus: "materialized", scopePartial: false, scopeGeneratedAt: null,
  summary: Object.fromEntries(["indicated", "proposals", "committed", "transfers", "paid", "received"].map(key => [key, { amount: key === "paid" ? 100 : null, coverage: key === "paid" ? "confirmed" : "unavailable", note: "Fixture sintética" }])) as BeneficiaryProfile["summary"],
  amendments: [{ amendment: `${year}00000001`, year, records: [{ id: "1", source: "siop", role: "indication", name: "Entidade sintética", proposalNumber: null, status: "Publicada", object: "Saúde", municipality: "Município sintético", date: null, amount: null, amountLabel: null }] }] });

test("rejeita identidade, ano, escopo e valores incompatíveis", () => {
  const p = fixture();
  assert.equal(validBeneficiaryProfile(p, p.cnpj, p.year), true);
  assert.equal(validBeneficiaryProfile(p, "11111111111111", p.year), false);
  assert.equal(validBeneficiaryProfile(p, p.cnpj, 2025), false);
  p.amendments[0].year = 2025;
  assert.equal(validBeneficiaryProfile(p, p.cnpj, 2026), false);
  p.amendments[0].year = 2026;
  p.amendments[0].records[0].amount = Number.NaN;
  assert.equal(validBeneficiaryProfile(p, p.cnpj, 2026), false);
});
test("soma somente a mesma etapa por ano e preserva lacunas e falhas", () => {
  const p = fixture(), previous = fixture(2025);
  const combined = combineBeneficiaryYears([p, previous, p], [2026, 2025, 2024], [2024])!;
  assert.equal(combined.summary?.paid.amount, 200);
  assert.equal(combined.summary?.paid.coverage, "partial");
  assert.equal(combined.summary?.received.amount, null);
  assert.equal(combined.amendments.length, 2);
  assert.deepEqual(combined.failedYears, [2024]);
  assert.equal(combineBeneficiaryYears([], [2026], [2026]), null);
});
test("busca sem acentos e filtros se cruzam sem alterar indicadores", () => {
  const p = fixture(), rows = beneficiaryRows([p]);
  const filters = { search: "saude", years: ["2026"], amendments: [], sources: ["siop"], statuses: [], roles: [], municipalities: [] };
  assert.equal(groupBeneficiaryAmendments(filterBeneficiaryRows(rows, filters)).length, 1);
  assert.equal(filterBeneficiaryRows(rows, { ...filters, years: ["2025"] }).length, 0);
  assert.equal(p.summary?.paid.amount, 100);
  assert.equal(maskBeneficiaryCnpj("00000000000000"), "00.000.000/0000-00");
});
