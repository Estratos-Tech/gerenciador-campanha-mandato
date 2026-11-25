import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: ".local/amendment-event-test-cache", server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
after(() => server.close());
const { amendmentEvents } = await server.ssrLoadModule("/app/amendment-event-model.ts");

test("linha do tempo separa proposta, repasse e evento sem atribuição, sem inventar datas", () => {
  const code = "202643600012";
  const row = (id, fields) => ({ id, source: "fixture", amendment: code, year: 2026, beneficiary: "", status: "Publicado", date: "2026-11-01", amount: null, detail: "", payment: false, ...fields });
  const events = amendmentEvents({ amendment: code, essential: { year: 2026 }, rows: [
    row("proposal", { proposalNumber: "33107/2026", objectStage: "proposal", dateKind: "submission" }),
    row("fund", { source: "fnas", proposalNumber: "123", operationKind: "fund_transfer", date: "2026-11-02" }),
    row("financial", { source: "transparencia", documentCode: "2026NE0001", date: "2026-11-03" }),
    row("plan", { proposalNumber: "77/2026", operationKind: "action_plan", objectStage: "proposal", date: "2026-11-04" }),
    row("historical", { source: "impedimentos-publicos", date: "2026-11-05", status: "Impedimento na posição" }),
    row("no-date", { date: "" }),
    row("invalid-date", { date: "31/02/2026" }),
  ] });
  assert.equal(events.length, 4);
  assert.deepEqual(events.map(event => event.track), ["Proposta 33107/2026", "Programação 123", "Emenda · sem atribuição individual", "Plano 77/2026"]);
  assert.equal(events[2].kind, "commitment");
  assert.equal(events[0].title, "Proposta cadastrada");
  assert.equal(events[2].title, "Empenho publicado");
});
