import assert from "node:assert/strict";
import { matrix, button, field, contains, centerDialog, assertNoOverflow } from "./actions.mjs";
const ready = async page => button(page, "Ver memória de Dotação").waitFor();
export function registerBudgetCases(add) {
  for (const variant of matrix) add({ ...variant, name: `budget/flow/${variant.name}`, fixture: "budget", tags: ["budget"] }, async ({ page, goto, shot }) => {
    await goto(); await ready(page); await button(page, variant.theme).click();
    await contains(page.locator(".mp-budget-position"), "25 emendas");
    const settled = button(page, "Ver memória de Liquidado"); await contains(settled, "Não disponível");
    for (const value of await page.locator(".mp-budget-metric > strong").all()) assert.ok(await value.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) * 1.5), "Financial values must fit without splitting decimal digits");
    await assertNoOverflow(page); await shot("budget");
    await button(page, "Ver memória de Dotação").click(); await page.getByRole("dialog").waitFor(); await centerDialog(page);
    await contains(page.getByRole("dialog"), "Total confirmado");
    await button(page, "Mais registros").click(); await contains(page.getByRole("dialog"), "202690010025");
    await button(page, "Fechar memória do resumo").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.locator(".mp-budget-band-conflict").click(); await contains(page.getByRole("dialog"), "possui pagamento positivo confirmado");
    await button(page, "Fechar memória do resumo").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
    const total = await button(page, "Ver memória de Pago total").innerText();
    await button(page, "Por município").click(); await field(page, "UF nesta apresentação").selectOption("RO");
    await contains(page.locator(".mp-budget-group-list"), "Município de exemplo 2 · RO");
    assert.equal(await button(page, "Ver memória de Pago total").innerText(), total);
    await button(page, "Próximos").click(); await button(page, "Anteriores").click();
    await button(page, "Por órgão").click(); await contains(page.locator(".mp-budget-group-list"), "2026:");
    await field(page, "Exercício").selectOption("2025"); await ready(page);
    assert.ok(page.url().includes("year=2025")); await page.reload(); await ready(page);
    await contains(page.locator(".mp-budget-position"), "exercício 2025");
    await field(page, "Módulo").selectOption("settings"); await page.getByRole("heading", { name: /Fontes que sustentam/ }).waitFor();
    await field(page, "Módulo").selectOption("budget"); await ready(page);
    await page.locator(variant.name.startsWith("mobile") ? ".mp-module-mobile-nav" : ".mp-console-sidebar nav").getByRole("link", { name: "Acompanhamento", exact: true }).click();
    await button(page, "Abrir acompanhamento 202690010001").waitFor();
  });
  for (const scenario of ["read-error", "AUTH_REQUIRED", "ACTION_FORBIDDEN", "malformed"]) add({ name: `budget/error/${scenario}`, fixture: "budget", tags: ["budget"] }, async ({ page, goto }) => {
    await goto({ scenario }); await page.getByRole("alert").waitFor(); assert.equal(await page.locator(".mp-budget-metric").count(), 0);
  });
  for (const scenario of ["partial", "empty", "stale", "over100", "negative"]) add({ name: `budget/coverage/${scenario}`, fixture: "budget", tags: ["budget"] }, async ({ page, goto }) => {
    await goto({ scenario });
    if (scenario === "empty") { await page.getByRole("heading", { name: "Nenhuma emenda neste retrato", exact: true }).waitFor(); assert.equal(await page.locator(".mp-budget-metric").count(), 0); return; }
    await ready(page);
    if (scenario === "partial") { await contains(page.locator(".mp-budget-position"), "Cobertura incompleta"); await contains(button(page, "Ver memória de Pago total"), "Subtotal conhecido"); }
    if (scenario === "stale") await contains(page.locator(".mp-budget-position"), "desatualizado");
    if (scenario === "over100") await contains(page.locator(".mp-budget-rates"), "150%");
    if (scenario === "negative") await contains(button(page, "Ver memória de Dotação"), "-");
  });
  add({ name: "budget/year-scope-and-url", fixture: "budget", tags: ["budget"] }, async ({ page, goto }) => {
    await goto({ scenario: "year-race" }); await field(page, "Exercício").selectOption("2025"); await ready(page);
    await page.waitForTimeout(900); await contains(page.locator(".mp-budget-position"), "exercício 2025");
    await button(page, "Trocar autoria C05").click(); await ready(page);
    await button(page, "Revogar leitura C05").click(); await page.getByRole("heading", { name: "Resumo protegido", exact: true }).waitFor();
    assert.equal(await page.locator(".mp-budget-metric").count(), 0);
    await goto({ year: "2001" }); await page.getByRole("alert").waitFor(); assert.equal(await page.locator(".mp-budget-metric").count(), 0);
  });
  for (const variant of matrix) add({ ...variant, name: `budget/house/${variant.name}`, fixture: "budget", tags: ["budget", "house"] }, async ({ page, goto, shot }) => {
    await goto(); await ready(page); await button(page, variant.theme).click();
    const panel = page.locator(".mp-house");
    await contains(panel, "420º"); await contains(panel, "entre 500 deputados conciliados");
    await contains(panel, "20%"); await contains(panel, "Média paga na UF · RO");
    assert.equal(await page.locator(".mp-house-simulation").count(), 0);
    await button(page, "Ver simulação de pagamento").click();
    await contains(page.locator(".mp-house-simulation"), "300º");
    await contains(page.locator(".mp-house-simulation"), "não prevê pagamento");
    await contains(page.locator(".mp-house-rank"), "420º");
    await button(page, "Ocultar simulação").click();
    await panel.getByText("Fontes e critérios da comparação", { exact: true }).click();
    await contains(panel, "500 de 500");
    assert.ok((await panel.getByRole("link", { name: "Arquivo RP6 · Portal da Transparência" }).getAttribute("href")).startsWith("https://dadosabertos-download.cgu.gov.br/"));
    await assertNoOverflow(page); await shot("house-comparison", panel);
    await field(page, "Exercício").selectOption("2025");
    await contains(panel, "não representa uma Câmara histórica");
    assert.equal(await page.locator(".mp-house-rank").count(), 0);
    assert.equal(await button(page, "Ver simulação de pagamento").count(), 0);
  });
  for (const scenario of ["house-unavailable", "house-error", "house-malformed", "house-bad-provenance", "house-denied", "house-zero", "house-over100", "house-tie"]) add({ name: `budget/house/${scenario}`, fixture: "budget", tags: ["budget", "house"] }, async ({ page, goto }) => {
    await goto({ scenario }); await ready(page);
    const panel = page.locator(".mp-house");
    if (scenario === "house-unavailable") { await contains(panel, "Comparação indisponível"); assert.equal(await page.locator(".mp-house-rank").count(), 0); }
    else if (["house-error", "house-malformed", "house-bad-provenance"].includes(scenario)) { await panel.getByRole("alert").waitFor(); assert.equal(await panel.getByRole("link").count(), 0); assert.equal((await panel.innerText()).includes("private-provider"), false); }
    else if (scenario === "house-denied") { await page.getByRole("alert").waitFor(); assert.equal(await page.locator(".mp-budget-metric,.mp-house-rank").count(), 0); }
    else { await contains(panel, scenario === "house-zero" ? "0%" : scenario === "house-over100" ? "120%" : "1º"); }
  });
  add({ name: "budget/house/late-result-and-revocation", fixture: "budget", tags: ["budget", "house"] }, async ({ page, goto }) => {
    await goto({ scenario: "house-slow" }); await ready(page);
    await field(page, "Exercício").selectOption("2025");
    await contains(page.locator(".mp-house"), "não representa uma Câmara histórica");
    await page.waitForTimeout(900); assert.equal(await page.locator(".mp-house-rank").count(), 0);
    await button(page, "Revogar leitura C05").click();
    await page.getByRole("heading", { name: "Resumo protegido", exact: true }).waitFor();
    assert.equal(await page.locator(".mp-house").count(), 0);
  });

  for (const variant of matrix) add({ ...variant, name: `budget/semantic-colors/${variant.name}`, fixture: "budget", tags: ["budget", "semantic-colors"] }, async ({ page, goto, shot }) => {
    await goto(); await ready(page); await button(page, variant.theme).click();
    const rgb = hex => `rgb(${hex.replace("#", "").match(/../g).map(v => parseInt(v, 16)).join(", ")})`;
    const lum = hex => { const a = hex.replace("#", "").match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return a[0] * .2126 + a[1] * .7152 + a[2] * .0722; };
    const tokens = await page.locator(".mp-console").evaluate(el => Object.fromEntries(["confirmed", "attention", "conflict", "neutral", "information", "simulation"].map(tone => [tone, getComputedStyle(el).getPropertyValue(`--mp-text-${tone}`).trim()])));
    const background = variant.theme === "Claro" ? "#d2eeeb" : "#355f85";
    for (const color of Object.values(tokens)) assert.ok((Math.max(lum(color), lum(background)) + .05) / (Math.min(lum(color), lum(background)) + .05) >= 4.5, `Semantic contrast below 4.5:1: ${color}`);
    const actual = locator => locator.evaluate(el => getComputedStyle(el).color);
    const coverage = key => button(page, `Ver memória de ${key}`).locator(".mp-budget-coverage");
    assert.equal(await actual(coverage("Dotação")), rgb(tokens.confirmed));
    assert.equal(await actual(coverage("Liquidado")), rgb(tokens.neutral));
    assert.equal(await actual(page.locator(".mp-budget-band-conflict strong")), rgb(tokens.conflict));
    assert.equal(await actual(page.locator(".mp-budget-band-committed_unpaid strong")), rgb(tokens.attention));
    await page.locator(".mp-house-rank").waitFor();
    assert.equal(await actual(page.locator(".mp-house-rank strong")), rgb(tokens.information));
    await button(page, "Ver simulação de pagamento").click();
    assert.equal(await actual(page.locator(".mp-house-simulation .mp-eyebrow")), rgb(tokens.simulation));
    await shot("semantic-simulation", page.locator(".mp-house"));
    await shot("semantic-bands", page.locator(".mp-budget-bands"));
    await goto({ scenario: "partial" }); await ready(page); await button(page, variant.theme).click();
    assert.equal(await actual(coverage("Pago total")), rgb(tokens.attention));
    await contains(coverage("Pago total"), "Cobertura parcial");
    await contains(coverage("Liquidado"), "Indisponível");
    await assertNoOverflow(page); await shot("semantic-status", page.locator(".mp-budget-metrics"));
  });

}
