import { test, expect, Page } from "@playwright/test";
import { platformPersona } from "./support/platform";
import { persona } from "./support/persona";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function details(page: Page) {
  await button(page, "Detalhes de Parlamentar de teste").click();
  const modal = page.getByRole("dialog", {
    name: "Detalhes da Implantação",
    exact: true,
  });
  await expect(
    modal.getByText("Condições contratadas", { exact: true }),
  ).toBeVisible();
  return modal;
}

test("gabinete comum não entra no console nem chama serviços de plataforma", async ({
  page,
}) => {
  const p = await persona(page, ["gabinete.equipe.read"], ["office.team"]);
  await p.login("/superadmin-console");
  await expect(
    page.getByText("Acesso negado ao Console da Plataforma.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(
    p.calls.some((c) =>
      ["mandatoPlatform", "mandatoPlatformBilling"].includes(c.name),
    ),
  ).toBe(false);
});

test("alias administrativo mantém o console fechado durante falha de acesso", async ({ page }) => {
  let recoverAccess = false;
  const p = await platformPersona(page, (name) => {
    if (name === "getMandatoAccess" && !recoverAccess) {
      return { error: { status: "UNAVAILABLE", message: "Serviço indisponível" } };
    }
  });
  await p.login("/administracao-plataforma");
  await expect(page.locator("main").getByRole("alert")).toHaveText("Não foi possível validar o acesso. Tente novamente.");
  expect(p.calls.some(c => c.name.startsWith("mandatoPlatform"))).toBe(false);

  recoverAccess = true;
  await button(page, "Tentar novamente").click();
  await expect(page.getByRole("heading", { name: "Implantações registradas" })).toBeVisible();
  await expect.poll(() => p.calls.some(c => c.data.action === "listTenants")).toBe(true);
});

test("link direto abre Planos no console autorizado", async ({ page }) => {
  const p = await platformPersona(page);
  await p.login("/administracao-plataforma/planos");
  await expect(button(page, "Planos C10")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Plano Inicial" })).toBeVisible();
});

test("console e revisão de implantação cabem no celular em ambos os temas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  await expect(button(page, "Implantar Gabinete")).toBeEnabled();
  const fits = () => page.locator("html").evaluate(el => el.scrollWidth <= el.clientWidth);

  expect(await fits()).toBe(true);
  const tabBounds = await button(page, "Faturamento C10").boundingBox();
  expect(tabBounds).not.toBeNull();
  expect(tabBounds!.x + tabBounds!.width).toBeLessThanOrEqual(390);
  if (process.env.PRIME_CAPTURE_SUPERADMIN) {
    await page.screenshot({ animations: "disabled", path: process.env.PRIME_CAPTURE_SUPERADMIN + "-mobile-light.png" });
  }
  await button(page, "Alternar tema").click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await fits()).toBe(true);
  if (process.env.PRIME_CAPTURE_SUPERADMIN) {
    await page.screenshot({ animations: "disabled", path: process.env.PRIME_CAPTURE_SUPERADMIN + "-mobile-dark.png" });
  }
  await button(page, "Implantar Gabinete").click();
  await expect(page.getByRole("dialog", { name: "Implantar Gabinete" })).toBeVisible();
  expect(await fits()).toBe(true);
});

test("superadmin cria, edita e arquiva plano com teto por ação", async ({
  page,
}) => {
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  await button(page, "Planos C10").click();
  if (process.env.PRIME_CAPTURE_SUPERADMIN) {
    await expect(
      page.getByRole("heading", { name: "Plano Inicial", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: process.env.PRIME_CAPTURE_SUPERADMIN + "-light.png",
      fullPage: true,
    });
    await button(page, "Alternar tema").click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({
      path: process.env.PRIME_CAPTURE_SUPERADMIN + "-dark.png",
      fullPage: true,
    });
  }
  await button(page, "Criar plano").click();
  const dialog = page.getByRole("dialog", { name: "Criar Plano", exact: true });
  await dialog
    .getByLabel("Nome do plano", { exact: true })
    .fill("Plano Jornada");
  await dialog.getByLabel("Mensalidade (R$)", { exact: true }).fill("150,25");
  await dialog.getByLabel("Habilitar todas as ações de gabinete").check();
  await dialog.getByLabel("Consultar perfis", { exact: false }).uncheck();
  await dialog
    .getByRole("button", { name: "Salvar plano", exact: true })
    .click();
  await button(page, "Editar Plano Jornada").click();
  const edit = page.getByRole("dialog", { name: "Editar Plano", exact: true });
  await edit.getByLabel("Situação do plano").selectOption("archived");
  await edit.getByRole("button", { name: "Salvar plano", exact: true }).click();
  await expect(edit).toHaveCount(0);
  const writes = p.calls.filter((c) => c.data.action === "savePlan");
  expect(writes).toHaveLength(2);
  expect(writes[0].data).toMatchObject({
    expectedRevision: null,
    status: "active",
    plan: {
      monthlyAmountCents: 15025,
      permissionIds: ["gabinete.equipe.read"],
    },
  });
  expect(writes[1].data).toMatchObject({
    expectedRevision: 1,
    status: "archived",
  });
});

test("implantação usa catálogo oficial, revisão do plano e link apenas em memória", async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  await button(page, "Implantar Gabinete").click();
  const dialog = page.getByRole("dialog", {
    name: "Implantar Gabinete",
    exact: true,
  });
  await expect(
    dialog.getByLabel("Parlamentar oficial").locator("option"),
  ).toHaveCount(2);
  await dialog.getByLabel("Parlamentar oficial").selectOption("12345");
  await dialog
    .getByLabel("CPF do parlamentar", { exact: false })
    .fill("00000000191");
  await dialog.getByLabel("Plano", { exact: true }).selectOption("basic");
  await dialog
    .getByLabel("E-mail do administrador convidado")
    .fill("persona+admin@example.invalid");
  await dialog
    .getByRole("button", { name: "Revisar implantação", exact: true })
    .click();
  expect(p.calls.some((c) => c.data.action === "createDeployment")).toBe(false);
  await dialog
    .getByRole("button", { name: "Confirmar implantação", exact: true })
    .click();
  const link = page.getByLabel("Link do convite emitido");
  await expect(link).toHaveValue(
    /\/ativar-mandato#convite=B+&email=persona%2Badmin%40example.invalid$/,
  );
  await button(page, "Copiar convite").click();
  const invitationUrl = await page.evaluate(() => navigator.clipboard.readText());
  expect(invitationUrl).toBe(await link.inputValue());
  const recipientContext = await browser.newContext();
  try {
    const activation = await recipientContext.newPage();
    const recipient = await persona(activation, [], [], false, (name, data) => {
      if (name === "mandatoDeploymentActivation" && data.action === "inspect") {
        return { result: { version: 1, state: "available", recipient: data.recipient } };
      }
    });
    await activation.goto(invitationUrl);
    await expect(activation.getByText("persona+admin@example.invalid", { exact: false })).toBeVisible();
    expect(recipient.calls).toContainEqual({
      name: "mandatoDeploymentActivation",
      data: { version: 1, action: "inspect", token: "B".repeat(43), recipient: "persona+admin@example.invalid" },
    });
    expect(recipient.calls.some(c => c.data.action === "accept")).toBe(false);
  } finally {
    await recipientContext.close();
  }
  const request = p.calls.find(
    (c) => c.data.action === "createDeployment",
  )!.data;
  expect(request).toMatchObject({
    identity: { source: "camara", id: "12345" },
    planId: "basic",
    planRevision: 1,
    sourceMode: "both",
    dueDay: 10,
  });
  expect(request.operationId).toMatch(/^[a-f0-9-]{36}$/);
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain("B".repeat(43));
  await page.reload();
  await expect(link).toHaveCount(0);
});

test("superadmin configura, ativa, pausa, reativa e cancela com revisões independentes", async ({
  page,
}) => {
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  let modal = await details(page);
  await modal
    .getByRole("button", { name: "Configurar implantação", exact: true })
    .click();
  await modal.getByLabel("Ano base", { exact: true }).fill("2027");
  await modal
    .getByRole("button", { name: "Salvar configuração", exact: true })
    .click();
  await expect(modal.getByText(/Ano base 2027/)).toBeVisible();
  await modal
    .getByRole("button", { name: "Revisar ativação", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Confirmar ativação", exact: true })
    .click();
  await expect(
    modal.getByRole("button", { name: "Revisar ativação", exact: true }),
  ).toHaveCount(0);
  await modal
    .getByRole("button", { name: "Fechar janela", exact: true })
    .click();
  await button(page, "Pausar").click();
  await button(page, "Confirmar alteração de situação").click();
  await button(page, "Reativar").click();
  await button(page, "Confirmar alteração de situação").click();
  modal = await details(page);
  await modal
    .getByRole("button", { name: "Cancelar gabinete", exact: true })
    .click();
  await modal
    .getByLabel("Motivo do cancelamento")
    .fill("Encerramento solicitado para esta fixture");
  await modal
    .getByLabel("Entendo que este gabinete não poderá ser reativado.")
    .check();
  await modal
    .getByRole("button", {
      name: "Confirmar cancelamento terminal",
      exact: true,
    })
    .click();
  await expect(modal.getByText("Cancelado", { exact: true })).toBeVisible();
  await expect(
    modal.getByRole("button", { name: "Cancelar gabinete", exact: true }),
  ).toHaveCount(0);
  expect(
    p.calls.find((c) => c.data.action === "configureDeployment")?.data
      .expectedRevision,
  ).toBe(1);
  expect(
    p.calls.find((c) => c.data.action === "activateDeployment")?.data
      .expectedRevision,
  ).toBe(2);
  expect(
    p.calls
      .filter((c) => c.data.action === "setTenantStatus")
      .map((c) => c.data.expectedRevision),
  ).toEqual([3, 4]);
  expect(
    p.calls.find((c) => c.data.action === "cancelDeployment")?.data
      .expectedRevision,
  ).toBe(3);
});

test("superadmin reemite convite recuperando destinatário do detalhe", async ({
  page,
}) => {
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  const modal = await details(page);
  await modal
    .getByRole("button", { name: "Reemitir convite", exact: true })
    .click();
  await expect(modal.getByLabel("Destinatário do novo convite")).toHaveValue(
    "persona+admin@example.invalid",
  );
  await modal
    .getByRole("button", { name: "Confirmar reemissão", exact: true })
    .click();
  await expect(page.getByLabel("Link do convite emitido")).toHaveValue(
    /#convite=/,
  );
  expect(
    p.calls.find((c) => c.data.action === "reissueAdministratorInvitation")
      ?.data,
  ).toMatchObject({
    expectedRevision: 1,
    recipient: "persona+admin@example.invalid",
  });
});

test("troca de plano exige prévia e confirmação da competência futura", async ({
  page,
}) => {
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  const modal = await details(page);
  await modal
    .getByRole("button", { name: "Trocar plano", exact: true })
    .click();
  await modal.getByLabel("Plano", { exact: true }).selectOption("advanced");
  await modal.getByLabel("Competência futura").fill("2027-02");
  await modal
    .getByRole("button", { name: "Consultar impacto da troca", exact: true })
    .click();
  await expect(modal.getByText(/1 perfis e 1 usuários afetados/)).toBeVisible();
  expect(p.calls.some((c) => c.data.action === "changePlan")).toBe(false);
  await modal
    .getByRole("button", { name: "Confirmar troca de plano", exact: true })
    .click();
  await expect(
    modal.getByRole("button", {
      name: "Confirmar troca de plano",
      exact: true,
    }),
  ).toHaveCount(0);
  await modal
    .getByRole("button", { name: "Fechar janela", exact: true })
    .click();
  expect(
    p.calls.find((c) => c.data.action === "changePlan")?.data,
  ).toMatchObject({
    planId: "advanced",
    planRevision: 1,
    effectiveCompetence: "2027-02",
    expectedRevision: 1,
  });
});

test("antecipação de acesso confirma recursos sem mudar a cobrança agendada", async ({ page }) => {
  const p = await platformPersona(page, undefined, { active: true, scheduledUpgrade: true });
  await p.login("/superadmin-console");
  await button(page, "Gerenciar").click();
  const modal = page.getByRole("dialog", { name: "Gerenciar Implantação · Parlamentar de teste", exact: true });
  await expect(modal.getByText("Acesso antecipado ao plano agendado")).toBeVisible();
  await expect(modal.getByText(/valor, a competência da cobrança e o vencimento no dia 10 permanecem/)).toBeVisible();
  await modal.getByRole("button", { name: "Antecipar acesso" }).click();
  expect(p.calls.some(call => call.data.action === "advancePlanAccess")).toBe(false);
  await modal.getByRole("button", { name: "Confirmar antecipação" }).click();
  await expect(modal.getByText(/Acesso antecipado ativado em/)).toBeVisible();
  expect(p.calls.find(call => call.data.action === "advancePlanAccess")?.data).toMatchObject({
    tenantId: "demo-office", expectedRevision: 1, planId: "premium", planRevision: 1,
    effectiveCompetence: "2027-01",
  });
});

test("serviço antigo não oferece antecipação que recusaria", async ({ page }) => {
  const p = await platformPersona(page, undefined, { active: true, scheduledUpgrade: true, advanceSupported: false });
  await p.login("/superadmin-console");
  await button(page, "Gerenciar").click();
  const modal = page.getByRole("dialog", { name: "Gerenciar Implantação · Parlamentar de teste", exact: true });
  await expect(modal.getByText("A antecipação estará disponível após a atualização do serviço de planos.")).toBeVisible();
  await expect(modal.getByRole("button", { name: "Antecipar acesso" })).toHaveCount(0);
  expect(p.calls.some(call => call.data.action === "advancePlanAccess")).toBe(false);
});

test("reajuste seleciona acordos ativados sem mudança futura", async ({
  page,
}) => {
  const p = await platformPersona(page, undefined, { active: true });
  await p.login("/superadmin-console");
  await button(page, "Planos C10").click();
  await button(page, "Reajustar gabinetes de Plano Inicial").click();
  const reprice = page.getByRole("dialog", {
    name: "Reajustar Gabinetes Selecionados",
  });
  await reprice.getByLabel("Parlamentar de teste", { exact: false }).check();
  await reprice
    .getByLabel("Motivo do reajuste")
    .fill("Atualização comercial de teste");
  await reprice
    .getByLabel("Revisei os gabinetes selecionados", { exact: false })
    .check();
  await reprice
    .getByRole("button", {
      name: "Confirmar reajuste selecionado",
      exact: true,
    })
    .click();
  await expect(reprice).toHaveCount(0);
  expect(
    p.calls.find((c) => c.data.action === "repriceCabinets")?.data,
  ).toMatchObject({
    tenantIds: ["demo-office"],
    expectedRevisions: { "demo-office": 1 },
  });
});

test("faturamento manual percorre emissão, parcial, quitação e estorno preservando histórico", async ({
  page,
}) => {
  const p = await platformPersona(page, undefined, { active: true });
  await p.login("/superadmin-console");
  await button(page, "Faturamento C10").click();
  await page
    .getByLabel("Gabinete", { exact: true })
    .selectOption("demo-office");
  await page.getByLabel("Competência inicial").fill("2026-12");
  await page.getByLabel("Competência final").fill("2026-12");
  await button(page, "Consultar cobranças").click();
  await expect(page.getByText(/Total devido:/)).toBeVisible();
  await page.getByLabel("Competência para emissão explícita").fill("2026-12");
  await button(page, "Gerar cobrança").click();
  const dialog = page.getByRole("dialog", { name: "Detalhes da Cobrança" });
  async function payment(value: string) {
    await dialog.getByLabel("Valor recebido manualmente (R$)").fill(value);
    await dialog.getByLabel("Data civil do pagamento").fill("2026-12-10");
    await dialog
      .getByLabel("Confirmo o registro manual deste recebimento.")
      .check();
    await dialog
      .getByRole("button", { name: "Registrar pagamento manual", exact: true })
      .click();
  }
  await payment("40,00");
  await expect(dialog.getByText(/Saldo R\$\s*60,00/)).toBeVisible();
  await payment("60,00");
  await expect(dialog.getByText(/Pago \(registro manual\)/)).toBeVisible();
  await expect(
    dialog.getByRole("button", {
      name: "Registrar pagamento manual",
      exact: true,
    }),
  ).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Revisar estorno payment-1", exact: true })
    .click();
  await dialog
    .getByLabel("Motivo do estorno")
    .fill("Correção de lançamento de teste");
  await dialog
    .getByRole("button", { name: "Confirmar estorno integral", exact: true })
    .click();
  await expect(dialog.getByText(/Saldo R\$\s*40,00/)).toBeVisible();
  expect(
    p.calls
      .filter((c) => c.data.action === "recordPayment")
      .map((c) => [c.data.amountCents, c.data.expectedRevision]),
  ).toEqual([
    [4000, 1],
    [6000, 2],
  ]);
  expect(
    p.calls.find((c) => c.data.action === "reversePayment")?.data,
  ).toMatchObject({ paymentId: "payment-1", expectedRevision: 3 });
  expect(p.calls.some((c) => /bank|bb/i.test(c.name))).toBe(false);
});

test("suporte exige escopos explícitos, consulta só leitura e revoga token em memória", async ({
  page,
}) => {
  const p = await platformPersona(page, undefined, { active: true });
  await p.login("/superadmin-console");
  await button(page, "Suporte C02").click();
  await page.getByLabel("ID do gabinete para suporte").fill("demo-office");
  await button(page, "Consultar escopos de suporte").click();
  await page.getByLabel("Consultar equipe", { exact: true }).check();
  await page.getByLabel("Consultar perfis", { exact: true }).check();
  await page
    .getByLabel("Justificativa do suporte")
    .fill("Conferência assistida de equipe e perfis de teste");
  await button(page, "Iniciar suporte temporário").click();
  await expect(
    page.getByText("Assessor de teste", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("Perfil de suporte", { exact: false }),
  ).toBeVisible();
  expect(
    p.calls.find((c) => c.data.action === "createSupportSession")?.data,
  ).toMatchObject({
    tenantId: "demo-office",
    expiresInMinutes: 15,
    permissionIds: ["gabinete.equipe.read", "gabinete.perfis.read"],
  });
  expect(
    p.calls.find(
      (c) => c.name === "mandatoTeam" && c.data.action === "listMembers",
    )?.data.supportToken,
  ).toBe("C".repeat(43));
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain("C".repeat(43));
  await button(page, "Revogar sessão de suporte").click();
  await expect(
    page.getByText("Nenhuma sessão ativa nesta aba", { exact: true }),
  ).toBeVisible();
  expect(
    p.calls
      .filter((c) => c.name === "mandatoTeam")
      .every((c) => ["listMembers", "listProfiles"].includes(c.data.action)),
  ).toBe(true);
});

test("timeout consulta recibo antes de reenviar e não inventa token perdido", async ({
  page,
}) => {
  let operationId = "";
  const p = await platformPersona(page, (name, q) => {
    if (q.action === "reissueAdministratorInvitation") {
      operationId = q.operationId;
      return {
        error: { status: "UNAVAILABLE", message: "Synthetic uncertainty" },
      };
    }
    if (q.action === "inspectOperation")
      return {
        result: {
          version: 1,
          status: "completed",
          operationId,
          resourceId: "demo-office",
          revision: 2,
        },
      };
  });
  await p.login("/superadmin-console");
  const modal = await details(page);
  await modal
    .getByRole("button", { name: "Reemitir convite", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Confirmar reemissão", exact: true })
    .click();
  await button(page, "Consultar resultado da operação").click();
  await expect(
    modal.getByRole("button", { name: "Confirmar reemissão", exact: true }),
  ).toHaveCount(0);
  await modal
    .getByRole("button", { name: "Fechar janela", exact: true })
    .click();
  await expect(page.getByText(/O token não é recuperável/)).toBeVisible();
  await expect(page.getByLabel("Link do convite emitido")).toHaveCount(0);
  expect(
    p.calls.filter((c) => c.data.action === "reissueAdministratorInvitation"),
  ).toHaveLength(1);
  expect(
    p.calls.find((c) => c.data.action === "inspectOperation")?.data.operationId,
  ).toBe(operationId);
});

test("revisão concorrente não confirma ativação nem repete automaticamente", async ({
  page,
}) => {
  const p = await platformPersona(page, (name, q) =>
    q.action === "activateDeployment"
      ? {
          error: {
            status: "ABORTED",
            message: "Synthetic conflict",
            details: { reason: "REVISION_CONFLICT" },
          },
        }
      : undefined,
  );
  await p.login("/superadmin-console");
  const modal = await details(page);
  await modal
    .getByRole("button", { name: "Revisar ativação", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Confirmar ativação", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "O registro mudou" }),
  ).toBeVisible();
  expect(
    p.calls.filter((c) => c.data.action === "activateDeployment"),
  ).toHaveLength(1);
  await expect(
    modal.getByText("Em implantação", { exact: true }),
  ).toBeVisible();
});

test("recibo desconhecido repete UUID e payload originais antes de permitir outra operação", async ({
  page,
}) => {
  let attempts = 0;
  const p = await platformPersona(page, (name, q) => {
    if (q.action === "reissueAdministratorInvitation" && ++attempts === 1)
      return { error: { status: "UNAVAILABLE", message: "Synthetic timeout" } };
    if (q.action === "inspectOperation")
      return {
        result: { version: 1, operationId: q.operationId, status: "unknown" },
      };
  });
  await p.login("/superadmin-console");
  const modal = await details(page);
  await modal
    .getByRole("button", { name: "Reemitir convite", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Confirmar reemissão", exact: true })
    .click();
  await expect(button(page, "Planos C10")).toBeDisabled();
  await button(page, "Consultar resultado da operação").click();
  await expect(page.getByLabel("Link do convite emitido")).toHaveValue(
    /#convite=/,
  );
  const writes = p.calls.filter(
    (c) => c.data.action === "reissueAdministratorInvitation",
  );
  expect(writes).toHaveLength(2);
  expect(writes[1].data).toEqual(writes[0].data);
});

test("suporte expirado descarta projeções e exige nova solicitação", async ({
  page,
}) => {
  const p = await platformPersona(page, undefined, { active: true });
  await p.login("/superadmin-console");
  await page.clock.install();
  await button(page, "Suporte C02").click();
  await page.getByLabel("ID do gabinete para suporte").fill("demo-office");
  await button(page, "Consultar escopos de suporte").click();
  await page.getByLabel("Consultar equipe", { exact: true }).check();
  await page
    .getByLabel("Justificativa do suporte")
    .fill("Conferência de equipe com duração limitada de teste");
  await button(page, "Iniciar suporte temporário").click();
  await expect(
    page.getByText("Assessor de teste", { exact: false }),
  ).toBeVisible();
  await page.clock.fastForward(65000);
  await expect(
    page.getByText(
      "A sessão expirou. Solicite uma nova sessão para continuar.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Assessor de teste", { exact: false }),
  ).toHaveCount(0);
  expect(
    p.calls.filter((c) => c.data.action === "createSupportSession"),
  ).toHaveLength(1);
});

test("gabinetes usam cursor do servidor e reiniciam consulta ao trocar filtro", async ({
  page,
}) => {
  const p = await platformPersona(page, (name, q) => {
    if (name !== "mandatoPlatform" || q.action !== "listTenants") return;
    return {
      result: {
        items: q.cursor
          ? [
              {
                id: "second",
                displayName: "Segundo gabinete",
                status: "active",
                revision: 2,
              },
            ]
          : [
              {
                id: "demo-office",
                displayName: "Parlamentar de teste",
                status: "onboarding",
                revision: 1,
              },
            ],
        nextCursor: q.cursor ? null : "synthetic-cursor",
      },
    };
  });
  await p.login("/superadmin-console");
  await button(page, "Próxima página").click();
  await expect(
    page.getByRole("button", {
      name: "Detalhes de Segundo gabinete",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Situação", { exact: true }).selectOption("active");
  await expect
    .poll(
      () =>
        p.calls.filter((c) => c.data.action === "listTenants").at(-1)?.data
          .status,
    )
    .toBe("active");
  const request = p.calls
    .filter((c) => c.data.action === "listTenants")
    .at(-1)!.data;
  expect(request.cursor).toBeUndefined();
  expect(request.pageSize).toBe(20);
});

test("convite anterior C02 mantém reemissão e revogação sem criar acordo C10", async ({
  page,
}) => {
  let revision = 1,
    state = "pending";
  const p = await platformPersona(page, (name, q) => {
    if (q.action === "listTenants")
      return {
        result: {
          items: [
            {
              id: "legacy-office",
              displayName: "Parlamentar de teste",
              status: "onboarding",
              revision: 1,
            },
          ],
          nextCursor: null,
        },
      };
    if (q.action === "getTenantActivation")
      return {
        result: {
          tenantId: "legacy-office",
          invitation: {
            id: "old-invite",
            state,
            revision,
            expiresAt: "2026-12-19T10:00:00Z",
          },
        },
      };
    if (["reissueActivation", "revokeInvitation"].includes(q.action)) {
      revision++;
      if (q.action === "revokeInvitation") state = "revoked";
      return {
        result: {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          resourceId: "legacy-office",
          revision,
          ...(q.action === "reissueActivation"
            ? { token: "D".repeat(43) }
            : {}),
        },
      };
    }
  });
  await p.login("/superadmin-console");
  await button(page, "Detalhes de Parlamentar de teste").click();
  const modal = page.getByRole("dialog", {
    name: "Gabinete Anterior C02",
    exact: true,
  });
  if (process.env.NEXT_PUBLIC_ENABLE_IAM_ADMIN === "true") {
    await expect(modal.getByText(/Operações anteriores de convite estão indisponíveis/)).toBeVisible();
    expect(p.calls.some(c => c.data.action === "getTenantActivation")).toBe(false);
    return;
  }
  await modal
    .getByRole("button", { name: "Reemitir convite anterior", exact: true })
    .click();
  await modal
    .getByLabel("Revisei o gabinete e a consequência desta operação.")
    .check();
  await modal
    .getByRole("button", { name: "Confirmar operação anterior", exact: true })
    .click();
  const issued = page.getByRole("dialog", {
    name: "Convite de Ativação",
    exact: true,
  });
  await expect(issued.getByLabel("Link do convite emitido")).toHaveValue(
    /#convite=D+$/,
  );
  await issued
    .getByRole("button", { name: "Fechar janela", exact: true })
    .click();
  await modal
    .getByRole("button", { name: "Revogar convite anterior", exact: true })
    .click();
  await modal
    .getByLabel("Revisei o gabinete e a consequência desta operação.")
    .check();
  await modal
    .getByRole("button", { name: "Confirmar operação anterior", exact: true })
    .click();
  await expect(modal.getByText(/Convite: Revogado/)).toBeVisible();
  expect(
    p.calls.some(
      (c) =>
        c.name === "mandatoPlatformBilling" &&
        ["createDeployment", "getDeployment"].includes(c.data.action),
    ),
  ).toBe(false);
});

test("catálogo oficial indisponível não permite implantar com nome livre", async ({
  page,
}) => {
  const p = await platformPersona(page, (name, q) =>
    q.action === "listIdentityCatalog"
      ? {
          error: {
            status: "UNAVAILABLE",
            message: "Synthetic catalog outage",
            details: { reason: "OFFICIAL_IDENTITY_UNAVAILABLE" },
          },
        }
      : undefined,
  );
  await p.login("/superadmin-console");
  await button(page, "Implantar Gabinete").click();
  const modal = page.getByRole("dialog", {
    name: "Implantar Gabinete",
    exact: true,
  });
  await expect(
    modal.getByText(
      "O catálogo oficial está indisponível. Consulte novamente.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(modal.getByLabel("Parlamentar oficial")).toBeDisabled();
  await expect(
    modal.getByRole("button", { name: "Revisar implantação", exact: true }),
  ).toBeDisabled();
  expect(p.calls.some((c) => c.data.action === "createDeployment")).toBe(false);
});

test("superadmin entra com e-mail e senha sem gabinete", async ({ page }) => {
  const p = await platformPersona(page);
  await page.goto("/entrar");
  await page.getByLabel("E-mail", { exact: true }).fill("persona@example.invalid");
  await page.getByLabel("Senha", { exact: true }).fill("senha-sintetica");
  await page.getByRole("button", { name: "Entrar com e-mail e senha" }).click();
  await expect(page).toHaveURL(/superadmin-console/);
  await expect(page.getByText("Mandato Prime • Superadmin", { exact: true })).toBeVisible();
  await expect.poll(() => p.calls.some(c => c.name === "mandatoPlatform" && c.data.action === "listTenants")).toBe(true);
});

test("superadmin revisa candidatos IAM antes de ativar", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_ENABLE_IAM_ADMIN !== 'true', 'Painel preparatório exige chave explícita.');
  let active = false;
  const p = await platformPersona(page, (name, q) => {
    if (name !== 'mandatoPlatformIam') return;
    if (q.action === 'listCandidates') return {result:{version:1,items:[
      {uid:'candidate-test',email:'admin@example.invalid',role:'firebase_admin',state:active?'active':'eligible'},
      {email:'owner@example.invalid',role:'owner',state:'auth_missing'}]}};
    if (q.action === 'activate') {active=true;return {result:{version:1,status:'completed',uid:q.targetUid}};}
  });
  await p.login('/superadmin-console');
  await button(page,'Superadmins').click();
  await expect(page.getByText(/Conta Auth ausente/)).toBeVisible();
  await button(page,'Ativar admin@example.invalid').click();
  expect(p.calls.some(c=>c.data.action==='activate')).toBe(false);
  await button(page,'Confirmar ativação').click();
  await expect(page.getByText(/admin@example.invalid.*Ativo/)).toBeVisible();
  expect(p.calls.find(c=>c.name==='mandatoPlatformIam' && c.data.action==='activate')?.data.targetUid).toBe('candidate-test');
});

test("console não oferece a retirada dos marcadores antigos", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_ENABLE_IAM_ADMIN !== 'true', 'Painel preparatório exige chave explícita.');
  const p = await platformPersona(page, (name,q) => {
    if (name !== 'mandatoPlatformIam') return;
    if (q.action === 'listCandidates') return {result:{version:1,items:[{uid:'persona',email:'persona@example.invalid',role:'owner',state:'active'}]}};
  });
  await p.login('/superadmin-console'); await button(page,'IAM').click();
  await expect(page.getByText('Retirada de privilégios globais legados (platformRole)')).toHaveCount(0);
  await expect(button(page,'Retirar privilégios antigos')).toHaveCount(0);
  expect(p.calls.some(c=>c.name==='mandatoPlatformIam'&&c.data.action==='retireLegacySuperadmins')).toBe(false);
});
