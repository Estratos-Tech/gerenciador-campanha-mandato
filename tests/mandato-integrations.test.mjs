import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const libUrl = `data:text/javascript;base64,${Buffer.from(transpile(await readFile(new URL("../lib/mandato-integrations-design.ts", import.meta.url), "utf8"))).toString("base64")}`;
const { validIntegrationHealth, displaySourceDate, integrationMessage } = await import(libUrl);
const fixtureJs = transpile(await readFile(new URL("./fixtures/mandato-integrations-source.ts", import.meta.url), "utf8")).replace('"../../lib/mandato-integrations-design"', JSON.stringify(libUrl));
const { createIntegrationsFixture } = await import(`data:text/javascript;base64,${Buffer.from(fixtureJs).toString("base64")}`);
const year = new Date().getUTCFullYear();
const read = { version: 1, action: "getHealth", year };
test("C03 rejects incompatible scope, incomplete catalogs and invalid timestamps", async () => {
  const value = await createIntegrationsFixture().source.getHealth(read);
  assert.equal(validIntegrationHealth(value, year), true);
  for (const mutate of [
    (copy) => { copy.year--; }, (copy) => { copy.sources.pop(); },
    (copy) => { copy.sources[0] = copy.sources[1]; },
    (copy) => { copy.sources[0].lastAttempt.status = "constructor"; },
    (copy) => { copy.sources[0].lastAttempt.checkedAt = "2026-01-01T12:00:00"; },
    (copy) => { copy.sources[0].lastGoodSnapshot.sourcePublishedAt = "2026-02-31"; },
    (copy) => { copy.sources[4].credential = "configured"; },
  ]) {
    const copy = structuredClone(value); mutate(copy);
    assert.equal(validIntegrationHealth(copy, year), false);
  }
});
test("C03 mutations preserve source evidence and reject a stale revision", async () => {
  const fixture = createIntegrationsFixture();
  const before = await fixture.source.getHealth(read);
  const result = await fixture.source.saveCredentials({ version: 1, action: "saveCredentials", source: "siop_graphql", year, revision: before.graphqlRevision, activateEnriched: false, credential: { method: "clear" } });
  assert.equal(result.credential, "not_configured");
  const after = await fixture.source.getHealth(read);
  assert.deepEqual(after.sources.map((row) => row.lastGoodSnapshot), before.sources.map((row) => row.lastGoodSnapshot));
  await assert.rejects(fixture.source.testConnection({ version: 1, action: "testConnection", source: "siop_graphql", year, revision: before.graphqlRevision }), (error) => error.reason === "REVISION_CONFLICT");
});
test("C03 keeps date-only precision and sanitises unknown errors", () => {
  assert.equal(displaySourceDate("2026-06-16"), "16/06/2026");
  assert.equal(displaySourceDate(null), "Não informada pela fonte");
  assert.equal(integrationMessage("synthetic-private-provider-message").includes("synthetic-private"), false);
});
