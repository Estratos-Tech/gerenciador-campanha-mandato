import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export const matrix = [
  { name: "desktop/light", viewport: { width: 1440, height: 1100 }, theme: "Claro" },
  { name: "desktop/dark", viewport: { width: 1440, height: 1100 }, theme: "Azul escuro" },
  { name: "mobile/light", viewport: { width: 390, height: 844 }, theme: "Claro" },
  { name: "mobile/dark", viewport: { width: 390, height: 844 }, theme: "Azul escuro" },
];
export const button = (page, name) => page.getByRole("button", { name, exact: true });
export const field = (page, name) => page.getByLabel(name, { exact: true });
export const privateArea = (page) => page.locator("[data-fixture-authorized]");
export const consoleMetrics = (page) =>
  page.locator('aside[aria-label="Controles da fixture C02"]');
export const loginMetrics = (page) => page.locator('aside[aria-label="Controles da fixture C01"]');

export async function poll(check, message, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(message);
}
export async function contains(locator, text) {
  await poll(async () => (await locator.innerText()).includes(text), `Expected text: ${text}`);
}
export async function assertNoOverflow(page) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "Horizontal overflow",
  );
}
export async function centerDialog(page) {
  await page.getByRole("dialog").evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished.catch(() => {})));
  });
  const bounds = await page.getByRole("dialog").evaluate((el) => ({
    x: el.getBoundingClientRect().x + el.getBoundingClientRect().width / 2,
    y: el.getBoundingClientRect().y + el.getBoundingClientRect().height / 2,
    width: innerWidth,
    height: innerHeight,
  }));
  // Base UI reserves the scrollbar gutter while locking page scroll.
  assert.ok(
    Math.abs(bounds.x - bounds.width / 2) <= 10 && Math.abs(bounds.y - bounds.height / 2) <= 2,
    "Dialog is not centered",
  );
}
export async function login(page) {
  await field(page, "E-mail").fill("fixture@example.test");
  await field(page, "Senha").fill("controlled-fixture-input");
  await button(page, "Entrar no gabinete").click();
}
export async function openDetails(page, name = "Gabinete Aurora", state = "Pendente de aceite") {
  await button(page, `Ver detalhes de ${name}`).click();
  await page.getByText(state, { exact: true }).waitFor({ state: "visible" });
}
export async function reviewInvitation(page, source = "camara") {
  await button(page, "Novo gabinete").click();
  await field(page, "Fonte parlamentar").selectOption(source);
  await field(page, "Parlamentar").selectOption(source === "camara" ? "900101" : "900201");
  await field(page, "E-mail do responsável").fill("fixture@example.test");
  await button(page, "Revisar convite").click();
  await page.getByRole("heading", { name: "Confira o convite", exact: true }).waitFor();
}
export async function createInvitation(page, source = "camara") {
  await reviewInvitation(page, source);
  await button(page, "Criar convite").click();
}
export async function closeStable(page, method = "button") {
  const probe = page.getByTestId("closing-probe");
  const previous = Number(await probe.getAttribute("data-close-count"));
  if (method === "escape") await page.getByRole("dialog").press("Escape");
  else await button(page, method === "conclude" ? "Concluir" : "Fechar painel").click();
  await page.locator(".mp-console-dialog").waitFor({ state: "detached" });
  await poll(
    async () => Number(await probe.getAttribute("data-close-count")) === previous + 1,
    "Closing transition was not observed",
  );
  assert.equal(
    await probe.getAttribute("data-stable"),
    "true",
    "Height or content changed before exit completed",
  );
}
