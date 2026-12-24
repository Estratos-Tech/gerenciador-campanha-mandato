import { expect, test, type Page } from "@playwright/test";
import { persona } from "./support/persona";

const read = "politica.liderancas.read";
const write = "politica.liderancas.write";
const destination = "political.leaders";

async function fill(page: Page) {
  await page.getByLabel("Nome completo").fill("Liderança fictícia AP02");
  await page.getByLabel("Situação inicial").selectOption("false");
  await page.getByLabel("Cargo declarado").selectOption("councillor");
  await page.getByLabel("Partido declarado").fill("teste");
  await page.getByLabel("Telefone (opcional)").fill("(19) 0000-0000");
  await page.getByLabel("E-mail (opcional)").fill("ap02@example.invalid");
  await page.getByRole("button", { name: "Próxima etapa" }).click();
  await page.getByLabel("UF", { exact: true }).selectOption("SP");
  await page.getByLabel("Código IBGE (7 dígitos)").fill("3509502");
  await page.getByLabel("Município declarado").fill("Campinas");
}

async function advanceToReview(page: Page) {
  await page.getByRole("button", { name: "Próxima etapa" }).click();
  await page.getByRole("button", { name: "Revisar dados" }).click();
}

test("AP02 preserva todos os campos e impede revisão de nome vazio ou IBGE incompatível", async ({ page }) => {
  const operator = await persona(page, [read, write], [destination]);
  await operator.login("/liderancas/nova");
  await page.getByRole("button", { name: "Próxima etapa" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Informe o nome completo" })).toBeVisible();
  await fill(page);
  await page.getByLabel("UF", { exact: true }).selectOption("DF");
  await advanceToReview(page);
  await expect(page.getByRole("alert").filter({ hasText: "compatível com a UF" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar cadastro" })).toHaveCount(0);
  await page.getByLabel("UF", { exact: true }).selectOption("SP");
  await advanceToReview(page);
  await expect(page.getByText("Campinas", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Etapa 2: Território" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Etapa 3: Origem" })).toBeEnabled();
  await page.getByRole("button", { name: "Etapa 1: Identificação" }).click();
  await expect(page.getByLabel("Nome completo")).toHaveValue("Liderança fictícia AP02");
  await expect(page.getByLabel("Cargo declarado")).toHaveValue("councillor");
  await expect(page.getByLabel("Partido declarado")).toHaveValue("teste");
  await expect(page.getByLabel("Situação inicial")).toHaveValue("false");
  await expect(page.getByLabel("Telefone (opcional)")).toHaveValue("(19) 0000-0000");
  await expect(page.getByLabel("E-mail (opcional)")).toHaveValue("ap02@example.invalid");
  expect(operator.calls.some(call => call.name === "mandatoPolitical")).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap02-cadastro-celular-claro.png", fullPage: true });
});

test("AP02 nega a URL de cadastro para leitor básico", async ({ page }) => {
  const reader = await persona(page, [read], [destination]);
  await reader.login("/cadastro-lideranca");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  expect(reader.calls.some(call => call.name === "mandatoPolitical")).toBe(false);
});

test("AP02 reconcilia incerteza com o mesmo pedido e abre o ID recebido", async ({ page }) => {
  let attempts = 0;
  const resourceId = "lideranca-sintetica-ap02";
  const operator = await persona(page, [write], [destination], false, (name, command) => {
    if (name !== "mandatoPolitical") return;
    if (command.action === "inspectOperation") {
      return { result: { version: 1, status: "unknown", operationId: command.operationId } };
    }
    if (command.action === "createLeader") {
      if (++attempts === 1) return { result: { version: 1, status: "completed", operationId: "recibo-alheio" } };
      return { result: { version: 1, status: "completed", operationId: command.operationId, resourceId, recordId: resourceId, revision: 1 } };
    }
  });
  await operator.login("/cadastro-lideranca");
  await expect(page.getByRole("navigation", { name: "Histórico de navegação" }).getByText("Cadastro de Liderança", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Diretório de Lideranças", exact: true })).toHaveCount(0);
  await fill(page);
  await advanceToReview(page);
  await page.getByRole("button", { name: "Confirmar cadastro" }).click();
  await expect(page.getByText("Liderança fictícia AP02", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar dados" })).toHaveCount(0);
  await page.getByRole("button", { name: "Consultar recibo" }).click();
  await page.getByRole("button", { name: "Reenviar o mesmo pedido" }).click();
  await expect(page).toHaveURL(new RegExp(`/liderancas/${resourceId}$`));
  await expect(page.getByRole("heading", { name: "Cadastro confirmado" })).toBeVisible();
  const commands = operator.calls.filter(call => call.name === "mandatoPolitical").map(call => call.data);
  expect(commands.map(command => command.action)).toEqual(["createLeader", "inspectOperation", "createLeader"]);
  expect(commands[2]).toEqual(commands[0]);
  expect(commands[1].operationId).toBe(commands[0].operationId);
  expect(commands[0]).toMatchObject({ fields: { partyDeclared: "TESTE", phone: "1900000000" } });
});
