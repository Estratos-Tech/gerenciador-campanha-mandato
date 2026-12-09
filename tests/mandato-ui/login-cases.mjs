import assert from "node:assert/strict";
import {
  matrix,
  button,
  field,
  privateArea,
  loginMetrics,
  poll,
  contains,
  assertNoOverflow,
  login,
} from "./actions.mjs";

export function registerLoginCases(add) {
  for (const variant of matrix)
    add(
      {
        ...variant,
        name: `login/flow/${variant.name}`,
        fixture: "login",
        tags: ["login", "smoke"],
      },
      async ({ page, goto, shot }) => {
        await goto();
        await button(page, variant.theme).click();
        await field(page, "E-mail").waitFor();
        await assertNoOverflow(page);
        await button(page, "Entrar no gabinete").click();
        assert.ok(
          await field(page, "E-mail").evaluate(
            (el) => !el.validity.valid && document.activeElement === el,
          ),
        );
        await field(page, "E-mail").fill("invalid");
        await button(page, "Entrar no gabinete").click();
        assert.ok(await field(page, "E-mail").evaluate((el) => el.validity.typeMismatch));
        await field(page, "Senha").fill("controlled-fixture-input");
        await button(page, "Mostrar senha").click();
        assert.equal(await field(page, "Senha").getAttribute("type"), "text");
        await button(page, "Ocultar senha").click();
        assert.equal(await field(page, "Senha").getAttribute("type"), "password");
        await field(page, "E-mail").fill("");
        await field(page, "Senha").fill("");
        await shot("login");
        await login(page);
        await privateArea(page).waitFor();
        await contains(loginMetrics(page), "ready-workspace");
        await button(page, "Sair da fixture").click();
        await button(page, "Entrar no gabinete").waitFor();
        await contains(loginMetrics(page), "limpezas: 1");
        assert.equal(await privateArea(page).count(), 0);
      },
    );

  const reasons = [
    ["AUTH_REQUIRED", "sessão expirou"],
    ["INVALID_REQUEST", "solicitação de acesso"],
    ["PROFILE_UNAVAILABLE", "ainda não está liberado"],
    ["PROFILE_UNSUPPORTED", "perfil precisa ser revisado"],
    ["TENANT_UNBOUND", "vinculada a um gabinete"],
    ["TENANT_FORBIDDEN", "não está autorizado"],
    ["TENANT_UNAVAILABLE", "indisponível para acesso"],
    ["unknown-version", "verificar seu acesso agora"],
    ["mismatched-uid", "verificar seu acesso agora"],
  ];
  for (const variant of [matrix[0], matrix[3]])
    for (const [scenario, message] of reasons)
      add(
        {
          ...variant,
          name: `login/errors/${scenario}/${variant.name}`,
          fixture: "login",
          tags: ["login", "login-errors"],
        },
        async ({ page, goto }) => {
          await goto({ scenario });
          await button(page, variant.theme).click();
          await contains(page.getByRole("alert"), message);
          assert.equal(await privateArea(page).count(), 0);
          await contains(loginMetrics(page), "perfis: 0");
          assert.ok(!(await page.locator("body").innerText()).includes("DO NOT EXPOSE"));
        },
      );

  add(
    { name: "login/credentials", fixture: "login", tags: ["login", "login-errors"] },
    async ({ page, goto }) => {
      await goto({ scenario: "credentials" });
      await login(page);
      await contains(page.getByRole("alert"), "Confira seu e-mail e sua senha");
      assert.equal(await field(page, "E-mail").inputValue(), "fixture@example.test");
      assert.equal(await privateArea(page).count(), 0);
    },
  );
  add({ name: "login/signing-in", fixture: "login", tags: ["login"] }, async ({ page, goto }) => {
    await goto({ scenario: "signing-in" });
    await login(page);
    assert.equal(await button(page, "Entrando…").isEnabled(), false);
    assert.equal(await field(page, "E-mail").isEnabled(), false);
    assert.equal(await field(page, "Senha").isEnabled(), false);
  });
  add(
    { name: "login/logout-during-resolution", fixture: "login", tags: ["login"] },
    async ({ page, goto }) => {
      await goto({ scenario: "pending" });
      await contains(loginMetrics(page), "solicitações: 1");
      assert.equal(await privateArea(page).count(), 0);
      await contains(loginMetrics(page), "perfis: 0");
      await button(page, "Simular logout").click();
      await button(page, "Concluir resposta antiga").click();
      await contains(loginMetrics(page), "signed-out");
      assert.equal(await privateArea(page).count(), 0);
    },
  );
  add({ name: "login/uid-race", fixture: "login", tags: ["login"] }, async ({ page, goto }) => {
    await goto({ scenario: "race" });
    await contains(loginMetrics(page), "solicitações: 1");
    await button(page, "Simular outra sessão").click();
    await contains(loginMetrics(page), "solicitações: 2");
    await button(page, "Concluir resposta antiga").click();
    assert.equal(await privateArea(page).count(), 0);
    await contains(loginMetrics(page), "perfis: 0");
    await button(page, "Concluir nova resposta").click();
    await privateArea(page).waitFor();
    await contains(loginMetrics(page), "montagens: 1");
  });
  add(
    { name: "login/retry-without-fallback", fixture: "login", tags: ["login"] },
    async ({ page, goto }) => {
      await goto({ scenario: "unavailable" });
      await page.getByRole("alert").waitFor();
      assert.equal(await privateArea(page).count(), 0);
      await contains(loginMetrics(page), "perfis: 0");
      await button(page, "Tentar novamente").click();
      await privateArea(page).waitFor();
      await contains(loginMetrics(page), "solicitações: 2");
    },
  );
  for (const scenario of ["profile-pending", "profile-revoked", "profile-unavailable"])
    add(
      { name: `login/${scenario}`, fixture: "login", tags: ["login"] },
      async ({ page, goto }) => {
        await goto({ scenario });
        await contains(loginMetrics(page), "perfis: 1");
        if (scenario !== "profile-pending") await page.getByRole("alert").waitFor();
        else await page.getByText("Verificando seu acesso…", { exact: true }).waitFor();
        assert.equal(await privateArea(page).count(), 0);
      },
    );
  add(
    { name: "login/platform-explicit", fixture: "login", tags: ["login"] },
    async ({ page, goto }) => {
      await goto({ scenario: "platform" });
      await privateArea(page).waitFor();
      await contains(loginMetrics(page), "ready-platform");
    },
  );
  add({ name: "login/restoring", fixture: "login", tags: ["login"] }, async ({ page, goto }) => {
    await goto({ scenario: "restoring" });
    await page.getByText("Restaurando sua sessão…", { exact: true }).waitFor();
    assert.equal(await privateArea(page).count(), 0);
    await contains(loginMetrics(page), "perfis: 0");
  });
  add(
    { name: "login/theme-and-keyboard", fixture: "login", tags: ["login"] },
    async ({ page, goto }) => {
      await goto();
      await button(page, "Azul escuro").click();
      await page.reload();
      await poll(
        async () => (await page.locator(".mp-theme").getAttribute("data-mp-theme")) === "dark",
        "Theme was not restored",
      );
      await field(page, "E-mail").press("Tab");
      assert.ok(await field(page, "Senha").evaluate((el) => document.activeElement === el));
      await field(page, "Senha").press("Tab");
      assert.ok(
        await button(page, "Mostrar senha").evaluate((el) => document.activeElement === el),
      );
    },
  );
}
