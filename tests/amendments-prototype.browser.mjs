import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/postcss";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const root = process.cwd(),
  out = path.join(root, ".local/amendments-prototype-review");
await mkdir(out, { recursive: true });
await writeFile(
  path.join(out, "index.html"),
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="../../tests/fixtures/amendments-prototype.tsx"></script></body></html>',
);
await build({
  configFile: false,
  root: out,
  publicDir: false,
  plugins: [
    react(),
    {
      name: "prototype-fixture",
      resolveId(id) {
        if (id.startsWith("virtual:prototype-")) return "\0" + id;
      },
      load(id) {
        if (id === "\0virtual:prototype-firebase") return "export const functions={};";
        if (id === "\0virtual:prototype-functions")
          return `import {invoke} from '${root}/tests/fixtures/amendments-prototype-mocks.ts';export const httpsCallable=()=>invoke;`;
      },
    },
  ],
  resolve: {
    alias: [
      { find: "@/lib/firebase", replacement: "virtual:prototype-firebase" },
      {
        find: "firebase/functions",
        replacement: "virtual:prototype-functions",
      },
      { find: "@", replacement: root },
      {
        find: /^tailwindcss$/,
        replacement: root + "/node_modules/tailwindcss/index.css",
      },
      {
        find: /^tw-animate-css$/,
        replacement: root + "/node_modules/tw-animate-css/dist/tw-animate.css",
      },
      {
        find: /^shadcn\/tailwind\.css$/,
        replacement: root + "/node_modules/shadcn/dist/tailwind.css",
      },
    ],
  },
  css: { postcss: { plugins: [tailwindcss()] } },
  build: { outDir: path.join(out, "bundle"), emptyOutDir: true },
});
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs"
);
const browser = await chromium.launch({
  executablePath: "/opt/google/chrome/chrome",
  headless: true,
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
    }),
    errors = [];
  page.setDefaultTimeout(6000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://prototype.test/**", async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1) || "index.html";
    const file =
      name === "reference.html"
        ? path.join(root, "prototypes/amendments-neural-dashboard.html")
        : name.startsWith("public/")
          ? path.join(root, name)
          : path.join(out, "bundle", name);
    for (const target of [file, path.join(root, "public", name)])
      try {
        return route.fulfill({
          body: await readFile(target),
          contentType: name.endsWith(".js")
            ? "application/javascript"
            : name.endsWith(".css")
              ? "text/css"
              : name.endsWith(".ttf")
                ? "font/ttf"
                : name.endsWith(".svg")
                  ? "image/svg+xml"
                  : "text/html",
        });
      } catch {}
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto("https://prototype.test/");
  await page.locator('[data-loading-skeleton="amendments"]').waitFor();
  await page.screenshot({
    path: path.join(out, "desktop-loading.png"),
    fullPage: true,
  });
  await page.locator('[data-loaded="true"]').waitFor();
  for (const title of ['Situação das propostas','Cobertura por emenda','Dotação, empenhado e pago','Ranking de municípios']) {
    assert.equal(await page.getByRole('heading',{name:title}).count(),1);
  }
  assert.ok((await page.locator('.insight-matrix tbody tr').count())>20);
  assert.equal(await page.locator(".kpi-explanation").count(), 4);
  await page.locator(".kpi-explanation summary").first().click();
  assert.match(await page.locator(".kpi-explanation").first().innerText(), /Para que serve:[\s\S]*Cálculo:/);
  await page.locator(".kpi-explanation summary").first().click();
  assert.equal(
    await page
      .locator("[data-amendment-card]")
      .first()
      .locator('[data-loading-skeleton="proposals"]')
      .count(),
    0,
    "card com operações do snapshot não exibe skeleton durante complemento",
  );
  assert.ok(
    (await page.locator("[data-amendment-card]").first().locator(".rt-table").count()) > 0,
    "operações disponíveis permanecem visíveis durante complemento",
  );
  assert.equal(await page.locator("[data-amendment-card]").count(), 20);
  const calls = await page.evaluate(() => window.__amendmentsReview.calls);
  assert.deepEqual(
    calls.filter((call) => call.dashboard).map((call) => call.filter.page),
    [1, 2],
  );
  assert.ok(
    calls.every((call) =>
      ["context", "unifiedSearch", "state", "unifiedDetails"].includes(call.amendmentsAction),
    ),
  );
  await page.addInitScript(() => {
    window.__amendmentsSkeletonSeen = false;
    const observe = () => {
      if (document.querySelector('[data-loading-skeleton="amendments"]'))
        window.__amendmentsSkeletonSeen = true;
    };
    new MutationObserver(observe).observe(document, {
      childList: true,
      subtree: true,
    });
    observe();
  });
  await page.reload();
  await page.locator('[data-loaded="true"]').waitFor();
  assert.equal(
    await page.evaluate(() => window.__amendmentsSkeletonSeen),
    false,
    "reload da mesma aba restaura o retrato sem trocar o conteúdo por skeleton",
  );
  assert.equal(
    await page.evaluate(
      () =>
        window.__amendmentsReview.calls.filter((call) =>
          ["context", "unifiedSearch", "state"].includes(call.amendmentsAction),
        ).length,
    ),
    0,
    "reload reutiliza contexto, retrato e configuração da sessão",
  );
  assert.match(await page.locator(".kpis").innerText(), /1\/30 confirmadas/);
  await page.locator(".brazil-map-wrap svg").waitFor();
  await page.locator(".brazil-map-wrap .mandate-map").waitFor();
  assert.match(await page.locator(".amendments-map-panel").innerText(), /30\/30 com localização/);
  assert.match(await page.locator(".map-ranking").innerText(), /RO[\s\S]*30 emendas/);
  await page.getByRole("button", { name: /RO: 30 emendas/ }).click();
  assert.match(
    await page.locator(".map-ranking").innerText(),
    /Cidade Á[\s\S]*10 emendas[\s\S]*Valor municipal não atribuído/i,
  );
  await page.getByRole('button',{name:/Cidade Á.*10 emendas/}).click();
  await page.locator(".municipality-indicator-totals").waitFor();
  assert.match(
    await page.locator(".municipality-indicator-totals").innerText(),
    /Empenhado[\s\S]*Não informado[\s\S]*Pago[\s\S]*Não informado[\s\S]*Sem empenho[\s\S]*Não informado/i,
  );
  const municipalIndicators = page.locator(".municipality-indicator");
  assert.equal(await municipalIndicators.count(), 4);
  for (let index = 0; index < 4; index++) {
    const indicator = municipalIndicators.nth(index);
    await indicator.locator("summary").click();
    assert.match(await indicator.innerText(), /Para que serve:[\s\S]*Cálculo:/);
    await indicator.locator("summary").click();
  }
  await page
    .locator(".amendments-map-panel")
    .screenshot({ path: path.join(out, "map-desktop.png") });
  const indicatedGap = municipalIndicators.filter({
    hasText: "Sem empenho",
  });
  await indicatedGap.locator("summary").click();
  await indicatedGap.screenshot({
    path: path.join(out, "map-indicator-open.png"),
  });
  await indicatedGap.locator("summary").click();
  const municipalitySearch = page.getByRole("searchbox", {
    name: "Buscar município no mapa",
  });
  await municipalitySearch.fill("cidade b");
  assert.equal(await page.locator(".map-ranking ol button").count(), 1);
  await page.getByRole("button", { name: /Cidade B.*10/ }).click();
  assert.equal(await page.locator("[data-amendment-card]").count(),30);
  await page.getByRole("checkbox", {name:"Selecionar município Cidade B RO",exact:true}).check();
  assert.match(await page.locator(".map-scope").innerText(), /Cidade B · RO[\s\S]*Ver Brasil/);
  assert.match(
    await page.locator(".municipality-budget").innerText(),
    /Cidade B[\s\S]*Detalhes do município em foco/,
  );
  assert.equal(await page.locator(".municipality-amendments").count(), 0);
  assert.equal(await page.locator(".municipality-budget [data-amendment-card]").count(), 0);
  assert.equal(await page.locator(".municipality-indicator-totals .municipality-indicator").count(), 4);
  assert.equal(await page.locator("[data-amendment-card]").count(), 10);
  assert.doesNotMatch(await page.locator(".municipality-budget").innerText(), /Indicações totais das emendas/);
  assert.match(await municipalIndicators.first().innerText(), /Dotação[\s\S]*Valor indicado/);
  await page.getByRole("button", { name:"Voltar",exact:true }).click();
  assert.equal(await municipalitySearch.inputValue(), "");
  assert.equal(await page.locator(".municipality-budget:not(.state-budget)").count(), 0);
  assert.equal(await page.locator("[data-amendment-card]").count(), 10);
  await page.getByRole("button", { name:"Voltar",exact:true }).click();
  assert.equal(await page.getByRole("button", {name:"Voltar",exact:true}).isDisabled(),true);
  assert.equal(await page.locator("[data-amendment-card]").count(),10);
  await page.getByRole("button",{name:"Limpar marcações",exact:true}).click();
  assert.equal(await page.locator("[data-amendment-card]").count(),30);

  await municipalitySearch.fill("");
  await page.getByRole("button", { name: /RO: 30 emendas/ }).press("Enter");
  await page.getByRole("button", { name: "Voltar", exact:true }).click();
  const kpis = await page.locator(".kpis").innerText();
  assert.equal(await page.locator(".kpis .kpi").count(),4);
  assert.doesNotMatch(kpis,/Indicações publicadas/);
  const firstCard = () => page.locator("[data-amendment-card]").first();
  const openFirstBeneficiary = async () => {
    if (!(await firstCard().locator(".amendment-details").evaluate(element => element.open))) await firstCard().locator(".amendment-details > summary .details-call").click();
    await firstCard().getByText("731926", {exact:true}).first().waitFor({state:"attached"});
    for(const disclosure of await firstCard().locator(".beneficiary-disclosure").all())if(!(await disclosure.evaluate(element=>element.open)))await disclosure.locator("summary").click();
  };
  assert.ok(await firstCard().locator(".beneficiary-disclosure").count() >= 2);
  assert.match(await firstCard().innerText(), /ver detalhes/);
  await openFirstBeneficiary();
  await firstCard().getByText("731926", { exact: true }).first().waitFor();
  assert.equal(await firstCard().locator('[data-loading-skeleton="proposals"]').count(), 0);
  await firstCard().locator(".amendment-details > summary .details-call").click();
  await firstCard().locator(".amendment-details > summary .details-call").click();
  assert.equal(
    await firstCard().locator('[data-loading-skeleton="proposals"]').count(),
    0,
    "reabrir detalhe resolvido não volta ao skeleton",
  );
  assert.match(await firstCard().locator(".amendment-values").innerText(), /702,00/);
  assert.match(
    await firstCard().locator(".beneficiary-groups").innerText(),
    /Valor global: R\$\s*900\.000,00/,
  );
  assert.match(
    await firstCard().locator(".beneficiary-groups").innerText(),
    /Parcela desta emenda: R\$\s*430\.000,00/,
  );
  const readsBeforeRemount = await page.evaluate(
    () =>
      window.__amendmentsReview.calls.filter((call) =>
        ["context", "unifiedSearch", "state", "unifiedDetails"].includes(call.amendmentsAction),
      ).length,
  );
  await page.evaluate(() => window.__setAmendmentsVisible(false));
  await page.evaluate(() => window.__setAmendmentsVisible(true));
  await page.locator('[data-loaded="true"]').waitFor();
  await openFirstBeneficiary();
  await firstCard().getByText("731926", { exact: true }).first().waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        window.__amendmentsReview.calls.filter((call) =>
          ["context", "unifiedSearch", "state", "unifiedDetails"].includes(call.amendmentsAction),
        ).length,
    ),
    readsBeforeRemount,
    "retornar à área reutiliza contexto, retrato, configuração e propostas do mesmo escopo",
  );
  const detailReadsBeforePagination = await page.evaluate(
    () =>
      window.__amendmentsReview.calls.filter(
        (call) => call.amendmentsAction === "unifiedDetails" && call.amendment === "202699990001",
      ).length,
  );

  await page.getByRole("button", { name: "Próxima", exact: true }).click();
  assert.equal(await page.locator("[data-amendment-card]").count(), 10);
  assert.equal(await page.locator(".kpis").innerText(), kpis);
  await page.getByRole("button", { name: "Anterior", exact: true }).click();
  await page.locator(".amendment-details > summary .details-call").first().click();
  assert.equal(await page.locator(".amendment-details[open]").count(), 1);
  await openFirstBeneficiary();
  await firstCard().getByText("731926", { exact: true }).first().waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        window.__amendmentsReview.calls.filter(
          (call) => call.amendmentsAction === "unifiedDetails" && call.amendment === "202699990001",
        ).length,
    ),
    detailReadsBeforePagination,
    "reabrir e retornar à página reutiliza a consulta do mesmo snapshot",
  );
  assert.equal(await page.locator(".kpis").innerText(), kpis);

  assert.match(await firstCard().innerText(), /Observação/);
  await page.screenshot({
    path: path.join(out, "desktop.png"),
    fullPage: true,
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(out, "desktop-top.png") });
  await page
    .locator("[data-amendment-card]")
    .first()
    .screenshot({ path: path.join(out, "desktop-card.png") });
  await page.getByRole("button", { name: "Filtros avançados" }).click();
  await page.getByRole("searchbox", { name: "Buscar emendas" }).fill("202699990030");
  assert.equal(await page.locator("[data-amendment-card]").count(), 1);
  assert.equal(await page.locator(".kpis").innerText(), kpis);
  await page.getByRole("combobox", { name: "Exercício", exact: true }).selectOption("2025");
  await page.locator('[aria-label="Emenda 202599990001"]').waitFor();
  assert.equal(await page.locator('[aria-label="Emenda 202699990030"]').count(), 0);
  await page.evaluate(() => (window.__amendmentsReview.showCollectiveRows = true));
  await page.getByRole("combobox", { name: "Tipo de emenda" }).selectOption("RP7");
  await page.locator('[aria-label="Emenda 202599990091"]').waitFor();
  assert.equal(await page.locator("[data-amendment-card]").count(), 4);
  assert.match(
    await page.locator(".amendment-narrative").first().innerText(),
    /não são atribuídos pessoalmente/,
  );
  await page.getByRole("combobox", { name: "Tipo de emenda" }).selectOption("RP6");
  await page.getByRole("combobox", { name: "Exercício", exact: true }).selectOption("2026");
  await page.locator('[aria-label="Emenda 202699990001"]').waitFor();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator(".amendment-details > summary .details-call").first().click();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      `sem overflow global em ${width}`,
    );
    const clipped = await page
      .locator(".amendment-value strong")
      .evaluateAll(
        (nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).length,
      );
    assert.equal(clipped, 0, `valores cabem em ${width}`);
    await page.screenshot({
      path: path.join(out, `mobile-${width}.png`),
      fullPage: true,
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(out, `mobile-${width}-top.png`) });
    await page
      .locator("[data-amendment-card]")
      .first()
      .screenshot({ path: path.join(out, `mobile-${width}-card.png`) });
    if (width === 390)
      await page
        .locator(".amendments-map-panel")
        .screenshot({ path: path.join(out, "map-mobile.png") });
  }
  // Synthetic credentials only; every Callable is intercepted locally.
  await page.locator(".siop-settings summary").click();
  await page.getByLabel("Coleta", { exact: true }).waitFor();
  await page.getByLabel("Coleta", { exact: true }).selectOption("enriched");
  await page.getByLabel("CPF SIOP", { exact: true }).fill("00000000000");
  await page.getByLabel("Senha SIOP", { exact: true }).fill("senha-ficticia-do-teste");
  await page.getByRole("button", { name: "Salvar configuração SIOP" }).click();
  await page.getByText("Configuração salva. Use Atualizar todas as fontes no cabeçalho para consultar o SIOP.").waitFor();
  assert.equal(await page.getByLabel("CPF SIOP", { exact: true }).inputValue(), "");
  assert.equal(await page.getByLabel("Senha SIOP", { exact: true }).inputValue(), "");
  assert.match(
    await page.getByLabel("Senha SIOP", { exact: true }).getAttribute("placeholder"),
    /•/,
  );
  const savedLogin = await page.evaluate(() =>
    window.__amendmentsReview.calls.filter((call) => call.amendmentsAction === "save").at(-1),
  );
  assert.equal(savedLogin.tenantId, "tenant-fixture-a");
  assert.equal(savedLogin.version, "siop-fixture-0");
  assert.equal(savedLogin.values.sourceMode, "enriched");
  await page
    .locator(".source-row")
    .filter({ has: page.getByText("SIOP", { exact: true }) })
    .getByText("Acesso salvo · use Atualizar todas as fontes", { exact: true })
    .waitFor();
  assert.ok(savedLogin.values.siopPassword);
  await page.getByLabel("Forma de acesso").selectOption("token");
  await page.getByLabel("Token SIOP", { exact: true }).fill("token-ficticio-do-teste");
  await page.getByRole("button", { name: "Salvar configuração SIOP" }).click();
  await page.getByText("Configuração salva. Use Atualizar todas as fontes no cabeçalho para consultar o SIOP.").waitFor();
  assert.equal(await page.getByLabel("Token SIOP", { exact: true }).inputValue(), "");
  const savedToken = await page.evaluate(() =>
    window.__amendmentsReview.calls.filter((call) => call.amendmentsAction === "save").at(-1),
  );
  assert.equal(savedToken.values.clear_siopLogin, true);
  assert.equal(savedToken.version, "siop-fixture-1");
  await page.getByRole("button", { name: "Salvar configuração SIOP" }).click();
  await page.getByText("Configuração salva. Use Atualizar todas as fontes no cabeçalho para consultar o SIOP.").waitFor();
  const preserved = await page.evaluate(() =>
    window.__amendmentsReview.calls.filter((call) => call.amendmentsAction === "save").at(-1),
  );
  assert.equal(Object.hasOwn(preserved.values, "siopToken"), false, "máscara não é reenviada");
  await page.getByRole("button", { name: "Atualizar todas as fontes", exact: true }).click();
  await page
    .getByText("Atualização concluída. O FNS foi incluído sem cooldown de frescor; confira a cobertura publicada pela fonte.")
    .waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        window.__amendmentsReview.calls.filter((call) => call.amendmentsAction === "sync").at(-1)
          .year,
    ),
    2026,
  );
  await page.screenshot({ path: path.join(out, "siop-mobile.png") });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator(".siop-settings summary").click();
  await page.evaluate(() => window.__setTenant("tenant-fixture-loading"));
  await page.locator('[data-loading-skeleton="amendments"]').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({
    path: path.join(out, "mobile-loading.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("https://prototype.test/reference.html");
  await page.screenshot({
    path: path.join(out, "reference-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: path.join(out, "reference-mobile.png"),
    fullPage: true,
  });
  await page.screenshot({ path: path.join(out, "reference-mobile-top.png") });
  assert.deepEqual(errors, []);
  if (process.env.AMENDMENTS_LIVE_URL) {
  const live = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
  });
  await live.goto(process.env.AMENDMENTS_LIVE_URL);
  await live.locator("main").waitFor({ timeout: 30000 });
  await live.screenshot({ path: path.join(out, "real-page.png") });
  console.log("Página real:", (await live.locator("body").innerText()).slice(0, 300));
  }
  console.log(
    "PASS: paginação completa, totais estáveis, expansão, filtros, exercício, coletivas, 1440/390/320px. Capturas em " +
      out,
  );
} finally {
  await browser.close();
}
