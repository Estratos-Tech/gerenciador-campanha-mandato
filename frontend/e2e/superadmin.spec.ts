import { test, expect, Page } from "@playwright/test";
import { platformPersona } from "./support/platform";
import { persona } from "./support/persona";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function details(page: Page) {
  await button(page, "Gerenciar").click();
  const modal = page.getByRole("dialog", {
    name: "Gerenciar Implantação · Parlamentar de teste",
    exact: true,
  });
  await expect(
    modal.getByText("Convite do Administrador Inicial", { exact: true }),
  ).toBeVisible();
  return modal;
}

async function prepareDeployment(page:Page,recipient="administrador+teste@example.invalid") {
  await page.getByLabel("Parlamentar oficial").selectOption("12345");
  await page.getByLabel(/CPF do Parlamentar/).fill("00000000191");
  await page.getByLabel("E-mail do parlamentar",{exact:false}).fill("parlamentar@example.invalid");
  await page.getByLabel("E-mail do administrador inicial").fill(recipient);
  await page.getByLabel("Plano ativo").selectOption("basic");
  await button(page,"Revisar implantação").click();
  return page.getByRole("dialog",{name:"Revisar implantação"});
}

test("gabinete comum não entra no console nem chama serviços de plataforma", async ({
  page,
}) => {
  const p = await persona(page, ["gabinete.equipe.read"], ["office.team"]);
  await p.login("/superadmin-console");
  await expect(
    page.getByText("Acesso Negado ao Console Superadmin", {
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
  await expect(page.getByRole("heading", {name:"Verificação de Plataforma Temporariamente Indisponível"})).toBeVisible();
  expect(p.calls.some(c => c.name.startsWith("mandatoPlatform"))).toBe(false);

  recoverAccess = true;
  await button(page, "Revalidar acesso").click();
  await expect(page.getByRole("heading", { name: "Implantações registradas" })).toBeVisible();
  await expect.poll(() => p.calls.some(c => c.data.action === "listDeployments")).toBe(true);
});

test("link direto abre Planos no console autorizado", async ({ page }) => {
  const p = await platformPersona(page);
  await p.login("/administracao-plataforma/planos");
  await expect(button(page, "Planos")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Planos Cadastrados" })).toBeVisible();
});

test("console e revisão de implantação cabem no celular em ambos os temas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  await expect(page.getByRole("heading", {name:"Nova Implantação de Gabinete"})).toBeVisible();
  const fits = () => page.locator("html").evaluate(el => el.scrollWidth <= el.clientWidth);

  expect(await fits()).toBe(true);
  const tabBounds = await button(page, "Faturas").boundingBox();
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
  await prepareDeployment(page);
  await expect(page.getByRole("dialog", { name: "Revisar implantação" })).toBeVisible();
  expect(await fits()).toBe(true);
});

test("superadmin cria, edita e arquiva plano com teto por ação", async ({
  page,
}) => {
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  await button(page, "Planos").click();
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
  await button(page, "+ Novo Plano").click();
  await page.getByLabel("ID do plano (ex.: prime)").fill("jornada");
  await page.getByLabel("Nome comercial").fill("Plano Jornada");
  await page.getByLabel("Valor R$/mês (ex.: 2900,00)").fill("150,25");
  await page.locator("form details").evaluateAll(nodes => nodes.forEach(node => (node as HTMLDetailsElement).open = true));
  await page.getByLabel("Consultar equipe", {exact:true}).check();
  await button(page,"Salvar Plano (savePlan)").click();
  await expect.poll(()=>p.calls.filter(c=>c.data.action==="savePlan").length).toBe(1);
  await page.getByRole("button",{name:/Plano Jornada/}).click();
  await page.locator("form select").selectOption("archived");
  await button(page,"Salvar Plano (savePlan)").click();
  await expect.poll(()=>p.calls.filter(c=>c.data.action==="savePlan").length).toBe(2);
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
  await expect(page.getByLabel("Parlamentar oficial").locator("option")).toHaveCount(2);
  const review = await prepareDeployment(page,"persona+admin@example.invalid");
  expect(p.calls.some(c=>c.data.action==="createDeployment")).toBe(false);
  await review.getByRole("button", {name:"Confirmar implantação e emitir convite"}).click();
  const link = page.getByLabel("Link exclusivo de ativação");
  await expect(link).toHaveValue(
    /\/ativar-mandato#convite=B+&email=persona%2Badmin%40example.invalid$/,
  );
  await button(page, "Copiar link de ativação").click();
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
  await modal.getByLabel("Ano Base", { exact: true }).fill("2027");
  await modal
    .getByRole("button", { name: "Salvar configuração", exact: true })
    .click();
  await expect(modal.getByLabel("Ano Base")).toHaveValue("2027");
  await modal
    .getByRole("button", { name: "Ativar gabinete agora", exact: true })
    .click();
  await expect(
    modal.getByRole("button", { name: "Ativar gabinete agora", exact: true }),
  ).toHaveCount(0);
  await modal
    .getByRole("button", { name: "Fechar janela", exact: true })
    .click();
  await button(page,"Suporte").click();
  await button(page, "Pausar").click();
  await button(page, "Reativar").click();
  await button(page,"Implantações").click();
  modal = await details(page);
  await modal
    .getByLabel("Motivo do cancelamento da implantação...")
    .fill("Encerramento solicitado para esta fixture");
  await modal.getByRole("button",{name:"Solicitar cancelamento"}).click();
  expect(p.calls.some(c=>c.data.action==="cancelDeployment")).toBe(false);
  await modal
    .getByRole("button", {
      name: "Confirmar cancelamento definitivo",
      exact: true,
    })
    .click();
  await expect(modal.getByText("cancelled · rev. 4", { exact: true })).toBeVisible();
  await expect(
    modal.getByRole("button", { name: "Solicitar cancelamento", exact: true }),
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
  await expect(modal.getByLabel("E-mail para reemissão do convite")).toHaveValue(
    "persona+admin@example.invalid",
  );
  await modal
    .getByRole("button", { name: "Reemitir convite", exact: true })
    .click();
  await expect(page.getByLabel("Novo link de ativação emitido")).toHaveValue(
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
  await modal.getByLabel("Novo plano", { exact: true }).selectOption("advanced");
  await modal.getByLabel("Competência da troca").fill("2027-02");
  await modal
    .getByRole("button", { name: "Pré-visualizar impacto", exact: true })
    .click();
  await expect(modal).toContainText(/Perfis afetados: 1/);
  await expect(modal).toContainText(/Usuários afetados: 1/);
  expect(p.calls.some((c) => c.data.action === "changePlan")).toBe(false);
  await modal
    .getByRole("button", { name: "Confirmar alteração de plano", exact: true })
    .click();
  await expect(
    modal.getByRole("button", {
      name: "Confirmar alteração de plano",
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

test("reajuste em lote desativado não altera acordos", async ({page})=>{
  const p=await platformPersona(page,undefined,{active:true});
  await p.login("/superadmin-console");
  await button(page,"Planos").click();
  await expect(page.getByRole("heading",{name:"Reajustar Gabinetes em Lote"})).toBeVisible();
  await expect(page.getByRole("button",{name:/Aplicar preço atual/})).toBeDisabled();
  await expect(page.getByLabel("Motivo do reajuste (obrigatório)")).toBeDisabled();
  expect(p.calls.some(c=>c.data.action==="repriceCabinets")).toBe(false);
});

test("faturamento manual percorre emissão, parcial, quitação e estorno preservando histórico", async ({
  page,
}) => {
  const p = await platformPersona(page, undefined, { active: true });
  await p.login("/superadmin-console");
  await button(page, "Faturas").click();
  await page
    .getByLabel("Gabinete para consulta", { exact: true })
    .fill("demo-office");
  await page.getByLabel("De",{exact:true}).fill("2026-12");
  await page.getByLabel("Até",{exact:true}).fill("2026-12");
  await button(page, "Buscar faturas").click();
  await expect(page.getByText(/Total cobrado:/)).toBeVisible();
  await page.getByLabel("Gabinete para emissão").selectOption("demo-office");
  await page.getByLabel("Competência da fatura").fill("2026-12");
  await button(page, "Gerar fatura").click();
  await expect.poll(()=>p.calls.some(c=>c.data.action==="generateInvoice")).toBe(true);
  await button(page,"Abrir fatura").click();
  const dialog = page.locator("section").filter({has:page.getByRole("heading",{name:/^Fatura demo-office/})});
  async function payment(value: string) {
    await dialog.getByLabel("Valor R$").fill(value);
    await dialog.locator("input[type=date]").fill("2026-12-10");
    await dialog
      .getByRole("button", { name: "Registrar pagamento manual", exact: true })
      .click();
  }
  await payment("40,00");
  await expect.poll(()=>p.calls.filter(c=>c.data.action==="recordPayment").length).toBe(1);
  await expect(page.getByText(/Saldo em aberto:/)).toContainText("60,00");
  await payment("60,00");
  await expect(page.getByRole("cell",{name:"paid",exact:true})).toBeVisible();
  await expect(
    dialog.getByRole("button", {
      name: "Registrar pagamento manual",
      exact: true,
    }),
  ).toHaveCount(0);
  await dialog.getByLabel("Motivo do estorno").first().fill("Correção de lançamento de teste");
  await dialog.getByRole("button",{name:"Estornar",exact:true}).first().click();
  await expect(page.getByText(/Saldo em aberto:/)).toContainText("40,00");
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
  await button(page, "Suporte").click();
  await button(page,"Suporte Técnico").click();
  await page.getByLabel("Consultar equipe", { exact: false }).check();
  await page.getByLabel("Consultar perfis", { exact: false }).check();
  await page
    .getByLabel("Justificativa do atendimento (mínimo 20 caracteres)...")
    .fill("Conferência assistida de equipe e perfis de teste");
  await button(page, "Abrir sessão de suporte").click();
  await button(page,"Suporte").click();
  await button(page,"Suporte Técnico").click();
  await page.getByRole("link",{name:"Consultar equipe em modo suporte"}).click();
  await expect(
    page.getByText("Assessor de teste", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button",{name:/^Perfis \(/}).click();
  await expect(
    page.getByText("Perfil de suporte", { exact: false }),
  ).toBeVisible();
  expect(
    p.calls.find((c) => c.data.action === "createSupportSession")?.data,
  ).toMatchObject({
    tenantId: "demo-office",
    expiresInMinutes: 30,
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
  await page.getByRole("link",{name:"Console Superadmin"}).click();
  await button(page,"Suporte").click();
  await button(page,"Suporte Técnico").click();
  await button(page,"Revogar sessão agora").click();
  await expect(
    page.getByRole("button",{name:"Revogar sessão agora"}),
  ).toHaveCount(0);
  expect(
    p.calls
      .filter((c) => c.name === "mandatoTeam")
      .every((c) => ["getNavigationContext", "listMembers", "listProfiles"].includes(c.data.action)),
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
  await expect(modal.getByRole("status").filter({hasText:"Resultado incerto"})).toBeVisible();
  await modal.getByRole("button",{name:"Consultar recibo (inspectOperation)",exact:true}).click();
  await expect(page.getByText(/recibo não guarda o token/)).toBeVisible();
  await expect(page.getByLabel("Link exclusivo de ativação")).toHaveCount(0);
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
    .getByRole("button", { name: "Ativar gabinete agora", exact: true })
    .click();
  await expect(modal.getByRole("alert").filter({hasText:"Conflito de revisão"})).toBeVisible();
  await modal.getByRole("button",{name:"Fechar janela",exact:true}).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Conflito de revisão" }),
  ).toBeVisible();
  expect(
    p.calls.filter((c) => c.data.action === "activateDeployment"),
  ).toHaveLength(1);
  await details(page);
  await expect(
    modal.getByText("onboarding · rev. 1", { exact: true }),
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
  await modal.getByRole("button",{name:"Fechar janela",exact:true}).click();
  await expect(page.getByText(/Resultado incerto para/)).toBeVisible();
  await button(page, "Consultar recibo (inspectOperation)").click();
  await button(page,"Repetir operação com segurança").click();
  await expect(page.getByLabel("Link exclusivo de ativação")).toHaveValue(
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
  await button(page, "Suporte").click();
  await button(page,"Suporte Técnico").click();
  await page.getByLabel("Consultar equipe", { exact: false }).check();
  await page
    .getByLabel("Justificativa do atendimento (mínimo 20 caracteres)...")
    .fill("Conferência de equipe com duração limitada de teste");
  await button(page, "Abrir sessão de suporte").click();
  await button(page,"Suporte").click();
  await button(page,"Suporte Técnico").click();
  await page.getByRole("link",{name:"Consultar equipe em modo suporte"}).click();
  await expect(
    page.getByText("Assessor de teste", { exact: false }),
  ).toBeVisible();
  await page.clock.fastForward(65000);
  await expect(page.getByText("Modo Suporte ativo (somente leitura):",{exact:false})).toHaveCount(0);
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
  await button(page,"Suporte").click();
  await button(page, "Próxima página").click();
  await expect(page.getByText("Segundo gabinete",{exact:true})).toBeVisible();
  await button(page,"Atualizar início").click();
  await expect(page.getByText("Parlamentar de teste",{exact:true})).toBeVisible();
  const request = p.calls
    .filter((c) => c.data.action === "listTenants")
    .at(-1)!.data;
  expect(request.cursor).toBeUndefined();
  expect(request.pageSize).toBe(20);
});

test("gabinete legado permanece na projeção sem migração ou convite implícitos", async ({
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
  await button(page,"Suporte").click();
  await expect(page.getByText("legacy-office",{exact:false})).toBeVisible();
  await expect(page.getByRole("button",{name:/Reemitir convite anterior|Revogar convite anterior/})).toHaveCount(0);
  expect(p.calls.some(c=>["createDeployment","reissueActivation","revokeInvitation"].includes(c.data.action))).toBe(false);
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
  await expect(page.getByText("Catálogo oficial indisponível.",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Parlamentar oficial")).toBeDisabled();
  await expect(button(page,"Revisar implantação")).toBeDisabled();
  expect(p.calls.some((c) => c.data.action === "createDeployment")).toBe(false);
});

test("superadmin entra com e-mail e senha sem gabinete", async ({ page }) => {
  const p = await platformPersona(page);
  await page.goto("/entrar");
  await page.getByRole("textbox",{name:"E-mail institucional",exact:true}).fill("persona@example.invalid");
  await page.getByLabel("Senha", { exact: true }).fill("senha-sintetica");
  await page.getByRole("button", { name: "Entrar com e-mail e senha" }).click();
  await expect(page).toHaveURL(/superadmin-console/);
  await expect(page.getByRole("heading", { name: "Nova Implantação de Gabinete" })).toBeVisible();
  await expect.poll(() => p.calls.some(c => c.name === "mandatoPlatformBilling" && c.data.action === "listDeployments")).toBe(true);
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
  await button(page,'IAM').click();
  await expect(page.getByText(/auth_missing/)).toBeVisible();
  await page.locator('div').filter({has:page.locator('strong',{hasText:'admin@example.invalid'})}).filter({has:button(page,'Ativar grant IAM')}).last().getByRole('button',{name:'Ativar grant IAM',exact:true}).click();
  expect(p.calls.some(c=>c.data.action==='activate')).toBe(false);
  await button(page,'Confirmar ativação').click();
  await expect(page.getByText(/admin@example.invalid.*active/)).toBeVisible();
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

test("lista de implantações chega antes dos catálogos e filtros consultam apenas a lista", async ({ page }) => {
  let releaseCatalogs!: () => void;
  const catalogs = new Promise<void>(resolve => { releaseCatalogs = resolve; });
  const p = await platformPersona(page, async (name, q) => {
    if (name === "mandatoPlatformBilling" && ["listPermissionCatalog", "listPlans"].includes(q.action)) await catalogs;
  });
  const count = (action: string) => p.calls.filter(call => call.name === "mandatoPlatformBilling" && call.data.action === action).length;
  try {
    await p.login("/superadmin-console");
    await expect(button(page, "Gerenciar")).toBeVisible();
    expect(count("listDeployments")).toBe(1);
    expect(count("listPlans")).toBe(1);
    expect(count("listPermissionCatalog")).toBe(1);
  } finally {
    releaseCatalogs();
  }
  await expect(page.getByLabel("Plano ativo")).toHaveValue("basic");
  await page.getByLabel("Plano ativo").selectOption("advanced");
  await page.locator("select").filter({ has: page.locator('option[value="all"]', { hasText: "Todos os status" }) }).selectOption("active");
  await expect.poll(() => count("listDeployments")).toBe(2);
  await expect(button(page, "Gerenciar")).toBeVisible();
  expect(count("listPlans")).toBe(1);
  expect(count("listPermissionCatalog")).toBe(1);
  expect(p.calls.filter(call => call.data.action === "listDeployments").at(-1)?.data.status).toBe("active");
});

test("resposta atrasada de implantação não substitui o filtro mais recente", async ({ page }) => {
  let releaseActive!: () => void;
  const active = new Promise<void>(resolve => { releaseActive = resolve; });
  const p = await platformPersona(page, async (name, q) => {
    if (name !== "mandatoPlatformBilling" || q.action !== "listDeployments") return;
    if (q.status === "active") {
      await active;
      return { result: { version: 1, items: [] } };
    }
  });
  await p.login("/superadmin-console");
  await expect(button(page, "Gerenciar")).toBeVisible();
  const filter = page.locator("select").filter({ has: page.locator('option[value="all"]', { hasText: "Todos os status" }) });
  try {
    await filter.selectOption("active");
    await expect.poll(() => p.calls.some(call => call.data.action === "listDeployments" && call.data.status === "active")).toBe(true);
    await filter.selectOption("paused");
    await expect(button(page, "Gerenciar")).toBeVisible();
  } finally {
    releaseActive();
  }
  await page.waitForTimeout(150);
  await expect(button(page, "Gerenciar")).toBeVisible();
  expect(await filter.inputValue()).toBe("paused");
});

test("modal consulta contas enquanto aguarda os detalhes da implantação", async ({ page }) => {
  let releaseDetail!: () => void;
  const waiting = new Promise<void>(resolve => { releaseDetail = resolve; });
  const p = await platformPersona(page, async (name, data) => {
    if (name === "mandatoPlatformBilling" && data.action === "getDeployment") await waiting;
  });
  try {
    await p.login("/superadmin-console");
    await button(page, "Gerenciar").click();
    await expect(page.getByRole("region", { name: "Contas da implantação" })).toBeVisible();
    await expect(page.getByText("Conta ainda não cadastrada", { exact: false })).toBeVisible();
    expect(p.calls.filter(call => call.data.action === "getDeployment")).toHaveLength(1);
    expect(p.calls.filter(call => call.data.action === "listDeploymentAccounts")).toHaveLength(1);
  } finally {
    releaseDetail();
  }
  await expect(page.getByRole("dialog", { name: "Gerenciar Implantação · Parlamentar de teste", exact: true })).toBeVisible();
  expect(p.calls.filter(call => call.data.action === "listDeploymentAccounts")).toHaveLength(1);
});

test("benchmark da lista de contas no modal", async ({ page }) => {
  test.skip(process.env.BENCH_DEPLOYMENT_ACCOUNTS !== "1", "Medição local optativa");
  const p = await platformPersona(page, async (name, data) => {
    if (name === "mandatoPlatformBilling" && ["getDeployment", "listDeploymentAccounts"].includes(data.action)) {
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  });
  await p.login("/superadmin-console");
  await expect(button(page, "Gerenciar")).toBeVisible();
  const start = performance.now();
  await button(page, "Gerenciar").click();
  await expect(page.getByText("Conta ainda não cadastrada", { exact: false })).toBeVisible();
  console.log("BENCH_DEPLOYMENT_ACCOUNTS", Math.round(performance.now() - start));
  expect(p.calls.filter(call => call.data.action === "listDeploymentAccounts")).toHaveLength(1);
});
