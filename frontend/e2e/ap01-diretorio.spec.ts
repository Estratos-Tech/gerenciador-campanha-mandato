import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const grant = "politica.liderancas.read";
const destination = "political.leaders";
const leader = (id: string, name: string, city = "São Paulo") => ({
  id, name, active: true, revision: 1, officeDeclared: "councillor",
  partyDeclared: "TESTE", uf: "SP", municipalityCodeDeclared: "3550308",
  municipalityNameDeclared: city, provenance: "CABINET_DECLARATION", updatedAt: null,
});
const itemA = leader("lider-a", "Alex Sintético");
const itemB = leader("lider-b", "Alex Sintético", "Cidade Sintética B");
const windowOf = (items: ReturnType<typeof leader>[], nextAfterId: string | null = null, scanned = items.length) => ({
  version: 1, items, nextAfterId, scanned, total: null, filterScope: "SCAN_WINDOW",
});

test("AP01 passa por janela vazia, abre homônimos pelo ID e restaura estado e rolagem", async ({ page }) => {
  await page.setViewportSize({ width: 1250, height: 660 });
  const fixtures = Array.from({ length: 14 }, (_, i) => leader(`outro-${i}`, `Alex Sintético ${i}`));
  const operator = await persona(page, [grant], [destination], false, (name, data) => {
    if (name !== "mandatoPolitical") return;
    if (data.action === "getLeader") {
      return { result: { ...([itemA, itemB].find(item => item.id === data.leaderId) ?? fixtures[0]), version: 1 } };
    }
    if (data.partyDeclared === "TESTE") {
      return { result: data.afterId === "cursor-oficial" ? windowOf([...fixtures, itemA, itemB]) : windowOf([], "cursor-oficial", 100) };
    }
    return { result: windowOf([itemA]) };
  });
  await operator.login("/liderancas");
  await page.getByRole("heading", { name: "Recepção e Carômetro" }).waitFor();
  await page.getByRole("button",{name:"Filtros",exact:true}).click();
  await page.getByLabel("Partido").fill("teste");
  await page.getByLabel("UF", { exact: true }).selectOption("SP");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText("Nenhuma correspondência nesta janela de consulta.")).toBeVisible();
  await expect(page.getByText("100 registros examinados nesta janela")).toBeVisible();
  await page.getByRole("button", { name: "Próxima página" }).click();
  await expect(page.getByText("Abrir perfil", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  const table = page.getByRole("table", { name: "Lideranças nesta página" });
  await expect(table.getByRole("columnheader", { name: "Cargo e partido" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Situação" })).toBeVisible();
  await page.getByLabel("Buscar nesta página").fill("alex");
  const first = page.locator('a[href="/liderancas/lider-a"]');
  const second = page.locator('a[href="/liderancas/lider-b"]');
  await first.hover();
  await expect.poll(() => operator.calls.filter(({ data }) => data.action === "getLeader").map(({ data }) => data.leaderId)).toEqual(["lider-a"]);
  await expect(page.getByRole("heading", { name: "Recepção e Carômetro" })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width: 1760, height: 660 });
  const directorySlot = await page.getByRole("main").boundingBox();
  expect(directorySlot).not.toBeNull();
  await first.click();
  await expect(page).toHaveURL(/\/liderancas\/lider-a$/);
  await expect(page.getByRole("heading", { name: itemA.name })).toBeVisible();
  const profileSlot = await page.getByRole("main").boundingBox();
  expect(profileSlot?.x).toBe(directorySlot?.x);
  expect(profileSlot?.width).toBe(directorySlot?.width);
  await page.setViewportSize({ width: 1250, height: 660 });
  await page.goBack();
  await expect(first).toBeVisible();
  await second.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  expect(scrollBefore).toBeGreaterThan(0);
  await second.click();
  await expect(page).toHaveURL(/\/liderancas\/lider-b$/);
  await expect(page.getByText("Cidade Sintética B / SP")).toBeVisible();
  await page.getByRole("button", { name: "Voltar ao diretório" }).click();
  await expect(page.getByLabel("Buscar nesta página")).toHaveValue("alex");
  await expect(page.getByLabel("Partido")).toHaveValue("TESTE");
  await expect(page.getByRole("button", { name: "Lista", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Página 2")).toBeVisible();
  await expect(second).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await expect(page.getByRole("link", { name: "Nova liderança" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Modo recepção", exact: true })).toHaveCount(0);
  expect(operator.calls.filter(({ data }) => data.action === "getLeader").map(({ data }) => data.leaderId)).toEqual(["lider-a", "lider-b"]);
  expect(operator.calls.filter(({ data }) => data.afterId === "cursor-oficial" && data.uf === "SP" && data.partyDeclared === "TESTE")).toHaveLength(1);
  await page.screenshot({ path: "/tmp/ap01-diretorio-desktop-claro.png", fullPage: true });
  await page.getByRole("button", { name: "Alternar modo escuro" }).click();
  await page.screenshot({ path: "/tmp/ap01-diretorio-desktop-escuro.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap01-diretorio-celular-escuro.png", fullPage: true });
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap01-diretorio-celular-claro.png", fullPage: true });
});

test("AP01 protege destino direto e rejeita projeção incompatível com contato", async ({ page, browser }) => {
  const denied = await persona(page, [], [destination]);
  await denied.login("/liderancas/lider-a");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  expect(denied.calls.some(({ name }) => name === "mandatoPolitical")).toBe(false);
  const untrusted = await browser.newPage({ baseURL: new URL(page.url()).origin });
  const fixture = await persona(untrusted, [grant], [destination], false, (name) => {
    const incompatible = { ...itemA, phone: "5500000000000" };
    if (name === "mandatoPolitical") return { result: windowOf([incompatible]) };
  });
  await fixture.login("/diretorio-liderancas");
  await expect(untrusted.getByRole("alert").filter({ hasText: "Resposta incompatível" })).toBeVisible();
  await expect(untrusted.getByText("5500000000000")).toHaveCount(0);
  await untrusted.close();
});

test("AP01 identifica ações disponíveis para os perfis autorizados", async ({ page }) => {
  const operator = await persona(page, [grant, "politica.liderancas.write", "politica.recepcao.read"],
    [destination, "political.reception"], false, (name) => {
      if (name === "mandatoPolitical") return { result: windowOf([itemA]) };
    });
  await operator.login("/diretorio-liderancas");
  await expect(page.getByRole("button", { name: "Abrir fila da recepção" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Com propostas" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Fila da recepção" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Nova liderança" })).toHaveAttribute("href", "/cadastro-lideranca");
  await expect(page.getByRole("link", { name: /Abrir perfil de Alex Sintético/ })).toBeVisible();
  expect(operator.calls.filter(({ name }) => name === "mandatoPolitical").map(({ data }) => data.action)).toEqual(["listLeaders"]);
});

test("benchmark da abertura do perfil com e sem antecipação", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_LEADER_PROFILE, "Medição optativa em build local de produção.");
  test.setTimeout(90_000);
  const delayMs = 400;
  const samples: { mode: string; elapsedMs: number }[] = [];
  for (const mode of ["click", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 850 } });
    try {
      const operator = await persona(page, [grant], [destination], false, async (name, data) => {
        if (name !== "mandatoPolitical") return;
        if (data.action === "listLeaders") return { result: windowOf([itemA]) };
        if (data.action === "getLeader" || data.action === "listLeaderNotes") {
          await new Promise(resolve => setTimeout(resolve, delayMs));
          if (data.action === "getLeader") return { result: { ...itemA, version: 1 } };
          return { result: { version: 1, items: [{ id: "nota-1", revision: 1, body: "Nota sintética medida" }], nextAfterId: null } };
        }
      });
      await operator.login("/diretorio-liderancas");
      const trigger = page.getByRole("link", { name: /Abrir perfil de Alex Sintético/ });
      await expect(trigger).toBeVisible();
      if (mode === "prefetch") await trigger.hover();
      await page.waitForTimeout(800);
      const count = (action: string) => operator.calls.filter(c => c.data.action === action).length;
      expect(count("getLeader")).toBe(mode === "prefetch" ? 1 : 0);
      expect(count("listLeaderNotes")).toBe(mode === "prefetch" ? 1 : 0);
      await trigger.evaluate(element => {
        type TimingWindow = Window & { profileTiming?: number };
        const timing = window as TimingWindow;
        element.addEventListener("click", () => {
          const start = performance.now();
          function check() {
            const heading = Array.from(document.querySelectorAll("h1")).find(node => node.innerText === "Alex Sintético");
            if (heading?.getClientRects().length && document.body.innerText.includes("Nota sintética medida")) {
              requestAnimationFrame(() => { timing.profileTiming = performance.now() - start; });
            } else requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        }, { once: true, capture: true });
      });
      await trigger.click();
      await expect(page.getByRole("heading", { name: itemA.name })).toBeVisible();
      await expect(page.getByText("Nota sintética medida")).toBeVisible();
      await page.waitForFunction(() => typeof (window as Window & { profileTiming?: number }).profileTiming === "number", null, { timeout: 10_000 });
      const elapsedMs = Math.round(await page.evaluate(() => (window as Window & { profileTiming?: number }).profileTiming!));
      expect(count("getLeader")).toBe(1);
      expect(count("listLeaderNotes")).toBe(1);
      samples.push({ mode, elapsedMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_LEADER_PROFILE", JSON.stringify({ delayMs, samples }));
});

test("macroárea antecipa a primeira página do Diretório sem consultar contatos", async ({ page }) => {
  const operator = await persona(page, [grant, "orcamento.emendas.read"], [destination, "budget.dashboard"], false, (name, data) => {
    if (name === "mandatoPolitical" && data.action === "listLeaders") return { result: windowOf([itemA]) };
  });
  await operator.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  const target = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Atuação Política", exact: true });
  await target.hover();
  await expect.poll(() => operator.calls.filter(call => call.data.action === "listLeaders")).toHaveLength(1);
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recepção e Carômetro" })).toHaveCount(0);
  await target.click();
  await expect(page.getByRole("link", { name: /Abrir perfil de Alex Sintético/ })).toBeVisible();
  expect(operator.calls.filter(call => call.data.action === "listLeaders")).toHaveLength(1);
  expect(operator.calls.some(call => ["getLeader", "getLeaderContacts", "listLeaderNotes"].includes(call.data.action))).toBe(false);
});
