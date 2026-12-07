import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compile = (source) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(compile(source)).toString("base64")}`;
const routesUrl = dataUrl(await readFile(new URL("../lib/app-routes.ts", import.meta.url), "utf8"));
const source = (await readFile(new URL("../lib/prime-navigation.ts", import.meta.url), "utf8")).replace('"./app-routes"', JSON.stringify(routesUrl));
const { primeModules, availablePrimeModules, activePrimeNavigation } = await import(dataUrl(source));
const { sectionRoutes } = await import(routesUrl);
test("every existing section belongs to exactly one module", () => {
  const sections = primeModules.flatMap((module) => module.sections);
  assert.equal(new Set(sections).size, sections.length);
  for (const section of Object.keys(sectionRoutes)) assert.ok(sections.includes(section));
});
test("only explicit available destinations become pages or modules", () => {
  assert.deepEqual(availablePrimeModules([]), []);
  assert.deepEqual(availablePrimeModules(["https://example.test/integracoes", "/future"]), []);
  const modules = availablePrimeModules(["/integracoes", "/agenda", "/integracoes"]);
  assert.deepEqual(modules.map((module) => [module.id, module.pages.length]), [["territory", 1], ["settings", 1]]);
  assert.equal(modules[0].label, "Atuação Política");
  assert.equal(modules.some((module) => module.id === "platform"), false);
});
test("URL selects the module, respects boundaries and never falls back to another context", () => {
  const modules = availablePrimeModules(Object.values(sectionRoutes));
  assert.equal(activePrimeNavigation("/emendas/acompanhamento/?ano=2026#nota", modules).module.id, "budget");
  assert.equal(activePrimeNavigation("/agenda", modules).module.id, "territory");
  assert.equal(activePrimeNavigation("/emendas-outro", modules), null);
  assert.equal(activePrimeNavigation("/integracoes", modules), null);
  assert.equal(activePrimeNavigation("/administracao-plataforma", availablePrimeModules(["/integracoes"])), null);
});
