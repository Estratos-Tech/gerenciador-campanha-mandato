import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const token = "a".repeat(43);
const invitationPath = "/gestao-acessos?conviteEquipe=" + token;

test("convidado entra pela rota de aceite sem acesso administrativo prévio", async ({ page, browser, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const manager = await persona(page,
    ["gabinete.equipe.read", "gabinete.equipe.invite", "gabinete.perfis.assign"],
    ["office.team"], false, (name, data) => {
      if (name === "mandatoTeam" && data.action === "listMembers") {
        return { result: { version: 2, items: [], nextCursor: null, policyRevision: 4 } };
      }
      if (name === "mandatoTeam" && data.action === "listAssignableProfiles") {
        return { result: { items: [{ id: "assessor", name: "Assessor de teste" }], nextCursor: null } };
      }
      if (name === "mandatoMembership" && data.action === "createInvitation") {
        expect(data).toMatchObject({ recipient: "persona@example.invalid", profileIds: ["assessor"], expectedPolicyRevision: 4 });
        return { result: { version: 2, status: "completed", resourceId: "invitation", revision: 1, policyRevision: 5, token } };
      }
    });
  await manager.login("/gestao-acessos");
  await page.getByRole("button", { name: "Convidar Assessor", exact: true }).click();
  await page.getByPlaceholder("E-mail institucional do assessor").fill("persona@example.invalid");
  await page.getByRole("checkbox", { name: "Assessor de teste" }).check();
  await page.getByRole("button", { name: "Emitir Convite de Equipe" }).click();
  await page.getByRole("button", { name: "Copiar", exact: true }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(copied).pathname + new URL(copied).search).toBe(invitationPath);
  const recipient = await browser.newPage({ baseURL: new URL(copied).origin });
  let accepted = false;
  const fixture = await persona(recipient, [], ["budget.dashboard"], false, (name, data) => {
    if (name === "getMandatoAccess" && !accepted) {
      return { result: { version: 1, uid: "persona", workspace: null, platformAdmin: false, capabilities: [] } };
    }
    if (name === "mandatoMembership" && data.action === "acceptInvitation") {
      expect(data.token).toBe(token);
      accepted = true;
      return { result: { version: 2, status: "completed", resourceId: "persona", revision: 1, policyRevision: 2 } };
    }
  });
  await fixture.login("/gestao-acessos");
  await expect(recipient.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await recipient.goto(copied);
  await expect(recipient.getByRole("button", { name: "Convidar Assessor" })).toHaveCount(0);
  await recipient.getByRole("button", { name: "Confirmar Entrada no Gabinete" }).click();
  await expect(recipient.getByText("Convite aceito e vínculo ativado no gabinete!")).toBeVisible();
  await recipient.getByRole("button", { name: "Abrir Gabinete" }).click();
  await expect(recipient).toHaveURL(/\/dashboard$/);
  await recipient.reload();
  await expect(recipient.getByLabel("Filtro de órgão orçamentário")).toBeVisible();
  expect(fixture.calls.filter(({ data }) => ["listMembers", "listProfiles"].includes(data.action))).toHaveLength(0);
  await recipient.close();
});

test("link de equipe oferece login e mantém e-mail não verificado fora do aceite C02", async ({ page }) => {
  const fixture = await persona(page, [], [], false, undefined, { emailVerified: false });
  await page.goto(invitationPath);
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await fixture.login(invitationPath);
  await expect(page.getByRole("button", { name: "Enviar / Reenviar Verificação" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar Entrada no Gabinete" })).toHaveCount(0);
  expect(fixture.calls.some(({ name }) => name === "mandatoMembership")).toBe(false);
});
