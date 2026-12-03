import assert from "node:assert/strict";
import {
  matrix,
  button,
  field,
  consoleMetrics,
  contains,
  assertNoOverflow,
  centerDialog,
  openDetails,
  createInvitation,
  closeStable,
} from "./actions.mjs";

export function registerConsoleCases(add) {
  for (const variant of matrix) {
    add(
      {
        ...variant,
        name: `console/create/${variant.name}`,
        fixture: "console",
        tags: ["console", "console-invites", "smoke"],
      },
      async ({ page, goto, shot, context, origin }) => {
        await goto();
        await button(page, variant.theme).click();
        await button(page, "Ver detalhes de Gabinete Aurora").waitFor();
        await assertNoOverflow(page);
        await shot("console", page.locator(".mp-console"));
        await button(page, "Novo gabinete").click();
        await page.locator("#mp-identity:not(:disabled)").waitFor();
        await centerDialog(page);
        await shot("create-modal");
        assert.equal(await button(page, "Revisar convite").isEnabled(), false);
        await field(page, "Fonte parlamentar").selectOption("senado");
        await field(page, "Parlamentar").selectOption("900201");
        await button(page, "Revisar convite").click();
        assert.ok(await field(page, "E-mail do responsável").evaluate((el) => !el.validity.valid));
        await field(page, "E-mail do responsável").fill("fixture@example.test");
        for (const hours of ["0", "169"]) {
          await field(page, "Validade em horas").fill(hours);
          await button(page, "Revisar convite").click();
          assert.ok(await field(page, "Validade em horas").evaluate((el) => !el.validity.valid));
        }
        await field(page, "Validade em horas").fill("48");
        await button(page, "Revisar convite").click();
        await contains(page.getByRole("dialog"), "Senado Federal");
        await contains(page.getByRole("dialog"), "Em implantação");
        await button(page, "Criar convite").click();
        await button(page, "Copiar link de ativação").waitFor();
        assert.ok(!(await page.getByRole("dialog").innerText()).includes("#convite="));
        await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
        await button(page, "Copiar link de ativação").click();
        await contains(page.getByRole("dialog"), "Link copiado");
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        assert.ok(
          copied.startsWith(`${origin}/ativar-mandato#convite=`),
          "Unexpected activation link route",
        );
        await closeStable(page, "conclude");
        await openDetails(page, "Gabinete · Parlamentar Exemplo do Senado");
        assert.equal(await button(page, "Copiar link de ativação").count(), 0);
      },
    );

    add(
      {
        ...variant,
        name: `console/modal-close/${variant.name}`,
        fixture: "console",
        tags: ["console", "modal-close"],
      },
      async ({ page, goto, shot }) => {
        await goto();
        await button(page, variant.theme).click();
        await button(page, "Novo gabinete").click();
        await page.locator("#mp-identity:not(:disabled)").waitFor();
        await shot("before-close");
        await closeStable(page);
        assert.ok(
          await button(page, "Novo gabinete").evaluate((el) => document.activeElement === el),
        );
        await openDetails(page);
        await closeStable(page, "escape");
        assert.ok(
          await button(page, "Ver detalhes de Gabinete Aurora").evaluate(
            (el) => document.activeElement === el,
          ),
        );
        await createInvitation(page);
        await button(page, "Copiar link de ativação").waitFor();
        await closeStable(page, "conclude");
        await openDetails(page, "Gabinete · Parlamentar Exemplo da Câmara");
        assert.equal(await button(page, "Copiar link de ativação").count(), 0);
        await closeStable(page);
      },
    );
  }

  add(
    {
      name: "console/list-and-invitation-states",
      fixture: "console",
      tags: ["console", "console-list"],
    },
    async ({ page, goto }) => {
      await goto();
      await button(page, "Ativos").click();
      await button(page, "Ver detalhes de Gabinete Bons Ventos").waitFor();
      assert.equal(await button(page, "Ver detalhes de Gabinete Aurora").count(), 0);
      assert.equal(await button(page, "Próxima página").isEnabled(), false);
      await openDetails(page, "Gabinete Bons Ventos", "Aceito");
      assert.equal(await button(page, "Reemitir convite").count(), 0);
      assert.equal(await button(page, "Revogar convite").count(), 0);
      await closeStable(page);
      await button(page, "Todos").click();
      await button(page, "Ver detalhes de Gabinete Origens").waitFor();
      await page.getByText("Revisão a reconciliar", { exact: true }).waitFor();
      await openDetails(page, "Gabinete Caminhos", "Expirado");
      assert.ok(await button(page, "Reemitir convite").isVisible());
      assert.equal(await button(page, "Revogar convite").count(), 0);
      await closeStable(page);
      await button(page, "Próxima página").click();
      await button(page, "Ver detalhes de Gabinete Ponte").waitFor();
      await contains(page.locator(".mp-console-pagination"), "Página 2");
      await openDetails(
        page,
        "Gabinete Ponte",
        "Nenhum convite de ativação registrado para este gabinete.",
      );
      assert.equal(await button(page, "Reemitir convite").count(), 0);
      await closeStable(page);
      await button(page, "Página anterior").click();
      await button(page, "Ver detalhes de Gabinete Aurora").waitFor();
      await contains(page.locator(".mp-console-pagination"), "Página 1");
    },
  );
  for (const [scenario, message] of [
    ["empty", "Nenhum gabinete por aqui."],
    ["loading", "Carregando gabinetes…"],
  ])
    add(
      { name: `console/list/${scenario}`, fixture: "console", tags: ["console", "console-list"] },
      async ({ page, goto }) => {
        await goto({ scenario });
        await page.getByText(message, { exact: true }).waitFor();
        assert.equal(await button(page, "Ver detalhes de Gabinete Aurora").count(), 0);
      },
    );
  add(
    { name: "console/list/retry", fixture: "console", tags: ["console", "console-list"] },
    async ({ page, goto }) => {
      await goto({ scenario: "list-error" });
      await page.getByRole("alert").waitFor();
      await button(page, "Recomeçar consulta").click();
      await button(page, "Ver detalhes de Gabinete Aurora").waitFor();
      await contains(consoleMetrics(page), "Leituras: 2");
    },
  );
  add(
    { name: "console/list/invalid-cursor", fixture: "console", tags: ["console", "console-list"] },
    async ({ page, goto }) => {
      await goto({ scenario: "cursor-invalid" });
      await button(page, "Próxima página").click();
      await page.getByRole("alert").waitFor();
      await button(page, "Recomeçar consulta").click();
      await button(page, "Ver detalhes de Gabinete Aurora").waitFor();
      await contains(page.locator(".mp-console-pagination"), "Página 1");
    },
  );
  add(
    { name: "console/access/no-permission", fixture: "console", tags: ["console", "console-list"] },
    async ({ page, goto }) => {
      await goto({ denied: 1 });
      await page
        .getByRole("heading", { name: "Acesso restrito à plataforma", exact: true })
        .waitFor();
      await contains(consoleMetrics(page), "Leituras: 0");
    },
  );
  for (const scenario of ["AUTH_REQUIRED", "ACTION_FORBIDDEN"])
    add(
      { name: `console/access/${scenario}`, fixture: "console", tags: ["console", "console-list"] },
      async ({ page, goto }) => {
        await goto({ scenario });
        await page.getByRole("heading", { name: "Acesso indisponível", exact: true }).waitFor();
        assert.equal(await button(page, "Novo gabinete").count(), 0);
        assert.equal(await button(page, "Ver detalhes de Gabinete Aurora").count(), 0);
      },
    );
  add(
    { name: "console/access/uid-change", fixture: "console", tags: ["console"] },
    async ({ page, goto }) => {
      await goto({ scenario: "loading" });
      await contains(consoleMetrics(page), "Leituras: 1");
      await button(page, "Simular troca de sessão").click();
      await page
        .getByRole("heading", { name: "Acesso restrito à plataforma", exact: true })
        .waitFor();
      await contains(consoleMetrics(page), "Leituras: 1");
    },
  );
  add(
    {
      name: "console/access/revoked-during-mutation",
      fixture: "console",
      tags: ["console", "console-invites"],
    },
    async ({ page, goto }) => {
      await goto({ mutation: "ACTION_FORBIDDEN" });
      await createInvitation(page);
      await page.getByRole("heading", { name: "Acesso indisponível", exact: true }).waitFor();
      assert.equal(await page.getByRole("dialog").count(), 0);
      assert.equal(await button(page, "Novo gabinete").count(), 0);
    },
  );
  add(
    { name: "console/catalog/retry", fixture: "console", tags: ["console", "console-invites"] },
    async ({ page, goto }) => {
      await goto({ scenario: "catalog-error" });
      await button(page, "Novo gabinete").click();
      await button(page, "Recarregar catálogo").waitFor();
      assert.equal(await field(page, "Parlamentar").isEnabled(), false);
      await button(page, "Recarregar catálogo").click();
      await field(page, "Parlamentar").selectOption("900101");
      assert.ok(await button(page, "Revisar convite").isEnabled());
    },
  );
  for (const [mutation, message] of [
    ["OFFICIAL_IDENTITY_UNAVAILABLE", "não pôde ser confirmada"],
    ["OFFICIAL_IDENTITY_ALREADY_BOUND", "já possui um gabinete"],
    ["IDEMPOTENCY_CONFLICT", "já foi usada com outros dados"],
  ])
    add(
      {
        name: `console/invites/${mutation}`,
        fixture: "console",
        tags: ["console", "console-invites"],
      },
      async ({ page, goto }) => {
        await goto({ mutation });
        await createInvitation(page);
        await contains(page.getByRole("alert"), message);
        assert.equal(await button(page, "Criar convite").isEnabled(), false);
        await contains(consoleMetrics(page), "Mutações: 1");
      },
    );
  add(
    {
      name: "console/invites/reissue-and-revoke",
      fixture: "console",
      tags: ["console", "console-invites"],
    },
    async ({ page, goto }) => {
      await goto();
      await openDetails(page);
      await button(page, "Reemitir convite").click();
      await contains(page.getByRole("dialog"), "mesmo destinatário");
      await field(page, "Validade em horas").fill("24");
      await button(page, "Confirmar reemissão").click();
      await button(page, "Copiar link de ativação").waitFor();
      await closeStable(page, "conclude");
      await openDetails(page);
      assert.equal(await button(page, "Copiar link de ativação").count(), 0);
      await button(page, "Revogar convite").click();
      await contains(page.getByRole("dialog"), "histórico do convite será preservado");
      await button(page, "Confirmar revogação").click();
      await page.getByRole("heading", { name: "Convite revogado.", exact: true }).waitFor();
      await closeStable(page, "conclude");
      await openDetails(page, "Gabinete Aurora", "Revogado");
      assert.equal(await button(page, "Revogar convite").count(), 0);
      await contains(page.getByRole("dialog"), "Em implantação");
    },
  );
  for (const mutation of ["REVISION_CONFLICT", "INVITATION_UNAVAILABLE"])
    add(
      {
        name: `console/invites/${mutation}`,
        fixture: "console",
        tags: ["console", "console-invites"],
      },
      async ({ page, goto }) => {
        await goto({ mutation });
        await openDetails(page);
        await button(page, "Reemitir convite").click();
        await button(page, "Confirmar reemissão").click();
        await page.getByRole("alert").waitFor();
        assert.equal(await button(page, "Confirmar reemissão").count(), 0);
        await button(page, "Recarregar detalhes").click();
        await page.getByText("Pendente de aceite", { exact: true }).waitFor();
        await contains(consoleMetrics(page), "Mutações: 1");
      },
    );
  for (const outcome of ["uncertain-unknown", "uncertain-completed"])
    add(
      {
        name: `console/invites/${outcome}`,
        fixture: "console",
        tags: ["console", "console-invites"],
      },
      async ({ page, goto }) => {
        await goto({ mutation: outcome });
        await createInvitation(page);
        await page.getByRole("heading", { name: "Consultar resultado", exact: true }).waitFor();
        assert.ok((await field(page, "Referência da operação").getAttribute("readonly")) !== null);
        const id = await field(page, "Referência da operação").inputValue();
        await button(page, "Consultar resultado").click();
        if (outcome === "uncertain-unknown") {
          await button(page, "Consultar novamente").waitFor();
          await contains(page.getByRole("dialog"), "não significa falha definitiva");
          await button(page, "Consultar novamente").click();
          await contains(consoleMetrics(page), "Consultas: 2");
          assert.equal(await field(page, "Referência da operação").inputValue(), id);
        } else await page.getByText("Operação confirmada.", { exact: true }).waitFor();
        assert.equal(await button(page, "Copiar link de ativação").count(), 0);
        await contains(consoleMetrics(page), "Mutações: 1");
        await closeStable(page);
        assert.equal(
          await button(page, "Novo gabinete").isEnabled(),
          outcome === "uncertain-completed",
        );
      },
    );
  add(
    { name: "console/invites/busy", fixture: "console", tags: ["console", "console-invites"] },
    async ({ page, goto }) => {
      await goto({ mutation: "busy" });
      await createInvitation(page);
      await button(page, "Criando…").waitFor();
      assert.equal(await button(page, "Criando…").isEnabled(), false);
      assert.equal(await button(page, "Fechar painel").isEnabled(), false);
      await contains(consoleMetrics(page), "Mutações: 1");
    },
  );
  for (const scenario of ["detail-loading", "detail-error"])
    add(
      { name: `console/${scenario}`, fixture: "console", tags: ["console", "console-list"] },
      async ({ page, goto }) => {
        await goto({ scenario });
        await button(page, "Ver detalhes de Gabinete Aurora").click();
        if (scenario === "detail-loading")
          await page.getByText("Consultando convite…", { exact: true }).waitFor();
        else {
          await page.getByRole("alert").waitFor();
          await button(page, "Recarregar detalhes").waitFor();
        }
        assert.equal(await button(page, "Reemitir convite").count(), 0);
      },
    );
}
