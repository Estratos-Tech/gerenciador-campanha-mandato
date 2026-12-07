// Reusable, headless E2E of synthetic C01/C02 fixtures. No remote Auth, email or Firebase.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  buildIsolatedMandatoFixture,
  readFixtureAsset,
  repositoryRoot,
} from "./helpers/mandato-fixture.mjs";
import { registerLoginCases } from "./mandato-ui/login-cases.mjs";
import { registerConsoleCases } from "./mandato-ui/console-cases.mjs";
import { registerThemeCases } from "./mandato-ui/theme-cases.mjs";

import {registerTeamV2Cases} from "./mandato-ui/team-v2-cases.mjs";
import {registerGovernanceV2Cases} from "./mandato-ui/governance-v2-cases.mjs";
import { registerWorkbenchCases } from "./mandato-ui/workbench-cases.mjs";
import { registerLegislativeCases } from "./mandato-ui/legislative-cases.mjs";
import { registerBudgetCases } from "./mandato-ui/budget-cases.mjs";
import { registerTrackingCases } from "./mandato-ui/tracking-cases.mjs";
import { registerNavigationCases } from "./mandato-ui/navigation-cases.mjs";
import { registerIntegrationsCases } from "./mandato-ui/integrations-cases.mjs";
import { registerTypographyCases } from "./mandato-ui/typography-cases.mjs";
import { registerMotionCases } from "./mandato-ui/motion-cases.mjs";
import { registerPlatformAdminCases } from "./mandato-ui/platform-admin-cases.mjs";

const { values } = parseArgs({
  options: {
    group: { type: "string", default: "full" },
    match: { type: "string" },
    workers: { type: "string", default: "3" },
    screenshots: { type: "boolean", default: false },
    list: { type: "boolean" },
    help: { type: "boolean" },
  },
});
const cases = [];
const register = (definition, run) => cases.push({ ...definition, run });
registerLoginCases(register);
registerConsoleCases(register);
registerThemeCases(register);
registerMotionCases(register);
registerPlatformAdminCases(register);
registerTypographyCases(register);
registerIntegrationsCases(register);
registerNavigationCases(register);
registerTrackingCases(register);
registerBudgetCases(register);
registerLegislativeCases(register);
registerWorkbenchCases(register);
registerGovernanceV2Cases(register);
registerTeamV2Cases(register);
assert.equal(
  new Set(cases.map((item) => item.name)).size,
  cases.length,
  "Duplicate E2E scenario names",
);
const groups = ["full", ...new Set(cases.flatMap((item) => item.tags))];
if (values.help) {
  console.log(
    "node tests/mandato-ui.browser.mjs [--group=full|login|console|modal-close|console-list|console-invites|login-errors|theme-switch|motion|typography|integrations|navigation|tracking|smoke] [--match=texto] [--screenshots] [--workers=3] [--list]",
  );
  process.exit(0);
}
if (!groups.includes(values.group)) throw Error(`Grupo desconhecido. Opções: ${groups.join(", ")}`);
const workers = Number(values.workers);
if (!Number.isInteger(workers) || workers < 1 || workers > 8)
  throw Error("--workers deve ser de 1 a 8.");
const selected = cases.filter(
  (item) =>
    (values.group === "full" || item.tags.includes(values.group)) &&
    (!values.match || item.name.toLowerCase().includes(values.match.toLowerCase())),
);
if (!selected.length) throw Error("Nenhum cenário corresponde ao filtro. Use --list.");
if (values.list) {
  console.log(selected.map((item) => item.name).join("\n"));
  console.log(`${selected.length} cenários; grupo=${values.group}.`);
  process.exit(0);
}

const artifactRoot = path.join(repositoryRoot, ".local/mandato-e2e");
await mkdir(artifactRoot, { recursive: true });
const runDir = await mkdtemp(path.join(artifactRoot, "run-"));
const started = Date.now(),
  results = [],
  assets = new Map();
let browser;
let setupError;
const safeName = (value) => value.replace(/[^A-Za-z0-9_-]/g, "-");
try {
  let playwright;
  if (process.env.PLAYWRIGHT_MODULE) {
    const specifier = path.isAbsolute(process.env.PLAYWRIGHT_MODULE)
      ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
      : process.env.PLAYWRIGHT_MODULE;
    playwright = await import(specifier);
  } else {
    try {
      playwright = await import("playwright");
    } catch {
      throw Error(
        "Playwright não encontrado no projeto. Defina PLAYWRIGHT_MODULE para uma instalação existente; nenhuma dependência será instalada automaticamente.",
      );
    }
  }
  const kinds = [...new Set(selected.map((item) => item.fixture))];
  const fixtures = new Map();
  for (const kind of kinds)
    fixtures.set(kind, await buildIsolatedMandatoFixture(kind, path.join(runDir, "bundles", kind)));
  browser = await playwright.chromium.launch({
    headless: true,
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}),
    args: ["--no-sandbox"],
  });
  let next = 0;
  async function execute(item) {
    const fixture = fixtures.get(item.fixture),
      testDir = path.join(runDir, safeName(item.name));
    const screenshots = [],
      unexpected = [],
      pageErrors = [],
      consoleErrors = [];
    const context = await browser.newContext({
      viewport: item.viewport || { width: 1440, height: 1100 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      reducedMotion: "no-preference",
      serviceWorkers: "block",
    });
    context.setDefaultTimeout(6000);
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    const startedCase = Date.now();
    let failure;
    await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== fixture.origin) {
        unexpected.push(url.origin);
        await route.abort("blockedbyclient");
        return;
      }
      if (url.pathname === "/favicon.ico") {
        await route.fulfill({ status: 204, body: "" });
        return;
      }
      const key = `${fixture.kind}:${url.pathname}`;
      if (!assets.has(key)) assets.set(key, await readFixtureAsset(fixture, url.pathname));
      const asset = assets.get(key);
      if (!asset) {
        unexpected.push(url.pathname);
        await route.fulfill({ status: 404, body: "Fixture asset not found" });
        return;
      }
      await route.fulfill(asset);
    });
    const tools = {
      page,
      context,
      origin: fixture.origin,
      goto: async (
        params = {},
        pathname = item.fixture === "legislative" ? "/propostas" : item.fixture === "budget" ? "/emendas" : item.fixture === "console" ? "/administracao-plataforma" : item.fixture === "integrations" ? "/integracoes" : item.fixture === "tracking" ? "/emendas/acompanhamento" : "/",
      ) => {
        const url = new URL(pathname, fixture.origin);
        url.searchParams.set("controls", "1");
        for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
        await page.goto(url.href, { waitUntil: "load" });
      },
      shot: async (label, locator) => {
        if (!values.screenshots) return;
        await mkdir(testDir, { recursive: true });
        const target = path.join(testDir, `${safeName(label)}.png`);
        if (locator) await locator.screenshot({ path: target, animations: "disabled" });
        else await page.screenshot({ path: target, fullPage: false, animations: "disabled" });
        screenshots.push(target);
      },
    };
    let timer;
    try {
      await Promise.race([
        item.run(tools),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error("Cenário excedeu 30 segundos.")), 30000);
        }),
      ]);
      assert.deepEqual(
        unexpected,
        [],
        "Unexpected network request; all external traffic was blocked",
      );
      assert.deepEqual(pageErrors, [], "Browser runtime error");
      assert.deepEqual(consoleErrors, [], "Browser console error");
    } catch (error) {
      failure = error instanceof Error ? error : Error(String(error));
      await mkdir(testDir, { recursive: true });
      const target = path.join(testDir, "failure.png");
      try {
        await page.screenshot({ path: target, fullPage: false, timeout: 3000 });
        screenshots.push(target);
      } catch {}
    } finally {
      clearTimeout(timer);
      if (failure)
        await context.tracing.stop({ path: path.join(testDir, "trace.zip") }).catch(() => {});
      else await context.tracing.stop().catch(() => {});
      await context.close();
    }
    const result = {
      name: item.name,
      tags: item.tags,
      status: failure ? "failed" : "passed",
      durationMs: Date.now() - startedCase,
      screenshots,
      ...(failure
        ? {
            error: failure.stack || failure.message,
            trace: path.join(testDir, "trace.zip"),
            unexpectedRequests: unexpected,
            pageErrors,
            consoleErrors,
          }
        : {}),
    };
    results.push(result);
    if (failure)
      console.error(`FALHOU ${item.name}: ${failure.message.split("\n")[0].slice(0, 180)}`);
  }
  const concurrent = selected.filter((item) => !item.serial);
  const outcomes = await Promise.allSettled(
    Array.from({ length: Math.min(workers, concurrent.length) }, async () => {
      while (next < concurrent.length) {
        const item = concurrent[next++];
        await execute(item);
      }
    }),
  );
  const rejected = outcomes.find((outcome) => outcome.status === "rejected");
  if (rejected) throw rejected.reason;
  for (const item of selected.filter((item) => item.serial)) await execute(item);
} catch (error) {
  setupError = error instanceof Error ? error.stack : String(error);
  console.error(`Falha de preparação: ${String(setupError).split("\n")[0]}`);
} finally {
  await browser?.close().catch(() => {});
  const failed = results.filter((item) => item.status === "failed").length;
  const report = {
    scope: "Synthetic UI E2E C01/C02",
    realFirebase: false,
    realEmail: false,
    group: values.group,
    match: values.match || null,
    screenshotsRequested: values.screenshots,
    passed: results.length - failed,
    failed,
    total: results.length,
    selected: selected.length,
    notRun: selected.length - results.length,
    durationMs: Date.now() - started,
    runDir,
    ...(setupError ? { setupError } : {}),
    results: results.sort((a, b) => a.name.localeCompare(b.name)),
  };
  const reportFile = path.join(runDir, "report.json");
  await writeFile(reportFile, JSON.stringify(report, null, 2));
  await writeFile(
    path.join(artifactRoot, "latest.json"),
    JSON.stringify(
      {
        report: reportFile,
        scope: report.scope,
        realFirebase: false,
        realEmail: false,
        group: report.group,
        passed: report.passed,
        failed,
        notRun: report.notRun,
        selected: report.selected,
        durationMs: report.durationMs,
        screenshots: results.reduce((count, item) => count + item.screenshots.length, 0),
        failures: results
          .filter((item) => item.status === "failed")
          .map((item) => ({ name: item.name, screenshots: item.screenshots, trace: item.trace })),
        ...(setupError ? { setupError: String(setupError).split("\n")[0] } : {}),
      },
      null,
      2,
    ),
  );
  await rm(path.join(runDir, "bundles"), { recursive: true, force: true });
  console.log(
    `Mandato UI [fixtures] ${values.group}: ${report.passed} passaram, ${failed} falharam${report.notRun ? `, ${report.notRun} não executados` : ""} (${(report.durationMs / 1000).toFixed(1)}s).`,
  );
  console.log(`Relatório: ${reportFile}`);
  if (setupError || failed || results.length !== selected.length) process.exitCode = 1;
}
