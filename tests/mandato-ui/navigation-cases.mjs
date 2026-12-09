import assert from "node:assert/strict";
import { matrix, field, button, assertNoOverflow } from "./actions.mjs";

const menu = (page, mobile) => page.getByRole("navigation", { name: mobile ? "Páginas do módulo no celular" : /Menu de/ });
export function registerNavigationCases(add) {
  for (const variant of matrix) add({ ...variant, name: `navigation/modules/${variant.name}`, fixture: "navigation", tags: ["navigation"] }, async ({ page, goto, shot }) => {
    const mobile = variant.name.startsWith("mobile");
    await goto({}, "/integracoes");
    await button(page, variant.theme).click();
    assert.equal(await field(page, "Módulo").inputValue(), "settings");
    await page.getByRole("heading", { name: "Integrações", exact: true }).waitFor();
    assert.deepEqual(await menu(page, mobile).getByRole("link").allTextContents(), ["Configurações", "Integrações"]);
    await field(page, "Módulo").selectOption("territory");
    await page.getByRole("heading", { name: "Mapa territorial", exact: true }).waitFor();
    assert.ok(new URL(page.url()).pathname === "/mapa-territorial");
    assert.deepEqual(await menu(page, mobile).getByRole("link").allTextContents(), ["Mapa territorial", "Agenda"]);
    await menu(page, mobile).getByRole("link", { name: "Agenda", exact: true }).click();
    await page.getByRole("heading", { name: "Agenda", exact: true }).waitFor();
    assert.equal(await menu(page, mobile).getByRole("link", { name: "Agenda", exact: true }).getAttribute("aria-current"), "page");
    await page.goBack();
    await page.getByRole("heading", { name: "Mapa territorial", exact: true }).waitFor();
    await page.goBack();
    await page.getByRole("heading", { name: "Integrações", exact: true }).waitFor();
    assert.equal(await field(page, "Módulo").inputValue(), "settings");
    await page.goForward();
    await page.getByRole("heading", { name: "Mapa territorial", exact: true }).waitFor();
    await page.reload();
    assert.equal(await field(page, "Módulo").inputValue(), "territory");
    await assertNoOverflow(page); await shot("module-navigation");
    await button(page, "Restringir a integrações").click();
    await page.getByRole("heading", { name: "Página indisponível", exact: true }).waitFor();
    assert.equal(await menu(page, mobile).getByRole("link").count(), 0);
    assert.equal(await field(page, "Módulo").inputValue(), "");
    await field(page, "Módulo").selectOption("settings");
    await page.getByRole("heading", { name: "Integrações", exact: true }).waitFor();
    assert.equal(await field(page, "Módulo").isDisabled(), true);
    await button(page, "Revogar páginas").click();
    assert.equal(await field(page, "Módulo").isDisabled(), true);
  });
  add({ name: "navigation/workspace-context-boundary", fixture: "integrations", tags: ["navigation"] }, async ({ page, goto }) => {
    await goto(); await page.getByRole("heading", { name: "Fontes que sustentam cada decisão.", exact: true }).waitFor();
    assert.equal(await field(page, "Módulo").inputValue(), "settings");
    assert.equal(await field(page, "Módulo").isDisabled(), false);
    assert.equal(await field(page, "Módulo").getByRole("option").count(), 2);
    assert.equal(await page.getByRole("link", { name: "Gabinetes", exact: true }).count(), 0);
    await button(page, "Revogar leitura C03").click();
    assert.equal(await field(page, "Módulo").inputValue(), "");
    assert.equal(await page.getByRole("link", { name: "Integrações", exact: true }).count(), 0);
  });
  add({ name: "navigation/keyboard-selection", fixture: "navigation", tags: ["navigation"] }, async ({ page, goto }) => {
    await goto({}, "/mapa-territorial");
    await field(page, "Módulo").focus();
    await field(page, "Módulo").press("End");
    await field(page, "Módulo").press("Enter");
    await page.getByRole("heading", { name: "Configurações", exact: true }).waitFor();
    assert.equal(await field(page, "Módulo").inputValue(), "settings");
  });
  add({ name: "navigation/intermediate-width", fixture: "integrations", tags: ["navigation"], viewport: { width: 959, height: 892 } }, async ({ page, goto }) => {
    await goto(); await field(page, "Módulo").waitFor();
    const picker = await page.locator(".mp-module-picker").boundingBox();
    const theme = await page.locator(".mp-theme-switch").boundingBox();
    assert.ok(Math.abs(picker.y + picker.height / 2 - theme.y - theme.height / 2) <= 2, "Header controls must fit on the same row");
    await assertNoOverflow(page);
  });
}
