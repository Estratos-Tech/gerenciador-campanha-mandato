import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const feature = { type: "Feature", properties: { codarea: "3509502" }, geometry: { type: "Polygon", coordinates: [[[-48, -23], [-47, -23], [-47, -22], [-48, -22], [-48, -23]]] } };

test("recorte anterior é exibido enquanto a consulta é atualizada", async ({ page }) => {
  let currentCalls = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const fixture = await persona(page, ["politica.territorio.read"], ["political.territory"], false, async (name, data) => {
    if (name !== "mandatePublicData" || data.action !== "politicians") return;
    if (data.period === "current" && ++currentCalls === 2) await pending;
    return { result: { rows: [{ id: data.period, name: data.period === "current" ? `Representante ${currentCalls}` : "Representante 2026", office: "Senador", party: "TESTE", photoYear: 1990 }], warnings: [] } };
  });
  await fixture.login("/mapa-territorial");
  await expect(page.getByRole("heading", { name: "Representante 1" })).toBeVisible();
  await page.getByRole("combobox", { name: "Período" }).selectOption("2026");
  await expect(page.getByRole("heading", { name: "Representante 2026" })).toBeVisible();
  await page.getByRole("combobox", { name: "Período" }).selectOption("current");
  await expect(page.getByRole("heading", { name: "Representante 1" })).toBeVisible();
  await expect(page.getByText("Atualizando dados…")).toBeVisible();
  release();
  await expect(page.getByRole("heading", { name: "Representante 2" })).toBeVisible();
});

test("mapa do Mandato navega Brasil, UF e município, consulta eleições e preserva cobertura", async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fixture = await persona(page, ["politica.territorio.read"], ["political.territory"], false, (name, data) => {
    if (name !== "mandatePublicData" || data.action !== "politicians") return;
    const place = data.municipality ? "Campinas" : data.uf === "sp" ? "São Paulo" : "Brasil";
    return { result: { rows: [{ id: place, name: `Representante ${place}`, office: "Deputado federal", party: "TESTE", status: "Em exercício", photoYear: 1990, url: "https://www.camara.leg.br/" }], warnings: data.uf === "sp" ? ["Fonte parcial de teste"] : [], note: "Fonte sintética de teste", checkedAt: "2026-12-14T12:00:00Z" } };
  });
  await page.route("https://servicodados.ibge.gov.br/**", route => route.fulfill({ json: route.request().url().includes("localidades") ? [{ id: 3509502, nome: "Campinas" }] : { type: "FeatureCollection", features: [feature] } }));
  await page.route("**/data/mandate-history/2024/sp.json", route => route.fulfill({ json: { source: "https://dadosabertos.tse.jus.br/", generatedAt: "2026-11-01", rows: [{ id: "1", name: "Eleita histórica", office: "Prefeito", party: "TESTE", status: "Eleito em 2024", municipalityTse: "62910", photoYear: 1990 }], warnings: [] } }));
  await page.route("**/data/mandate-history/municipalities.json", route => route.fulfill({ json: { "3509502": { uf: "sp", tse: 62910 } } }));
  await fixture.login("/mapa-territorial");
  await expect(page.getByRole("heading", { name: "Mapa territorial" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Representante Brasil" })).toBeVisible();
  await page.getByRole("combobox", { name: "Estado" }).selectOption("sp");
  await expect(page.getByRole("heading", { name: "Representante São Paulo" })).toBeVisible();
  await expect(page.getByText("Fonte parcial de teste")).toBeVisible();
  const map = page.getByRole("group", { name: "Mapa interativo: selecione um território" });
  const outline = map.getByRole("button", { name: "Campinas" });
  const overviewFrame = await map.getAttribute("viewBox");
  expect(overviewFrame).toBeTruthy();
  await outline.press("Enter");
  await expect(outline).toHaveAttribute("aria-pressed", "true");
  await expect(map).toHaveAttribute("viewBox", overviewFrame!);
  await page.getByRole("button", { name: "Aproximar território" }).click();
  await expect(map).not.toHaveAttribute("viewBox", overviewFrame!);
  await page.getByRole("button", { name: "Ver mapa completo" }).click();
  await expect(map).toHaveAttribute("viewBox", overviewFrame!);
  await expect(page.getByRole("button", { name: "Aproximar território" })).toBeVisible();
  await expect(outline).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Representante Campinas" })).toBeVisible();
  await page.getByRole("combobox", { name: "Período" }).selectOption("2024");
  await expect(page.getByRole("heading", { name: "Eleita histórica" })).toBeVisible();
  await expect(page.getByText(/Resultado eleitoral não confirma exercício atual/)).toBeVisible();
  await page.getByRole("button", { name: "São Paulo" }).first().click();
  await expect(page.getByRole("heading", { name: "Eleita histórica" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Período" }).selectOption("2026");
  await expect(page.getByRole("heading", { name: "Representante São Paulo" })).toBeVisible();
  await outline.scrollIntoViewIfNeeded();
  const point = await outline.evaluate((element: SVGGraphicsElement) => {
    const bounds = element.getBBox();
    const center = new DOMPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    const screen = center.matrixTransform(element.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  });
  await page.mouse.click(point.x, point.y);
  await expect(outline).toHaveAttribute("aria-pressed", "true");
  await expect(map).toHaveAttribute("viewBox", overviewFrame!);
  await expect(page.getByRole("combobox", { name: "Período" })).toHaveValue("2026");
  await expect(page.getByRole("heading", { name: "Campinas", exact: true })).toBeVisible();
  await expect(page.getByText(/volte ao estado para consultar os eleitos/)).toBeVisible();
  await page.getByRole("combobox", { name: "Período" }).selectOption("current");
  await expect(page.getByRole("heading", { name: "Representante Campinas" })).toBeVisible();
  await page.screenshot({ path: "/tmp/territory-map-desktop.png", fullPage: true, animations: "disabled" });
  expect(fixture.calls.filter(call => call.name === "mandatePublicData" && call.data.action === "politicians").map(call => call.data.period)).toContain("current");
  expect(fixture.calls.filter(call => call.name === "mandatePublicData" && call.data.action === "politicians").map(call => call.data.period)).toContain("2026");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "Alternar modo escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: "/tmp/territory-map-mobile-dark.png", fullPage: true, animations: "disabled" });
});

test("sem destino territorial a URL direta permanece bloqueada", async ({ page }) => {
  const fixture = await persona(page, [], ["office.team"]);
  await fixture.login("/mapa-territorial");
  await expect(page.getByRole("heading", { name: "Mapa territorial" })).toHaveCount(0);
  expect(fixture.calls.some(call => call.name === "mandatePublicData")).toBe(false);
});

test("falhas de malha e acervo não viram ausência de representantes ou votos zero", async ({ page }) => {
  const fixture = await persona(page, ["politica.territorio.read"], ["political.territory"], false, (name, data) => {
    if (name === "mandatePublicData" && data.action === "politicians")
      return { result: { rows: [{ id: "123", name: "Representante com foto ausente", office: "Deputado federal", party: "TESTE", status: "Eleito em 2026", photoYear: 2026 }], warnings: ["TSE temporariamente indisponível"], note: "Cobertura parcial" } };
    if (name === "mandatePublicData" && data.action === "photo")
      return { error: { status: "NOT_FOUND", message: "Foto não disponibilizada pelo TSE" } };
  });
  await page.route("https://servicodados.ibge.gov.br/**", route => route.fulfill({ status: 503, body: "indisponível" }));
  await page.route("**/data/mandate-history/2022/sp.json", route => route.fulfill({ status: 503, body: "indisponível" }));
  await fixture.login("/mapa-territorial");
  await expect(page.getByText("TSE temporariamente indisponível")).toBeVisible();
  await expect(page.getByText("Foto não disponibilizada pelo TSE")).toBeVisible();
  await page.getByRole("combobox", { name: "Estado" }).selectOption("sp");
  await expect(page.getByRole("alert").filter({ hasText: /indisponível/ }).first()).toBeVisible();
  await page.getByRole("combobox", { name: "Período" }).selectOption("2022");
  await expect(page.getByRole("alert").filter({ hasText: "Acervo histórico indisponível" })).toBeVisible();
  await expect(page.getByText("0 votos")).toHaveCount(0);
});

test("retorno à UF reutiliza malha e lista, e o foco antecipa somente o índice público", async ({ page }) => {
  const requests = { mesh: 0, cities: 0, index: 0, history: 0 };
  const fixture = await persona(page, ["politica.territorio.read"], ["political.territory"], false, (name, data) => {
    if (name === "mandatePublicData" && data.action === "politicians")
      return { result: { rows: [], warnings: [], note: "Fonte de teste" } };
  });
  await page.route("https://servicodados.ibge.gov.br/**", route => {
    if (route.request().url().includes("localidades")) {
      requests.cities++;
      return route.fulfill({ json: [{ id: 3509502, nome: "Campinas" }] });
    }
    requests.mesh++;
    return route.fulfill({ json: { type: "FeatureCollection", features: [feature] } });
  });
  await page.route("**/data/mandate-history/municipalities.json", route => {
    requests.index++;
    return route.fulfill({ json: { "3509502": { uf: "sp", tse: "62910" } } });
  });
  await page.route("**/data/mandate-history/2024/sp.json", route => {
    requests.history++;
    return route.fulfill({ json: { rows: [], generatedAt: "2026-12-19", warnings: [] } });
  });
  await fixture.login("/mapa-territorial");
  const state = page.getByRole("combobox", { name: "Estado" });
  const city = page.getByLabel("Lista de territórios").getByRole("button", { name: "Campinas" });
  for (const uf of ["sp", "df", "sp"]) {
    await state.selectOption(uf);
    if (uf === "df") await expect(city).toHaveCount(0);
    else {
      await expect(city).toBeVisible();
      await expect(page.getByRole("group", { name: /Mapa interativo/ }).getByRole("button", { name: "Campinas" })).toBeVisible();
    }
  }
  await city.click();
  expect(requests).toEqual({ mesh: 1, cities: 1, index: 0, history: 0 });
  const period = page.getByRole("combobox", { name: "Período" });
  await period.focus();
  await expect.poll(() => requests.index).toBe(1);
  expect(requests.history).toBe(0);
  await period.selectOption("2024");
  await expect(page.getByText(/Resultado eleitoral não confirma exercício atual/)).toBeVisible();
  expect(requests).toEqual({ mesh: 1, cities: 1, index: 1, history: 1 });
});

test("menu antecipa malha nacional e representantes do recorte inicial", async ({ page }) => {
  const fixture = await persona(page, ["politica.territorio.read", "orcamento.emendas.read"], ["political.territory", "budget.dashboard"], false, (name, data) => {
    if (name === "mandatePublicData" && data.action === "politicians") return { result: {
      rows: [{ id: "p1", name: "Representante antecipado", office: "Deputado federal", party: "TESTE", status: "Em exercício" }],
      warnings: [], note: "Fonte sintética de teste",
    } };
  });
  await fixture.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  const target = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Atuação Política", exact: true });
  const mesh = page.waitForResponse(response => response.url().endsWith("/data/brazil-states.geojson") && response.ok());
  await target.hover();
  await mesh;
  const count = () => fixture.calls.filter(call => call.name === "mandatePublicData" && call.data.action === "politicians");
  await expect.poll(count).toHaveLength(1);
  await page.waitForTimeout(100);
  await target.click();
  await expect(page.getByRole("heading", { name: "Representante antecipado" })).toBeVisible();
  expect(count()).toHaveLength(1);
  expect(count()[0].data).toMatchObject({ uf: "br", period: "current" });
});
