import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: ".local/amendment-alert-model-test-cache", server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
after(() => server.close());
const { amendmentAlertPresentation } = await server.ssrLoadModule("/app/amendment-alert-model.ts");

test("alerta coletivo leva ao exercício e RP corretos sem expor ID interno", () => {
  assert.deepEqual(amendmentAlertPresentation({ amendment: "202471230006", rp: "RP7", status: "Registro publicado" }), {
    subject: "Emenda", change: "Registro publicado", href: "/emendas?exercicio=2024&tipo=RP7&emenda=202471230006",
  });
  assert.equal(amendmentAlertPresentation({ amendment: "202643600010", proposalNumber: "123/2026", operationKind: "action_plan", objectStage: "proposal" }).subject, "Plano 123/2026");
  assert.equal(amendmentAlertPresentation({ amendment: "202643600006", objectStage: "proposal" }).subject, "Emenda");
});
