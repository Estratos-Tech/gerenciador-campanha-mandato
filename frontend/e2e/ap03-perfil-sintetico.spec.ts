import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const leader = {
  version: 1, id: "lider-ap03", name: "Liderança AP03", active: true, revision: 2,
  officeDeclared: "councillor", partyDeclared: "TESTE", uf: "SP",
  municipalityCodeDeclared: "3550308", municipalityNameDeclared: "São Paulo",
  provenance: "CABINET_DECLARATION", updatedAt: null, contactsAvailable: true,
};

test("AP03 leitor consulta notas sem receber contatos ou dados de módulos não autorizados", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const operator = await persona(page, ["politica.liderancas.read"], ["political.leaders"], false, async (name, data) => {
    if (name === "mandatoPolitical" && data.action === "getLeader") {
      await pending;
      return { result: leader };
    }
    if (name === "mandatoPolitical" && data.action === "listLeaderNotes") return {
      result: { version: 1, items: [{ id: "nota-1", revision: 2, body: "Nota interna AP03" }], nextAfterId: null },
    };
  });
  await operator.login("/liderancas/lider-ap03");
  try {
    await expect.poll(() => operator.calls.filter(call => call.data.action === "listLeaderNotes")).toHaveLength(1);
    await expect(page.getByRole("heading", { name: leader.name })).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole("heading", { name: leader.name })).toBeVisible();
  await expect(page.getByText("Nota interna AP03")).toBeVisible();
  await expect(page.getByRole("button", { name: "Consultar contatos" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Emendas" }).click();
  await expect(page.getByText("Seu perfil não tem permissão para consultar emendas.")).toBeVisible();
  expect(operator.calls.some(call => call.data.action === "getLeaderContacts" || call.data.action === "listRelations" || call.data.action === "listAmendmentSummaries")).toBe(false);
});

test("AP03 consulta contatos somente após ação e identifica emenda indisponível", async ({ page }) => {
  const operator = await persona(page, ["politica.liderancas.read", "politica.liderancas.write", "orcamento.emendas.read"],
    ["political.leaders", "budget.amendments"], false, (name, data) => {
      if (name === "mandatoPolitical" && data.action === "getLeader") return { result: leader };
      if (name === "mandatoPolitical" && data.action === "getLeaderContacts") return {
        result: { version: 1, leaderId: leader.id, verification: "DECLARED", phone: "5500000000000", email: null },
      };
      if (name === "mandatoPoliticalRelations" && data.action === "listRelations") return {
        result: { version: 1, items: [{ id: "vinculo-1", revision: 2, provenance: "CABINET_DECLARATION", kind: "amendment", active: true, targetState: "unavailable", target: null, officialConfirmation: null }], nextAfterId: null },
      };
      if (name === "mandatoPoliticalRelations" && data.action === "listAmendmentSummaries") return {
        result: { items: [{ relationId: "vinculo-1", summary: null }], nextAfterId: null },
      };
  });
  await operator.login("/liderancas/lider-ap03");
  expect(operator.calls.some(call => call.data.action === "getLeaderContacts")).toBe(false);
  await page.getByRole("button", { name: "Consultar contatos" }).click();
  await expect(page.getByText("Telefone · 5500000000000")).toBeVisible();
  await page.getByRole("tab", { name: "Emendas" }).hover();
  await expect.poll(() => operator.calls.filter(call => call.data.action === "listRelations")).toHaveLength(1);
  await page.getByRole("tab", { name: "Emendas" }).click();
  await expect(page.getByRole("heading", { name: "Emenda · Alvo indisponível" })).toBeVisible();
  expect(operator.calls.filter(call => call.data.action === "listRelations")).toHaveLength(1);
  await expect(page.getByText("Referência de emenda indisponível.")).toBeVisible();
  await expect(page.getByText(/R\$/)).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap03-perfil-celular-claro.png", fullPage: true });
});
