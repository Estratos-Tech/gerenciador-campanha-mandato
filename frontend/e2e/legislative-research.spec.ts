import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const permissions = ["legislativo.pesquisa.read", "legislativo.proposicoes.read", "legislativo.monitores.manage"];
const destinations = ["legislative.research", "legislative.production", "legislative.monitors"];
const capturedAt = "2026-12-16T12:00:00Z";
const rows = Array.from({ length: 21 }, (_, i) => ({
  id: String(i + 1), house: "camara", title: `PL ${i + 1}/2026`, summary: "Ementa sintética de teste",
  authors: [], url: `https://www.camara.leg.br/propostas-legislativas/${i + 1}`,
  sourceUrl: `https://dadosabertos.camara.leg.br/api/v2/proposicoes/${i + 1}`,
  capturedAt, contentSha256: "a".repeat(64),
}));
function service(name: string, data: any) {
  if (name === "mandatoLegislative" && data.action === "listMonitorSources")
    return { result: { details: [{ id: "camara", label: "Câmara" }, { id: "senado", label: "Senado" }] } };
  if (name === "mandatoLegislative" && ["listMonitors", "listMonitorRecipients"].includes(data.action))
    return { result: { items: [], nextAfterId: null } };
  if (name !== "mandatoLegislativeResearch") return;
  if (data.action === "history") return { result: { history: rows.slice(0, 12).map(row => ({ id: row.id, topic: row.title, checkedAt: capturedAt, analyzed: false })) } };
  if (data.researchAction === "officialSources")
    return { result: { sources: ["camara", "senado", "dou"], details: [{ id: "camara", label: "Câmara" }, { id: "senado", label: "Senado" }, { id: "dou", label: "DOU" }] } };
  if (data.action === 'search' || data.action === 'get') return { result: { id:'saved-search', topic:'Educação', checkedAt:capturedAt, limits:'Recorte sintético', sourceIds:data.sourceIds || ['camara','dou'], start:data.start || '2026-12-01', end:data.end || '2026-12-17', rows:rows.map(row=>({...row,id:'camara-'+row.id,source:'Câmara',sourceId:'camara',kind:'projeto',status:'Em comissão'})), sources:[{source:'Câmara',status:'ok',message:'Recorte consultado',url:'https://www.camara.leg.br/'}] } };
  if (data.researchAction === "officialSearch") return { result: {
    sourceId: "camara", status: "ok", canContinue: false, rows: rows.map(row => ({
      ...row, sourceId: "camara", kind: "proposal", date: "2026-12-10", matchedTerms: ["Educação"], text: "Texto sintético", textTruncated: false, coverageWarnings: [],
    })),
  } };
  if (data.researchAction === "propositionSearch") return { result: { rows, page: 1, status: "ok", warnings: [] } };
  if (data.researchAction === "propositionDetail") return { result: {
    proposition: rows.find(row => row.id === data.id), checkedAt: capturedAt, status: "ok", warnings: [],
    movements: rows.map((row, i) => ({ id: row.id, officialId: row.id, kind: "legislative", date: "2026-12-10", description: "Movimento " + (i + 1), sourceUrl: row.url })),
    evidence: rows.slice(0, 12),
  } };
  if (data.researchAction === "topicNews") return { result: {
    rows: rows.map((row, i) => ({ title: "Notícia " + (i + 1), publishedAt: "2026-12-10", url: "https://news.google.com/rss/articles/article" + (i + 1) })),
    count: 21, checkedAt: capturedAt, nextRefreshAt: "", fromCache: false, stale: false,
  } };
}
for (const mobile of [false, true]) {
  test("rotas e paginação " + (mobile ? "mobile escuro" : "desktop claro"), async ({ page }) => {
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 });
    await page.addInitScript(theme => localStorage.setItem("mp-theme", theme), mobile ? "dark" : "light");
    const p = await persona(page, permissions, destinations, false, service);
    await p.login("/pesquisa-legislativa");
    await expect(page.getByRole("button", { name: "Pesquisar leis e projetos" })).toBeVisible();
    const history = page.getByRole("navigation", { name: "Páginas do histórico" });
    await history.getByRole("button", { name: "Próxima" }).click();
    await expect(history).toContainText("Página 2 de 4");
    await expect(page.getByRole("button", { name: "Consulta de fontes oficiais", exact: true })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Modalidades da pesquisa legislativa" })).toHaveCount(0);
    await page.getByRole('button',{name:'Remover fonte Senado',exact:true}).click();
    const sourceInput=page.getByRole('combobox',{name:'Fontes oficiais',exact:true});
    await sourceInput.fill('dou');
    await expect(page.getByRole('option',{name:'DOU',exact:true})).toBeVisible();
    await sourceInput.press('Enter');
    await sourceInput.press('Escape');
    await expect(page.getByRole('button',{name:'Remover fonte DOU',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    await page.getByLabel('Data inicial',{exact:true}).fill('2026-12-01');
    await page.getByLabel('Data final',{exact:true}).fill('2026-12-17');
    await page.getByLabel('Tema ou palavra-chave',{exact:false}).fill('Educação');
    await page.getByRole('button',{name:'Pesquisar leis e projetos',exact:true}).click();
    await expect(page.getByText('Consulta salva no gabinete',{exact:true})).toBeVisible();
    expect(p.calls.find(call=>call.name==='mandatoLegislativeResearch' && call.data.action==='search')?.data).toMatchObject({sourceIds:['camara','dou'],start:'2026-12-01',end:'2026-12-17'});
    await page.getByLabel('Data final',{exact:true}).fill('2026-12-16');
    await history.getByRole('button',{name:'Anterior'}).click();
    await page.getByRole('button',{name:/^PL 1\/2026/}).click();
    await expect(page.getByLabel('Data final',{exact:true})).toHaveValue('2026-12-17');
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    await page.evaluate(()=>scrollTo(0,0));
    await page.screenshot({path:'/tmp/research-unified-'+(mobile?'mobile':'desktop')+'.png',fullPage:true});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const sources = page.getByRole("navigation", { name: "Páginas das evidências" });
    await sources.getByRole("button", { name: "Próxima" }).click();
    await expect(sources).toContainText("Página 2 de 7");
    const trigger = page.getByRole("button", { name: "Ver tramitação", exact: true }).first();
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Tramitação da proposição" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Linha do tempo da tramitação")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Abrir proposição oficial" })).toBeVisible();
    await expect(page).toHaveURL(/pesquisa-legislativa/);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.goto("/producao-legislativa");
    await page.getByRole("button", { name: "Consultar proposições" }).click();
    const proposals = page.getByRole("navigation", { name: "Páginas de proposições carregadas" });
    await proposals.getByRole("button", { name: "Próxima" }).click();
    await expect(proposals).toContainText("Página 2 de 3");
    await page.getByRole("button", { name: /^PL 11\/2026/ }).click();
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("link", { name: "Abrir proposição oficial" })).toBeVisible();
    const movements = page.getByRole("navigation", { name: "Páginas de movimentações" });
    await movements.getByRole("button", { name: "Próxima" }).click();
    await expect(page.getByText("Movimento 11", { exact: true })).toBeVisible();
    await page.getByText("Fontes e evidências da consulta", { exact: true }).click();
    const evidence = page.getByRole("navigation", { name: "Páginas de evidências" });
    await evidence.getByRole("button", { name: "Próxima" }).click();
    await expect(evidence).toContainText("Página 2 de 2");
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: "/tmp/legislative-production-" + (mobile ? "mobile" : "desktop") + ".png", fullPage: true });

    await page.goto("/monitoramento-legislativo");
    if (mobile) await page.locator('nav[aria-label="Área legislativa"] summary').click();
    await page.getByRole("button", { name: "Notícias por tema", exact: true }).click();
    await page.getByPlaceholder("Digite um tema de sua escolha").fill("Educação");
    await page.getByRole("button", { name: "Pesquisar notícias sobre o tema" }).click();
    const news = page.getByRole("navigation", { name: "Páginas de notícias" });
    await news.getByRole("button", { name: "Próxima" }).click();
    await expect(page.getByRole("link", { name: "Notícia 11", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Notícia 1", exact: true })).toHaveCount(0);
    await expect(news).toContainText("Página 2 de 3");
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: "/tmp/legislative-news-" + (mobile ? "mobile" : "desktop") + ".png", fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
for (const route of ["/pesquisa-legislativa", "/producao-legislativa", "/monitoramento-legislativo"]) {
  test("bloqueia sem permissão " + route, async ({ page }) => {
    const p = await persona(page, [], []);
    await p.login(route);
    await expect(page.getByText("Acesso indisponível")).toBeVisible();
    expect(p.calls.some(c => c.name === "mandatoLegislativeResearch")).toBe(false);
  });
}

for (const width of [390, 1280]) test(`carregamento na seção da operação em ${width}px`, async ({ page }) => {
  await page.setViewportSize({width, height: 844});
  let release: (() => void) | undefined;
  let pending: Promise<void> | undefined;
  let heldAction = '';
  const p = await persona(page, [...permissions, 'legislativo.pesquisa.analyze'], destinations, false, async (name, data) => {
    if (name === 'mandatoLegislativeResearch' && data.action === heldAction) await pending;
    if (name === 'mandatoLegislativeResearch' && data.action === 'analyze') {
      const saved = service(name, {action: 'get'})!.result;
      return {result: {...saved, analysis: {analyzedAt: capturedAt, evidenceCount: 1, ideas: [{title: 'Teste', proposal: 'Proposta de teste', gap: 'Hipótese', differences: 'Comparação', review: 'Conferir evidências', evidenceIds: []}]}}};
    }
    return service(name, data);
  });
  await p.login('/pesquisa-legislativa');
  await page.getByLabel('Tema ou palavra-chave').fill('Educação');
  for (const action of ['search', 'get', 'analyze']) {
    heldAction = action;
    pending = new Promise<void>(resolve => {release = resolve;});
    const area = page.locator(action === 'analyze' ? '.research-copy-ai' : '.research-copy-results');
    try {
      if (action === 'search') await page.getByRole('button', {name: 'Pesquisar leis e projetos'}).click();
      if (action === 'get') await page.getByRole('button', {name: /^PL 1\/2026/}).click();
      if (action === 'analyze') await page.getByRole('button', {name: 'Analisar e sugerir ideias com IA', exact: true}).click();
      const loading = area.locator('[data-loading-indicator]');
      await expect(area).toHaveAttribute('aria-busy', 'true');
      await expect(loading).toHaveText(action === 'search' ? 'Consultando fontes oficiais…' : action === 'get' ? 'Abrindo pesquisa…' : 'Analisando evidências…');
      await expect(loading.locator('[data-loading-spinner]')).toBeVisible();
      await expect(loading).toBeInViewport();
      await page.screenshot({path: `/tmp/research-loading-${action}-${width}.png`});
      await expect(page.locator('.research-source-health [data-loading-indicator]')).toHaveCount(0);
    } finally {release?.();}
    await expect(area).toHaveAttribute('aria-busy', 'false');
    await expect(area.locator('[data-loading-indicator]')).toHaveCount(0);
    await expect(page.getByText('Consulta salva no gabinete', {exact: true})).toBeVisible();
  }
});
test("link de uma fonte abre a proposição na rota de produção", async ({ page }) => {
  const p = await persona(page, ["legislativo.proposicoes.read"], ["legislative.production"], false, service);
  await p.login("/producao-legislativa?house=camara&id=11");
  await expect(page.getByRole("link", { name: "Abrir proposição oficial" })).toBeVisible();
  expect(p.calls.some(c => c.data.researchAction === "propositionDetail" && c.data.id === "11")).toBe(true);
});

test("menu antecipa catálogo e histórico da pesquisa e a lista de monitores sem iniciar coletas", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const p = await persona(page, [...permissions, "orcamento.emendas.read"], [...destinations, "budget.dashboard"], false, async (name, data) => {
    if (name === "mandatoLegislativeResearch" && data.action === "history") await pending;
    return service(name, data);
  });
  await p.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  const research = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Legislativo", exact: true });
  await research.hover();
  const historyCalls = () => p.calls.filter(call => call.name === "mandatoLegislativeResearch" && call.data.action === "history");
  const sourceCalls = () => p.calls.filter(call => call.data.researchAction === "officialSources");
  try {
    await expect.poll(historyCalls).toHaveLength(1);
    await expect.poll(sourceCalls).toHaveLength(1);
    await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
    await research.click();
  } finally { release(); }
  await expect(page.getByRole("button", { name: "Pesquisar leis e projetos" })).toBeEnabled();
  await expect(page.getByText("PL 1/2026", { exact: true })).toBeVisible();
  expect(historyCalls()).toHaveLength(1);
  expect(sourceCalls()).toHaveLength(1);

  const monitors = page.getByRole("link", { name: "Monitoramento Legislativo", exact: true }).first();
  await monitors.hover();
  const count = (action: string) => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === action).length;
  await expect.poll(() => count("listMonitors")).toBe(1);
  await expect.poll(() => count("listMonitorSources")).toBe(1);
  expect(count("listMonitorRecipients")).toBe(0);
  await monitors.click();
  await expect(page.getByText("Nenhum monitor ativo neste gabinete.")).toBeVisible();
  expect(count("listMonitors")).toBe(1);
  expect(count("listMonitorSources")).toBe(1);
  await expect.poll(() => count("listMonitorRecipients")).toBe(1);
  expect(p.calls.some(call => ["search", "analyze", "runMonitor", "saveMonitor"].includes(call.data.action) ||
    ["topicNews", "officialSearch", "propositionSearch"].includes(call.data.researchAction))).toBe(false);
});

test("recusa do histórico antecipado bloqueia a pesquisa após a navegação", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const allowedDestinations = ["budget.dashboard", "legislative.research"];
  const p = await persona(page, ["orcamento.emendas.read", "legislativo.pesquisa.read"], allowedDestinations, false, async (name, data) => {
    if (name === "mandatoLegislativeResearch" && data.action === "history") {
      await pending;
      allowedDestinations.splice(allowedDestinations.indexOf("legislative.research"), 1);
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } };
    }
    return service(name, data);
  });
  await p.login("/dashboard");
  const research = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Legislativo", exact: true });
  await research.hover();
  try {
    await expect.poll(() => p.calls.filter(call => call.name === "mandatoLegislativeResearch" && call.data.action === "history")).toHaveLength(1);
    await research.click();
    await expect(page).toHaveURL(/\/pesquisa-legislativa$/);
  } finally { release(); }
  await expect(page.getByText(/Acesso (à Pesquisa Legislativa )?indisponível/).first()).toBeVisible();
  await expect(page.getByText("PL 1/2026", { exact: true })).toHaveCount(0);
  await expect.poll(() => p.calls.filter(call => call.data.action === "getNavigationContext").length).toBeGreaterThan(1);
});

test("benchmark da navegação para Pesquisa e Monitoramento Legislativo", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_LEGISLATIVE_NAVIGATION, "Medição optativa em build local de produção.");
  test.setTimeout(120_000);
  const delayMs = 400;
  const samples: { mode: string; researchMs: number; monitorsMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1366, height: 900 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const p = await persona(page, [...permissions, "orcamento.emendas.read"], [...destinations, "budget.dashboard"], false, async (name, data) => {
        if ((name === "mandatoLegislativeResearch" && (data.action === "history" || data.researchAction === "officialSources")) ||
            (name === "mandatoLegislative" && ["listMonitors", "listMonitorSources"].includes(data.action))) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
        return service(name, data);
      });
      await p.login("/dashboard");
      await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
      async function measure(trigger: import("@playwright/test").Locator, content: string, actions: (() => number)[]) {
        for (const count of actions) expect(count()).toBe(0);
        await trigger.hover();
        await page.waitForTimeout(800);
        for (const count of actions) expect(count()).toBe(mode === "prefetch" ? 1 : 0);
        await trigger.evaluate((element, expected) => {
          type TimingWindow = Window & { legislativeTiming?: number };
          const timing = window as TimingWindow;
          timing.legislativeTiming = undefined;
          element.addEventListener("click", () => {
            const start = performance.now();
            function check() {
              if (document.body.innerText.includes(expected)) {
                requestAnimationFrame(() => { timing.legislativeTiming = performance.now() - start; });
              } else requestAnimationFrame(check);
            }
            requestAnimationFrame(check);
          }, { once: true, capture: true });
        }, content);
        await trigger.click();
        await expect(page.getByText(content, { exact: true })).toBeVisible();
        await page.waitForFunction(() => typeof (window as Window & { legislativeTiming?: number }).legislativeTiming === "number", null, { timeout: 10_000 });
        const elapsed = Math.round(await page.evaluate(() => (window as Window & { legislativeTiming?: number }).legislativeTiming!));
        for (const count of actions) expect(count()).toBe(1);
        return elapsed;
      }
      const researchMs = await measure(page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Legislativo", exact: true }),
        "PL 1/2026", [
          () => p.calls.filter(call => call.name === "mandatoLegislativeResearch" && call.data.action === "history").length,
          () => p.calls.filter(call => call.data.researchAction === "officialSources").length,
        ]);
      const monitorsMs = await measure(page.getByRole("link", { name: "Monitoramento Legislativo", exact: true }).first(),
        "Nenhum monitor ativo neste gabinete.", [
          () => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === "listMonitors").length,
          () => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === "listMonitorSources").length,
        ]);
      samples.push({ mode, researchMs, monitorsMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_LEGISLATIVE_NAVIGATION", JSON.stringify({ delayMs, samples }));
});

test("tramitação antecipa somente a proposição escolhida e reutiliza o resultado ao reabrir", async ({ page }) => {
  const p = await persona(page, permissions, destinations, false, service);
  await p.login("/producao-legislativa");
  await page.getByRole("button", { name: "Consultar proposições" }).click();
  const trigger = page.getByRole("button", { name: /^PL 1\/2026/ });
  const count = () => p.calls.filter(call => call.data.researchAction === "propositionDetail");
  await expect(trigger).toBeVisible();
  expect(count()).toHaveLength(0);
  await trigger.hover();
  await expect.poll(() => count().map(call => call.data.id)).toEqual(["1"]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Tramitação da proposição" });
  await expect(dialog.getByText("Linha do tempo da tramitação")).toBeVisible();
  expect(count()).toHaveLength(1);
  await page.keyboard.press("Escape");
  await trigger.click();
  await expect(dialog.getByText("Linha do tempo da tramitação")).toBeVisible();
  expect(count()).toHaveLength(1);
  await dialog.getByRole("button", { name: "Atualizar tramitação", exact: true }).click();
  await expect.poll(() => count()).toHaveLength(2);
  await expect(dialog.getByText("Linha do tempo da tramitação")).toBeVisible();
});

test("benchmark de lista e texto de minuta e modal de tramitação", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_DRAFT_TRACKING, "Medição optativa em build local de produção.");
  test.setTimeout(120_000);
  const delayMs = 400;
  const saved = { id: "11111111-1111-4111-8111-111111111111", title: "Minuta sintética medida", body: "Texto sintético medido",
    revision: 1, status: "draft", updatedAt: null };
  const samples: { mode: string; listMs: number; draftMs: number; trackingMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1366, height: 900 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const p = await persona(page, [...permissions, "legislativo.minutas.write"], [...destinations, "legislative.drafts"], false, async (name, data) => {
        if (name === "mandatoLegislative" && ["listDrafts", "getDraft"].includes(data.action)) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
          if (data.action === "listDrafts") return { result: { items: [{ ...saved, body: undefined }], nextAfterId: null } };
          return { result: saved };
        }
        if (name === "mandatoLegislativeResearch" && data.researchAction === "propositionDetail")
          await new Promise(resolve => setTimeout(resolve, delayMs));
        return service(name, data);
      });
      await p.login("/pesquisa-legislativa");
      await expect(page.getByRole("button", { name: "Pesquisar leis e projetos" })).toBeEnabled();
      async function measure(trigger: import("@playwright/test").Locator, marker: string, input: boolean, count: () => number) {
        expect(count()).toBe(0);
        await trigger.hover();
        await page.waitForTimeout(800);
        expect(count()).toBe(mode === "prefetch" ? 1 : 0);
        await trigger.evaluate((element, target) => {
          type TimingWindow = Window & { legislativeTiming?: number };
          const timing = window as TimingWindow;
          timing.legislativeTiming = undefined;
          element.addEventListener("click", () => {
            const start = performance.now();
            function check() {
              const ready = target.input
                ? Array.from(document.querySelectorAll("textarea")).some(field => field.value === target.marker && field.getClientRects().length)
                : document.body.innerText.includes(target.marker);
              if (ready) requestAnimationFrame(() => { timing.legislativeTiming = performance.now() - start; });
              else requestAnimationFrame(check);
            }
            requestAnimationFrame(check);
          }, { once: true, capture: true });
        }, { marker, input });
        await trigger.click();
        if (input) await expect(page.getByLabel("Texto da minuta", { exact: true })).toHaveValue(marker);
        else await expect(page.getByText(marker, { exact: true })).toBeVisible();
        await page.waitForFunction(() => typeof (window as Window & { legislativeTiming?: number }).legislativeTiming === "number", null, { timeout: 10_000 });
        const elapsed = Math.round(await page.evaluate(() => (window as Window & { legislativeTiming?: number }).legislativeTiming!));
        expect(count()).toBe(1);
        return elapsed;
      }
      const listMs = await measure(page.getByRole("link", { name: "Minutas de Proposição", exact: true }), saved.title, false,
        () => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === "listDrafts").length);
      const draftMs = await measure(page.getByRole("button", { name: /Minuta sintética medida/ }), saved.body, true,
        () => p.calls.filter(call => call.name === "mandatoLegislative" && call.data.action === "getDraft").length);
      await page.goto("/producao-legislativa");
      await page.getByRole("button", { name: "Consultar proposições" }).click();
      const trackingMs = await measure(page.getByRole("button", { name: /^PL 1\/2026/ }),
        "Linha do tempo da tramitação", false, () => p.calls.filter(call => call.data.researchAction === "propositionDetail").length);
      samples.push({ mode, listMs, draftMs, trackingMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_DRAFT_TRACKING", JSON.stringify({ delayMs, samples }));
});
