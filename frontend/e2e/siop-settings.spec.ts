import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
for (const mobile of [false, true])
  test(`SIOP salvo continua identificado ao reabrir, sem devolver segredo (${mobile ? "celular" : "desktop"})`, async ({
    page,
  }) => {
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    );
    await page.addInitScript(
      (theme) => localStorage.setItem("mp-theme", theme),
      mobile ? "dark" : "light",
    );
    let saved = false;
    const revision = "11111111-1111-4111-8111-111111111111";
    const token = "synthetic-siop-personal-access-credential";
    const p = await persona(
      page,
      ["gabinete.integracoes.read", "gabinete.integracoes.manage", "orcamento.emendas.read"],
      ["office.integrations", "budget.dashboard"],
      false,
      (name, data) => {
        if (name !== "mandatoIntegrations") return;
        if (data.action === "getHealth")
          return {
            result: {
              version: 1,
              year: 2026,
              graphqlRevision: saved ? revision : null,
              sources: [
                {
                  source: "siop_graphql",
                  credential: saved ? "configured" : "not_configured",
                  lastAttempt: { status: "not_linked", checkedAt: "2026-12-16T12:00:00Z" },
                  lastGoodSnapshot: null,
                },
              ],
            },
          };
        if (data.action === "saveCredentials") {
          expect(data.credential.token).toBe(token);
          expect(data.revision).toBe(null);
          saved = true;
          return {
            result: { version: 1, source: "siop_graphql", revision, credential: "configured" },
          };
        }
      },
    );
    await p.login("/certificado-apis");
    await expect(
      page.getByText("Esta conta ainda não possui credencial SIOP configurada", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Novo token SIOP").fill(token);
    await page.getByRole("button", { name: "Salvar Configuração Protegida" }).click();
    await expect(
      page.getByText("Credencial SIOP salva nesta conta", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Novo token SIOP")).toHaveValue("");
    await page.reload();
    await expect(
      page.getByText("Credencial SIOP salva nesta conta", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Novo token SIOP")).toHaveValue("");
    await expect(page.getByText(/Senha e token salvos não são exibidos novamente/)).toBeVisible();
    await expect(page.getByText(/Sem coleta autenticada nesta execução/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Testar Conexão SIOP GraphQL" })).toBeEnabled();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(token);
    const methodBox = await page.getByLabel("Método de acesso SIOP").boundingBox();
    expect(methodBox!.x + methodBox!.width).toBeLessThanOrEqual(mobile ? 390 : 1440);
    expect(p.calls.filter((call) => call.data.action === "saveCredentials")).toHaveLength(1);
    expect(p.calls.some((call) => ["sync", "testConnection"].includes(call.data.action))).toBe(
      false,
    );
    await page.screenshot({
      path: `/tmp/siop-settings-${mobile ? "mobile" : "desktop"}.png`,
      fullPage: true,
    });
  });

for (const mobile of [false, true])
  test(`chave do Portal salva por gabinete sem aparecer novamente (${mobile ? "celular" : "desktop"})`, async ({ page }) => {
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 });
    let saved = false;
    const revision = "22222222-2222-4222-8222-222222222222";
    const token = "synthetic-portal-cabinet-access-credential";
    const p = await persona(page,
      ["gabinete.integracoes.read", "gabinete.integracoes.manage", "orcamento.emendas.read"],
      ["office.integrations", "budget.dashboard"], false,
      (name, data) => {
        if (name !== "mandatoIntegrations") return;
        if (data.action === "getHealth") return { result: { version: 1, year: 2026, graphqlRevision: null,
          portalApi: { credential: saved ? "configured" : "not_configured", revision: saved ? revision : null }, sources: [] } };
        if (data.action === "savePortalKey") {
          expect(data.credential.token).toBe(token);
          expect(data.revision).toBe(null);
          saved = true;
          return { result: { version: 1, source: "transparencia_api", revision, credential: "configured" } };
        }
        if (data.action === "testPortalConnection") return { result: { status: "provider_rejected", checkedAt: "2026-12-18T12:00:00Z" } };
      });
    await p.login("/certificado-apis");
    await expect(page.getByText("Nenhuma chave do Portal cadastrada")).toBeVisible();
    await page.getByLabel("Chave da API do Portal da Transparência").fill(token);
    await page.getByRole("button", { name: "Salvar chave do Portal" }).click();
    await expect(page.getByText("Chave do Portal salva para este gabinete")).toBeVisible();
    await expect(page.getByLabel("Chave da API do Portal da Transparência")).toHaveValue("");
    await page.reload();
    await expect(page.getByText("Chave do Portal salva para este gabinete")).toBeVisible();
    await expect(page.getByLabel("Chave da API do Portal da Transparência")).toHaveValue("");
    await page.getByRole("button", { name: "Testar conexão do Portal" }).click();
    await expect(page.getByText("Último teste nesta sessão:")).toBeVisible();
    await expect(page.getByText("Credencial recusada", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "cadastro oficial do Portal" })).toHaveAttribute("href", "https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email");
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(token);
    const box = await page.getByLabel("Chave da API do Portal da Transparência").boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(mobile ? 390 : 1440);
    expect(p.calls.some(call => call.data.action === "sync")).toBe(false);
  });

test("navegação prepara perfil próprio e saúde das integrações sem repetir a leitura inicial", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const p = await persona(page,
    ["gabinete.perfil.self.read", "gabinete.integracoes.read", "orcamento.emendas.read"],
    ["office.self", "office.integrations", "budget.dashboard"], false,
    (name, data) => {
      if (name === "mandatoIntegrations" && data.action === "getHealth") return {
        result: { version: 1, year: data.year, graphqlRevision: "synthetic-revision", sources: [
          { source: "siop_graphql", credential: "configured", lastAttempt: null, lastGoodSnapshot: null },
        ] },
      };
    });
  const count = (name: string, action: string) => p.calls.filter(call => call.name === name && call.data.action === action).length;
  await p.login("/dashboard");
  const profile = page.locator('a[href="/meu-perfil"]:visible').first();
  await profile.hover();
  await expect.poll(() => count("mandatoSelf", "get")).toBe(1);
  await page.waitForTimeout(200);
  await profile.click();
  await expect(page.getByLabel("Nome de Exibição *")).toHaveValue("Pessoa de teste");
  expect(count("mandatoSelf", "get")).toBe(1);
  const integrations = page.locator('a[href="/certificado-apis"]:visible').first();
  await integrations.hover();
  await expect.poll(() => count("mandatoIntegrations", "getHealth")).toBe(1);
  await page.waitForTimeout(200);
  await integrations.click();
  await expect(page.getByText("Configurado", { exact: true })).toBeVisible();
  expect(count("mandatoIntegrations", "getHealth")).toBe(1);
  await page.getByRole("button", { name: "Atualizar Saúde" }).click();
  await expect.poll(() => count("mandatoIntegrations", "getHealth")).toBe(2);
  expect(count("mandatoSelf", "update")).toBe(0);
  expect(count("mandatoIntegrations", "saveCredentials")).toBe(0);
  expect(count("mandatoIntegrations", "testConnection")).toBe(0);
});

test("benchmark do perfil próprio e saúde das integrações", async ({ browser, baseURL }) => {
  test.skip(process.env.BENCH_CABINET_SETTINGS !== "1", "Medição opt-in");
  const delayMs = 400;
  const samples = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 1000 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const p = await persona(page,
        ["gabinete.perfil.self.read", "gabinete.integracoes.read", "orcamento.emendas.read"],
        ["office.self", "office.integrations", "budget.dashboard"], false, async (name, data) => {
          if (name === "mandatoSelf" && data.action === "get") {
            await new Promise(resolve => setTimeout(resolve, delayMs));
            return { result: { version: 1, uid: "persona", revision: 1, displayName: "Pessoa sintética medida",
              preferences: { theme: "light", density: "comfortable", reduceMotion: false }, updatedAt: null, provenance: "PROFILE_RECORD" } };
          }
          if (name === "mandatoIntegrations" && data.action === "getHealth") {
            await new Promise(resolve => setTimeout(resolve, delayMs));
            return { result: { version: 1, year: data.year, graphqlRevision: null, sources: [
              { source: "siop_graphql", credential: "configured", lastAttempt: null, lastGoodSnapshot: null },
            ] } };
          }
        });
      await p.login("/dashboard");
      await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
      async function measure(route: string, action: string, visible: import("@playwright/test").Locator) {
        const count = () => p.calls.filter(call => call.data.action === action &&
          ["mandatoSelf", "mandatoIntegrations"].includes(call.name)).length;
        const trigger = page.locator(`a[href="${route}"]:visible`).first();
        expect(count()).toBe(0);
        await trigger.hover();
        await page.waitForTimeout(800);
        expect(count()).toBe(mode === "prefetch" ? 1 : 0);
        const start = performance.now();
        await trigger.click();
        await visible.waitFor({ state: "visible" });
        expect(count()).toBe(1);
        return Math.round(performance.now() - start);
      }
      const profileMs = await measure("/meu-perfil", "get", page.getByRole("heading", { name: "Pessoa sintética medida" }));
      const integrationsMs = await measure("/certificado-apis", "getHealth", page.getByText("Configurado", { exact: true }));
      samples.push({ mode, profileMs, integrationsMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_CABINET_SETTINGS", JSON.stringify({ delayMs, samples }));
});
