import assert from "node:assert/strict";
import { matrix, field, button, contains, assertNoOverflow } from "./actions.mjs";
import { createGovernanceV2Fixture } from "../helpers/mandato-governance-v2-service.mjs";
const heading = (p, n) => p.getByRole("heading", { name: n, exact: true }).waitFor();
const close = async (p) => {
  await button(p, "Fechar janela").click();
  await p.getByRole("dialog").waitFor({ state: "detached" });
};
async function openTeam(page) {
  const b = button(page, "Equipe e atribuições");
  await b.click();
  await button(page, "Ver membro Assessora Aurora").waitFor();
}
async function service(page, scenario) {
  const backend = createGovernanceV2Fixture(scenario);
  await page.route("**/__fixture/v2", async (route) => {
    try {
      const data = await backend.source.request(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data }),
      });
    } catch (error) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: error.code, details: error.details } }),
      });
    }
  });
  return backend;
}
export function registerTeamV2Cases(add) {
  for (const variant of matrix)
    add(
      {
        ...variant,
        name: `team-v2/assignment/${variant.name}`,
        fixture: "governance-v2",
        tags: ["governance-v2", "team-v2"],
      },
      async ({ page, goto, shot }) => {
        await goto({}, "/gabinete/equipe");
        await heading(page, "Pessoas, perfis e responsabilidades.");
        await button(page, variant.theme).click();
        await openTeam(page);
        await button(page, "Carregar mais membros").click();
        await button(page, "Ver membro Seu cadastro").waitFor();
        await button(page, "Ver membro Seu cadastro").click();
        await contains(
          page.getByRole("dialog"),
          "Suas próprias atribuições não podem ser alteradas",
        );
        assert.equal(await button(page, "Salvar atribuição").count(), 0);
        await close(page);
        await button(page, "Ver membro Assessor Boreal").click();
        await contains(page.getByRole("dialog"), "Membro inativo");
        assert.equal(await button(page, "Salvar atribuição").count(), 0);
        await close(page);
        await button(page, "Ver membro Assessora Aurora").click();
        await page.getByRole("checkbox", { name: "Analista do gabinete", exact: true }).uncheck();
        await page.getByRole("checkbox", { name: "Plantão parlamentar", exact: true }).check();
        assert.equal(
          await page.getByRole("checkbox", { name: /Perfil atual 1/ }).isDisabled(),
          true,
        );
        await shot("member-assignment");
        await button(page, "Salvar atribuição").click();
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await button(page, "Ver membro Assessora Aurora").click();
        await contains(page.getByRole("dialog"), "revisão 2");
        assert.equal(
          await page
            .getByRole("checkbox", { name: "Plantão parlamentar", exact: true })
            .isChecked(),
          true,
        );
        const q = (await page.evaluate(() => window.__mandatoV2Calls)).find(
          (q) => q.action === "assignProfiles",
        );
        assert.deepEqual(q.profileIds, ["custom-b", "custom-fixed"]);
        assert.equal(q.expectedRevision, 1);
        await close(page);
        await assertNoOverflow(page);
      },
    );
  add(
    {
      name: "team-v2/distinct-read-and-assign-grants",
      fixture: "governance-v2",
      tags: ["governance-v2", "team-v2"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "team-readonly" }, "/gabinete/equipe");
      await button(page, "Ver membro Assessora Aurora").click();
      await contains(page.getByRole("dialog"), "sem permissão para atribuir perfis");
      assert.equal(await button(page, "Salvar atribuição").count(), 0);
      await close(page);
      await goto({ scenario: "team-assign" }, "/gabinete/equipe");
      assert.equal(await button(page, "Perfis do gabinete").count(), 0);
      await button(page, "Ver membro Assessora Aurora").click();
      await button(page, "Salvar atribuição").waitFor();
      const calls = await page.evaluate(() => window.__mandatoV2Calls);
      assert.ok(
        !calls.some((q) => q.action === "listProfiles" || q.action === "listPermissionCatalog"),
      );
    },
  );
  add(
    {
      name: "team-v2/coherent-generations-and-conflict",
      fixture: "governance-v2",
      tags: ["governance-v2", "team-v2"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "generation-mismatch" }, "/gabinete/equipe");
      await openTeam(page);
      await button(page, "Ver membro Assessora Aurora").click();
      await button(page, "Salvar atribuição").waitFor();
      await button(page, "Salvar atribuição").click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
      const calls = await page.evaluate(() => window.__mandatoV2Calls);
      const q = calls.find((q) => q.action === "assignProfiles");
      assert.equal(q.expectedPolicyRevision, 2);
      assert.ok(calls.filter((q) => q.action === "getMember").length >= 2);
      await goto({ scenario: "conflict" }, "/gabinete/equipe");
      await openTeam(page);
      await button(page, "Ver membro Assessora Aurora").click();
      await button(page, "Salvar atribuição").click();
      await contains(page.getByRole("dialog"), "A revisão mudou");
      assert.equal(await button(page, "Salvar atribuição").isDisabled(), true);
      await button(page, "Reler membro e perfis").click();
      await button(page, "Salvar atribuição").waitFor({ state: "visible" });
      assert.equal(await button(page, "Salvar atribuição").isDisabled(), false);
    },
  );
  add(
    {
      name: "team-v2/pagination-conflict-and-revocation",
      fixture: "governance-v2",
      tags: ["governance-v2", "team-v2"],
    },
    async ({ page, goto }) => {
      const backend = await service(page, "");
      await goto({ "remote-fixture": 1 }, "/gabinete/equipe");
      await openTeam(page);
      backend.setMode("");
      await button(page, "Carregar mais membros").click();
      await page.getByRole("alert").waitFor();
      assert.equal(await button(page, "Ver membro Assessora Aurora").count(), 0);
      await button(page, "Atualizar equipe").click();
      await button(page, "Ver membro Assessora Aurora").click();
      await button(page, "Salvar atribuição").waitFor();
      backend.revoke();
      await button(page, "Reler membro e perfis").click();
      await heading(page, "Acesso não confirmado");
      assert.equal(await page.getByRole("dialog").count(), 0);
    },
  );
  for (const kind of ["profile", "member"])
    add(
      {
        name: `receipts-v2/reload-${kind}-historical`,
        fixture: "governance-v2",
        tags: ["governance-v2", "receipts-v2"],
      },
      async ({ page, goto, shot }) => {
        const backend = await service(page, "uncertain");
        await goto({ "remote-fixture": 1 }, "/gabinete/equipe");
        if (kind === "profile") {
          await button(page, "Criar perfil").click();
          await field(page, "Nome do perfil").fill("Perfil após conciliação");
          await button(page, "Salvar perfil").click();
        } else {
          await openTeam(page);
          await button(page, "Ver membro Assessora Aurora").click();
          await page.getByRole("checkbox", { name: "Plantão parlamentar", exact: true }).check();
          await button(page, "Salvar atribuição").click();
        }
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Consultar recibo v2", exact: true })
          .waitFor({ state: "visible" });
        // The pending control renders from session state before the original
        // Callable response finishes its uncertain path. Wait for that request
        // to settle before advancing policyRevision in the fixture.
        await page.waitForFunction(() =>
          [...document.querySelectorAll('button')].some((button) =>
            button.textContent?.trim() === "Consultar recibo v2" && !button.disabled,
          ),
        );
        const ids = await page.evaluate(() =>
          Object.fromEntries(
            Object.entries(sessionStorage).filter(([k]) => k.startsWith("team-v2-pending:")),
          ),
        );
        assert.equal(Object.keys(ids).length, 1);
        const operationId = Object.values(ids)[0];
        assert.match(operationId, /^[a-f0-9-]{36}$/);
        if(kind==='profile'){
          backend.setMode('');const rows=await backend.source.request({version:2,action:'listProfiles'});const original=rows.items.find(p=>p.name==='Perfil após conciliação');const current=await backend.source.request({version:2,action:'getProfile',profileId:original.id});
          await backend.source.request({version:2,action:'updateProfile',profileId:original.id,name:'Perfil após conciliação · atual',permissionIds:[],expectedRevision:current.profile.revision,expectedPolicyRevision:current.policyRevision,operationId:crypto.randomUUID()});
        }
        await page.reload();
        await button(page, "Consultar recibo v2").click();
        await page
          .getByRole("heading", { name: "Gravação sem confirmação", exact: true })
          .waitFor({ state: "detached" });
        assert.equal(
          backend.calls.filter((q) => ["createProfile", "assignProfiles"].includes(q.action))
            .length,
          1,
        );
        assert.equal(
          backend.calls.filter(
            (q) => q.action === "inspectOperation" && q.operationId === operationId,
          ).length,
          1,
        );
        assert.equal(
          await page.evaluate(() =>
            Object.keys(sessionStorage).some((k) => k.startsWith("team-v2-pending:")),
          ),
          false,
        );
        if (kind === "profile") {
          await button(page, "Abrir perfil Perfil após conciliação · atual").click();
          assert.equal(
            await field(page, "Nome do perfil").inputValue(),
            "Perfil após conciliação · atual",
          );
        } else {
          await button(page, "Ver membro Assessora Aurora").click();
          await contains(page.getByRole("dialog"), "revisão 2");
          assert.equal(
            await page
              .getByRole("checkbox", { name: "Plantão parlamentar", exact: true })
              .isChecked(),
            true,
          );
        }
        await shot("reconciled");
      },
    );
  add(
    {
      name: "receipts-v2/unknown-error-denied-remain-pending",
      fixture: "governance-v2",
      tags: ["governance-v2", "receipts-v2"],
    },
    async ({ page, goto }) => {
      const backend = await service(page, "uncertain-unknown");
      await goto({ "remote-fixture": 1 }, "/gabinete/equipe");
      await button(page, "Criar perfil").click();
      await field(page, "Nome do perfil").fill("Operação ainda pendente");
      await button(page, "Salvar perfil").click();
      await close(page);
      await button(page, "Consultar recibo v2").click();
      await contains(page.locator("main"), "Recibo ainda desconhecido");
      assert.equal(await button(page, "Criar perfil").isDisabled(), true);
      backend.setMode("receipt-error");
      await button(page, "Consultar recibo v2").click();
      await contains(page.locator("main"), "Resultado não confirmado");
      assert.equal(await button(page, "Criar perfil").isDisabled(), true);
      backend.setMode("receipt-denied");
      await button(page, "Consultar recibo v2").click();
      await button(page, "Consultar recibo v2").waitFor();
      assert.equal(await button(page, "Consultar recibo v2").isDisabled(), true);
      assert.equal(
        await page.evaluate(() =>
          Object.keys(sessionStorage).some((k) => k.startsWith("team-v2-pending:")),
        ),
        true,
      );
      assert.equal(backend.calls.filter((q) => q.action === "createProfile").length, 1);
    },
  );
  add(
    {
      name: "team-v2/last-system-manager",
      fixture: "governance-v2",
      tags: ["governance-v2", "team-v2"],
    },
    async ({ page, goto }) => {
      await goto({}, "/gabinete/equipe");
      await openTeam(page);
      await button(page, "Carregar mais membros").click();
      await button(page, "Ver membro Assessor de exemplo 23").click();
      await page.getByRole("checkbox", { name: /Gestor de sistema/ }).uncheck();
      await button(page, "Salvar atribuição").click();
      await contains(page.getByRole("dialog"), "preservar pelo menos um gestor de sistema ativo");
    },
  );
  add(
    {
      name: "team-v2/scope-change-discards-prior-office",
      fixture: "governance-v2",
      tags: ["governance-v2", "mandate-shell-v2"],
    },
    async ({ page, goto }) => {
      await goto({ scenario: "slow" }, "/gabinete/equipe");
      await button(page, "Trocar gabinete v2").click();
      await button(page, "Remover destinos").click();
      await heading(page, "Nenhum destino disponível");
      await page.waitForTimeout(800);
      assert.equal(await button(page, "Criar perfil").count(), 0);
      assert.equal(await page.getByRole("navigation", { name: "Áreas do Mandato" }).count(), 0);
      await button(page, "Trocar sessão v2").click();
      await button(page, "Remover destinos").click();
      await heading(page, "Nenhum destino disponível");
    },
  );
}
