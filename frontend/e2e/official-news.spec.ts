import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const destination = "political.officialNews";
const read = "politica.noticias.read";
const grants = [
  read,
  ...["collect", "preferences.write", "web.read", "diagnostics.read", "mark_read"].map(
    (action) => "politica.noticias." + action,
  ),
];
function service() {
  let revision = 1;
  let marked = false;
  return (name: string, data: { action: string; cursor?: string; category?: string }) => {
    if (name !== "mandatoNews") return;
    switch (data.action) {
      case "alertSummary": return {result:{version:1,unread:marked?0:1}};
      case "state":
        return {
          result: {
            unread: marked ? 0 : 1,
            sources: [
              { source: "camara", status: "partial" },
              { source: "stf", status: "error" },
            ],
          },
        };
      case "publicationPage":
        return {
          result: {
            events: data.category
              ? []
              : [
                  {
                    id: "a".repeat(64),
                    title: data.cursor
                      ? "Outra publicação · Dr. Fernando Máximo"
                      : "Publicação de teste · Dr. Fernando Máximo",
                    source: "camara",
                    publishedAt: "2026-12-10",
                    url: data.cursor
                      ? "https://www.camara.leg.br/SitCamaraWS/SessoesReunioes.asmx/obterInteiroTeorDiscursosPlenario?codSessao=199.2026&numOrador=1&numQuarto=5646055&numInsercao=1"
                      : "https://imagem.camara.gov.br/dc_20b.asp?tipoForm=diarios&Datain=11%2F12%2F2026",
                    read: marked,
                  },
                ],
            nextCursor: data.cursor ? null : "cursor",
          },
        };
      case "preferences":
        return {
          result: { preferences: { emailOfficial: revision > 1, emailNews: false, revision } },
        };
      case "savePreferences":
        revision++;
        return { error: { status: "ABORTED", message: "Revisão alterada." } };
      case "read":
        marked = true;
        return { result: { read: true } };
      case "runNow":
        return { result: { queued: 3 } };
      case "webNews":
        return { result: { rows: [], checkedAt: "2026-12-10", scope: "RSS" } };
      case "deliveries":
        return {
          result: {
            channels: { email: "available", whatsapp: "available" },
            items: [
              { id: "1", channel: "email", outcome: "accepted", createdAt: "2026-12-10" },
              {
                id: "2",
                channel: "whatsapp",
                outcome: "accepted",
                deliveryConfirmed: true,
                createdAt: "2026-12-10",
              },
            ],
          },
        };
      case "searchLogs":
        return { result: { logs: [] } };
    }
  };
}

for (const [scenario, permissions] of [
  ["recurso desligado", [read]],
  ["sem leitura", []],
] as const) {
  test(scenario + " bloqueia a URL e omite a entrada do menu", async ({ page }) => {
    const p = await persona(page, [...permissions, "politica.eventos.read"], ["political.events"]);
    await p.login("/comunicacao");
    await expect(page.getByText("Acesso indisponível")).toBeVisible();
    await page.goto("/agenda-eventos");
    await expect(page.getByRole("navigation", { name: "Macroáreas" })).toBeVisible();
    await expect(page.locator('a[href="/comunicacao"]')).toHaveCount(0);
    expect(p.calls.filter(c => c.name === "mandatoNews").every(c => permissions.some(permission => permission === read) && c.data.action === "alertSummary")).toBe(true);
  });
}
for (const mobile of [false, true]) {
  test(
    "leitura, paginação e filtros " + (mobile ? "no celular escuro" : "no desktop claro"),
    async ({ page }) => {
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1366, height: 820 },
      );
      await page.addInitScript(
        (theme) => localStorage.setItem("mp-theme", theme),
        mobile ? "dark" : "light",
      );
      const p = await persona(page, [read], [destination], false, service());
      await p.login("/comunicacao");
      await expect(page.getByText("Publicação de teste")).toBeVisible();
      const chamberSearch = new URL(await page.getByRole("link", { name: "Abrir fonte" }).first().getAttribute("href") || "");
      expect(chamberSearch.pathname).toBe("/internet/SitaqWeb/ResultadoPesquisaDiscursos.asp");
      expect(chamberSearch.searchParams.get("txOrador")).toBe("Dr. Fernando Máximo");
      expect(chamberSearch.searchParams.get("dtInicio")).toBe("10/12/2026");
      await expect(page.getByText("Cobertura parcial")).toBeVisible();
      await expect(page.getByText("Falha na fonte")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(
        mobile,
      );
      if (!mobile)
        await expect(
          page.getByRole("link", { name: "Notícias e Falas", exact: true }).first(),
        ).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      for (const name of ["Coletar hoje", "Marcar como lida", "Diagnóstico", "Pesquisar na web"])
        await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
      expect(
        p.calls
          .filter((c) => c.name === "mandatoNews")
          .every((c) => ["publicationPage", "state", "alertSummary"].includes(c.data.action)),
      ).toBe(true);
      await page.getByRole("button", { name: "Próxima página" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText("Outra publicação")).toBeVisible();
      const speech = new URL(await page.getByRole("link", { name: "Abrir fonte" }).first().getAttribute("href") || "");
      expect(speech.pathname).toBe("/internet/SitaqWeb/TextoHTML.asp");
      expect(speech.searchParams.get("nuSessao")).toBe("199.2026");
      await expect(page.getByText("Página 2 · até 20 publicações por página")).toBeVisible();
      await page.getByLabel("Categoria").selectOption("official");
      await page.getByRole("button", { name: "Aplicar filtros" }).click();
      await expect(page.getByText("Nenhuma publicação registrada neste recorte.")).toBeVisible();
      expect(p.calls.filter((c) => c.data.action === "publicationPage").at(-1)?.data).toMatchObject(
        { category: "official" },
      );
      expect(
        p.calls.filter((c) => c.data.action === "publicationPage").at(-1)?.data.cursor,
      ).toBeUndefined();
      await page.getByRole("button", { name: "Assinatura", exact: true }).click();
      await expect(page.getByLabel("Publicações oficiais")).toBeDisabled();
    },
  );
}
test("ações autorizadas, conflito de assinatura e entregas por canal", async ({ page }) => {
  const p = await persona(page, grants, [destination], false, service());
  await p.login("/comunicacao");
  await page.getByRole("button", { name: "Marcar como lida", exact: true }).click();
  await expect(page.getByText("Lida", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Coletar hoje" }).click();
  await expect(page.getByText("Trabalhos enfileirados: 3.")).toBeVisible();
  await page.getByRole("button", { name: "Pesquisar na web" }).click();
  await expect(page.getByText("Nenhum título retornado pela fonte.")).toBeVisible();
  await page.getByRole("button", { name: "Assinatura", exact: true }).click();
  await page.getByLabel("Notícias na imprensa").check();
  await page.getByRole("button", { name: "Salvar assinatura" }).click();
  await expect(page.getByLabel("Publicações oficiais")).toBeChecked();
  expect(p.calls.find((c) => c.data.action === "savePreferences")?.data).toMatchObject({
    expectedRevision: 1,
    emailNews: true,
    operationId: expect.any(String),
  });
  await page.getByRole("button", { name: "Entregas", exact: true }).click();
  await expect(page.getByText("Aceito pelo provedor", { exact: false })).toBeVisible();
  await expect(page.getByText("Entrega confirmada", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Diagnóstico", exact: true }).click();
  await expect(page.getByText("Nenhuma coleta recente registrada.")).toBeVisible();
});
test("publicações e pesquisa web compartilham o painel e paginam os títulos", async ({ page }) => {
  const reply = service();
  const p = await persona(page, [read, "politica.noticias.web.read"], [destination], false, (name, data) => {
    if (name === "mandatoNews" && data.action === "webNews")
      return { result: { scope: "Resultados de títulos do RSS", checkedAt: "2026-12-15",
        rows: Array.from({ length: 12 }, (_, index) => ({ title: `Título web ${index + 1}`,
          publisher: "Fonte de teste", publishedAt: "2026-12-15", url: `https://example.test/${index + 1}` })) } };
    return reply(name, data);
  });
  await p.login("/comunicacao");
  await expect(page.getByText("Publicação de teste")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pesquisa na web" })).toHaveCount(0);
  await page.getByRole("button", { name: "Pesquisar na web" }).click();
  await expect(page.getByText("Título web 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Título web 11", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Publicação de teste")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Paginação da pesquisa web" })
    .getByRole("button", { name: "Próxima página" }).click();
  await expect(page.getByText("Título web 11", { exact: true })).toBeVisible();
  await expect(page.getByText("Título web 1", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Publicações registradas" }).click();
  await expect(page.getByText("Publicação de teste")).toBeVisible();
  expect(p.calls.filter((call) => call.data.action === "webNews")).toHaveLength(1);
});
test("revogação durante a paginação retira a publicação em cache", async ({ page }) => {
  const destinations = [destination];
  const reply = service();
  const p = await persona(page, [read], destinations, false, (name, data) => {
    if (name === "mandatoNews" && data.cursor) {
      destinations.length = 0;
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } };
    }
    return reply(name, data);
  });
  await p.login("/comunicacao");
  await expect(page.getByText("Publicação de teste")).toBeVisible();
  await page.getByRole("button", { name: "Próxima página" }).click();
  await expect(page.getByText("Acesso indisponível")).toBeVisible();
  await expect(page.getByText("Publicação de teste")).toHaveCount(0);
});

test("trocar gabinete descarta resultados do contexto anterior", async ({ page }) => {
  let switched = false;
  const reply = service();
  const p = await persona(page, [read], [destination], false, (name, data) => {
    if (!switched) return reply(name, data);
    if (name === "getMandatoAccess")
      return {
        result: {
          version: 1,
          uid: "persona",
          linkedTenantId: "segundo",
          platformAdmin: false,
          capabilities: ["workspace.enter"],
          workspace: { tenantId: "segundo", systemMode: "mandate", authorizationMode: "c02-v2" },
        },
      };
    if (name === "mandatoTeam" && data.action === "getNavigationContext")
      return {
        result: {
          version: 2,
          tenantId: "segundo",
          policyRevision: 1,
          memberRevision: 1,
          destinationIds: [destination],
          effectivePermissionIds: [read],
        },
      };
    if (name === "mandatoNews" && data.action === "publicationPage")
      return { result: { events: [], nextCursor: null } };
    return reply(name, data);
  });
  await p.login("/comunicacao");
  await expect(page.getByText("Publicação de teste")).toBeVisible();
  switched = true;
  await page
    .getByRole("button", { name: /Atualizar/ })
    .first()
    .click();
  await expect(page.getByText("Nenhuma publicação registrada neste recorte.")).toBeVisible();
  await expect(page.getByText("Publicação de teste")).toHaveCount(0);
});

for (const [grant, control] of [
  ["mark_read", "Marcar como lida"],
  ["collect", "Coletar hoje"],
  ["web.read", "Pesquisar na web"],
  ["diagnostics.read", "Diagnóstico"],
  ["preferences.write", "Salvar assinatura"],
]) {
  test("permissão adicional isolada: " + grant, async ({ page }) => {
    const p = await persona(
      page,
      [read, "politica.noticias." + grant],
      [destination],
      false,
      service(),
    );
    await p.login("/comunicacao");
    await expect(page.getByText("Publicação de teste")).toBeVisible();
    for (const name of ["Marcar como lida", "Coletar hoje", "Pesquisar na web", "Diagnóstico"]) {
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
        name === control ? 1 : 0,
      );
    }
    await page.getByRole("button", { name: "Assinatura", exact: true }).click();
    await expect(page.getByLabel("Publicações oficiais")).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar assinatura" })).toHaveCount(
      control === "Salvar assinatura" ? 1 : 0,
    );
  });
}

test("menu antecipa publicações e estado salvo em paralelo sem buscar notícias na web", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const news = service();
  const operator = await persona(page, [...grants, "politica.liderancas.read"], [destination, "political.leaders"], false, async (name, data) => {
    if (name === "mandatoPolitical" && data.action === "listLeaders") return {
      result: { version: 1, items: [], nextAfterId: null, scanned: 0, total: null, filterScope: "SCAN_WINDOW" },
    };
    if (name === "mandatoNews" && data.action === "publicationPage") await pending;
    return news(name, data);
  });
  await operator.login("/diretorio-liderancas");
  await expect(page.getByRole("heading", { name: "Diretório de Lideranças" })).toBeVisible();
  const target = page.getByRole("link", { name: "Notícias e Falas", exact: true }).first();
  await target.hover();
  try {
    await expect.poll(() => operator.calls.filter(call => call.name === "mandatoNews" && call.data.action === "publicationPage")).toHaveLength(1);
    await expect.poll(() => operator.calls.filter(call => call.name === "mandatoNews" && call.data.action === "state")).toHaveLength(1);
    await expect(page.getByRole("heading", { name: "Diretório de Lideranças" })).toBeVisible();
    await target.click();
  } finally { release(); }
  await expect(page.getByText("Publicação de teste · Dr. Fernando Máximo")).toBeVisible();
  expect(operator.calls.filter(call => call.name === "mandatoNews" && call.data.action === "publicationPage")).toHaveLength(1);
  expect(operator.calls.filter(call => call.name === "mandatoNews" && call.data.action === "state")).toHaveLength(1);
  expect(operator.calls.some(call => call.name === "mandatoNews" && ["webNews", "preferences", "deliveries", "searchLogs", "runNow", "readAll"].includes(call.data.action))).toBe(false);
});

test("recusa da consulta antecipada bloqueia Notícias após a navegação", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const destinations = [destination, "political.leaders"];
  const news = service();
  const operator = await persona(page, [read, "politica.liderancas.read"], destinations, false, async (name, data) => {
    if (name === "mandatoPolitical" && data.action === "listLeaders") return {
      result: { version: 1, items: [], nextAfterId: null, scanned: 0, total: null, filterScope: "SCAN_WINDOW" },
    };
    if (name === "mandatoNews" && data.action === "publicationPage") {
      await pending;
      destinations.splice(destinations.indexOf(destination), 1);
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } };
    }
    return news(name, data);
  });
  await operator.login("/diretorio-liderancas");
  const target = page.getByRole("link", { name: "Notícias e Falas", exact: true }).first();
  await target.hover();
  try {
    await expect.poll(() => operator.calls.filter(call => call.name === "mandatoNews" && call.data.action === "publicationPage")).toHaveLength(1);
    await target.click();
    await expect(page).toHaveURL(/\/comunicacao$/);
  } finally { release(); }
  await expect(page.getByText("Acesso indisponível").first()).toBeVisible();
  await expect(page.getByText("Publicação de teste · Dr. Fernando Máximo")).toHaveCount(0);
  await expect.poll(() => operator.calls.filter(call => call.data.action === "getNavigationContext").length).toBeGreaterThan(1);
});

test("benchmark da navegação para Diretório e Notícias", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_POLITICAL_NAVIGATION, "Medição optativa em build local de produção.");
  test.setTimeout(120_000);
  const delayMs = 400;
  const samples: { mode: string; directoryMs: number; newsMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 850 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const reply = service();
      const p = await persona(page, [read, "politica.liderancas.read", "orcamento.emendas.read"],
        [destination, "political.leaders", "budget.dashboard"], false, async (name, data) => {
          if (name === "mandatoPolitical" && data.action === "listLeaders") {
            await new Promise(resolve => setTimeout(resolve, delayMs));
            return { result: { version: 1, nextAfterId: null, scanned: 1, total: null, filterScope: "SCAN_WINDOW",
              items: [{ id: "lider-medicao", name: "Liderança sintética medida", active: true, revision: 1,
                officeDeclared: "councillor", partyDeclared: "TESTE", uf: "SP", municipalityCodeDeclared: "3550308",
                municipalityNameDeclared: "São Paulo", provenance: "CABINET_DECLARATION", updatedAt: null }] } };
          }
          if (name === "mandatoNews" && ["publicationPage", "state"].includes(data.action)) {
            await new Promise(resolve => setTimeout(resolve, delayMs));
            if (data.action === "publicationPage") return { result: { nextCursor: null, events: [{
              id: "b".repeat(64), title: "Publicação sintética medida", source: "camara", publishedAt: "2026-12-10",
              url: "https://www.camara.leg.br/", read: false,
            }] } };
          }
          return reply(name, data);
        });
      await p.login("/dashboard");
      await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
      async function measure(trigger: import("@playwright/test").Locator, content: string, actions: string[]) {
        const count = (action: string) => p.calls.filter(call => call.data.action === action).length;
        for (const action of actions) expect(count(action)).toBe(0);
        await trigger.hover();
        await page.waitForTimeout(800);
        for (const action of actions) expect(count(action)).toBe(mode === "prefetch" ? 1 : 0);
        await trigger.evaluate((element, expected) => {
          type TimingWindow = Window & { politicalTiming?: number };
          const timing = window as TimingWindow;
          timing.politicalTiming = undefined;
          element.addEventListener("click", () => {
            const start = performance.now();
            function check() {
              if (document.body.innerText.includes(expected)) {
                requestAnimationFrame(() => { timing.politicalTiming = performance.now() - start; });
              } else requestAnimationFrame(check);
            }
            requestAnimationFrame(check);
          }, { once: true, capture: true });
        }, content);
        await trigger.click();
        await expect(page.getByText(content, { exact: true })).toBeVisible();
        await page.waitForFunction(() => typeof (window as Window & { politicalTiming?: number }).politicalTiming === "number", null, { timeout: 10_000 });
        const elapsed = Math.round(await page.evaluate(() => (window as Window & { politicalTiming?: number }).politicalTiming!));
        for (const action of actions) expect(count(action)).toBe(1);
        return elapsed;
      }
      const directoryMs = await measure(page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Atuação Política", exact: true }),
        "Liderança sintética medida", ["listLeaders"]);
      const newsMs = await measure(page.getByRole("link", { name: "Notícias e Falas", exact: true }).first(),
        "Publicação sintética medida", ["publicationPage", "state"]);
      samples.push({ mode, directoryMs, newsMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_POLITICAL_NAVIGATION", JSON.stringify({ delayMs, samples }));
});
