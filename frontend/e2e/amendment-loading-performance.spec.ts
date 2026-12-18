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
  await page
    .getByRole("link", { name: "Abrir consulta completa (0 emendas)" })
    .click();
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
