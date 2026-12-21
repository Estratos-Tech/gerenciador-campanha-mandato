import { expect, test, type Page } from "@playwright/test";
import { persona } from "./support/persona";
import { platformPersona } from "./support/platform";

const recipient = "administrador+teste@example.invalid";

async function reviewDeployment(page: Page) {
  await page.getByRole("combobox", { name: "Parlamentar oficial" }).selectOption("12345");
  await page.getByLabel(/CPF do Parlamentar/).fill("00000000191");
  await page.getByLabel("E-mail do parlamentar",{exact:false}).fill("parlamentar@example.invalid");
  await page.getByLabel("E-mail do administrador inicial").fill(recipient);
  await page.getByLabel("Plano ativo").selectOption("basic");
  await page.getByRole("button", { name: "Revisar implantação", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Revisar implantação" });
  await expect(review).toContainText(recipient);
  return review.getByRole("button", { name: "Confirmar implantação e emitir convite" });
}

test("login institucional Stitch usa C01 e abre o console original", async ({ page }) => {
  const fixture = await platformPersona(page);
  await page.goto("/entrar");
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await page.getByPlaceholder("nome@gabinete.leg.br").fill("persona@example.invalid");
  await page.getByPlaceholder("••••••••").fill("senha-sintetica");
  await page.getByRole("button", { name: "Entrar com E-mail e Senha" }).click();
  await expect(page).toHaveURL(/superadmin-console/);
  await expect(page.getByRole("heading", { name: "Nova Implantação de Gabinete" })).toBeVisible();
  await expect.poll(() => fixture.calls.some(call => call.name === "getMandatoAccess")).toBe(true);
  if (process.env.PRIME_CAPTURE_STITCH) {
    await page.screenshot({ path: process.env.PRIME_CAPTURE_STITCH + "-desktop-light.png", animations: "disabled" });
    await page.getByRole("button", { name: "Alternar tema" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: process.env.PRIME_CAPTURE_STITCH + "-desktop-dark.png", animations: "disabled" });
  }
});

test("gabinete comum e falha de C01 mantêm a plataforma fechada", async ({ page, browser }) => {
  const fixture = await persona(page, ["gabinete.equipe.read"], ["office.team"]);
  await fixture.login("/superadmin-console");
  await expect(page.getByRole("heading", { name: "Acesso Negado ao Console Superadmin" })).toBeVisible();
  expect(fixture.calls.some(call => call.name.startsWith("mandatoPlatform"))).toBe(false);

  const other = await browser.newContext();
  try {
    const servicePage = await other.newPage();
    const unavailable = await platformPersona(servicePage, (name) =>
      name === "getMandatoAccess" ? { error: { status: "UNAVAILABLE", message: "Falha sintética" } } : undefined,
    );
    await unavailable.login("/administracao-plataforma");
    await expect(servicePage.getByRole("heading", { name: "Verificação de Plataforma Temporariamente Indisponível" })).toBeVisible();
    expect(unavailable.calls.some(call => call.name.startsWith("mandatoPlatform"))).toBe(false);
  } finally {
    await other.close();
  }
});

test("catálogo oficial indisponível bloqueia a criação", async ({ page }) => {
  const fixture = await platformPersona(page, (_, request) =>
    request.action === "listIdentityCatalog" ? { error: { status: "UNAVAILABLE", message: "Falha sintética" } } : undefined,
  );
  await fixture.login("/administracao-plataforma");
  await expect(page.getByText("Catálogo oficial indisponível.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Revisar implantação" })).toBeDisabled();
  expect(fixture.calls.some(call => call.data.action === "createDeployment")).toBe(false);
});

test("revisão confirma C10 e o link abre a inspeção em sessão separada", async ({ page, context, browser }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const fixture = await platformPersona(page);
  await fixture.login("/superadmin-console");
  const confirm = await reviewDeployment(page);
  await expect(page.getByRole("dialog", { name: "Revisar implantação" })).toContainText("Fontes públicas e autenticadas");
  await expect(page.getByRole("combobox", { name: "Fontes" })).toHaveCount(0);
  expect(fixture.calls.some(call => call.data.action === "createDeployment")).toBe(false);
  await confirm.click();
  const link = page.getByLabel("Link exclusivo de ativação");
  await expect(link).toHaveValue(/\/ativar-mandato#convite=B{43}&email=administrador%2Bteste%40example.invalid$/);
  await page.getByRole("button", { name: "Copiar link de ativação" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await link.inputValue());
  expect(fixture.calls.find(call => call.data.action === "createDeployment")?.data).toMatchObject({
    version: 1,
    identity: { source: "camara", id: "12345" },
    recipient,
    planId: "basic",
    planRevision: 1,
    sourceMode: "both",
    operationId: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });

  const anonymous = await browser.newContext();
  try {
    const activation = await anonymous.newPage();
    const inspection = await persona(activation, [], [], false, (name, data) =>
      name === "mandatoDeploymentActivation" && data.action === "inspect"
        ? { result: { version: 1, state: "available", recipient } }
        : undefined,
    );
    await activation.goto(copied);
    await expect(activation.getByText("Convite validado automaticamente", { exact: false })).toBeVisible();
    await expect(activation.locator("strong").getByText(recipient, { exact: true })).toBeVisible();
    expect(inspection.calls).toContainEqual({
      name: "mandatoDeploymentActivation",
      data: { version: 1, action: "inspect", token: "B".repeat(43), recipient },
    });
    expect(inspection.calls.some(call => call.data.action === "accept")).toBe(false);
  } finally {
    await anonymous.close();
  }
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain("B".repeat(43));
});

test("401 na inspeção permite validar novamente sem declarar o convite expirado", async ({ page }) => {
  let refuse = true;
  const fixture = await persona(page, [], [], false, (name, data) => {
    if (name === "mandatoDeploymentActivation" && data.action === "inspect") {
      return refuse
        ? { error: { status: "UNAUTHENTICATED", message: "Unauthenticated [401]" } }
        : { result: { version: 1, state: "available", recipient } };
    }
  });
  await page.goto(`/ativar-mandato#convite=${"B".repeat(43)}`);
  await expect(page.getByText("Validação não concluída", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "sessão atual" })).toBeVisible();
  await expect(page.getByText("Indisponível / Expirado", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Solicite a reemissão ao administrador/)).toHaveCount(0);
  expect(fixture.calls.some(call => call.name === "mandatoActivation")).toBe(false);
  refuse = false;
  await page.getByRole("button", { name: "Validar convite novamente" }).click();
  await expect(page.getByText("Convite válido", { exact: true })).toBeVisible();
  expect(fixture.calls.some(call => call.data.action === "accept")).toBe(false);
});

test("falha da inspeção legada mantém a disponibilidade desconhecida", async ({ page }) => {
  await persona(page, [], [], false, (name, data) => {
    if (data.action !== "inspect") return;
    return name === "mandatoDeploymentActivation"
      ? { result: { version: 1, state: "unavailable" } }
      : { error: { status: "UNAVAILABLE", message: "Serviço indisponível." } };
  });
  await page.goto(`/ativar-mandato#convite=${"B".repeat(43)}`);
  await expect(page.getByText("Validação não concluída", { exact: true })).toBeVisible();
  await expect(page.getByText("Indisponível / Expirado", { exact: true })).toHaveCount(0);
});

test("convite só aparece indisponível após a resposta dos dois contratos", async ({ page }) => {
  await persona(page, [], [], false, (name, data) => data.action === "inspect"
    ? { result: name === "mandatoActivation" ? { kind: "activation", state: "unavailable" } : { version: 1, state: "unavailable" } } : undefined);
  await page.goto(`/ativar-mandato#convite=${"B".repeat(43)}`);
  await expect(page.getByText("Indisponível / Expirado", { exact: true })).toBeVisible();
});

test("resultado incerto consulta recibo antes de repetir o mesmo payload", async ({ page }) => {
  let failed = false;
  const fixture = await platformPersona(page, (_, request) => {
    if (request.action === "createDeployment" && !failed) {
      failed = true;
      return { error: { status: "DEADLINE_EXCEEDED", message: "Timeout sintético" } };
    }
  });
  await fixture.login("/superadmin-console");
  await (await reviewDeployment(page)).click();
  const retry = page.getByRole("button", { name: "Repetir operação com segurança" });
  await expect(retry).toHaveCount(0);
  await page.getByRole("button", { name: "Consultar recibo (inspectOperation)" }).click();
  await retry.click();
  await expect(page.getByLabel("Link exclusivo de ativação")).toBeVisible();
  const operations = fixture.calls.filter(call => ["createDeployment", "inspectOperation"].includes(call.data.action));
  expect(operations.map(call => call.data.action)).toEqual(["createDeployment", "inspectOperation", "createDeployment"]);
  expect(operations[1].data.operationId).toBe(operations[0].data.operationId);
  expect(operations[2].data).toEqual(operations[0].data);
});

test("recibo confirmado sem token orienta reemissão e não cria novo convite", async ({ page }) => {
  const fixture = await platformPersona(page, (_, request) => {
    if (request.action === "createDeployment") {
      return { error: { status: "DEADLINE_EXCEEDED", message: "Timeout sintético" } };
    }
    if (request.action === "inspectOperation") {
      return { result: { version: 1, operationId: request.operationId, resourceId: "demo-office", revision: 1, status: "completed" } };
    }
  });
  await fixture.login("/superadmin-console");
  await (await reviewDeployment(page)).click();
  await page.getByRole("button", { name: "Consultar recibo (inspectOperation)" }).click();
  await expect(page.getByText(/recibo não guarda o token/)).toBeVisible();
  await expect(page.getByLabel("Link exclusivo de ativação")).toHaveCount(0);
  expect(fixture.calls.filter(call => call.data.action === "createDeployment")).toHaveLength(1);
});

test("subrota abre Planos e console cabe no celular nos dois temas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await platformPersona(page);
  await fixture.login("/administracao-plataforma/planos");
  await expect(page.getByRole("button", { name: /^Plano Inicial/ })).toBeVisible();
  await page.getByRole("button", { name: "Implantações", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nova Implantação de Gabinete" })).toBeVisible();
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.PRIME_CAPTURE_STITCH) {
    await page.screenshot({ path: process.env.PRIME_CAPTURE_STITCH + "-mobile-light.png", animations: "disabled" });
  }
  await page.getByRole("button", { name: "Alternar tema" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.PRIME_CAPTURE_STITCH) {
    await page.screenshot({ path: process.env.PRIME_CAPTURE_STITCH + "-mobile-dark.png", animations: "disabled" });
  }
});

test("aba Planos e plano em edição ficam marcados", async ({ page }) => {
  const fixture = await platformPersona(page);
  await fixture.login("/superadmin-console");
  const plansTab = page.getByRole("button", { name: "Planos", exact: true });
  await expect(plansTab).toHaveAttribute("aria-pressed", "false");
  await plansTab.click();
  await expect(plansTab).toHaveAttribute("aria-pressed", "true");

  const basic = page.getByRole("button", { name: /^Plano Inicial/ });
  const advanced = page.getByRole("button", { name: /^Plano Alternativo/ });
  await basic.click();
  await expect(basic).toHaveAttribute("aria-pressed", "true");
  await expect(advanced).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("heading", { name: /^Editar Plano \(basic/ })).toBeVisible();

  await advanced.click();
  await expect(basic).toHaveAttribute("aria-pressed", "false");
  await expect(advanced).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: /^Editar Plano \(advanced/ })).toBeVisible();

  await page.getByRole("button", { name: "+ Novo Plano" }).click();
  await expect(advanced).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("heading", { name: "Criar Novo Plano" })).toBeVisible();
});

test("listagem IAM chega ao servidor sem App Check", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_ENABLE_IAM_ADMIN !== "true", "A seção IAM exige habilitação explícita.");
  const fixture = await platformPersona(page, (name, q) => name === "mandatoPlatformIam" && q.action === "listCandidates"
    ? { result: { version: 1, items: [], canManageProjectIam: false } }
    : undefined);
  await fixture.login("/superadmin-console");
  await page.getByRole("button", { name: "IAM", exact: true }).click();
  await page.getByRole("button", { name: "Listar candidatos IAM" }).click();
  await expect.poll(() => fixture.calls.some(call => call.name === "mandatoPlatformIam" && call.data.action === "listCandidates")).toBe(true);
  await expect(page.getByText("App Check de desenvolvimento")).toHaveCount(0);
});

test("troca de plano inicia após a última condição e exige nova prévia ao mudar o mês", async ({ page }) => {
  const fixture = await platformPersona(page, (_, request) => {
    if (request.action === "getDeployment") {
      return { result: {
        version: 1, tenantId: "demo-office", revision: 7, status: "active",
        identity: { name: "Parlamentar de teste", source: "camara", id: "12345", uf: "sp", party: "TEST" },
        baseYear: 2026, sourceMode: "public", dueDay: 10, requirements: [], administratorUid: "admin",
        invitation: { revision: 1, state: "accepted", expiresAt: "2031-01-01T00:00:00Z" },
        terms: [{ effectiveCompetence: "2031-04", planId: "advanced", planName: "Plano Alternativo",
          planRevision: 1, monthlyAmountCents: 20000, permissionIds: [] }],
      } };
    }
  });
  await fixture.login("/superadmin-console");
  await page.getByRole("button", { name: "Gerenciar", exact: true }).click();
  const change = page.getByRole("region", { name: "Alterar Plano para Competência Futura" });
  const month = change.getByLabel("Competência da troca");
  const plan = change.getByLabel("Novo plano");
  const preview = change.getByRole("button", { name: "Pré-visualizar impacto" });
  const confirm = change.getByRole("button", { name: "Confirmar alteração de plano" });
  await expect(month).toHaveValue("2031-05");
  await expect(plan.locator('option[value="advanced"]')).toHaveCount(0);
  await plan.selectOption("basic");
  await month.fill("2031-04");
  await expect(preview).toBeDisabled();
  await month.fill("2031-05");
  await preview.click();
  await expect(confirm).toBeVisible();
  await month.fill("2031-06");
  await expect(confirm).toHaveCount(0);
  await preview.click();
  await confirm.click();
  expect(fixture.calls.filter(call => call.data.action === "previewPlanChange").map(call => call.data.effectiveCompetence))
    .toEqual(["2031-05", "2031-06"]);
  expect(fixture.calls.find(call => call.data.action === "changePlan")?.data)
    .toMatchObject({ effectiveCompetence: "2031-06", planId: "basic", expectedRevision: 7 });
});

test("conflito do servidor aparece no formulário e permite atualizar a implantação", async ({ page }) => {
  const fixture = await platformPersona(page, (_, request) =>
    request.action === "previewPlanChange"
      ? { error: { status: "FAILED_PRECONDITION", message: "Conflito", details: { reason: "SCHEDULE_CONFLICT" } } }
      : undefined,
  );
  await fixture.login("/superadmin-console");
  await page.getByRole("button", { name: "Gerenciar", exact: true }).click();
  const change = page.getByRole("region", { name: "Alterar Plano para Competência Futura" });
  await change.getByLabel("Novo plano").selectOption("advanced");
  await change.getByRole("button", { name: "Pré-visualizar impacto" }).click();
  await expect(change.getByRole("alert")).toContainText("O servidor recusou esta competência");
  await expect(change.getByRole("button", { name: "Confirmar alteração de plano" })).toHaveCount(0);
  await change.getByRole("button", { name: "Atualizar dados da implantação" }).click();
  await expect(change.getByLabel("Novo plano")).toHaveValue("");
  expect(fixture.calls.filter(call => call.data.action === "getDeployment")).toHaveLength(2);
  expect(fixture.calls.some(call => call.data.action === "changePlan")).toBe(false);
});

function invoiceFixtureMonths(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find(part => part.type === "year")?.value);
  const month = Number(parts.find(part => part.type === "month")?.value);
  const monthAt = (offset: number) => new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
  return { current: monthAt(0), previous: monthAt(-1), next: monthAt(1) };
}

function billingDeployment(tenantId: string, activatedAt: string | null, status = "active") {
  return { tenantId, activatedAt, status, identity: { name: tenantId } };
}

test("busca de faturas informa o andamento, o resultado vazio e as faturas encontradas", async ({ page }) => {
  let releaseSearch!: () => void;
  const searchPending = new Promise<void>(resolve => { releaseSearch = resolve; });
  const fixture = await platformPersona(page, async (_, request) => {
    if (request.action === "listInvoices" && request.tenantId === "sem-faturas") {
      await searchPending;
      return { result: { version: 1, items: [], totals: { dueCents: 0, paidCents: 0, balanceCents: 0 } } };
    }
  });
  await fixture.login("/superadmin-console");
  await page.getByRole("button", { name: "Faturas", exact: true }).click();
  const filters = page.getByRole("form", { name: "Filtros de faturas" });
  await filters.getByLabel("De", { exact: true }).fill("2026-12");
  await filters.getByLabel("Até", { exact: true }).fill("2026-12");
  await filters.getByLabel("Gabinete para consulta").fill("sem-faturas");
  await filters.getByLabel("Estado").selectOption("paid");

  const search = filters.getByRole("button", { name: "Buscar faturas", exact: true });
  try {
    await search.click();
    await expect(filters.getByRole("button", { name: "Buscando faturas…" })).toBeDisabled();
    await expect(page.getByText("Consultando faturas…", { exact: true })).toBeVisible();
  } finally {
    releaseSearch();
  }
  await expect(page.getByText(/Nenhuma fatura encontrada/)).toBeVisible();
  expect(fixture.calls.filter(call => call.data.action === "listInvoices")).toEqual([{
    name: "mandatoPlatformBilling",
    data: { version: 1, action: "listInvoices", fromCompetence: "2026-12", toCompetence: "2026-12", tenantId: "sem-faturas", state: "paid" },
  }]);
  await filters.getByLabel("Gabinete para consulta").fill("demo-office");
  await filters.getByLabel("Estado").selectOption("all");
  await search.click();
  await expect(page.getByText("1 fatura encontrada.", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /demo-office.*2026-12/ })).toBeVisible();
  await expect(page.getByText(/Total cobrado/)).toContainText(/R\$\s*100,00/);
});

test("busca de faturas diferencia intervalo inválido de falha do servidor e permite repetir", async ({ page }) => {
  let failSearch = true;
  const fixture = await platformPersona(page, (_, request) =>
    request.action === "listInvoices" && failSearch
      ? { error: { status: "UNAVAILABLE", message: "Falha sintética" } }
      : undefined,
  );
  await fixture.login("/administracao-plataforma/faturamento");
  const filters = page.getByRole("form", { name: "Filtros de faturas" });
  const search = filters.getByRole("button", { name: "Buscar faturas", exact: true });
  const rangeError = page.getByRole("alert").filter({ hasText: "Selecione um intervalo de até 12 competências." });
  const serviceError = page.getByRole("alert").filter({ hasText: "Não foi possível consultar as faturas. Tente novamente." });
  await filters.getByLabel("De", { exact: true }).fill("2025-12");
  await filters.getByLabel("Até", { exact: true }).fill("2026-12");
  await search.click();
  await expect(rangeError).toBeVisible();
  expect(fixture.calls.some(call => call.data.action === "listInvoices")).toBe(false);

  await filters.getByLabel("De", { exact: true }).fill("2026-01");
  await search.click();
  await expect(serviceError).toBeVisible();
  await expect(page.getByText(/Nenhuma fatura encontrada/)).toHaveCount(0);

  failSearch = false;
  await search.click();
  await expect(page.getByText("1 fatura encontrada.", { exact: true })).toBeVisible();
  await expect(serviceError).toHaveCount(0);
});

test("emissão explica a primeira competência e impede cobrança antes dela", async ({ page }) => {
  const { current, next } = invoiceFixtureMonths();
  const fixture = await platformPersona(page, (_, request) =>
    request.action === "listDeployments" ? { result: { version: 1, items: [
      billingDeployment("em-implantacao", null, "onboarding"),
      billingDeployment("ativado-neste-mes", `${current}-01T12:00:00Z`),
    ] } } : undefined,
  );
  await fixture.login("/administracao-plataforma/faturamento");
  const form = page.getByRole("region", { name: "Emissão de fatura" });
  const tenant = form.getByLabel("Gabinete para emissão");
  await tenant.selectOption("em-implantacao");
  await expect(form).toContainText("O gabinete precisa estar ativado");
  await tenant.selectOption("ativado-neste-mes");
  await expect(form).toContainText(`A primeira fatura poderá ser emitida quando começar a competência ${next}`);
  await expect(form.getByLabel("Competência da fatura")).toBeDisabled();
  await expect(form.getByRole("button", { name: "Gerar fatura" })).toBeDisabled();
  expect(fixture.calls.some(call => call.data.action === "generateInvoice")).toBe(false);
});

test("emissão respeita o mês civil de São Paulo e recusa competência futura", async ({ page }) => {
  const { current, previous, next } = invoiceFixtureMonths();
  const fixture = await platformPersona(page, (_, request) =>
    request.action === "listDeployments" ? { result: { version: 1, items: [
      // Ainda é o último dia do mês anterior em São Paulo.
      billingDeployment("demo-office", `${current}-01T01:00:00Z`),
    ] } } : undefined,
  );
  await fixture.login("/administracao-plataforma/faturamento");
  const form = page.getByRole("region", { name: "Emissão de fatura" });
  await form.getByLabel("Gabinete para emissão").selectOption("demo-office");
  const month = form.getByLabel("Competência da fatura");
  const generate = form.getByRole("button", { name: "Gerar fatura" });
  await expect(month).toHaveAttribute("min", current);
  await expect(month).toHaveAttribute("max", current);
  await month.fill(previous);
  await expect(generate).toBeDisabled();
  await month.fill(next);
  await expect(generate).toBeDisabled();
  await month.fill(current);
  await generate.click();
  await expect(page.getByText("Fatura charge-test gerada.", { exact: true })).toBeVisible();
  const writes = fixture.calls.filter(call => call.data.action === "generateInvoice");
  expect(writes.map(call => [call.data.tenantId, call.data.competence])).toEqual([["demo-office", current]]);
});

test("servidor pode recusar emissão para gabinete cancelado e console orienta a atualização", async ({ page }) => {
  const { current, previous } = invoiceFixtureMonths();
  const fixture = await platformPersona(page, (_, request) => {
    if (request.action === "listDeployments") return { result: { version: 1, items: [
      billingDeployment("gabinete-cancelado", `${previous}-01T12:00:00Z`, "cancelled"),
    ] } };
    if (request.action === "generateInvoice") {
      return { error: { status: "FAILED_PRECONDITION", message: "Competência inelegível", details: { reason: "INVOICE_NOT_ELIGIBLE" } } };
    }
  });
  await fixture.login("/administracao-plataforma/faturamento");
  const form = page.getByRole("region", { name: "Emissão de fatura" });
  await form.getByLabel("Gabinete para emissão").selectOption("gabinete-cancelado");
  await expect(form.getByLabel("Competência da fatura")).toHaveValue(current);
  await form.getByRole("button", { name: "Gerar fatura" }).click();
  await expect(form.getByRole("alert")).toContainText("O servidor recusou a emissão");
  const reads = fixture.calls.filter(call => call.data.action === "listDeployments").length;
  await form.getByRole("button", { name: "Atualizar gabinetes" }).click();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "listDeployments").length).toBeGreaterThan(reads);
  expect(fixture.calls.filter(call => call.data.action === "generateInvoice")).toHaveLength(1);
});

test("convite só confirma envio após aceite do servidor de e-mail", async ({ page }) => {
  const fixture = await platformPersona(page, (name, q) =>
    name === "mandatoPlatformBilling" && q.action === "sendAdministratorInvitation"
      ? { result: { version: 1, status: "completed", operationId: q.operationId, deliveryState: "accepted" } } : undefined);
  await fixture.login("/superadmin-console");
  await (await reviewDeployment(page)).click();
  await expect(page.getByRole("status").filter({ hasText: "ainda não foi enviado" })).toBeVisible();
  expect(fixture.calls.some(call => call.data.action === "sendAdministratorInvitation")).toBe(false);
  await page.getByRole("button", { name: "Enviar convite por e-mail", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "servidor de e-mail aceitou" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Convite aceito pelo servidor de e-mail", exact: true })).toBeDisabled();
  const requests = fixture.calls.filter(call => call.data.action === "sendAdministratorInvitation");
  expect(requests).toHaveLength(1);
  expect(requests[0].data).toMatchObject({ token: "B".repeat(43), origin: new URL(page.url()).origin });
});

test("timeout no envio do convite consulta o recibo sem reenviar", async ({ page }) => {
  let sentId = "";
  const fixture = await platformPersona(page, (name, q) => {
    if (name !== "mandatoPlatformBilling") return;
    if (q.action === "sendAdministratorInvitation") {
      sentId = q.operationId;
      return { error: { status: "UNAVAILABLE", message: "Timeout sintético" } };
    }
    if (q.action === "inspectOperation" && q.operationId === sentId)
      return { result: { version: 1, status: "completed", operationId: sentId, deliveryState: "accepted" } };
  });
  await fixture.login("/superadmin-console");
  await (await reviewDeployment(page)).click();
  await page.getByRole("button", { name: "Enviar convite por e-mail", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Não foi possível confirmar" })).toBeVisible();
  await page.getByRole("button", { name: "Consultar envio do convite", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "servidor de e-mail aceitou" })).toBeVisible();
  expect(fixture.calls.filter(call => call.data.action === "sendAdministratorInvitation")).toHaveLength(1);
  expect(fixture.calls.some(call => call.data.action === "inspectOperation" && call.data.operationId === sentId)).toBe(true);
});

test("envio aparece no gerenciamento antes da reemissão e preserva o recibo ao fechar a janela", async ({ page }) => {
  const fixture = await platformPersona(page, (name, q) =>
    name === "mandatoPlatformBilling" && q.action === "sendAdministratorInvitation"
      ? { result: { version: 1, status: "completed", operationId: q.operationId, deliveryState: "accepted" } } : undefined);
  await fixture.login("/superadmin-console");
  await page.getByRole("button", { name: "Gerenciar", exact: true }).click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByRole("button", { name: "Enviar convite por e-mail", exact: true })).toBeVisible();
  await expect(modal.getByRole("button", { name: "Enviar convite por e-mail", exact: true })).toBeDisabled();
  await expect(modal.getByRole("status").filter({ hasText: "Reemita o convite para habilitar" })).toBeVisible();
  await modal.getByRole("button", { name: "Reemitir convite", exact: true }).click();
  await expect(modal.getByRole("button", { name: "Enviar convite por e-mail", exact: true })).toBeEnabled();
  await modal.getByRole("button", { name: "Enviar convite por e-mail", exact: true }).click();
  await expect(modal.getByRole("button", { name: "Convite aceito pelo servidor de e-mail", exact: true })).toBeDisabled();
  await modal.getByRole("button", { name: "Fechar janela", exact: true }).click();
  await expect(page.getByRole("button", { name: "Convite aceito pelo servidor de e-mail", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Gerenciar", exact: true }).click();
  await expect(modal.getByRole("button", { name: "Convite aceito pelo servidor de e-mail", exact: true })).toBeDisabled();
  expect(fixture.calls.filter(call => call.data.action === "sendAdministratorInvitation")).toHaveLength(1);
});

test('implantação exige email do parlamentar e o apresenta na revisão',async({page})=>{
 const fixture=await platformPersona(page);await fixture.login('/superadmin-console');
 const email=page.getByLabel('E-mail do parlamentar',{exact:false});
 await expect(email).toHaveAttribute('required','');
 await page.getByRole('combobox',{name:'Parlamentar oficial'}).selectOption('12345');
 await page.getByLabel(/CPF do Parlamentar/).fill('00000000191');
 await page.getByLabel('E-mail do administrador inicial').fill(recipient);
 await page.getByLabel('Plano ativo').selectOption('basic');
 await page.getByRole('button',{name:'Revisar implantação',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Revisar implantação'})).toHaveCount(0);
 await email.fill('Parlamentar@Example.Invalid');
 await page.getByRole('button',{name:'Revisar implantação',exact:true}).click();
 const review=page.getByRole('dialog',{name:'Revisar implantação'});
 await expect(review).toContainText('parlamentar@example.invalid');
 expect(fixture.calls.some(c=>c.data.action==='createDeployment')).toBe(false);
 await review.getByRole('button',{name:'Confirmar implantação e emitir convite'}).click();
 await expect.poll(()=>fixture.calls.find(c=>c.data.action==='createDeployment')?.data.identity.email).toBe('parlamentar@example.invalid');
});

test('detalhes consultam contas por implantação e distinguem falha de lista vazia',async({page})=>{
 let mode='first';const fixture=await platformPersona(page,(name,q)=>{
  if(name!=='mandatoPlatformBilling'||q.action!=='listDeploymentAccounts')return;
  if(mode==='error')return {error:{status:'UNAVAILABLE',message:'Falha sintética'}};
  return {result:{version:1,items:mode==='empty'?[]:[{uid:q.cursor?'second':'first',email:q.cursor?'second@example.invalid':'first@example.invalid',role:q.cursor?'member':'initial_administrator',active:true,emailVerified:!q.cursor,authState:'registered'}],nextCursor:mode==='first'&&!q.cursor?'fixture-cursor':null,invitedAdministrator:{email:'invited@example.invalid',authState:'registered',emailVerified:false,invitationState:'pending'}}};
 });await fixture.login('/superadmin-console');
 await page.getByRole('button',{name:'Gerenciar',exact:true}).click();
 const region=page.getByRole('region',{name:'Contas da implantação',exact:true});
 await expect(region.getByText('first@example.invalid',{exact:true})).toBeVisible();
 await expect(region).toContainText('Conta já cadastrada; entrar com o acesso existente');
 await page.getByRole('button',{name:'Carregar mais contas',exact:true}).click();
 await expect(region.getByText('second@example.invalid',{exact:true})).toBeVisible();
 expect(fixture.calls.filter(c=>c.data.action==='listDeploymentAccounts').every(c=>c.data.tenantId==='demo-office')).toBe(true);
 if(process.env.PRIME_CAPTURE_ACCOUNTS){
   await region.screenshot({path:process.env.PRIME_CAPTURE_ACCOUNTS});
   await page.setViewportSize({width:390,height:844});
   expect(await page.locator('html').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(390);
   await region.screenshot({path:process.env.PRIME_CAPTURE_ACCOUNTS.replace('.png','-mobile-light.png')});
 }
 mode='error';await region.getByRole('button',{name:'Atualizar contas'}).click();
 await expect(region.getByRole('alert')).toBeVisible();
 await expect(region.getByText('Nenhuma conta vinculada a esta implantação.')).toHaveCount(0);
 mode='empty';await region.getByRole('button',{name:'Atualizar contas'}).click();
 await expect(region.getByText('Nenhuma conta vinculada a esta implantação.')).toBeVisible();
 if(process.env.PRIME_CAPTURE_ACCOUNTS){
   await page.getByRole('button',{name:'Fechar janela',exact:true}).click();
   await page.getByRole('button',{name:'Alternar tema',exact:true}).click();
   mode='first';await page.getByRole('button',{name:'Gerenciar',exact:true}).click();
   await expect(region.getByText('first@example.invalid',{exact:true})).toBeVisible();
   await expect(page.locator('html')).toHaveClass(/dark/);
   await region.screenshot({path:process.env.PRIME_CAPTURE_ACCOUNTS.replace('.png','-mobile-dark.png')});
 }
});
