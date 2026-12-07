import assert from "node:assert/strict";
import {
  matrix,
  button,
  field,
  contains,
  centerDialog,
  assertNoOverflow,
  poll,
} from "./actions.mjs";
const heading = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor();
const close = async (page) => {
  await button(page, "Fechar janela").click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
};
export function registerWorkbenchCases(add) {
  for (const variant of matrix) {
    add(
      {
        ...variant,
        name: `workbench/drafts/${variant.name}`,
        fixture: "legislative",
        tags: ["workbench", "drafts"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/propostas/minutas");
        await button(page, variant.theme).click();
        await button(page, "Abrir minuta").first().waitFor();
        await assertNoOverflow(page);
        await shot("drafts");
        await button(page, "Próxima página de minutas").click();
        await poll(
          async () => (await button(page, "Abrir minuta").count()) === 3,
          "Draft pagination",
        );
        await button(page, "Página anterior de minutas").click();
        await button(page, "Nova minuta").click();
        await page.getByRole("dialog").waitFor();
        await centerDialog(page);
        await field(page, "Título da minuta").fill("Minuta sintética de teste");
        await field(page, "Texto da minuta").fill(
          "Texto <script>window.injection=true</script>\nOutro parágrafo.",
        );
        await button(page, "Salvar versão").click();
        await contains(page.getByRole("dialog"), "Revisão atual: 1");
        await field(page, "Texto da minuta").fill("Segunda versão preservada.");
        await button(page, "Salvar versão").click();
        await contains(page.getByRole("dialog"), "Revisão atual: 2");
        await button(page, "Ver versões").click();
        await button(page, "Ler versão 1").click();
        await contains(page.getByRole("dialog"), "<script>");
        assert.equal(await page.evaluate(() => window.injection), undefined);
        await shot("draft-history");
        await close(page);
        await page
          .getByRole("combobox", { name: "Filtrar minutas", exact: true })
          .selectOption("review");
        await contains(page.locator(".mp-work-grid"), "Em revisão");
        await assertNoOverflow(page);
      },
    );
    add(
      {
        ...variant,
        name: `workbench/political/${variant.name}`,
        fixture: "legislative",
        tags: ["workbench", "political"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/liderancas");
        await button(page, variant.theme).click();
        await button(page, "Abrir perfil").first().waitFor();
        await assertNoOverflow(page);
        await shot("leaders");
        await button(page, "Abrir perfil").first().click();
        await page.getByRole("dialog").waitFor();
        await field(page, "Nome da liderança").fill("Liderança sintética atualizada");
        await button(page, "Salvar perfil").click();
        await contains(page.getByRole("dialog"), "Revisão compartilhada do perfil: 1");
        await button(page, "Anotações").click();
        await field(page, "Anotação interna").fill("Nota de gabinete <b>literal</b>");
        await button(page, "Adicionar anotação").click();
        await contains(page.getByRole("dialog"), "Revisão compartilhada do perfil: 2");
        await contains(page.getByRole("dialog"), "Nota de gabinete <b>literal</b>");
        await button(page, "Visitas").click();
        await field(page, "Assunto").fill("Visita administrativa");
        await field(page, "Registro interno").fill(
          "Reunião de acompanhamento, sem confirmação de entrega.",
        );
        await field(page, "Data da visita").fill("2026-12-15");
        await button(page, "Salvar registro").click();
        await contains(page.getByRole("dialog"), "Revisão compartilhada do perfil: 3");
        await contains(page.getByRole("dialog"), "Visita administrativa");
        await shot("leader-records");
        await close(page);
        await assertNoOverflow(page);
      },
    );
    add(
      {
        ...variant,
        name: `workbench/events/${variant.name}`,
        fixture: "legislative",
        tags: ["workbench", "events"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/eventos");
        await button(page, variant.theme).click();
        await button(page, "Abrir evento").first().waitFor();
        await assertNoOverflow(page);
        await shot("events");
        await button(page, "Abrir evento").first().click();
        await page.getByRole("dialog").waitFor();
        await button(page, "Inscrições").click();
        await button(page, "Registrar check-in").first().waitFor();
        await button(page, "Registrar check-in").first().click();
        await button(page, "Check-in confirmado").waitFor();
        await page
          .getByRole("checkbox", {
            name: "Selecionar Participante de exemplo 1 para aviso",
            exact: true,
          })
          .check();
        await button(page, "Preparar aviso").click();
        await contains(page.getByRole("dialog"), "Aviso preparado");
        await contains(page.getByRole("dialog"), "Transporte: não configurado");
        await button(page, "Cancelar preparação").click();
        await contains(page.getByRole("dialog"), "Preparação cancelada");
        await shot("event-registration");
        await close(page);
      },
    );
    add(
      {
        ...variant,
        name: `workbench/briefs/${variant.name}`,
        fixture: "legislative",
        tags: ["workbench", "briefs"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/relatorios");
        await button(page, variant.theme).click();
        await button(page, "Gerar resumo factual").click();
        await heading(page, "Resumo factual");
        await contains(page.locator("main"), "sem cálculo por IA");
        await button(page, "Salvar relatório imutável").click();
        await heading(page, "Relatório salvo");
        await button(page, "Baixar relatório").waitFor();
        const downloadEvent = page.waitForEvent("download");
        await button(page, "Baixar relatório").click();
        const download = await downloadEvent;
        assert.ok(download.suggestedFilename().endsWith(".txt"));
        await contains(page.locator("main"), "Arquivo verificado");
        await button(page, "Preparar arquivo em segundo plano").click();
        await contains(page.locator("main"), "Arquivo: na fila");
        await button(page, "Cancelar exportação").click();
        await contains(page.locator("main"), "Arquivo: cancelado");
        await shot("reports");
        await assertNoOverflow(page);
      },
    );
  }
  add(
    {
      name: "workbench/monitors/baseline-and-edit",
      fixture: "legislative",
      tags: ["workbench", "monitors"],
    },
    async ({ page, goto, shot }) => {
      await goto({}, "/propostas/monitores");
      await button(page, "Novo monitor").click();
      await field(page, "Tema monitorado").fill("Saúde pública municipal");
      await button(page, "Salvar monitor").click();
      await contains(page.getByRole("dialog"), "Configuração salva");
      await button(page, "Consultar tema agora").click();
      await contains(page.getByRole("dialog"), "0 eventos internos");
      await button(page, "Ver alterações do tema").click();
      assert.equal(await page.locator(".mp-work-timeline li").count(), 0);
      await shot("monitor-baseline");
      await close(page);
    },
  );
  add(
    {
      name: "workbench/reception/minimal-projection-and-grants",
      fixture: "legislative",
      tags: ["workbench", "political"],
    },
    async ({ page, goto, shot }) => {
      await goto({ scenario: "reception-only" }, "/recepcao");
      await button(page, "Iniciar atendimento").first().waitFor();
      assert.equal(await page.getByRole("link", { name: "Lideranças", exact: true }).count(), 0);
      await button(page, "Iniciar atendimento").first().click();
      await button(page, "Registrar espera").click();
      await contains(page.getByRole("dialog"), "Alteração confirmada");
      await close(page);
      await contains(page.locator("main"), "aguardando");
      await shot("reception");
      const audit = await page.evaluate(() => window.__mandatoContractAudit);
      assert.ok(
        audit.every((r) =>
          ["listReception", "listAttendance", "createAttendance"].includes(r.input.action),
        ),
      );
      await goto({ scenario: "reception-only" }, "/liderancas");
      await heading(page, "Acesso protegido");
    },
  );
  add(
    {
      name: "workbench/events/public-consents-and-withdrawal",
      fixture: "legislative",
      tags: ["workbench", "events"],
    },
    async ({ page, goto, shot }) => {
      await goto({}, "/eventos");
      await button(page, "Abrir evento").first().click();
      await button(page, "Gerar convite de inscrição").click();
      await page.getByRole("link", { name: "Abrir formulário do convite", exact: true }).click();
      await field(page, "Seu nome").fill("Inscrição sintética");
      assert.equal(await page.getByRole("checkbox").count(), 4);
      assert.equal(await page.getByRole("checkbox").nth(1).isChecked(), false);
      await page.getByRole("checkbox").first().check();
      await button(page, "Confirmar inscrição").click();
      await contains(page.locator("main"), "Inscrição registrada na prévia");
      await button(page, "Revogar autorizações opcionais").click();
      await contains(page.locator("main"), "Autorizações opcionais revogadas");
      await button(page, "Retirar inscrição").click();
      await contains(page.locator("main"), "Inscrição retirada");
      await shot("public-registration");
    },
  );
  add(
    {
      name: "workbench/coach/insufficient-context-no-model",
      fixture: "legislative",
      tags: ["workbench", "briefs"],
    },
    async ({ page, goto, shot }) => {
      await goto({}, "/coach");
      await button(page, "Priorizar perguntas").click();
      await heading(page, "Perguntas para conferência");
      await contains(page.locator("main"), "Nenhum modelo foi chamado");
      await contains(page.locator("main"), "nenhuma ação executada");
      await shot("coach");
    },
  );
  for (const route of [
    "/propostas/minutas",
    "/propostas/monitores",
    "/liderancas",
    "/eventos",
    "/relatorios",
  ])
    for (const scenario of ["denied", "malformed"])
      add(
        {
          name: `workbench/negative/${route}/${scenario}`,
          fixture: "legislative",
          tags: ["workbench", "workbench-errors"],
        },
        async ({ page, goto }) => {
          await goto({ scenario }, route);
          if (route === "/relatorios") await button(page, "Gerar resumo factual").click();
          await page.getByRole("alert").first().waitFor();
          assert.equal(await page.locator(".mp-work-card").count(), 0);
        },
      );
  add(
    {
      name: "workbench/receipts/uncertain-save-reconciles-once",
      fixture: "legislative",
      tags: ["workbench", "drafts"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "uncertain" }, "/propostas/minutas");
      await button(page, "Nova minuta").click();
      await field(page, "Título da minuta").fill("Operação incerta");
      await field(page, "Texto da minuta").fill("Não duplicar este conteúdo.");
      await button(page, "Salvar versão").click();
      await button(page, "Consultar recibo").waitFor();
      assert.equal(await button(page, "Salvar versão").isDisabled(), true);
      await button(page, "Consultar recibo").click();
      await contains(page.getByRole("dialog"), "Revisão atual: 1");
      const audit = await page.evaluate(() => window.__mandatoContractAudit);
      assert.equal(audit.filter((r) => r.input.action === "saveDraft").length, 1);
      assert.equal(audit.filter((r) => r.input.action === "inspectOperation").length, 1);
    },
  );
  add(
    {
      name: "workbench/scope/revocation-clears-private-modal",
      fixture: "legislative",
      tags: ["workbench", "workbench-errors"],
    },
    async ({ page, goto }) => {
      await goto({}, "/propostas/minutas");
      await button(page, "Abrir minuta").first().click();
      await field(page, "Texto da minuta").waitFor();
      await page.getByRole("dialog").press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await button(page, "Restringir à recepção").click();
      await heading(page, "Acesso protegido");
      assert.equal(await page.locator(".mp-work-card").count(), 0);
      assert.equal(await page.getByRole("dialog").count(), 0);
    },
  );
  add(
    {
      name: "workbench/read-only/no-write-controls",
      fixture: "legislative",
      tags: ["workbench", "workbench-errors"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "read-only" }, "/propostas/minutas");
      await button(page, "Abrir minuta").first().waitFor();
      assert.equal(await button(page, "Nova minuta").count(), 0);
      await button(page, "Abrir minuta").first().click();
      await field(page, "Texto da minuta").waitFor();
      assert.equal(await field(page, "Texto da minuta").isDisabled(), true);
      assert.equal(await button(page, "Salvar versão").count(), 0);
    },
  );
  add(
    {
      name: "workbench/receipts/close-and-reopen-cannot-duplicate",
      fixture: "legislative",
      tags: ["workbench", "drafts"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "uncertain" }, "/propostas/minutas");
      await button(page, "Nova minuta").click();
      await field(page, "Título da minuta").fill("Conciliação entre janelas");
      await field(page, "Texto da minuta").fill("Uma única gravação.");
      await button(page, "Salvar versão").click();
      await button(page, "Consultar recibo").waitFor();
      await close(page);
      await button(page, "Nova minuta").click();
      await field(page, "Título da minuta").fill("Outra minuta");
      await field(page, "Texto da minuta").fill("Não enviar antes da conciliação.");
      await button(page, "Salvar versão").click();
      await contains(page.getByRole("dialog"), "não permitem esta ação");
      assert.equal(
        (await page.evaluate(() => window.__mandatoContractAudit)).filter(
          (r) => r.input.action === "saveDraft",
        ).length,
        1,
      );
      await close(page);
      await button(page, "Conciliar operação pendente").click();
      await page
        .getByRole("heading", { name: "Uma gravação precisa ser conciliada", exact: true })
        .waitFor({ state: "detached" });
    },
  );
  add(
    {
      name: "workbench/receipts/reload-unknown-remains-blocked",
      fixture: "legislative",
      tags: ["workbench", "drafts"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "uncertain" }, "/propostas/minutas");
      await button(page, "Nova minuta").click();
      await field(page, "Título da minuta").fill("Recibo sem corpo no navegador");
      await field(page, "Texto da minuta").fill("Conteúdo privado sintético.");
      await button(page, "Salvar versão").click();
      await button(page, "Consultar recibo").waitFor();
      const storage = await page.evaluate(() =>
        JSON.stringify(
          Object.fromEntries(
            Object.entries(sessionStorage).filter(([k]) => k.startsWith("mandato-unconfirmed:")),
          ),
        ),
      );
      assert.ok(storage.includes("operationId"));
      assert.ok(!storage.includes("Conteúdo privado"));
      await page.reload();
      await button(page, "Conciliar operação pendente").click();
      await contains(page.locator("main"), "Resultado ainda não confirmado");
      await button(page, "Nova minuta").click();
      await field(page, "Título da minuta").fill("Nova gravação bloqueada");
      await field(page, "Texto da minuta").fill("Texto");
      await button(page, "Salvar versão").click();
      assert.equal(
        (await page.evaluate(() => window.__mandatoContractAudit)).filter(
          (r) => r.input.action === "saveDraft",
        ).length,
        0,
      );
    },
  );
  add(
    {
      name: "workbench/political/demand-resolution-and-version",
      fixture: "legislative",
      tags: ["workbench", "political"],
    },
    async ({ page, goto }) => {
      await goto({}, "/liderancas");
      await button(page, "Abrir perfil").first().click();
      await button(page, "Demandas").click();
      await field(page, "Assunto").fill("Demanda administrativa");
      await field(page, "Registro interno").fill("Conferir resposta do órgão.");
      await field(page, "Estado").selectOption("closed");
      await field(page, "Resolução").fill("Resposta registrada, sem presumir entrega.");
      await button(page, "Salvar registro").click();
      await contains(page.getByRole("dialog"), "Resposta registrada, sem presumir entrega.");
      await button(page, "Histórico do registro").click();
      await contains(page.locator(".mp-work-timeline"), "Revisão 1");
      await button(page, "Editar registro").click();
      await field(page, "Estado").selectOption("open");
      await button(page, "Salvar registro").click();
      await contains(page.getByRole("dialog"), "Revisão compartilhada do perfil: 2");
    },
  );
  add(
    {
      name: "workbench/events/private-photo-and-public-policy",
      fixture: "legislative",
      tags: ["workbench", "events"],
    },
    async ({ page, goto }) => {
      await goto({}, "/eventos");
      await button(page, "Abrir evento").first().click();
      await field(page, "Permitir inscrição pública").uncheck();
      await button(page, "Salvar evento").click();
      await contains(page.getByRole("dialog"), "Alteração confirmada");
      await close(page);
      await button(page, "Abrir evento").first().click();
      assert.equal(await field(page, "Permitir inscrição pública").isChecked(), false);
      await button(page, "Acervo").click();
      const file = page.locator("input[type=file]");
      await file.setInputFiles({
        name: "invalid.png",
        mimeType: "image/png",
        buffer: Buffer.from("invalid"),
      });
      await button(page, "Adicionar foto ao acervo").click();
      await contains(page.getByRole("dialog"), "Escolha JPEG ou PNG válido");
      await file.setInputFiles({
        name: "synthetic.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jK1sAAAAASUVORK5CYII=",
          "base64",
        ),
      });
      await button(page, "Adicionar foto ao acervo").click();
      await button(page, "Solicitar link privado").waitFor();
      await button(page, "Solicitar link privado").click();
      await contains(page.getByRole("dialog"), "Não foi possível confirmar");
      assert.equal(await page.getByRole("link", { name: /Baixar foto/ }).count(), 0);
    },
  );
}
