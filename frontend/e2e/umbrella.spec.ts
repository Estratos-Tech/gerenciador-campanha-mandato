import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
const token = "a".repeat(43);
const destination = "office.umbrella";
const member = {
  tenantId: "member-fixture",
  name: "Dep. Gabinete Sintético",
  uf: "DF",
  status: "active",
  revision: 2,
  agreementRevision: 2,
  newDeployment: false,
  planName: "Prime",
  monthlyAmountCents: 120000,
  payer: "head",
};
test("C12 permite administrador sem confirmação de e-mail quando a navegação autoriza", async ({ page }) => {
  const { login, calls } = await persona(page, ["gabinete.equipe.read"], [destination], false, (name, data) => {
    if (name === "mandatoUmbrella" && data.action === "listMembers")
      return { result: { version: 1, headTenantId: "head-fixture", eligible: true, items: [member] } };
  }, { emailVerified: false });
  await login("/guarda-chuva");
  await expect(page.getByText(member.name, { exact: true })).toBeVisible();
  expect(calls.some(call => call.name === "mandatoUmbrella")).toBeTruthy();
});
test("C12 operational shell uses scoped calls for the member and revokes context on exit", async ({
  page,
}) => {
  const { login, calls } = await persona(
    page,
    ["gabinete.equipe.read"],
    [destination],
    false,
    (name, data) => {
      if (name !== "mandatoUmbrella") return;
      if (data.action === "listMembers")
        return {
          result: { version: 1, headTenantId: "head-fixture", eligible: true, items: [member] },
        };
      if (data.action === "listPlans")
        return {
          result: {
            version: 1,
            items: [{ id: "prime", revision: 1, name: "Prime", monthlyAmountCents: 120000 }],
          },
        };
      if (data.action === "listBilling")
        return {
          result: { version: 1, items: [], totals: { dueCents: 0, paidCents: 0, balanceCents: 0 } },
        };
      if (data.action === "enterMember")
        return {
          result: {
            version: 1,
            tenantId: member.tenantId,
            contextToken: token,
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
            permissionIds: ["gabinete.equipe.read"],
          },
        };
      if (data.action === "exitMember") return { result: { version: 1, status: "revoked" } };
    },
  );
  await login("/guarda-chuva");
  await expect(page.getByText(member.name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Administrar", exact: true }).click();
  await expect(page.getByText("Assessor de teste", { exact: true })).toBeVisible();
  expect(
    calls.some(
      (call) =>
        call.name === "mandatoTeam" &&
        call.data.action === "listMembers" &&
        call.data.umbrellaToken === token,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Voltar ao meu gabinete" }).click();
  await expect(page.getByText(member.name, { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      calls.some(
        (call) =>
          call.name === "mandatoUmbrella" &&
          call.data.action === "exitMember" &&
          call.data.contextToken === token,
      ),
    )
    .toBeTruthy();
});

test("C12 without projected entitlement cannot reach the member list", async ({ page }) => {
  const { login, calls } = await persona(page, ["gabinete.equipe.read"], ["office.team"]);
  await login("/guarda-chuva");
  await expect(page.getByRole("button", { name: "Convidar gabinete" })).toHaveCount(0);
  expect(calls.some((call) => call.name === "mandatoUmbrella")).toBeFalsy();
});

test("C12 public invitation presents delegation before authenticated acceptance", async ({
  page,
}) => {
  const { login, calls } = await persona(
    page,
    ["gabinete.equipe.read"],
    ["office.team"],
    false,
    (name, data) => {
      if (name !== "mandatoUmbrella") return;
      if (data.action === "inspectInvitation")
        return {
          result: {
            version: 1,
            state: "available",
            headName: "Dep. Elena Vance",
            memberName: "Dep. Patrícia Lacerda",
            payer: "head",
            planName: "Estratégico",
            monthlyAmountCents: 370000,
            expiresAt: new Date(Date.now() + 6 * 86400000).toISOString(),
          },
        };
      if (data.action === "acceptInvitation")
        return {
          result: { version: 1, status: "active", tenantId: "member-fixture", revision: 2 },
        };
    },
  );
  const now = Math.floor(Date.now() / 1000);
  const verifiedJwt = `e30.${Buffer.from(JSON.stringify({ sub: "persona", user_id: "persona", email: "persona@example.invalid", email_verified: true, aud: "demo-prime-e2e", iss: "https://securetoken.google.com/demo-prime-e2e", iat: now, exp: now + 3600, firebase: { sign_in_provider: "password" } })).toString("base64url")}.signature`;
  await page.route("https://securetoken.googleapis.com/**", (route) =>
    route.fulfill({
      json: {
        access_token: verifiedJwt,
        refresh_token: "synthetic",
        expires_in: "3600",
        token_type: "Bearer",
        user_id: "persona",
      },
    }),
  );
  await login("/gestao-acessos");
  await page.goto(`/ativar-guarda-chuva#convite=${token}&tipo=existing`);
  await expect(page.getByText("Dep. Elena Vance", { exact: true })).toBeVisible();
  await expect(page.getByText("Gabinete administrador", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Estratégico • R$ 3.700,00/mês", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Aceitar convite", exact: true })).toBeDisabled();
  if (process.env.C12_VISUAL_EVIDENCE_DIR) {
    await page.setViewportSize({ width: 1280, height: 1048 });
    await page.screenshot({
      path: `${process.env.C12_VISUAL_EVIDENCE_DIR}/operacional-aceite-claro.png`,
      animations: "disabled",
    });
  }
  await page.getByRole("checkbox", { name: /Confirmo que sou responsável autorizado/ }).check();
  await page.getByRole("button", { name: "Aceitar convite", exact: true }).click();
  await expect(page.getByText("Vínculo aceito.", { exact: true })).toBeVisible();
  expect(
    calls.some(
      (call) =>
        call.name === "mandatoUmbrella" &&
        call.data.action === "acceptInvitation" &&
        call.data.token === token &&
        Boolean(call.data.operationId),
    ),
  ).toBeTruthy();
});

test("C12 filters and responsive cards keep navigation and billing scoped to the umbrella", async ({
  page,
}) => {
  const members = [
    {
      ...member,
      tenantId: "fixture-sp",
      name: "Dep. Ricardo Silveira",
      uf: "SP",
      monthlyAmountCents: 490000,
    },
    {
      ...member,
      tenantId: "fixture-mg",
      name: "Dep. Fernanda Vasconcelos",
      uf: "MG",
      monthlyAmountCents: 490000,
    },
    {
      ...member,
      tenantId: "fixture-ba",
      name: "Dep. João Batista Alencar",
      uf: "BA",
      payer: "member",
      planName: "Essencial",
      monthlyAmountCents: 290000,
    },
    {
      ...member,
      tenantId: "fixture-pr",
      name: "Dep. Camila Bertoldi",
      uf: "PR",
      planName: "Estratégico",
      monthlyAmountCents: 370000,
    },
    {
      ...member,
      tenantId: "fixture-go",
      name: "Dep. Márcio Peixoto",
      uf: "GO",
      status: "suspended",
      planName: "Essencial",
      monthlyAmountCents: 290000,
    },
    {
      ...member,
      tenantId: "fixture-rj",
      name: "Dep. Patrícia Lemos",
      uf: "RJ",
      status: "pending",
      invitationExpiresAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    },
  ];
  const { login } = await persona(
    page,
    ["gabinete.equipe.read"],
    [
      destination,
      "office.team",
      "office.self",
      "office.integrations",
      "legislative.production",
      "budget.amendments",
      "political.leaders",
    ],
    false,
    (name, data) => {
      if (name !== "mandatoUmbrella") return;
      if (data.action === "listMembers")
        return {
          result: { version: 1, headTenantId: "head-fixture", eligible: true, items: members },
        };
      if (data.action === "listPlans") return { result: { version: 1, items: [] } };
      if (data.action === "listBilling")
        return {
          result: {
            version: 1,
            items: [
              {
                id: "charge-fixture",
                tenantId: "fixture-go",
                competence: "2026-12",
                dueCents: 290000,
                paidCents: 0,
                balanceCents: 290000,
                payerTenantId: "head-fixture",
                state: "pending",
              },
            ],
          },
        };
    },
  );
  const evidence = process.env.C12_VISUAL_EVIDENCE_DIR;
  await page.setViewportSize({ width: 1280, height: 1236 });
  await login("/guarda-chuva");
  await expect(page.getByRole("heading", { name: "Gabinetes Vinculados" })).toBeVisible();
  await expect(page.getByText("Dep. Ricardo Silveira", { exact: true })).toBeVisible();
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-gabinetes-claro.png`,
      fullPage: true,
      animations: "disabled",
    });
  await page.getByRole("button", { name: "Suspensos (1)" }).click();
  await expect(page.getByText("Dep. Márcio Peixoto", { exact: true })).toBeVisible();
  await expect(page.getByText("Dep. Ricardo Silveira", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Todos (6)" }).click();
  await page.getByLabel("Filtrar por UF").selectOption("MG");
  await expect(page.getByText("Dep. Fernanda Vasconcelos", { exact: true })).toBeVisible();
  await expect(page.getByText("Dep. Ricardo Silveira", { exact: true })).toHaveCount(0);
  await page.getByLabel("Filtrar por UF").selectOption("");
  await page.getByRole("button", { name: /Gerenciar Convites/ }).click();
  await expect(page.getByRole("heading", { name: "Convites e Estados" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 1048 });
  await expect(page.getByText("Dep. Patrícia Lemos (RJ)", { exact: true })).toBeVisible();
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-convites-claro.png`,
      animations: "disabled",
    });
  await page.getByRole("button", { name: "Pendente (1)" }).click();
  await expect(page.getByText("Dep. Patrícia Lemos (RJ)", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Cobranças", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cobranças e Competências" })).toBeVisible();
  await expect(page.getByText("2026-12", { exact: true })).toBeVisible();
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-cobrancas-claro.png`,
      animations: "disabled",
    });
  await page.getByRole("button", { name: "Alterar Responsável Pagador", exact: true }).click();
  const payerDialog = page.getByRole("dialog", { name: "Alterar Responsável Pagador" });
  await expect(payerDialog.getByRole("button", { name: "Agendar mudança" })).toBeDisabled();
  await payerDialog.getByRole("combobox", { name: /Gabinete membro/ }).selectOption("fixture-sp");
  await expect(payerDialog.getByText("Responsável atual")).toBeVisible();
  await payerDialog.getByRole("radio", { name: /Gabinete membro/ }).check();
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-alterar-responsavel-claro.png`,
      animations: "disabled",
    });
  await payerDialog.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("link", { name: "Gabinetes", exact: true }).click();
  await page.getByRole("button", { name: "Convidar gabinete", exact: true }).click();
  const inviteDialog = page.getByRole("dialog", { name: "Convidar gabinete" });
  await expect(inviteDialog.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-convite-claro.png`,
      animations: "disabled",
    });
  await inviteDialog.getByRole("button", { name: "Cancelar" }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Dep. Márcio Peixoto" })
    .getByRole("button", { name: "Desvincular", exact: true })
    .click();
  const detachDialog = page.getByRole("dialog", { name: "Desvincular Gabinete Membro" });
  await expect(detachDialog.getByText("Impacto da Desvinculação")).toBeVisible();
  await detachDialog.getByLabel("Motivo").fill("Justificativa sintética para validação visual");
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-desvincular-claro.png`,
      animations: "disabled",
    });
  await detachDialog.getByRole("button", { name: "Cancelar" }).click();
  await page.setViewportSize({ width: 1280, height: 1236 });
  await page.getByRole("button", { name: "Alternar modo escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-gabinetes-escuro.png`,
      fullPage: true,
      animations: "disabled",
    });
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(page.getByText("Dep. Ricardo Silveira", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gabinetes (6)" })).toBeVisible();
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.viewport);
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-mobile-escuro.png`,
      fullPage: true,
      animations: "disabled",
    });
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  if (evidence)
    await page.screenshot({
      path: `${evidence}/operacional-mobile-claro.png`,
      fullPage: true,
      animations: "disabled",
    });
});
