import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
import { samplePortfolio as rows, summaryFixture } from "./support/amendment-snapshot";

test.skip(
  !process.env.BENCH_AMENDMENTS,
  "Medição optativa em build local de produção.",
);

test("medição local", async ({ page }) => {
  const pages = [1, 2].map((page) => summaryFixture(rows, { page }));
  let bytes = 0;
  const p = await persona(
    page,
    ["orcamento.emendas.read"],
    ["budget.amendments"],
    false,
    async (n, d) => {
      if (
        n !== "manageAmendments" ||
        !["unifiedSearch", "searchSummaries"].includes(d.action)
      )
        return;
      const nr = d.page ?? d.filter.page ?? 1;
      await new Promise((r) => setTimeout(r, 100));
      const response =
        d.action === "unifiedSearch"
          ? {
              result: {
                rows: rows.slice((nr - 1) * 20, nr * 20),
                page: nr,
                total: 25,
                hasMore: nr === 1,
                generatedAt: 1,
                cacheStatus: "partial",
                partial: true,
                sources: [],
                executiveSummary: { ministries: { organs: [] } },
              },
            }
          : pages[nr - 1];
      bytes += Buffer.byteLength(JSON.stringify(response));
      return response;
    },
  );
  const start = performance.now();
  await p.login("/consulta-emendas");
  await page.locator("[data-amendment-card]").first().waitFor();
  const cold = performance.now() - start,
    coldBytes = bytes;
  const select = page
    .locator("select")
    .filter({ has: page.locator('option[value="RP6"]') });
  await select.selectOption("RP7");
  await page
    .locator("[data-amendment-card]")
    .first()
    .waitFor({ state: "detached" });
  const hotStart = performance.now();
  await select.selectOption("RP6");
  await page.locator("[data-amendment-card]").first().waitFor();
  console.log(
    "BENCH",
    JSON.stringify({
      cold: Math.round(cold),
      hot: Math.round(performance.now() - hotStart),
      coldBytes,
      bytes,
    }),
  );
});

test("tempo da primeira página da aba do dossiê", async ({ page }) => {
  test.skip(!process.env.BENCH_DOSSIER);
  const links = summaryFixture(rows, { page: 1 }).result.rows.map(
    (summary, i) => ({
      relationId: "link-" + i,
      provenance: "CABINET_DECLARATION",
      summary,
    }),
  );
  const response = { result: { items: links, nextAfterId: "link-19" } };
  let bytes = 0;
  const p = await persona(
    page,
    ["politica.liderancas.read", "orcamento.emendas.read"],
    ["political.leaders", "budget.amendments"],
    false,
    async (n, d) => {
      if (n === "mandatoPolitical" && d.action === "getLeader")
        return { result: {
          version: 1, id: "alpha", name: "Liderança sintética", active: true, revision: 1,
          officeDeclared: "councillor", partyDeclared: "TESTE", uf: "SP",
          municipalityCodeDeclared: "3550308", municipalityNameDeclared: "São Paulo",
          provenance: "CABINET_DECLARATION", updatedAt: null, contactsAvailable: false,
        } };
      if (
        n === "mandatoPoliticalRelations" &&
        d.action === "listAmendmentSummaries"
      ) {
        await new Promise((r) => setTimeout(r, 100));
        bytes += Buffer.byteLength(JSON.stringify(response));
        return response;
      }
    },
  );
  await p.login("/liderancas/alpha");
  const tab = page.getByRole("tab", { name: "Emendas", exact: true }),
    card = page.getByRole("heading", { name: /Emenda 2026/ }).first();
  await tab.waitFor();
  const begin = performance.now();
  await tab.evaluate((b) => (b as HTMLElement).click());
  await card.waitFor();
  const cold = performance.now() - begin,
    coldBytes = bytes;
  await page.getByRole("tab", { name: "Notas", exact: true }).click();
  await card.waitFor({ state: "detached" });
  const start = performance.now();
  await tab.evaluate((b) => (b as HTMLElement).click());
  await card.waitFor();
  console.log(
    "DOSSIER",
    JSON.stringify({
      cold: Math.round(cold),
      hot: Math.round(performance.now() - start),
      coldBytes,
      bytes,
    }),
  );
});
