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
