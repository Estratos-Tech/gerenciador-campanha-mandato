import { test, expect } from "@playwright/test";
import { persona } from "./support/persona";

const program = {
  id: "123:voluntary",
  sourceId: "123",
  code: "5500020260005",
  name: "Programa de infraestrutura de teste",
  year: 2026,
  ministry: "Ministério de teste",
  ministryCode: "55000",
  executor: "Órgão executor",
  publicationDate: "2026-12-01",
  budgetAction: "Infraestrutura",
  actionCode: "1234",
  instrument: "Convênio",
  eligibilities: ["Administração pública municipal"],
  states: ["SP"],
  qualification: "Proposta",
  callForProjects: false,
  rps: ["RP2"],
  rpEvidence: "RP2 inferido da fonte",
  matchedAmendments: [],
  matches: [],
  windowKind: "voluntary",
  windowLabel: "Proposta voluntária",
  startDate: "2026-12-01",
  endDate: "2026-12-20",
  status: "open",
  daysToDeadline: 5,
  sourceUrl:
    "https://api-publica.transferegov.gestao.gov.br/discricionarias/todos-programas?id_programa=123",
};
function service({ error = "", incompatible = false } = {}) {
  let read = false;
  return (name: string, data: any) => {
    if (name !== "manageAmendments") return;
    if (error && ["programs", "programAlerts"].includes(data.action))
      return { error: { status: error, message: "Fonte indisponível para teste" } };
    if (data.action === "programs")
      return {
        result: {
          rows:
            data.filter.page === 1
              ? [program]
              : [
                  {
                    ...program,
                    id: "456:amendment",
                    code: "5500020260006",
                    name: "Programa segunda página",
                  },
                ],
          page: data.filter.page,
          total: 21,
          hasMore: data.filter.page === 1,
          checkedAt: "2026-12-15T12:00:00Z",
          coverage: "Cobertura da API pública do Transferegov",
          scopeLabel: "SP",
          sourceUrl: program.sourceUrl,
          facets: {
            ministries: [program.ministry],
            instruments: [program.instrument],
            eligibilities: program.eligibilities,
            rps: ["RP2"],
            states: ["SP"],
          },
        },
      };
    if (data.action === "programAlerts")
      return {
        result: {
          programsUf: "SP",
          programs: [program],
          programNotifications: [
            {
              id: "a".repeat(64),
              title: "Nova janela publicada",
              note: "Prazo atualizado",
              createdAt: "2026-12-15T12:00:00Z",
              read,
              program,
            },
          ],
        },
      };
    if (data.action === "programDetails")
      return {
        result: {
          ...program,
          code: incompatible ? "999999999999" : program.code,
          description: "Descrição oficial do programa",
          observation: "",
          selectionCriteria: "Critérios oficiais",
          instruments: ["Convênio"],
          windows: [program],
          subtypeName: "",
          subtypeModality: "",
          subtypeDescription: "",
        },
      };
    if (data.action === "markNotificationRead") {
      read = true;
      return { result: { version: 1, kind: "programs", id: data.id, read: true } };
    }
  };
}
const permissions = ["orcamento.emendas.read", "orcamento.alertas.mark_read"];
for (const mobile of [false, true])
  test(`catálogo, filtros, detalhes e CSV ${mobile ? "mobile escuro" : "desktop claro"}`, async ({
    page,
  }) => {
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    );
    if (mobile) {
      // This scenario downloads development chunks through a 200 kB/s connection.
      test.setTimeout(120_000);
      const network = await page.context().newCDPSession(page);
      await network.send("Network.enable");
      await network.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: 200_000,
        uploadThroughput: 100_000,
      });
    }
    await page.addInitScript(
      (theme) => localStorage.setItem("mp-theme", theme),
      mobile ? "dark" : "light",
    );
    const p = await persona(page, permissions, ["budget.programs"], false, service());
    await p.login("/consulta-programas");
    await expect(page.getByRole("heading", { name: program.name })).toBeVisible();
    await page.getByLabel("RP", { exact: true }).selectOption("RP2");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect
      .poll(() => p.calls.filter((c) => c.data.action === "programs").at(-1)?.data.filter.rps)
      .toEqual(["RP2"]);
    const trigger = page.getByRole("button", { name: "Ver detalhes" });
    await trigger.click();
    await expect(
      page.getByRole("dialog").getByText("Descrição oficial do programa", { exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    expect(p.calls.some((c) => c.data.action === "markNotificationRead")).toBeFalsy();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar página CSV" }).click();
    expect((await download).suggestedFilename()).toContain("pagina-1");
    await page.screenshot({
      path: `/tmp/programs-${mobile ? "mobile-dark" : "desktop-light"}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
    await page.getByRole("button", { name: "Próxima", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Programa segunda página" })).toBeVisible();
  });
test("baseline separada, leitura explícita e cache ao voltar", async ({ page }) => {
  const p = await persona(page, permissions, ["budget.programs"], false, service());
  await p.login("/alertas-programas");
  await expect(
    page.getByRole("heading", { name: "Baseline monitorada", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ver detalhes" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(p.calls.some((c) => c.data.action === "markNotificationRead")).toBeFalsy();
  await expect
    .poll(() => p.calls.find((c) => c.data.action === "programDetails")?.data.programNotificationId)
    .toBe("a".repeat(64));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Marcar como lido" }).click();
  await expect(page.getByText("Lido", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Consultar catálogo", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Consulta de Programas", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Lido", { exact: true })).toBeVisible();
  expect(p.calls.filter((c) => c.data.action === "programAlerts")).toHaveLength(1);
});
for (const error of ["UNAVAILABLE", "PERMISSION_DENIED"])
  test(`falha ${error} não vira lista vazia`, async ({ page }) => {
    const p = await persona(page, permissions, ["budget.programs"], false, service({ error }));
    await p.login("/consulta-programas");
    await expect(
      page.getByRole("alert").filter({ hasText: "Fonte indisponível para teste" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: program.name })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exportar página CSV" })).toHaveCount(0);
  });
test("detalhe incompatível não é exibido", async ({ page }) => {
  const p = await persona(
    page,
    permissions,
    ["budget.programs"],
    false,
    service({ incompatible: true }),
  );
  await p.login("/consulta-programas");
  await page.getByRole("button", { name: "Ver detalhes" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "outro programa ou exercício",
  );
  await expect(page.getByText("Descrição oficial do programa", { exact: true })).toHaveCount(0);
});

test("exercício anterior não consulta a baseline corrente", async ({ page }) => {
  const p = await persona(page, permissions, ["budget.programs"], false, service());
  await p.login("/alertas-programas");
  await expect(
    page.getByRole("heading", { name: "Baseline monitorada", exact: true }),
  ).toBeVisible();
  const before = p.calls.filter((c) => c.data.action === "programAlerts").length;
  await page.getByRole("combobox",{name:"Exercício do gabinete"}).selectOption("2025");
  await expect(
    page.getByText("Histórico de alertas indisponível para 2025.", { exact: false }),
  ).toBeVisible();
  expect(p.calls.filter((c) => c.data.action === "programAlerts")).toHaveLength(before);
  await expect(page.getByRole("heading", { name: program.name })).toHaveCount(0);
});
test("revogação ao atualizar retira dados previamente carregados", async ({ page }) => {
  const respond = service();
  let revoked = false;
  const p = await persona(page, permissions, ["budget.programs"], false, (name, data) => {
    if (revoked && name === "manageAmendments" && data.action === "programs")
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado" } };
    return respond(name, data);
  });
  await p.login("/programas");
  await expect(page.getByRole("heading", { name: program.name })).toBeVisible();
  revoked = true;
  await page.getByRole("button", { name: "Atualizar", exact: true }).last().click();
  await expect(page.getByRole("alert").filter({ hasText: "Acesso revogado" })).toBeVisible();
  await expect(page.getByRole("heading", { name: program.name })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Exportar página CSV" })).toHaveCount(0);
});

test("foco antecipa o detalhe e o modal reutiliza a leitura sem marcar alertas", async ({ page }) => {
  const p = await persona(page, permissions, ["budget.programs"], false, service());
  await p.login("/consulta-programas");
  const trigger = page.getByRole("button", { name: "Ver detalhes" });
  const details = () => p.calls.filter(c => c.data.action === "programDetails");
  await trigger.focus();
  await expect.poll(() => details().length).toBe(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (let i = 0; i < 2; i++) {
    await trigger.click();
    await expect(page.getByRole("dialog").getByText("Descrição oficial do programa")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
  expect(details()).toHaveLength(1);
  expect(p.calls.some(c => c.data.action === "markNotificationRead")).toBeFalsy();
  await page.getByRole("button", { name: "Atualizar", exact: true }).last().click();
  await expect.poll(() => p.calls.filter(c => c.data.action === "programs").length).toBe(2);
  await trigger.click();
  await expect(page.getByRole("dialog").getByText("Descrição oficial do programa")).toBeVisible();
  expect(details()).toHaveLength(2);
});

test("detalhe pelo alerta não autoriza reutilização no catálogo", async ({ page }) => {
  const backend = service();
  const p = await persona(page, permissions, ["budget.programs"], false, (name, data) => {
    if (data.action === "programDetails" && !data.programNotificationId)
      return { error: { status: "PERMISSION_DENIED", message: "Vínculo removido" } };
    return backend(name, data);
  });
  await p.login("/alertas-programas");
  const triggers = page.getByRole("button", { name: "Ver detalhes" });
  await triggers.first().click();
  await expect(page.getByRole("dialog").getByText("Descrição oficial do programa")).toBeVisible();
  await page.keyboard.press("Escape");
  await triggers.last().click();
  await expect(page.getByRole("dialog").getByText(/Detalhes do programa indisponíveis/)).toBeVisible();
  await expect(page.getByText("Descrição oficial do programa")).toHaveCount(0);
  expect(p.calls.filter(c => c.data.action === "programDetails").map(c => c.data.programNotificationId))
    .toEqual(["a".repeat(64), undefined]);
});
