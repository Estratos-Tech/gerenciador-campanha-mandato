import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  cacheDir: ".local/amendments-map-test-cache",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const { buildAmendmentMap, stateByIbgeCode, summarizeMunicipalityIndicators } =
  await server.ssrLoadModule("/app/amendments-map-model.ts");

const unified = (amendment, rows) => ({
  amendment,
  essential: { year: 2026 },
  rows: rows.map((row, index) => ({
    id: `${amendment}-${index}`,
    source: "fixture",
    amendment,
    year: 2026,
    detail: "",
    ...row,
  })),
});
test("mapa usa somente município e UF explicitamente publicados e deduplica a emenda", () => {
  const model = buildAmendmentMap([
    unified("202600010001", [
      { detail: "Município: Porto Velho; UF: RO." },
      { detail: "Município: Porto Velho; UF: RO." },
      { municipality: "Ji-Paraná", uf: "RO" },
    ]),
    unified("202600010002", [{ detail: "Município: Ji-Paraná; UF: RO." }]),
    unified("202600010003", [
      { beneficiary: "Manaus", detail: "Nome sem geografia explícita." },
    ]),
  ]);
  assert.equal(model.total, 3);
  assert.equal(model.mapped, 2);
  assert.equal(model.unmapped, 1);
  assert.equal(model.states[0].uf, "RO");
  assert.deepEqual(model.states[0].amendments.sort(), [
    "202600010001",
    "202600010002",
  ]);
  assert.deepEqual(
    model.states[0].municipalities.map((item) => [
      item.name,
      item.amendments.length,
    ]),
    [
      ["Ji-Paraná", 2],
      ["Porto Velho", 1],
    ],
  );
});

test("mapa rejeita UF inválida e não transforma ausência em localização", () => {
  const model = buildAmendmentMap([
    unified("202600010004", [
      { detail: "Município: Cidade inventada; UF: XX." },
      { municipality: "Não informado", uf: "" },
    ]),
  ]);
  assert.equal(model.mapped, 0);
  assert.equal(model.unmapped, 1);
  assert.deepEqual(model.states, []);
  assert.equal(stateByIbgeCode["11"], "RO");
  assert.equal(stateByIbgeCode["53"], "DF");
});

test("grafias equivalentes do mesmo município não duplicam a localidade", () => {
  const model = buildAmendmentMap([
    unified("202600010001", [{ municipality: "Alta Floresta D’Oeste", uf: "RO" }]),
    unified("202600010002", [{ municipality: "ALTA FLORESTA D'OESTE", uf: "RO" }]),
    unified("202600010003", [{ municipality: "ALTA FLORESTA DOESTE", uf: "RO" }]),
  ]);
  assert.equal(model.states[0].municipalities.length, 1);
  assert.equal(model.states[0].municipalities[0].amendments.length, 3);
});

test("totais municipais deduplicam emendas e somam somente indicadores confirmados", () => {
  const confirmed = unified("202600010001", []);
  confirmed.financial = {
    metrics: {
      budget: { amount: 1200, coverage: "confirmed" },
      paid: { amount: 100, coverage: "confirmed" },
    },
  };
  const zero = unified("202600010002", []);
  zero.financial = {
    metrics: {
      budget: { amount: 0, coverage: "confirmed" },
      paid: { amount: 0, coverage: "confirmed" },
    },
  };
  const partial = unified("202600010003", []);
  partial.financial = {
    metrics: {
      budget: { amount: 900, coverage: "partial" },
      paid: { amount: 50, coverage: "partial" },
    },
  };
  const totals = summarizeMunicipalityIndicators(
    ["202600010001", "202600010001", "202600010002", "202600010003"],
    [confirmed, zero, partial],
  );
  assert.deepEqual(totals.budget, { amount: 1200, confirmed: 2, total: 3 });
  assert.deepEqual(totals.paid, { amount: 100, confirmed: 2, total: 3 });
  assert.deepEqual(totals.proposals, {
    amount: null,
    confirmed: 0,
    total: 3,
  });
});
