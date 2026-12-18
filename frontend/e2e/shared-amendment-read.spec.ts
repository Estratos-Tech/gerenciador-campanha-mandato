import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
import { samplePortfolio as rows, summaryFixture } from "./support/amendment-snapshot";

test("primeira página e filtros independem da página seguinte", async ({
  page,
}) => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const p = await persona(
    page,
    ["orcamento.emendas.read"],
    ["budget.amendments"],
    false,
    async (n, d) => {
      if (n === "manageAmendments" && d.action === "searchSummaries") {
        if (d.page === 2) await delayed;
        return summaryFixture(rows, d);
      }
    },
  );
  await p.login("/consulta-emendas");
  await expect(page.locator("[data-amendment-card]")).toHaveCount(20);
  await expect(
    page.getByRole("heading", { name: "25 emendas na consulta" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      p.calls.some(
        (c) => c.data.action === "searchSummaries" && c.data.page === 2,
      ),
    )
    .toBe(true);
  await page
    .getByRole("textbox", { name: "Buscar emendas" })
    .fill("Entidade 24");
  await expect(page.locator("[data-amendment-card]")).toHaveCount(1);
  await expect(page.locator("[data-amendment-card]")).toContainText(
    rows[24].amendment,
  );
  release();
});

test("diretório abre a liderança escolhida e pagina vínculos autorizados", async ({
  page,
}) => {
  const leader = (id: string, name: string) => ({
    id, name, active: true, revision: 1, officeDeclared: null,
    partyDeclared: null, uf: null, municipalityCodeDeclared: null,
    municipalityNameDeclared: null, provenance: "CABINET_DECLARATION", updatedAt: null,
  });
  const p = await persona(
    page,
    ["politica.liderancas.read", "orcamento.emendas.read"],
    ["political.leaders", "budget.amendments"],
    false,
    (n, d) => {
      if (n === "mandatoPolitical" && d.action === "listLeaders")
        return {
          result: {
            version: 1, items: [leader("alpha", "Ana"), leader("beta", "Bia")],
            nextAfterId: null, total: null, scanned: 2, filterScope: "SCAN_WINDOW",
          },
        };
      if (n === "mandatoPolitical" && d.action === "getLeader")
        return {
          result: {
            version: 1,
            ...leader(d.leaderId, d.leaderId === "alpha" ? "Ana" : "Bia"),
          },
        };
      if (n === "mandatoPoliticalRelations") {
        const i = d.leaderId === "beta" ? 2 : d.afterId ? 1 : 0;
        if (d.action === "listAmendmentSummaries")
          return {
            result: {
              items: [
                {
                  relationId: "link-" + i,
                  provenance: "CABINET_DECLARATION",
                  summary: summaryFixture([rows[i]], {}).result.rows[0],
                },
              ],
              nextAfterId: i === 0 ? "link-0" : null,
            },
          };
        if (d.action === "getAmendmentDetail")
          return { result: { row: rows[i] } };
      }
    },
  );
  await p.login("/perfil-lideranca");
  for (const [name, id, i] of [
    ["Ana", "alpha", 0],
    ["Bia", "beta", 2],
  ] as const) {
    await page.getByRole("link", { name: new RegExp("Abrir perfil de " + name) }).click();
    await expect(page).toHaveURL(new RegExp("/liderancas/" + id + "$"));
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Emendas", exact: true }).focus();
    await page.getByRole("tab", { name: "Emendas", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: new RegExp(rows[i].amendment) }),
    ).toBeVisible();
    expect(
      p.calls.filter(
        (c) =>
          c.data.action === "listAmendmentSummaries" && c.data.leaderId === id,
      ),
    ).toHaveLength(1);
    await page.getByRole("button", { name: "Ver detalhes" }).first().click();
    await expect(page.getByRole("table").first()).toContainText("1/2026");
    if (i === 0) {
      await page
        .getByRole("button", { name: "Carregar mais vínculos" })
        .click();
      await expect(
        page.getByRole("heading", { name: new RegExp(rows[1].amendment) }),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "Voltar ao diretório" }).click();
  }
  expect(
    p.calls.some((c) => ["unifiedDetails", "sync"].includes(c.data.action)),
  ).toBe(false);
});
