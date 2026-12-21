import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const permissions = ["politica.resultados.meu.read"];
const destinations = ["political.myResult"];
const heading = "Candidatura ainda não vinculada";
const myResult = (name: string, data: { action?: string }) =>
  name === "mandatoMyResult" && data.action === "get"
    ? { result: { version: 1, state: "not_linked", revision: 1 } }
    : undefined;

test("login compartilha C01 e C02 entre observador, provedor e tela", async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const fixture = await persona(page, permissions, destinations, false, async (name, data) => {
    if (name === "getMandatoAccess") await wait;
    return myResult(name, data);
  });
  // No persisted login: exercise the actual email sign-in flow.
  await page.goto("/entrar");
  await page.getByPlaceholder("nome@gabinete.leg.br").fill("persona@example.invalid");
  await page.getByPlaceholder("••••••••", { exact: true }).fill("synthetic-password");
  await page.getByRole("button", { name: "Entrar com E-mail e Senha", exact: true }).click();
  await expect.poll(() => fixture.calls.filter(c => c.name === "getMandatoAccess").length).toBe(1);
  release();
  await expect(page.getByRole("button", { name: "Entrar no Gabinete", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Entrar no Gabinete", exact: true }).click();
  await expect(page).toHaveURL(/\/meu-perfil$/);
  expect(fixture.calls.filter(c => c.name === "getMandatoAccess")).toHaveLength(1);
  expect(fixture.calls.filter(c => c.data.action === "getNavigationContext")).toHaveLength(1);
});

test("foco reutiliza contexto válido e TTL consulta novamente sem bloquear conteúdo", async ({ page }) => {
  await page.clock.install();
  const fixture = await persona(page, permissions, destinations, false, myResult);
  await fixture.login("/meu-resultado");
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(fixture.calls.filter(c => c.name === "getMandatoAccess")).toHaveLength(1);
  await page.clock.runFor(60_001);
  await expect.poll(() => fixture.calls.filter(c => c.data.action === "getNavigationContext").length).toBe(2);
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
});

for (const status of ["PERMISSION_DENIED", "UNAVAILABLE"]) {
  test(`TTL não conserva permissões vencidas após ${status}`, async ({ page }) => {
    await page.clock.install();
    let fail = false;
    const fixture = await persona(page, permissions, destinations, false, (name, data) => {
      if (fail && name === "mandatoTeam" && data.action === "getNavigationContext")
        return { error: { status, message: "Falha sintética" } };
      return myResult(name, data);
    });
    await fixture.login("/meu-resultado");
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    fail = true;
    await page.clock.runFor(60_001);
    await expect(page.getByRole("heading", { name: status === "PERMISSION_DENIED"
      ? "Acesso indisponível" : "Não foi possível verificar seu acesso" })).toBeVisible();
    await expect(page.getByRole("heading", { name: heading })).toHaveCount(0);
  });
}

test("logout descarta resposta atrasada e exige consulta no próximo login", async ({ page }) => {
  await page.clock.install();
  let pause: Promise<void> | undefined;
  const fixture = await persona(page, permissions, destinations, false, async (name, data) => {
    if (name === "getMandatoAccess" && pause) await pause;
    return myResult(name, data);
  });
  await fixture.login("/entrar");
  await expect(page.getByRole("button", { name: "Entrar no Gabinete", exact: true })).toBeVisible();
  let release!: () => void;
  pause = new Promise<void>(resolve => { release = resolve; });
  await page.clock.runFor(60_001);
  await expect.poll(() => fixture.calls.filter(c => c.name === "getMandatoAccess").length).toBe(2);
  await page.getByRole("button", { name: "Encerrar Sessão", exact: true }).click();
  const lateResponse = page.waitForResponse(response => response.url().endsWith("/getMandatoAccess"));
  release();
  await lateResponse;
  await page.clock.runFor(20);
  pause = undefined;
  await expect(page.getByPlaceholder("nome@gabinete.leg.br")).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar no Gabinete", exact: true })).toHaveCount(0);
  await page.getByPlaceholder("nome@gabinete.leg.br").fill("persona@example.invalid");
  await page.getByPlaceholder("••••••••", { exact: true }).fill("synthetic-password");
  await page.getByRole("button", { name: "Entrar com E-mail e Senha", exact: true }).click();
  await expect(page.getByRole("button", { name: "Entrar no Gabinete", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Entrar no Gabinete", exact: true }).click();
  await expect(page).toHaveURL(/\/meu-perfil$/);
  expect(fixture.calls.filter(c => c.name === "getMandatoAccess")).toHaveLength(3);
});

test("atualização explícita supera leitura anterior sem restaurar acesso revogado", async ({ page }) => {
  await page.clock.install();
  let navigationReads = 0;
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const fixture = await persona(page, permissions, destinations, false, async (name, data) => {
    if (name === "mandatoTeam" && data.action === "getNavigationContext") {
      navigationReads++;
      if (navigationReads === 2) await wait;
      else if (navigationReads === 3)
        return { error: { status: "PERMISSION_DENIED", message: "Revogado" } };
    }
    return myResult(name, data);
  });
  await fixture.login("/meu-resultado");
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await page.clock.runFor(60_001);
  await expect.poll(() => navigationReads).toBe(2);
  // Focus events must join the pending automatic read.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  const lateResponse = page.waitForResponse(response => response.url().endsWith("/mandatoTeam"));
  release();
  await lateResponse;
  await page.clock.runFor(20);
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(page.getByRole("heading", { name: heading })).toHaveCount(0);
  expect(fixture.calls.filter(c => c.name === "getMandatoAccess")).toHaveLength(3);
});

test("entrada permite digitar antes da hidratação e aguarda o Auth para enviar", async ({ page }) => {
  let release!: () => void;
  const scripts = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/static/**/*.js*", async route => {
    await scripts;
    await route.continue();
  });
  await page.goto("/entrar", { waitUntil: "commit" });
  const email = page.getByLabel("E-mail institucional", { exact: true });
  const password = page.getByLabel("Senha", { exact: true });
  const submit = page.getByRole("button", { name: "Entrar com E-mail e Senha" });
  try {
    await expect(submit).toBeDisabled();
    await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeDisabled();
    await email.fill("teste@example.invalid");
    await password.fill("sintetica");
  } finally {
    release();
  }
  await expect(submit).toBeEnabled();
  await expect(email).toHaveValue("teste@example.invalid");
  await expect(password).toHaveValue("sintetica");
});
