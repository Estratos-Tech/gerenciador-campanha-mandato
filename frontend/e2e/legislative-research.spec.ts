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
