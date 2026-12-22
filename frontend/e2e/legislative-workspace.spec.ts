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

test("detalhe de monitor antecipa a configuração e abre novidades em paralelo", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  let revision = 1;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const respond = service();
  const p = await persona(page, permissions, destinations, false, async (name, data) => {
    if (name === "mandatoLegislative" && data.action === "listMonitors") return {
      result: { items: [{ id, topic: "Monitor sintético", enabled: true, revision }], nextAfterId: null },
    };
    if (name === "mandatoLegislative" && data.action === "getMonitor") {
      await pending;
      return { result: { id, topic: "Monitor sintético", enabled: true, revision, whatsappContactIds: [],
        terms: ["Palavra de teste"], sourceIds: ["camara"], lookbackDays: 7 } };
    }
    return respond(name, data);
  });
  await p.login("/monitoramento-legislativo");
  const row = page.getByRole("button", { name: /Monitor sintético/ });
  const count = (action: string) => p.calls.filter(call => call.data.action === action).length;
  await expect(row).toBeVisible();
  await row.hover();
  try {
    await expect.poll(() => count("getMonitor")).toBe(1);
    expect(count("listMonitorEvents")).toBe(0);
    await row.click();
    await expect.poll(() => count("listMonitorEvents")).toBe(1);
    await expect(page.getByLabel("Tema do monitor")).toHaveValue("");
  } finally { release(); }
  await expect(page.getByLabel("Tema do monitor")).toHaveValue("Monitor sintético");
  expect(count("getMonitor")).toBe(1);
  expect(count("listMonitorEvents")).toBe(1);
  await row.click();
  await expect(page.getByLabel("Tema do monitor")).toHaveValue("Monitor sintético");
  expect(count("getMonitor")).toBe(1);
  revision = 2;
  await page.getByRole("button", { name: "Atualizar avisos" }).click();
  await expect(row).toContainText("Versão 2");
  await row.click();
  await expect.poll(() => count("getMonitor")).toBe(2);
  expect(count("saveMonitor")).toBe(0);
  expect(count("runMonitor")).toBe(0);
});

test("benchmark de configuração e novidades do monitor selecionado", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_MONITOR_DETAIL, "Medição optativa em build local de produção.");
  test.setTimeout(90_000);
  const id = "11111111-1111-4111-8111-111111111111";
  const delayMs = 400;
  const samples: { mode: string; detailMs: number; eventsMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1366, height: 900 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const respond = service();
      const p = await persona(page, permissions, destinations, false, async (name, data) => {
        if (name === "mandatoLegislative" && data.action === "listMonitors") return {
          result: { items: [{ id, topic: "Monitor sintético medido", enabled: true, revision: 1 }], nextAfterId: null },
        };
        if (name === "mandatoLegislative" && ["getMonitor", "listMonitorEvents"].includes(data.action)) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
          if (data.action === "getMonitor") return { result: { id, topic: "Monitor sintético medido", enabled: true,
            revision: 1, whatsappContactIds: [], terms: ["Termo de teste"], sourceIds: ["camara"], lookbackDays: 7 } };
          return { result: { items: [], nextAfterId: null } };
        }
        return respond(name, data);
      });
      await p.login("/monitoramento-legislativo");
      const row = page.getByRole("button", { name: /Monitor sintético medido/ });
      const field = page.getByLabel("Tema do monitor");
      await expect(row).toBeVisible();
      const count = (action: string) => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === action).length;
      expect(count("getMonitor")).toBe(0);
      await row.hover();
      await page.waitForTimeout(800);
      expect(count("getMonitor")).toBe(mode === "prefetch" ? 1 : 0);
      expect(count("listMonitorEvents")).toBe(0);
      const fieldId = await field.getAttribute("id");
      await row.evaluate((element, inputId) => {
        type TimingWindow = Window & { detailTiming?: number; eventsTiming?: number };
        const timing = window as TimingWindow;
        element.addEventListener("click", () => {
          const start = performance.now();
          function check() {
            const field = document.getElementById(inputId ?? "");
            if (timing.detailTiming === undefined && field instanceof HTMLInputElement &&
                field.value === "Monitor sintético medido" && field.getClientRects().length) timing.detailTiming = performance.now() - start;
            if (timing.eventsTiming === undefined && document.body.innerText.includes("Nenhuma novidade registrada.")) timing.eventsTiming = performance.now() - start;
            if (timing.detailTiming === undefined || timing.eventsTiming === undefined) requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        }, { once: true, capture: true });
      }, fieldId);
      await row.click();
      await expect(field).toHaveValue("Monitor sintético medido");
      await expect(page.getByText("Nenhuma novidade registrada.", { exact: false })).toBeVisible();
      await page.waitForFunction(() => {
        const timing = window as Window & { detailTiming?: number; eventsTiming?: number };
        return typeof timing.detailTiming === "number" && typeof timing.eventsTiming === "number";
      }, null, { timeout: 10_000 });
      const timings = await page.evaluate(() => {
        const timing = window as Window & { detailTiming?: number; eventsTiming?: number };
        return { detailMs: Math.round(timing.detailTiming!), eventsMs: Math.round(timing.eventsTiming!) };
      });
      expect(count("getMonitor")).toBe(1);
      expect(count("listMonitorEvents")).toBe(1);
      samples.push({ mode, ...timings });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_MONITOR_DETAIL", JSON.stringify({ delayMs, samples }));
});

test("recusa de detalhe antecipado bloqueia o monitor sem preencher a configuração", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const allowedDestinations = [...destinations];
  const respond = service();
  const p = await persona(page, permissions, allowedDestinations, false, async (name, data) => {
    if (name === "mandatoLegislative" && data.action === "listMonitors") return {
      result: { items: [{ id, topic: "Monitor protegido", enabled: true, revision: 1 }], nextAfterId: null },
    };
    if (name === "mandatoLegislative" && data.action === "getMonitor") {
      await pending;
      const index = allowedDestinations.indexOf("legislative.monitors");
      if (index >= 0) allowedDestinations.splice(index, 1);
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } };
    }
    return respond(name, data);
  });
  await p.login("/monitoramento-legislativo");
  const row = page.getByRole("button", { name: /Monitor protegido/ });
  await row.hover();
  try {
    await expect.poll(() => p.calls.filter(call => call.data.action === "getMonitor")).toHaveLength(1);
    await row.click();
  } finally { release(); }
  await expect(page.getByText(/Acesso (ao monitoramento legislativo )?indisponível/).first()).toBeVisible();
  await expect(page.getByLabel("Tema do monitor")).toHaveCount(0);
  await expect.poll(() => p.calls.filter(call => call.data.action === "getNavigationContext").length).toBeGreaterThan(1);
});

test("menu e cartão de minuta antecipam lista e texto sem gravar dados", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  const saved = { id, title: "Minuta sintética preparada", body: "Texto sintético do gabinete", revision: 1,
    status: "draft", updatedAt: "2026-12-17T12:00:00Z" };
  const respond = service();
  const p = await persona(page, ["orcamento.emendas.read", "legislativo.proposicoes.read"],
    ["budget.dashboard", "legislative.drafts"], false, (name, data) => {
      if (name === "mandatoLegislative" && data.action === "listDrafts")
        return { result: { items: [{ ...saved, body: undefined }], nextAfterId: null } };
      if (name === "mandatoLegislative" && data.action === "getDraft") return { result: saved };
      return respond(name, data);
    });
  await p.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  const target = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Legislativo", exact: true });
  await target.hover();
  const count = (action: string) => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === action).length;
  await expect.poll(() => count("listDrafts")).toBe(1);
  expect(count("getDraft")).toBe(0);
  await target.click();
  const row = page.getByRole("button", { name: /Minuta sintética preparada/ });
  await expect(row).toBeVisible();
  await row.hover();
  await expect.poll(() => count("getDraft")).toBe(1);
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("");
  await row.click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue(saved.title);
  await expect(page.getByLabel("Texto da minuta", { exact: true })).toHaveValue(saved.body);
  expect(count("listDrafts")).toBe(1);
  expect(count("getDraft")).toBe(1);
  await row.click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue(saved.title);
  expect(count("getDraft")).toBe(1);
  expect(count("saveDraft")).toBe(0);
});

test("recusa de texto antecipado bloqueia a abertura de minuta", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const allowedDestinations = ["legislative.drafts"];
  const p = await persona(page, ["legislativo.proposicoes.read"], allowedDestinations, false, async (name, data) => {
    if (name === "mandatoLegislative" && data.action === "listDrafts") return {
      result: { items: [{ id, title: "Minuta protegida", revision: 1, status: "draft", updatedAt: null }], nextAfterId: null },
    };
    if (name === "mandatoLegislative" && data.action === "getDraft") {
      await pending;
      allowedDestinations.length = 0;
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } };
    }
  });
  await p.login("/cadastro-proposicao");
  const row = page.getByRole("button", { name: /Minuta protegida/ });
  await row.hover();
  try {
    await expect.poll(() => p.calls.filter(call => call.data.action === "getDraft")).toHaveLength(1);
    await row.click();
  } finally { release(); }
  await expect(page.getByText(/Acesso (às minutas )?indisponível/).first()).toBeVisible();
  await expect(page.getByText("Minuta protegida")).toHaveCount(0);
  await expect.poll(() => p.calls.filter(call => call.data.action === "getNavigationContext").length).toBeGreaterThan(1);
});
