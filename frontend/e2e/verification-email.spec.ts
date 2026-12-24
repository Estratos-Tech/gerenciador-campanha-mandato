import { test, expect, type Page } from "@playwright/test";
import { persona } from "./support/persona";

const recipient = "invitee@example.invalid";
const token = "B".repeat(43);

async function invitationFixture(page: Page) {
  let accepted = false;
  const fixture = await persona(page, [], [], false, (name, q) => {
    if (name === "getMandatoAccess") return accepted
      ? { result: { version: 1, uid: "invitee", linkedTenantId: "demo-office", platformAdmin: false,
          legacy: { role: "admin", accessScope: "full" }, capabilities: ["workspace.enter"],
          workspace: { tenantId: "demo-office", systemMode: "mandate", authorizationMode: "c02-v2" } } }
      : { error: { status: "FAILED_PRECONDITION", details: { reason: "PROFILE_UNAVAILABLE" } } };
    if (name === "mandatoTeam" && q.action === "getNavigationContext")
      return { result: { version: 2, tenantId: "demo-office", policyRevision: 1, memberRevision: 1, destinationIds: ["budget.dashboard"], effectivePermissionIds: [] } };
    if (name === "mandatoDeploymentActivation" && q.action === "inspect")
      return { result: { version: 1, state: "available", recipient } };
    if (name === "mandatoDeploymentActivation" && q.action === "accept") {
      accepted = true;
      return { result: { version: 1, status: "completed", resourceId: "demo-office", revision: 2, tenantStatus: "active" } };
    }
    if (name === "mandatoOnboarding") return { error: { status: "FAILED_PRECONDITION", message: "Sem pendência." } };
  });
  const now = Math.floor(Date.now() / 1000);
  const jwt = `e30.${Buffer.from(JSON.stringify({ sub: "invitee", user_id: "invitee", email: recipient, email_verified: false,
    aud: "demo-prime-e2e", iss: "https://securetoken.google.com/demo-prime-e2e", iat: now, exp: now + 3600,
    firebase: { sign_in_provider: "password" } })).toString("base64url")}.signature`;
  await page.route("https://identitytoolkit.googleapis.com/**", route => {
    const url = route.request().url();
    if (url.includes("accounts:sendOobCode")) throw Error("A confirmação não deve ser enviada na ativação.");
    return route.fulfill({ json: url.includes("accounts:lookup")
      ? { users: [{ localId: "invitee", email: recipient, emailVerified: false }] }
      : { localId: "invitee", email: recipient, idToken: jwt, refreshToken: "synthetic", expiresIn: "3600" } });
  });
  await page.goto(`/ativar-mandato#convite=${token}&email=${encodeURIComponent(recipient)}`);
  await expect(page.getByText("Convite válido", { exact: true })).toBeVisible();
  return fixture;
}

test("ativação oferece Google e criação de senha sem alerta de verificação", async ({ page }) => {
  const fixture = await invitationFixture(page);
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar senha e continuar" })).toBeVisible();
  await expect(page.getByPlaceholder("E-mail autorizado no convite")).toHaveValue(recipient);
  await expect(page.getByPlaceholder("E-mail autorizado no convite")).toHaveAttribute("readonly", "");
  await page.getByPlaceholder("Criar senha (mín. 6 caracteres)").fill("senha-sintetica");
  await page.getByPlaceholder("Confirmar senha").fill("senha-sintetica");
  await page.getByRole("button", { name: "Criar senha e continuar" }).click();
  await expect(page.getByRole("button", { name: "3. Aceitar Convite e Ativar Gabinete" })).toBeVisible();
  await expect(page.getByText("Verifique seu e-mail antes de aceitar o convite")).toHaveCount(0);
  expect(fixture.calls.some(call => call.name === "mandatoAccountEmail")).toBe(false);
  await page.getByRole("button", { name: "3. Aceitar Convite e Ativar Gabinete" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(fixture.calls.some(call => call.name === "mandatoDeploymentActivation" && call.data.action === "accept")).toBe(true);
});

test("login de conta criada antes do aceite orienta a concluir o convite", async ({ page }) => {
  const fixture = await persona(page, [], [], false, (name) => name === "getMandatoAccess"
    ? { error: { status: "PERMISSION_DENIED", details: { reason: "PROFILE_UNAVAILABLE" } } }
    : undefined, { emailVerified: false, email: recipient });
  await fixture.login("/entrar");
  await expect(page.getByText("Conta sem vínculo ativo com gabinete")).toBeVisible();
  await expect(page.getByText(/abra novamente o link completo e conclua a etapa/)).toBeVisible();
  await expect(page.getByText(/A confirmação do e-mail pode ser feita depois/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir para Ativação" })).toHaveCount(0);
});

test("ativação mantém as opções legíveis no celular em tema escuro", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("mp-theme", "dark"));
  await invitationFixture(page);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar senha e continuar" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("conta conectada com e-mail diferente não aceita o convite", async ({ page }) => {
  const fixture = await persona(page, [], [], false, (name, q) => {
    if (name === "getMandatoAccess") return { error: { status: "FAILED_PRECONDITION", details: { reason: "PROFILE_UNAVAILABLE" } } };
    if (name === "mandatoDeploymentActivation" && q.action === "inspect")
      return { result: { version: 1, state: "available", recipient } };
    if (name === "mandatoOnboarding") return { error: { status: "FAILED_PRECONDITION" } };
  });
  await fixture.login(`/ativar-mandato#convite=${token}&email=${encodeURIComponent(recipient)}`);
  await expect(page.getByText(/difere do destinatário autorizado/)).toBeVisible();
  await expect(page.getByRole("button", { name: "3. Aceitar Convite e Ativar Gabinete" })).toBeDisabled();
  expect(fixture.calls.some(call => call.data.action === "accept")).toBe(false);
});

test("conta Google com o e-mail convidado aceita sem criar senha", async ({ page }) => {
  let accepted = false;
  const fixture = await persona(page, [], ["budget.dashboard"], false, (name, q) => {
    if (name === "getMandatoAccess") return accepted ? undefined
      : { error: { status: "FAILED_PRECONDITION", details: { reason: "PROFILE_UNAVAILABLE" } } };
    if (name === "mandatoDeploymentActivation" && q.action === "inspect")
      return { result: { version: 1, state: "available", recipient } };
    if (name === "mandatoDeploymentActivation" && q.action === "accept") {
      accepted = true;
      return { result: { version: 1, status: "completed", resourceId: "demo-office", revision: 2, tenantStatus: "active" } };
    }
    if (name === "mandatoOnboarding") return { error: { status: "FAILED_PRECONDITION" } };
  }, { emailVerified: true, email: recipient, providerId: "google.com" });
  await fixture.login(`/ativar-mandato#convite=${token}&email=${encodeURIComponent(recipient)}`);
  await expect(page.getByRole("button", { name: "3. Aceitar Convite e Ativar Gabinete" })).toBeEnabled();
  await expect(page.getByPlaceholder("Criar senha (mín. 6 caracteres)")).toHaveCount(0);
  await page.getByRole("button", { name: "3. Aceitar Convite e Ativar Gabinete" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(fixture.calls.filter(call => call.name === "mandatoDeploymentActivation" && call.data.action === "accept")).toHaveLength(1);
});

test("conta Auth existente volta ao login e não envia confirmação", async ({ page }) => {
  const fixture = await invitationFixture(page);
  await page.route("**/accounts:signUp?*", route => route.fulfill({ status: 400, json: {
    error: { code: 400, message: "EMAIL_EXISTS", errors: [{ message: "EMAIL_EXISTS", reason: "invalid", domain: "global" }] } } }));
  await page.getByPlaceholder("Criar senha (mín. 6 caracteres)").fill("senha-sintetica");
  await page.getByPlaceholder("Confirmar senha").fill("senha-sintetica");
  await page.getByRole("button", { name: "Criar senha e continuar" }).click();
  await expect(page.getByRole("button", { name: "Entrar com E-mail e Senha" })).toBeVisible();
  expect(fixture.calls.some(call => call.name === "mandatoAccountEmail")).toBe(false);
});

test("Meu Perfil oferece confirmação mesmo sem permissão de editar preferências", async ({ page }) => {
  const fixture = await persona(page, [], ["budget.dashboard"], false, (name, q) => {
    if (name === "mandatoAccountEmail" && q.action === "sendVerification")
      return { result: { version: 1, status: "completed", deliveryState: "accepted", operationId: q.operationId } };
  }, { emailVerified: false });
  await fixture.login("/meu-perfil");
  await expect(page.getByRole("heading", { name: "E-mail da conta" })).toBeVisible();
  await expect(page.getByText("Confirmação pendente")).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar Alterações" })).toHaveCount(0);
  await page.getByRole("button", { name: "Enviar confirmação" }).click();
  await expect.poll(() => fixture.calls.filter(call => call.name === "mandatoAccountEmail" && call.data.action === "sendVerification").length).toBe(1);
  expect(fixture.calls.find(call => call.name === "mandatoAccountEmail" && call.data.action === "sendVerification")?.data)
    .toMatchObject({ returnPath: "/meu-perfil" });
  const now = Math.floor(Date.now() / 1000);
  const verifiedJwt = `e30.${Buffer.from(JSON.stringify({ sub: "persona", user_id: "persona", email: "persona@example.invalid",
    email_verified: true, aud: "demo-prime-e2e", iss: "https://securetoken.google.com/demo-prime-e2e",
    iat: now, exp: now + 3600, firebase: { sign_in_provider: "password" } })).toString("base64url")}.signature`;
  await page.route("https://identitytoolkit.googleapis.com/**", route => route.fulfill({ json: {
    users: [{ localId: "persona", email: "persona@example.invalid", emailVerified: true }] } }));
  await page.route("https://securetoken.googleapis.com/**", route => route.fulfill({ json: {
    access_token: verifiedJwt, refresh_token: "synthetic", expires_in: "3600", token_type: "Bearer", user_id: "persona" } }));
  await page.getByRole("button", { name: "Já confirmei · Atualizar" }).click();
  await expect(page.getByText("Confirmado", { exact: true })).toBeVisible();
});

test("login por senha com e-mail pendente abre gabinete já autorizado", async ({ page }) => {
  await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, undefined, { emailVerified: false });
  await page.goto("/entrar");
  await page.getByPlaceholder("nome@gabinete.leg.br").fill("persona@example.invalid");
  await page.getByPlaceholder("••••••••").fill("senha-sintetica");
  await page.getByRole("button", { name: "Entrar com E-mail e Senha" }).click();
  await expect(page.getByText("E-mail com confirmação pendente",{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"Entrar no Gabinete"}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
