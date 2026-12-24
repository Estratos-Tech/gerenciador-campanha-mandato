import { test, expect } from "@playwright/test";
import { persona } from "./support/persona";

const permissions = [
  "legislativo.proposicoes.read",
  "legislativo.minutas.write",
  "legislativo.monitores.manage",
];
const destinations = ["legislative.production", "legislative.drafts", "legislative.monitors"];
const proposition = {
  id: "123",
  house: "camara",
  title: "PL sintético 123/2026",
  summary: "Ementa sintética",
  authors: [],
  url: "https://www.camara.leg.br/propostas-legislativas/123",
  sourceUrl: "https://dadosabertos.camara.leg.br/api/v2/proposicoes/123",
  capturedAt: "2026-12-16T12:00:00Z",
  contentSha256: "a".repeat(64),
};

function service() {
  const drafts = new Map<string, any>(),
    monitors = new Map<string, any>(),
    receipts = new Map<string, any>();
  let interested = false,
    revision = 0,
    collected = false;
  return (name: string, data: any) => {
    if (name === "mandatoLegislativeResearch" && data.researchAction === "propositionDetail")
      return {
        result: {
          proposition,
          checkedAt: proposition.capturedAt,
          movements: [],
          evidence: [],
          status: "ok",
          warnings: [],
        },
      };
    if (name !== "mandatoLegislative") return;
    if (receipts.has(data.operationId)) return { result: receipts.get(data.operationId) };
    const receipt = (resourceId: string, revision: number, extra = {}) => {
      const result = { status: "completed", resourceId, revision, ...extra };
      receipts.set(data.operationId, result);
      return { result };
    };
    switch (data.action) {
      case "listDrafts":
        return { result: { items: [...drafts.values()], nextAfterId: null } };
      case "getDraft":
        return { result: drafts.get(data.draftId) };
      case "saveDraft":
        drafts.set(data.draftId, {
          ...data,
          id: data.draftId,
          revision: data.expectedRevision + 1,
        });
        return receipt(data.draftId, data.expectedRevision + 1);
      case "getInterest":
        return { result: { interested, revision } };
      case "saveInterest":
        interested = data.interested;
        revision++;
        return receipt("camara-123", revision);
      case "listInterests":
        return {
          result: {
            items: interested
              ? [{ id: "camara-123", house: "camara", propositionId: "123", interested: true }]
              : [],
            nextAfterId: null,
          },
        };
      case "listMonitorSources":
        return {
          result: {
            details: [
              { id: "camara", label: "Câmara dos Deputados" },
              { id: "senado", label: "Senado Federal" },
              { id: "camara-comissoes", label: "Comissões da Câmara" },
              { id: "executivo-sp", label: "Executivo — SP" },
            ],
          },
        };
      case "listMonitorRecipients":
        return {
          result: {
            items: [{ id: "contact", name: "Contato sintético", phoneHint: "••••0000" }],
            nextAfterId: null,
          },
        };
      case "listMonitors":
        return { result: { items: [...monitors.values()], nextAfterId: null } };
      case "getMonitor":
        return { result: monitors.get(data.monitorId) };
      case "saveMonitor":
        monitors.set(data.monitorId, {
          ...data,
          id: data.monitorId,
          revision: data.expectedRevision + 1,
          schedule: { state: "scheduled", nextRunAt: "2026-12-17T12:00:00Z", jobStatus: null },
        });
        return receipt(data.monitorId, data.expectedRevision + 1);
      case "runMonitor":
        collected = true;
        return receipt(data.monitorId, data.expectedRevision, { events: 1 });
      case "listMonitorEvents":
        return {
          result: {
            items: collected
              ? [
                  {
                    id: "event",
                    kind: "new",
                    topic: "Educação",
                    createdAt: "2026-12-16T12:00:00Z",
                    record: {
                      title: "Novo PL sintético",
                      summary: "Publicação sintética",
                      status: "Em tramitação",
                      url: proposition.url,
                    },
                    deliveries: [{ recipientHint: "••••0000", status: "accepted" }],
                  },
                ]
              : [],
            nextAfterId: null,
          },
        };
      case "getProduction":
        return {
          result: {
            rows: [
              {
                ...proposition,
                id: "camara-123",
                phaseLabel: "Em tramitação",
                commissionLabel: "Comissão sintética",
              },
            ],
            source: "camara",
            checkedAt: proposition.capturedAt,
            stale: false,
            notice: "Página oficial do parlamentar do gabinete.",
            hasMore: false,
          },
        };
    }
  };
}

test("confirma a gravação mesmo quando a atualização dos detalhes falha", async ({ page }) => {
  const respond = service();
  let reads = 0;
  const p = await persona(page, permissions, destinations, false, (name, data) => {
    if (name === "mandatoLegislative" && data.action === "getMonitor" && ++reads === 1)
      return { error: { status: "UNAVAILABLE", message: "Leitura temporariamente indisponível." } };
    return respond(name, data);
  });
  await p.login("/monitoramento-legislativo");
  await page.getByLabel("Tema do monitor").fill("Educação");
  await page.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Configuração do monitor salva." })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "A operação foi confirmada" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar operação" })).toHaveCount(0);
  await page.getByRole("button", { name: "Recarregar detalhes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "A operação foi confirmada" })).toHaveCount(0);
  expect(p.calls.filter(call => call.data.action === "saveMonitor")).toHaveLength(1);
});

for (const mobile of [false, true]) {
  test(
    "preparação, interesses e avisos " + (mobile ? "mobile escuro" : "desktop claro"),
    async ({ page }) => {
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
      );
      await page.addInitScript(
        (theme) => localStorage.setItem("mp-theme", theme),
        mobile ? "dark" : "light",
      );
      const p = await persona(page, permissions, destinations, false, service());
      await p.login("/cadastro-proposicao");
      await page.getByLabel("Título", { exact: true }).fill("Minuta sintética do gabinete");
      await page.getByLabel("Texto da minuta", { exact: true }).fill("Conteúdo interno sintético.");
      await page.getByRole("button", { name: "Salvar minuta", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Minuta interna salva." })).toContainText("Minuta interna salva. Versão 1.");
      await page.getByLabel("Etapa interna").selectOption("review");
      await page.getByRole("button", { name: "Salvar minuta", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Minuta interna salva." })).toContainText("Versão 2.");
      await page.reload();
      await page.getByRole("button", { name: /Minuta sintética do gabinete/ }).click();
      await expect(page.getByLabel("Etapa interna")).toHaveValue("review");
      expect(
        p.calls.filter((c) => c.data.action === "saveDraft").map((c) => c.data.expectedRevision),
      ).toEqual([0, 1]);
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "/tmp/legislative-drafts-" + (mobile ? "mobile" : "desktop") + ".png",
        fullPage: true,
      });

      await page.goto("/producao-legislativa?house=camara&id=123");
      await page.getByRole("button", { name: "Salvar como interesse" }).click();
      await expect(page.getByRole("button", { name: "Remover dos interesses" })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("button", { name: "Remover dos interesses" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Câmara · ID oficial 123/ })).toBeVisible();
      await page.getByRole("button", { name: "Fechar tramitação" }).click();
      await page.getByRole("button", { name: "Autoria: parlamentar e bancadas", exact: true }).click();
      await expect(page.getByText("Página oficial do parlamentar do gabinete.")).toBeVisible();
      const own = p.calls.find((c) => c.data.action === "getProduction");
      expect(own?.data).not.toHaveProperty("tenantId");
      expect(own?.data).not.toHaveProperty("source");

      await page.goto("/monitoramento-legislativo");
      if (mobile) await page.locator('nav[aria-label="Área legislativa"] summary').click();
      await page.getByRole("button", { name: "Temas acompanhados e alertas" }).click();
      await page.getByLabel("Tema do monitor").fill("Educação");
      await page.getByLabel("Recorrência ativa").check();
      await page.getByLabel("Palavras-chave e expressões").fill("Educação; Saúde");
      await page.getByRole("combobox", { name: "Fontes oficiais" }).click();
      await page.getByRole("option", { name: "Senado Federal" }).click();
      await page.getByRole("option", { name: "Comissões da Câmara" }).click();
      await page.getByRole("option", { name: "Executivo — SP" }).click();
      await page.getByRole("combobox", { name: "Fontes oficiais" }).press("Escape");
      await page.getByLabel(/Contato sintético/).check();
      await page.getByRole("button", { name: "Salvar configuração" }).click();
      await expect(
        page.getByRole("status").filter({ hasText: "Configuração do monitor salva." }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Consultar novidades agora" }).click();
      await expect(page.getByText("Novo PL sintético", { exact: true })).toBeVisible();
      if (mobile) await page.getByRole("button", { name: "Detalhes e entregas" }).click();
      await expect(
        page.getByText("••••0000 · Aceito pelo provedor", { exact: true }),
      ).toBeVisible();
      if (mobile) await page.getByRole("button", { name: "Detalhes e entregas" }).click();
      const saved = p.calls.find((c) => c.data.action === "saveMonitor");
      expect(saved?.data.whatsappContactIds).toEqual(["contact"]);
      expect(saved?.data.sourceIds).toEqual(["camara", "camara-comissoes", "executivo-sp"]);
      expect(saved?.data.terms).toEqual(["Educação", "Saúde"]);
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "/tmp/legislative-monitors-" + (mobile ? "mobile" : "desktop") + ".png",
        fullPage: true,
      });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (!mobile) {
        await page.getByRole("button", { name: "Ver notícias deste tema" }).click();
        await expect(page.getByLabel("Tema para pesquisar nas notícias")).toHaveValue("Educação");
      }
    },
  );
}

test("referência da tramitação chega à minuta e exige confirmação antes de gravar", async ({ page }) => {
  const p = await persona(page, permissions, destinations, false, service());
  await p.login("/producao-legislativa?house=camara&id=123");
  await page.getByRole("link", { name: "Vincular a uma minuta" }).click();
  await expect(page).toHaveURL(/cadastro-proposicao\?house=camara&id=123/);
  await expect(page.getByLabel("Casa legislativa")).toHaveValue("camara");
  await expect(page.getByLabel("ID oficial da proposição")).toHaveValue("123");
  await page.getByLabel("Título", { exact: true }).fill("Minuta com referência");
  await page.getByLabel("Texto da minuta").fill("Texto interno de teste.");
  await page.getByRole("button", { name: "Salvar minuta", exact: true }).click();
  await expect(page.getByLabel("Conferi a referência oficial que corresponde a esta minuta.")).toHaveAttribute("required");
  expect(p.calls.some(call => call.data.action === "saveDraft")).toBe(false);
  await page.getByLabel("Conferi a referência oficial que corresponde a esta minuta.").check();
  await page.getByRole("button", { name: "Salvar minuta", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Minuta interna salva." })).toBeVisible();
  expect(p.calls.find(call => call.data.action === "saveDraft")?.data.officialReference).toEqual({ house: "camara", id: "123", confirmed: true });
});
test("leitor consulta minuta e interesse sem controles de gravação", async ({ page }) => {
  const p = await persona(
    page,
    ["legislativo.proposicoes.read"],
    ["legislative.drafts", "legislative.production"],
    false,
    service(),
  );
  await p.login("/cadastro-proposicao");
  await expect(page.getByLabel("Título", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Salvar minuta", exact: true })).toHaveCount(0);
  await page.goto("/producao-legislativa?house=camara&id=123");
  await expect(
    page.getByText("Projeto sem vínculo de interesse salvo.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar como interesse" })).toHaveCount(0);
});
test("gravação incerta conserva o mesmo identificador até a confirmação", async ({ page }) => {
  const respond = service();
  let attempts = 0;
  const p = await persona(page, permissions, destinations, false, (name, data) => {
    if (name === "mandatoLegislative" && data.action === "saveDraft" && ++attempts === 1)
      return {
        error: { status: "UNAVAILABLE", message: "Resultado temporariamente indisponível." },
      };
    return respond(name, data);
  });
  await p.login("/cadastro-proposicao");
  await page.getByLabel("Título", { exact: true }).fill("Minuta com confirmação pendente");
  await page.getByLabel("Texto da minuta", { exact: true }).fill("Texto sintético.");
  await page.getByRole("button", { name: "Salvar minuta", exact: true }).click();
  await expect(page.getByLabel("Título", { exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Confirmar gravação", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Minuta interna salva." })).toBeVisible();
  const saves = p.calls.filter((call) => call.data.action === "saveDraft");
  expect(saves).toHaveLength(2);
  expect(saves[0].data).toEqual(saves[1].data);
});
test('falha confirmada de coleta permite nova operação', async ({ page }) => {
  const respond = service();
  let attempts = 0;
  const p = await persona(page, permissions, destinations, false, (name, data) => {
    if (name === 'mandatoLegislative' && data.action === 'runMonitor' && ++attempts === 1)
      return { result: { status: 'failed', resourceId: data.monitorId, revision: data.expectedRevision } };
    return respond(name, data);
  });
  await p.login('/monitoramento-legislativo');
  await page.getByRole('button', { name: 'Temas acompanhados e alertas' }).click();
  await page.getByLabel('Tema do monitor').fill('Saúde');
  await page.getByLabel('Recorrência ativa').check();
  await page.getByRole('button', { name: 'Salvar configuração' }).click();
  await page.getByRole('button', { name: 'Consultar novidades agora' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'A consulta anterior falhou.' })).toBeVisible();
  await page.getByRole('button', { name: 'Consultar novidades agora' }).click();
  await expect(page.getByText('Novo PL sintético', { exact: true })).toBeVisible();
  const runs = p.calls.filter(call => call.data.action === 'runMonitor');
  expect(runs).toHaveLength(2);
  expect(runs[0].data.operationId).not.toEqual(runs[1].data.operationId);
});
