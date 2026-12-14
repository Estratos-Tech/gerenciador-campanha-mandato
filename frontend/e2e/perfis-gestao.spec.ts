import { test, expect } from "@playwright/test";
import { persona } from "./support/persona";

test("perfis exibem permissões por área e arquivamento conforme o tipo", async ({ page }) => {
  const profiles = [
    { id: "gestor_gabinete", name: "Gestor", kind: "system", status: "active", revision: 1 },
    { id: "assessor", name: "Assessor", kind: "system", status: "active", revision: 1 },
    { id: "custom", name: "Personalizado", kind: "custom", status: "active", revision: 1 },
  ];
  const p = await persona(page, ["gabinete.perfis.read", "gabinete.perfis.archive"], ["office.team"], false, (name, data) => {
    if (name !== "mandatoTeam") return;
    if (data.action === "listProfiles") return { result: { policyRevision: 1, items: profiles, nextCursor: null } };
    if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [
      { id: "gabinete.equipe.read", label: "Consultar equipe", areaId: "gabinete", delegable: true },
      { id: "legislativo.proposicoes.read", label: "Consultar proposições", areaId: "legislativo", delegable: true },
    ], nextCursor: null } };
    if (data.action === "getProfile") return { result: { profile: { ...profiles.find(item => item.id === data.profileId), permissionIds: ["gabinete.equipe.read", "legislativo.proposicoes.read"] } } };
    if (data.action === "archiveProfile") return { result: { status: "completed", revision: 2, policyRevision: 2 } };
  });
  await p.login("/gestao-acessos");
  await page.getByRole("button", { name: /Perfis \(/ }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  const cards = page.locator("div").filter({ has: page.getByText("Assessor", { exact: true }) }).filter({ has: page.getByRole("button", { name: "Ver permissões" }) });
  await cards.last().getByRole("button", { name: "Ver permissões" }).click();
  const dialog = page.getByRole("dialog", { name: "Permissões de Assessor" });
  await dialog.getByText("Gabinete", { exact: true }).click();
  await expect(dialog.getByText("Consultar equipe")).toBeVisible();
  await dialog.getByRole("button", { name: /fechar/i }).click();
  await cards.last().getByRole("button", { name: "Arquivar" }).click();
  await page.getByRole("dialog", { name: "Arquivar perfil" }).getByRole("button", { name: "Arquivar perfil" }).click();
  await expect.poll(() => p.calls.some(call => call.data.action === "archiveProfile" && call.data.profileId === "assessor")).toBe(true);
  await expect(page.getByRole("button", { name: "Arquivar" }).first()).toBeDisabled();
  const themeButton = page.getByRole("button", { name: /modo escuro|tema escuro|alternar tema/i }).first();
  if (await themeButton.count()) {
    await themeButton.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByText("Perfis do Gabinete")).toBeVisible();
  }
});
