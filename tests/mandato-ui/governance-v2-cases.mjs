import assert from "node:assert/strict";
import { matrix, field, button, contains, assertNoOverflow } from "./actions.mjs";
const heading = (p, n) => p.getByRole("heading", { name: n, exact: true }).waitFor();
async function area(page, id, mobile) {
  if (mobile) await field(page, "Área do Mandato").selectOption(id);
  else
    await page
      .getByRole("navigation", { name: "Áreas do Mandato" })
      .getByRole("link", {
        name: {
          office: "Gestão do Gabinete",
          legislative: "Legislativo",
          budget: "Orçamento",
          political: "Atuação Política",
        }[id],
        exact: true,
      })
      .click();
}
async function close(page) {
  await button(page, "Fechar janela").click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
}
export function registerGovernanceV2Cases(add) {
  add(
    { name: 'governance-v2/operational-navigation', fixture: 'governance-v2', tags: ['governance-v2'] },
    async ({ page, goto }) => {
      await goto({ scenario: 'name-a', operational: '1' }, '/emendas/consulta');
      await heading(page, 'Consulta de emendas');
      assert.deepEqual(await field(page, 'Módulo').getByRole('option').allTextContents(), ['Orçamento', 'Atuação Política']);
      await field(page, 'Módulo').selectOption('political');
      await heading(page, 'Portaria');
      assert.equal(new URL(page.url()).pathname, '/eventos/portaria');
      await page.goBack();
      await heading(page, 'Consulta de emendas');
      await goto({ scenario: 'budget-dashboard-only', operational: '1' }, '/emendas/consulta');
      await heading(page, 'Página indisponível');
      assert.equal(await page.getByRole('heading', { name: 'Consulta de emendas', exact: true }).count(), 0);
      await goto({ operational: '1' }, '/agenda');
      await heading(page, 'Agenda e eventos');
      assert.equal(new URL(page.url()).pathname, '/eventos');
    },
  );
  for (const variant of matrix) {
    add(
      {
        ...variant,
        name: `governance-v2/shell/${variant.name}`,
        fixture: "governance-v2",
        tags: ["governance-v2", "mandate-shell-v2"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/gabinete/equipe");
        await heading(page, "Pessoas, perfis e responsabilidades.");
        await button(page, variant.theme).click();
        const mobile = variant.name.startsWith("mobile");
        if (mobile) {
          assert.deepEqual(
            await field(page, "Área do Mandato").getByRole("option").allTextContents(),
            [
              "Selecione uma área",
              "Gestão do Gabinete",
              "Legislativo",
              "Orçamento",
              "Atuação Política",
            ],
          );
        } else {
          assert.deepEqual(
            await page
              .getByRole("navigation", { name: "Áreas do Mandato" })
              .getByRole("link")
              .allTextContents(),
            ["Gestão do Gabinete", "Legislativo", "Orçamento", "Atuação Política"],
          );
        }
        await assertNoOverflow(page);
        await shot("mandate-shell");
        await area(page, "budget", mobile);
        await heading(page, "Dashboard executivo");
        if (mobile) await button(page, "Menu da área").click();
        await page
          .getByRole("navigation", { name: "Menu de Orçamento", exact: true })
          .getByRole("link", { name: "Consulta de emendas", exact: true })
          .click();
        await heading(page, "Consulta de emendas");
        assert.ok(page.url().endsWith("/emendas/consulta"));
        await page.reload();
        await heading(page, "Consulta de emendas");
        await page.goBack();
        await heading(page, "Dashboard executivo");
        await page.goForward();
        await heading(page, "Consulta de emendas");
        await assertNoOverflow(page);
      },
    );
    add(
      {
        ...variant,
        name: `governance-v2/profiles/${variant.name}`,
        fixture: "governance-v2",
        tags: ["governance-v2", "profiles-v2"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/gabinete/equipe");
        await heading(page, "Pessoas, perfis e responsabilidades.");
        await button(page, variant.theme).click();
        await button(page, "Criar perfil").click();
        await field(page, "Nome do perfil").fill("Articulação e orçamento");
        await page.getByRole("checkbox", { name: /Consultar emendas/ }).check();
        await page.getByRole("checkbox", { name: /Registrar check-in/ }).check();
        await shot("profile-actions");
        await button(page, "Salvar perfil").click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await button(page, "Abrir perfil Articulação e orçamento").click();
        assert.equal(
          await page.getByRole("checkbox", { name: /Consultar emendas/ }).isChecked(),
          true,
        );
        await field(page, "Nome do perfil").fill("Apoio territorial");
        await button(page, "Salvar perfil").click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await button(page, "Abrir perfil Apoio territorial").click();
        await page
          .getByRole("checkbox", { name: "Confirmo o pedido de arquivo", exact: true })
          .check();
        await button(page, "Arquivar perfil").click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await field(page, "Estado dos perfis").selectOption("archived");
        await button(page, "Abrir perfil Apoio territorial").click();
        assert.equal(await button(page, "Salvar perfil").count(), 0);
        await close(page);
        await assertNoOverflow(page);
      },
    );
  }
  add(
    {
      name: "governance-v2/combined-and-profile-name-independent",
      fixture: "governance-v2",
      tags: ["governance-v2"],
    },
    async ({ page, goto }) => {
      let labels = [];
      for (const scenario of ["name-a", "name-b"]) {
        await goto({ scenario }, "/emendas/consulta");
        await heading(page, "Consulta de emendas");
        const current = await page
          .getByRole("navigation", { name: "Áreas do Mandato" })
          .getByRole("link")
          .allTextContents();
        assert.deepEqual(current, ["Orçamento", "Atuação Política"]);
        if (labels.length) assert.deepEqual(current, labels);
        labels = current;
        assert.equal(
          await page.getByText("Exportação autorizada na projeção", { exact: false }).count(),
          0,
        );
        await page
          .getByRole("navigation", { name: "Áreas do Mandato" })
          .getByRole("link", { name: "Atuação Política", exact: true })
          .click();
        await heading(page, "Portaria");
        assert.deepEqual(
          await page
            .getByRole("navigation", { name: "Menu de Atuação Política", exact: true })
            .getByRole("link")
            .allTextContents(),
          ["Portaria"],
        );
      }
    },
  );
  add(
    {
      name: "governance-v2/single-none-unknown-direct",
      fixture: "governance-v2",
      tags: ["governance-v2"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "single" }, "/");
      await heading(page, "Consulta de emendas");
      assert.equal(new URL(page.url()).pathname, "/emendas/consulta");
      await goto({ scenario: "budget-dashboard-only" }, "/emendas/consulta");
      await heading(page, "Página indisponível");
      assert.equal(await page.getByRole("heading", { name: "Consulta de emendas", exact: true }).count(), 0);
      await goto({ scenario: "single" }, "/emendas/consulta/detalhe");
      await heading(page, "Consulta de emendas");
      assert.equal(await page.getByRole("navigation", { name: "Áreas do Mandato" }).count(), 0);
      await goto({ scenario: "single" }, "/gabinete/equipe");
      await heading(page, "Página indisponível");
      await page
        .getByRole("navigation", { name: "Áreas do Mandato" })
        .getByRole("link", { name: "Orçamento", exact: true })
        .click();
      await heading(page, "Consulta de emendas");
      for (const scenario of ["none", "unknown"]) {
        await goto({ scenario }, "/emendas/consulta");
        await heading(page, "Nenhum destino disponível");
        assert.equal(await page.getByRole("navigation", { name: "Áreas do Mandato" }).count(), 0);
      }
    },
  );
  add(
    {
      name: "governance-v2/revoke-failure-late-response",
      fixture: "governance-v2",
      tags: ["governance-v2"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "slow" }, "/emendas/consulta");
      await button(page, "Manter uma área").click();
      await heading(page, "Consulta de emendas");
      await page.waitForTimeout(800);
      assert.equal(await page.getByRole("navigation", { name: "Áreas do Mandato" }).count(), 0);
      await button(page, "Revogar C02 v2").click();
      await heading(page, "Acesso não confirmado");
      assert.equal(
        await page.getByRole("heading", { name: "Consulta de emendas", exact: true }).count(),
        0,
      );
      await goto({}, "/gabinete/equipe");
      await heading(page, "Pessoas, perfis e responsabilidades.");
      await button(page, "Falhar revalidação").click();
      await heading(page, "Acesso não confirmado");
      assert.equal(await button(page, "Criar perfil").count(), 0);
    },
  );
  add(
    { name: "governance-v2/keyboard", fixture: "governance-v2", tags: ["governance-v2"] },
    async ({ page, goto }) => {
      await goto({}, "/gabinete/equipe");
      await heading(page, "Pessoas, perfis e responsabilidades.");
      const link = page
        .getByRole("navigation", { name: "Áreas do Mandato" })
        .getByRole("link", { name: "Legislativo", exact: true });
      await link.focus();
      await link.press("Enter");
      await heading(page, "Produção e tramitação");
    },
  );
  for (const [scenario, name, message] of [
    ["", "Perfil em uso", "membros ativos ou convites pendentes"],
    ["conflict", "Analista do gabinete", "A revisão mudou"],
  ])
    add(
      {
        name: `governance-v2/errors/${scenario || "profile-in-use"}`,
        fixture: "governance-v2",
        tags: ["governance-v2", "profiles-v2"],
      },
      async ({ page, goto }) => {
        await goto({ scenario }, "/gabinete/equipe");
        await button(page, `Abrir perfil ${name}`).click();
        if (scenario) {
          await field(page, "Nome do perfil").fill("Nome atualizado");
          await button(page, "Salvar perfil").click();
        } else {
          await page
            .getByRole("checkbox", { name: "Confirmo o pedido de arquivo", exact: true })
            .check();
          await button(page, "Arquivar perfil").click();
        }
        await contains(page.getByRole("dialog"), message);
      },
    );
  add(
    {
      name: "governance-v2/protected-readonly-name-conflict",
      fixture: "governance-v2",
      tags: ["governance-v2", "profiles-v2"],
    },
    async ({ page, goto }) => {
      await goto({}, "/gabinete/equipe");
      await button(page, "Abrir perfil Gestor de sistema").click();
      assert.equal(await button(page, "Salvar perfil").count(), 0);
      assert.equal(await button(page, "Arquivar perfil").count(), 0);
      await close(page);
      await button(page, "Criar perfil").click();
      await field(page, "Nome do perfil").fill("ANALISTA DO GABINETE");
      await button(page, "Salvar perfil").click();
      await contains(page.getByRole("dialog"), "Já existe um perfil ativo");
      await close(page);
      await goto({ scenario: "readonly" }, "/gabinete/equipe");
      await heading(page, "Pessoas, perfis e responsabilidades.");
      assert.equal(await button(page, "Criar perfil").count(), 0);
      await button(page, "Abrir perfil Analista do gabinete").click();
      assert.equal(await button(page, "Salvar perfil").count(), 0);
    },
  );
  add(
    {
      name: "governance-v2/uncertain-no-v1-fallback",
      fixture: "governance-v2",
      tags: ["governance-v2", "profiles-v2"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "uncertain" }, "/gabinete/equipe");
      await button(page, "Criar perfil").click();
      await field(page, "Nome do perfil").fill("Operação incerta");
      await button(page, "Salvar perfil").click();
      await close(page);
      await heading(page, "Gravação sem confirmação");
      assert.equal(await button(page, "Criar perfil").isDisabled(), true);
      const calls = await page.evaluate(() => window.__mandatoV2Calls);
      assert.ok(calls.every((q) => q.version === 2 && !("tenantId" in q)));
      assert.equal(calls.filter((q) => q.action === "createProfile").length, 1);
    },
  );
}
