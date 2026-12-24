import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
import { samplePortfolio, summaryFixture } from "./support/amendment-snapshot";

test("Dashboard e Consulta compartilham contexto e reaproveitam o retrato ao voltar", async ({
  page,
}) => {
  const fixture = await persona(
    page,
    ["orcamento.emendas.read"],
    ["budget.dashboard", "budget.amendments"],
    false,
    (name, data) => {
      if (name === "manageAmendments" && data.action === "searchSummaries")
        return summaryFixture(samplePortfolio.slice(0, 2), data);
    },
  );
  await fixture.login("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Etapa financeira por emenda" }),
  ).toBeVisible();
  const consultation = page.getByRole("link", { name: "Abrir consulta completa (0 emendas)" });
  await consultation.hover();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "searchSummaries")).toHaveLength(1);
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  await consultation.click();
  await expect(
    page
      .getByRole("region", { name: "Emendas consultadas" })
      .locator("[data-amendment-card]"),
  ).toHaveCount(2);
  await page
    .getByRole("link", { name: "Dashboard Executivo", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Etapa financeira por emenda" }),
  ).toBeVisible();
  const calls = fixture.calls.filter(
    (call) => call.name === "manageAmendments",
  );
  expect(calls.filter((call) => call.data.action === "context")).toHaveLength(
    1,
  );
  expect(
    calls.find((call) => call.data.action === "context")?.data.savedOnly,
  ).toBe(true);
  expect(calls.filter((call) => call.data.action === "searchSummaries")).toHaveLength(1);
  expect(
    calls.filter((call) => call.data.action === "savedDashboard"),
  ).toHaveLength(1);
  expect(
    calls.some((call) => ["sync", "unifiedSearch"].includes(call.data.action)),
  ).toBe(false);
});

test("digitação consulta somente o texto consolidado e limpar aplica imediatamente", async ({
  page,
}) => {
  const fixture = await persona(
    page,
    ["orcamento.emendas.read"],
    ["budget.amendments"],
    false,
    (name, data) => {
      if (name === "manageAmendments" && data.action === "searchSummaries")
        return summaryFixture(samplePortfolio.slice(0, 2), data);
    },
  );
  await fixture.login("/consulta-emendas");
  await expect(page.locator("[data-amendment-card]")).toHaveCount(2);
  const search = page.getByRole("textbox", { name: "Buscar emendas" });
  await search.pressSequentially("abcd", { delay: 40 });
  await expect
    .poll(
      () =>
        fixture.calls.filter(
          (call) =>
            call.data.action === "searchSummaries" &&
            call.data.filter.query === "abcd",
        ).length,
    )
    .toBe(1);
  expect(
    fixture.calls
      .filter((call) => call.data.action === "searchSummaries")
      .map((call) => call.data.filter.query),
  ).toEqual(["", "abcd"]);
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(search).toHaveValue("");
  await expect(page.locator("[data-amendment-card]")).toHaveCount(2);
});

for (const view of ["dashboard", "consulta-emendas"]) {
  test(`${view} mantém o retrato na revalidação temporária e bloqueia após recusa`, async ({
    page,
  }) => {
    let state = "ready";
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fixture = await persona(
      page,
      ["orcamento.emendas.read"],
      ["budget.dashboard", "budget.amendments"],
      false,
      async (name, data) => {
        if (
          name !== "manageAmendments" ||
          !["savedDashboard", "searchSummaries"].includes(data.action)
        )
          return;
        if (state === "waiting") {
          await pending;
          return {
            error: {
              status: "UNAVAILABLE",
              message: "Falha temporária de teste",
            },
          };
        }
        if (state === "denied")
          return {
            error: { status: "PERMISSION_DENIED", message: "Acesso revogado" },
          };
        if (data.action === "searchSummaries")
          return summaryFixture(samplePortfolio.slice(0, 2), data);
      },
    );
    await fixture.login("/" + view);
    const content =
      view === "dashboard"
        ? page.getByRole("heading", { name: "Etapa financeira por emenda" })
        : page.getByRole("region", { name: "Emendas consultadas" });
    await expect(content).toBeVisible();
    state = "waiting";
    await page.getByRole("button", { name: "Atualizar", exact: true }).click();
    await expect(
      page.getByText("Revalidando retrato salvo…", { exact: true }),
    ).toBeVisible();
    await expect(content).toBeVisible();
    release();
    await expect(
      page.getByRole("alert").filter({ hasText: /revalidar|Falha temporária/ }),
    ).toBeVisible();
    await expect(content).toBeVisible();
    state = "denied";
    await page
      .getByRole("button", { name: "Tentar novamente", exact: true })
      .click();
    await expect(content).toHaveCount(0);
    expect(fixture.calls.some((call) => call.data.action === "sync")).toBe(
      false,
    );
  });
}


test("menu antecipa Dashboard no mesmo exercício sem duplicar contexto ou retrato", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard", "budget.amendments"], false, (name, data) => {
    if (name === "manageAmendments" && data.action === "searchSummaries")
      return summaryFixture(samplePortfolio.slice(0, 2), data);
  });
  await fixture.login("/consulta-emendas");
  await expect(page.locator("[data-amendment-card]")).toHaveCount(2);
  const target = page.getByRole("link", { name: "Dashboard Executivo", exact: true });
  expect(fixture.calls.filter(call => call.data.action === "savedDashboard")).toHaveLength(0);
  await target.focus();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "savedDashboard")).toHaveLength(1);
  await target.click();
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  expect(fixture.calls.filter(call => call.data.action === "savedDashboard")).toHaveLength(1);
  expect(fixture.calls.filter(call => call.data.action === "context")).toHaveLength(1);
});

test("menu de orçamento respeita economia de dados antes do clique", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true, effectiveType: "4g" } });
  });
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard", "budget.amendments"]);
  await fixture.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  const target = page.getByRole("link", { name: "Consulta & Filtros", exact: true });
  await target.focus();
  await page.waitForTimeout(300);
  expect(fixture.calls.filter(call => call.data.action === "searchSummaries")).toHaveLength(0);
  await target.click();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "searchSummaries")).toHaveLength(1);
});

test("macroárea não antecipa o retrato de um exercício trocado durante a consulta de contexto", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const fixture = await persona(page, ["orcamento.emendas.read", "politica.territorio.read"], ["budget.dashboard", "political.territory"], false, async (name, data) => {
    if (name === "manageAmendments" && data.action === "context") {
      await pending;
      return { result: { name: "Gabinete sintético", years: [2025, 2026], identityKey: "scope" } };
    }
  });
  await fixture.login("/mapa-territorial");
  const target = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Orçamento", exact: true });
  await target.hover();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "context")).toHaveLength(1);
  try {
    await page.getByLabel("Exercício do gabinete", { exact: true }).selectOption("2025");
  } finally { release(); }
  // The old intent may finish the context call, but must not start the dependent read.
  await page.waitForTimeout(300);
  expect(fixture.calls.filter(call => call.data.action === "savedDashboard")).toHaveLength(0);
  await page.mouse.move(0, 0);
  await target.hover();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "savedDashboard").map(call => call.data.filter.year)).toEqual([2025]);
});

test("benchmark da transição do Dashboard para a Consulta", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_BUDGET_NAVIGATION, "Medição optativa em build local de produção.");
  test.setTimeout(90_000);
  const delayMs = 400;
  const samples: { mode: string; elapsedMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 850 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard", "budget.amendments"], false, async (name, data) => {
        if (name === "manageAmendments" && data.action === "searchSummaries") {
          await new Promise(resolve => setTimeout(resolve, delayMs));
          return summaryFixture(samplePortfolio.slice(0, 2), data);
        }
      });
      await fixture.login("/dashboard");
      const trigger = page.getByRole("link", { name: "Abrir consulta completa (0 emendas)" });
      await expect(trigger).toBeVisible();
      await trigger.hover();
      await page.waitForTimeout(800);
      const calls = () => fixture.calls.filter(call => call.data.action === "searchSummaries");
      expect(calls()).toHaveLength(mode === "prefetch" ? 1 : 0);
      await trigger.evaluate(element => {
        type TimingWindow = Window & { budgetNavigationTiming?: number };
        const timing = window as TimingWindow;
        element.addEventListener("click", () => {
          const start = performance.now();
          function check() {
            const card = document.querySelector("[data-amendment-card]");
            if (card?.getClientRects().length) {
              requestAnimationFrame(() => { timing.budgetNavigationTiming = performance.now() - start; });
            } else requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        }, { once: true, capture: true });
      });
      await trigger.click();
      await expect(page.locator("[data-amendment-card]")).toHaveCount(2);
      await page.waitForFunction(() => typeof (window as Window & { budgetNavigationTiming?: number }).budgetNavigationTiming === "number", null, { timeout: 10_000 });
      const elapsedMs = Math.round(await page.evaluate(() => (window as Window & { budgetNavigationTiming?: number }).budgetNavigationTiming!));
      expect(calls()).toHaveLength(1);
      expect(fixture.calls.filter(call => call.data.action === "context")).toHaveLength(1);
      samples.push({ mode, elapsedMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_BUDGET_NAVIGATION", JSON.stringify({ delayMs, samples }));
});
