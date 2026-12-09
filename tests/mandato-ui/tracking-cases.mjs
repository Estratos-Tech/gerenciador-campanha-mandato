import assert from "node:assert/strict";
import { matrix, button, field, contains, assertNoOverflow, centerDialog, poll } from "./actions.mjs";
const year = new Date().getUTCFullYear(), code = `${year}90010001`;
const card = (page, value = code) => page.getByRole("article", { name: `Emenda ${value}`, exact: true });
const metrics = (page) => page.getByTestId("tracking-metrics");
async function ready(page) { await card(page).waitFor(); }
async function open(page, value = code) { await button(page, `Abrir acompanhamento ${value}`).click(); await page.getByRole("dialog").waitFor(); }
async function plan(page) {
  await open(page); await field(page, "Responsável informado").fill("Equipe sintética de revisão");
  await field(page, "Prioridade").selectOption("high");
  await button(page, "Salvar planejamento").click();
}
export function registerTrackingCases(add) {
  for (const variant of matrix) add({ ...variant, name: `tracking/flow/${variant.name}`, fixture: "tracking", tags: ["tracking"] }, async ({ page, goto, shot }) => {
    await goto(); await button(page, variant.theme).click(); await ready(page);
    assert.equal(await field(page, "Módulo").inputValue(), "budget");
    await contains(page.getByRole("navigation", { name: "Páginas de acompanhamento" }), "20 exibidos · 23 no exercício");
    assert.equal(await page.locator(".mp-tracking-summary").count(), 0);
    await contains(card(page), "Equipe de exemplo");
    assert.equal(await card(page).locator("details, textarea").count(), 0);
    assert.ok((await card(page).boundingBox()).height < 180, "Compact card exceeds half the previous height");
    assert.equal(await card(page).locator("..").getAttribute("data-tracking-stage"), "queue");
    const surfaces = await page.evaluate(() => {
      const bar = getComputedStyle(document.querySelector(".mp-console-topbar"));
      const hero = getComputedStyle(document.querySelector(".mp-tracking-hero"));
      return [bar.backgroundImage, hero.backgroundImage];
    });
    assert.ok(surfaces.every((color) => color !== "none"));
    for (const link of await page.locator(".mp-console-sidebar nav a").all()) {
      assert.ok(await link.evaluate((el) => el.scrollWidth <= el.clientWidth), "Sidebar label overflows");
    }
    const layout = await page.evaluate(() => {
      const bar = document.querySelector(".mp-console-topbar").getBoundingClientRect();
      const main = document.querySelector(".mp-console-main").getBoundingClientRect();
      const year = document.querySelector('[aria-label="Exercício"]').getBoundingClientRect();
      const refresh = document.querySelector(".mp-tracking-refresh").getBoundingClientRect();
      return { barLeft: bar.left, mainLeft: main.left, barRight: bar.right, right: document.documentElement.clientWidth, sameRow: Math.abs(year.bottom - refresh.bottom) < 2, adjacent: refresh.left - year.right };
    });
    assert.ok(Math.abs(layout.barLeft - layout.mainLeft) < 2 && Math.abs(layout.barRight - layout.right) < 2, "Topbar must span the main area");
    assert.ok(layout.sameRow && layout.adjacent >= 0 && layout.adjacent <= 16, "Refresh must remain beside the year");
    await assertNoOverflow(page); await shot("tracking");
    await open(page); await centerDialog(page);
    await contains(page.getByRole("dialog"), "Empenhado parcialmente");
    await button(page, "Anotações").click();
    await contains(page.getByRole("dialog"), "Anotação interna de exemplo 1.");
    await field(page, "Nova anotação").fill("Providência fictícia, sem alteração financeira.");
    await button(page, "Adicionar anotação").click();
    await contains(page.getByRole("dialog"), "Providência fictícia");
    await button(page, "Histórico").click(); await contains(page.getByRole("dialog"), "Revisão 2");
    await button(page, "Etapa",).click();
    await field(page, "Etapa da equipe").selectOption("reviewing");
    await button(page, "Confirmar etapa").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
    await ready(page);
    assert.equal(await card(page).locator("..").getAttribute("data-tracking-stage"), "reviewing");
    await plan(page); await page.getByRole("dialog").waitFor({ state: "detached" }); await ready(page);
    await contains(card(page), "Prioridade alta");
    await open(page); await button(page, "Encerrar").click();
    await contains(page.getByRole("dialog"), "preserva as anotações");
    await button(page, "Confirmar encerramento").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
    await contains(page.getByRole("navigation", { name: "Páginas de acompanhamento" }), "22 no exercício");
    assert.equal(await card(page).count(), 0);
    await button(page, "Próxima página").click();
    await contains(page.getByRole("navigation", { name: "Páginas de acompanhamento" }), "2 exibidos · 22 no exercício");
    await button(page, "Página anterior").click();
    await contains(page.getByRole("navigation", { name: "Páginas de acompanhamento" }), "20 exibidos");
    await button(page, "Lista",).click();
    assert.equal(await page.locator(".mp-tracking-list").count(), 1);
    await assertNoOverflow(page);
  });
  for (const scenario of ["AUTH_REQUIRED", "ACTION_FORBIDDEN", "SCOPE_UNAVAILABLE", "read-error", "malformed"]) add({ name: `tracking/read/${scenario}`, fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario }); await page.getByRole("alert").waitFor();
    assert.equal(await page.locator(".mp-tracking-card").count(), 0);
    assert.equal(await page.getByRole("region", { name: "Totais do exercício" }).count(), 0);
  });
  add({ name: "tracking/empty-filter-and-readonly", fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario: "empty" }); await page.getByRole("heading", { name: "Nenhum acompanhamento nesta página", exact: true }).waitFor();
    await contains(page.locator("main"), "não comprova ausência");
    await goto({ scenario: "reader" }); await ready(page); await open(page);
    await contains(page.getByRole("dialog"), "Acesso somente de leitura");
    assert.equal(await button(page, "Salvar planejamento").count(), 0);
    assert.equal(await button(page, "Encerrar").count(), 0);
    await button(page, "Fechar acompanhamento").click(); await page.getByRole("dialog").waitFor({ state: "detached" });
    await field(page, "Filtrar nesta página").fill("nenhum-programa-ficticio");
    await contains(page.locator("main"), "Nenhum resultado nesta página");
  });
  add({ name: "tracking/cursor-restart", fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario: "cursor-invalid" }); await ready(page);
    await button(page, "Próxima página").click(); await page.getByRole("alert").waitFor();
    await contains(page.getByRole("alert"), "cursor");
    await button(page, "Reiniciar listagem").click(); await ready(page);
    await contains(page.getByRole("navigation", { name: "Páginas de acompanhamento" }), "Página 1");
  });
  for (const scenario of ["conflict", "uncertain-completed", "uncertain-unknown", "write-denied"]) add({ name: `tracking/mutation/${scenario}`, fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario }); await ready(page); await plan(page);
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await contains(metrics(page), "Alterações: 1");
    if (scenario === "write-denied") { assert.equal(await card(page).count(), 0); return; }
    if (scenario === "conflict") {
      await button(page, "Atualizar acompanhamento").click(); await ready(page);
      assert.equal(await button(page, `Abrir acompanhamento ${code}`).isDisabled(), false);
    } else {
      assert.equal(await button(page, `Abrir acompanhamento ${code}`).isDisabled(), true);
      await button(page, "Consultar recibo").click();
      if (scenario === "uncertain-completed") { await ready(page); await contains(page.getByRole("status").filter({ hasText: "Recibo encontrado" }), "Recibo encontrado"); }
      else await contains(page.getByRole("alert"), "Nenhuma gravação foi repetida");
    }
    await contains(metrics(page), "Alterações: 1");
  });
  add({ name: "tracking/note-idempotency-and-pagination", fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario: "note-uncertain" }); await ready(page); await open(page);
    await button(page, "Anotações").click(); await field(page, "Nova anotação").fill("Nota fictícia com resultado incerto.");
    await button(page, "Adicionar anotação").click(); await page.getByRole("alert").waitFor();
    assert.equal(await button(page, "Fechar acompanhamento").isDisabled(), true);
    await button(page, "Confirmar a mesma anotação").click();
    await contains(page.getByRole("dialog"), "Nota fictícia com resultado incerto.");
    assert.equal(await page.getByRole("dialog").getByText("Nota fictícia com resultado incerto.", { exact: true }).count(), 1);
    await goto({ scenario: "notes-pagination" }); await ready(page); await open(page);
    await button(page, "Anotações").click(); await button(page, "Mais anotações").click();
    await contains(page.getByRole("dialog"), "Anotação interna de exemplo 21.");
    await goto({ scenario: "history-pagination" }); await ready(page); await open(page);
    await button(page, "Histórico").click(); await button(page, "Mais histórico").click();
    await contains(page.getByRole("dialog"), "Revisão 1 ·");
  });
  add({ name: "tracking/year-and-scope-races", fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario: "year-race" });
    await field(page, "Exercício").selectOption(String(year - 1));
    await card(page, `${year - 1}90010001`).waitFor();
    await page.waitForTimeout(900);
    assert.equal(await card(page).count(), 0);
    await button(page, "Trocar autoria C04").click(); await ready(page);
    await button(page, "Revogar leitura C04").click();
    await page.getByRole("heading", { name: "Acompanhamento indisponível", exact: true }).waitFor();
    assert.equal(await page.locator(".mp-tracking-card").count(), 0);
  });
  add({ name: "tracking/closing-stability", fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto({ scenario: "save-slow" }); await ready(page); await plan(page);
    const stable = await page.getByRole("dialog").evaluate((el) => new Promise((resolve, reject) => {
      const height = el.offsetHeight, text = el.textContent; let unchanged = true;
      const timeout = setTimeout(() => reject(Error("Modal did not close")), 5000);
      function sample() { if (!el.isConnected) { clearTimeout(timeout); resolve(unchanged); return; } unchanged &&= height === el.offsetHeight && text === el.textContent; requestAnimationFrame(sample); }
      sample();
    }));
    assert.equal(stable, true);
  });
  add({ name: "tracking/drag-confirmation-and-keyboard", fixture: "tracking", tags: ["tracking"] }, async ({ page, goto }) => {
    await goto(); await ready(page);
    const handle = button(page, `Arrastar emenda ${code} para outra etapa`);
    await handle.scrollIntoViewIfNeeded();
    const start = await handle.boundingBox();
    const target = await page.locator('[data-tracking-stage="reviewing"]').boundingBox();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + 30, { steps: 12 });
    await page.mouse.up();
    const spring = await card(page).evaluate((el) => el.getAnimations().map((animation) => ({ duration: animation.effect.getTiming().duration, frames: animation.effect.getKeyframes().length })));
    assert.ok(spring.some((animation) => animation.duration >= 240 && animation.duration <= 400 && animation.frames > 20));
    await page.getByRole("dialog").waitFor();
    assert.equal(await field(page, "Etapa da equipe").inputValue(), "reviewing");
    await contains(metrics(page), "Alterações: 0");
    await button(page, "Confirmar etapa").click();
    await page.getByRole("dialog").waitFor({ state: "detached" }); await ready(page);
    assert.equal(await card(page).locator("..").getAttribute("data-tracking-stage"), "reviewing");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button(page, `Arrastar emenda ${code} para outra etapa`).press("Enter");
    await page.getByRole("dialog").waitFor();
    assert.equal(await field(page, "Etapa da equipe").inputValue(), "reviewing");
    assert.equal(await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName), "none");
  });
  for (const variant of matrix) add({ ...variant, name: `tracking/modules/${variant.name}`, fixture: "tracking", tags: ["tracking", "navigation"] }, async ({ page, goto }) => {
    await goto(); await ready(page); await button(page, variant.theme).click();
    assert.equal(await field(page, "Módulo").isDisabled(), false);
    await field(page, "Módulo").selectOption("settings");
    await page.getByRole("heading", { name: /Fontes que sustentam/ }).waitFor();
    assert.ok(page.url().includes("/integracoes"));
    assert.equal(await page.locator('.mp-console-sidebar nav a[aria-current="page"]').innerText(), "Integrações");
    await assertNoOverflow(page);
    await field(page, "Módulo").selectOption("budget"); await ready(page);
    await page.goBack(); await page.getByRole("heading", { name: /Fontes que sustentam/ }).waitFor();
    await page.goForward(); await ready(page);
    await page.reload(); await ready(page);
    await assertNoOverflow(page);
  });

  add({ name: "tracking/intermediate-layout-and-missing-official-context", fixture: "tracking", viewport: { width: 949, height: 900 }, tags: ["tracking"] }, async ({ page, goto }) => {
    await goto(); await ready(page);
    const label = page.locator(".mp-console-sidebar nav a > span");
    assert.ok(await label.evaluate((el) => el.getBoundingClientRect().height < 30), "Acompanhamento must fit on one line");
    await card(page, `${year}90010003`).getByText("Sem responsável", { exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await contains(page.getByRole("dialog"), "Retrato oficial indisponível");
    await button(page, "Histórico").click();
    await contains(page.getByRole("dialog"), "Linha do tempo de alterações");
    await contains(page.getByRole("dialog"), "Assessoria de exemplo");
    await assertNoOverflow(page);
  });

  for (const theme of ["Claro", "Azul escuro"]) add({ name: `tracking/card-hover/${theme}`, fixture: "tracking", tags: ["tracking", "motion"] }, async ({ page, goto, shot }) => {
    await goto(); await ready(page); await button(page, theme).click();
    const target = card(page);
    const distinguishable = await target.evaluate((el) => getComputedStyle(el).backgroundColor !== getComputedStyle(el.parentElement).backgroundColor);
    assert.equal(distinguishable, true);
    await target.hover();
    await poll(async () => target.evaluate((el) => { const matrix = new DOMMatrix(getComputedStyle(el).transform); return matrix.m42 < -3 && Math.abs(matrix.b) > .005; }), "Hover should lift and tilt the card");
    await shot("card-hover");
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await target.evaluate((el) => getComputedStyle(el).transform), "none");
  });

  for (const variant of matrix) add({ ...variant, name: `tracking/notes-crud/${variant.name}`, fixture: "tracking", tags: ["tracking", "notes-crud"] }, async ({ page, goto, shot }) => {
    await goto(); await ready(page); await button(page, variant.theme).click();
    const glass = await card(page).evaluate((el) => { const css = getComputedStyle(el); return { background: css.backgroundImage, blur: css.backdropFilter, border: css.borderColor, controlBorder: css.getPropertyValue("--mp-control-border").trim() }; });
    assert.ok(glass.background.includes("gradient") && glass.blur.includes("blur"));
    await open(page); await button(page, "Anotações").click();
    await button(page, "Editar").click(); await field(page, "Editar anotação").fill("Contexto revisado pela equipe sintética.");
    await button(page, "Salvar anotação").click();
    await contains(page.getByRole("dialog"), "Contexto revisado pela equipe sintética.");
    await contains(page.getByRole("dialog"), "Editada por Assessoria de exemplo");
    await shot("notes-edited");
    await button(page, "Editar").click(); await field(page, "Editar anotação").fill("Rascunho descartado.");
    await button(page, "Cancelar edição").click();
    assert.equal(await page.getByText("Rascunho descartado.", { exact: true }).count(), 0);
    await button(page, "Excluir").click(); await button(page, "Cancelar exclusão").click();
    await contains(page.getByRole("dialog"), "Contexto revisado pela equipe sintética.");
    await button(page, "Excluir").click(); await button(page, "Confirmar exclusão").click();
    await contains(page.getByRole("dialog"), "Anotação excluída.");
    assert.equal(await button(page, "Editar").count(), 0);
    await button(page, "Fechar acompanhamento").click(); await page.getByRole("dialog").waitFor({ state: "detached" }); await ready(page);
    assert.equal(await card(page).locator(".mp-tracking-note-count").count(), 0);
    await assertNoOverflow(page);
  });
  for (const scenario of ["note-change-uncertain", "note-conflict", "note-write-denied"]) add({ name: `tracking/notes-crud/${scenario}`, fixture: "tracking", tags: ["tracking", "notes-crud"] }, async ({ page, goto }) => {
    await goto({ scenario }); await ready(page); await open(page); await button(page, "Anotações").click();
    await button(page, "Editar").click(); await field(page, "Editar anotação").fill("Texto com controle de revisão.");
    await button(page, "Salvar anotação").click(); await page.getByRole("alert").waitFor();
    if (scenario === "note-change-uncertain") {
      assert.equal(await button(page, "Fechar acompanhamento").isDisabled(), true);
      await button(page, "Confirmar a mesma alteração").click();
      await contains(page.getByRole("dialog"), "Texto com controle de revisão.");
      assert.equal(await page.getByRole("dialog").getByText("Texto com controle de revisão.", { exact: true }).count(), 1);
    } else if (scenario === "note-conflict") {
      await button(page, "Recarregar anotações").click(); await button(page, "Editar").waitFor();
      await contains(page.getByRole("dialog"), "Anotação interna de exemplo 1.");
    } else assert.equal(await page.locator(".mp-tracking-card").count(), 0);
  });
  add({ name: "tracking/notes-crud/readonly", fixture: "tracking", tags: ["tracking", "notes-crud"] }, async ({ page, goto }) => {
    await goto({ scenario: "reader" }); await ready(page); await open(page); await button(page, "Anotações").click();
    await contains(page.getByRole("dialog"), "Anotação interna de exemplo 1.");
    for (const name of ["Editar", "Excluir", "Adicionar anotação"]) assert.equal(await button(page, name).count(), 0);
  });

}
