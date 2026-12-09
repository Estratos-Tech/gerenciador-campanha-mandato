import assert from "node:assert/strict";
import { matrix, button, field, contains, assertNoOverflow, centerDialog } from "./actions.mjs";

const sourceCard = (page) => page.getByRole("region", { name: "SIOP · Orçamento Impositivo", exact: true });
const metrics = (page) => page.getByTestId("integration-metrics");
async function configure(page, method = "login") {
  await button(page, "Configurar acesso").click();
  await field(page, "Método").selectOption(method);
  if (method === "login") {
    await field(page, "CPF").fill("11111111111");
    await field(page, "Senha").fill("synthetic-password-only");
  } else await field(page, "Token de acesso").fill("synthetic-token-for-fixture-only");
  await button(page, "Revisar alteração").click();
  await contains(page.getByRole("dialog"), "incluindo outros acessos");
  await button(page, "Salvar credencial").click();
}
export function registerIntegrationsCases(add) {
  for (const variant of matrix) add({ ...variant, name: `integrations/flow/${variant.name}`, fixture: "integrations", tags: ["integrations"] }, async ({ page, goto, shot }) => {
    await goto();
    await button(page, variant.theme).click();
    await sourceCard(page).waitFor();
    await contains(sourceCard(page), "Falha na consulta");
    await contains(sourceCard(page), "17/06/");
    const snapshot = await sourceCard(page).locator("dd").allTextContents();
    assert.equal(await page.getByRole("region", { name: "SIOP · Web Services SOAP", exact: true }).getByRole("button").count(), 0);
    await assertNoOverflow(page); await shot("health");
    await button(page, "Configurar acesso").click(); await centerDialog(page);
    await field(page, "Senha").fill("synthetic-clear-on-close");
    await button(page, "Fechar configuração").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
    await configure(page, variant.theme === "Claro" ? "login" : "token");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await contains(page.getByRole("status"), "Credencial cadastrada");
    await contains(metrics(page), "Gravações: 1");
    await button(page, "Testar conexão").click();
    await contains(page.getByRole("status"), "Acesso à API confirmado");
    assert.equal(await button(page, /Novo teste em/).isDisabled(), true);
    assert.deepEqual(await sourceCard(page).locator("dd").allTextContents(), snapshot);
    await button(page, "Remover acesso").click();
    await button(page, "Confirmar remoção").click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await contains(sourceCard(page), "Acesso não configurado");
    await contains(sourceCard(page), "17/06/");
    assert.equal(await page.locator('input[type="password"]').count(), 0);
    assert.ok(!(await page.locator("body").innerText()).includes("synthetic-password-only"));
  });
  for (const scenario of ["AUTH_REQUIRED", "ACTION_FORBIDDEN", "POLICY_UNAVAILABLE", "DEPENDENCY_UNAVAILABLE", "malformed"]) add({ name: `integrations/read/${scenario}`, fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario }); await page.getByRole("alert").waitFor();
    assert.equal(await sourceCard(page).count(), 0);
    assert.equal(await button(page, "Configurar acesso").count(), 0);
  });
  add({ name: "integrations/reader-and-empty", fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario: "reader" }); await sourceCard(page).waitFor();
    await contains(sourceCard(page), "Somente leitura");
    assert.equal(await button(page, "Configurar acesso").count(), 0);
    await goto({ scenario: "empty" }); await sourceCard(page).waitFor();
    await contains(sourceCard(page), "Nenhum retrato válido disponível");
    await contains(sourceCard(page), "Ainda sem tentativa registrada");
    await contains(sourceCard(page), "Não informada pela fonte");
  });
  for (const scenario of ["uncertain", "conflict"]) add({ name: `integrations/save/${scenario}`, fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario }); await sourceCard(page).waitFor();
    await configure(page); await page.getByRole("dialog").waitFor({ state: "detached" });
    await contains(metrics(page), "Gravações: 1");
    assert.equal(await button(page, "Configurar acesso").isDisabled(), true);
    await button(page, "Atualizar saúde").click(); await sourceCard(page).waitFor();
    assert.equal(await button(page, "Configurar acesso").isDisabled(), false);
    await contains(metrics(page), "Gravações: 1");
  });
  add({ name: "integrations/initial-and-secret-cleanup", fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario: "initial" }); await sourceCard(page).waitFor();
    assert.equal(await button(page, "Testar conexão").isDisabled(), true);
    await configure(page, "token"); await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(await button(page, "Testar conexão").isDisabled(), false);
    await button(page, "Configurar acesso").click();
    assert.equal(await field(page, "Token de acesso").inputValue(), "");
    await button(page, "Fechar configuração").click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await goto({ scenario: "collection" }); await sourceCard(page).waitFor();
    await configure(page); await page.getByRole("alert").waitFor();
    assert.equal(await field(page, "Senha").inputValue(), "");
    assert.equal(await field(page, "CPF").inputValue(), "");
  });
  add({ name: "integrations/test-errors", fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario: "rate-limited" }); await sourceCard(page).waitFor();
    await button(page, "Testar conexão").click(); await page.getByRole("alert").waitFor();
    assert.equal(await button(page, /Novo teste em/).isDisabled(), true);
    await goto({ scenario: "provider-error" }); await sourceCard(page).waitFor();
    await button(page, "Testar conexão").click();
    await contains(page.getByRole("status"), "O último retrato válido foi preservado");
    await contains(sourceCard(page), "17/06/");
    await goto({ scenario: "test-denied" }); await sourceCard(page).waitFor();
    await button(page, "Testar conexão").click(); await page.getByRole("alert").waitFor();
    assert.equal(await sourceCard(page).count(), 0);
  });
  add({ name: "integrations/year-and-permission-races", fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario: "year-race" });
    const previous = String(new Date().getUTCFullYear() - 1);
    await field(page, "Exercício").selectOption(previous); await sourceCard(page).waitFor();
    await contains(sourceCard(page), `17/06/${previous}`);
    await page.waitForTimeout(1000);
    await contains(sourceCard(page), `17/06/${previous}`);
    await button(page, "Trocar gabinete C03").click(); await sourceCard(page).waitFor();
    await contains(metrics(page), "Leituras: 3");
    await button(page, "Revogar leitura C03").click();
    assert.equal(await sourceCard(page).count(), 0);
    await contains(page.locator("main"), "Seu acesso de leitura");
  });
  add({ name: "integrations/closing-content-stability", fixture: "integrations", tags: ["integrations"] }, async ({ page, goto }) => {
    await goto({ scenario: "save-slow" }); await sourceCard(page).waitFor();
    await configure(page);
    const stable = await page.getByRole("dialog").evaluate((el) => new Promise((resolve, reject) => {
      const height = el.offsetHeight, text = el.textContent;
      let unchanged = true;
      const timeout = setTimeout(() => reject(Error("Dialog did not close")), 5000);
      function sample() {
        if (!el.isConnected) { clearTimeout(timeout); resolve(unchanged); return; }
        unchanged &&= el.offsetHeight === height && el.textContent === text;
        requestAnimationFrame(sample);
      }
      sample();
    }));
    assert.equal(stable, true, "Modal content or height changed during exit");
  });
}
