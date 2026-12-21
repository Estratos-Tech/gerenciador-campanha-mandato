import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("produção integrada mantém a navegação autorizada", async ({ page }) => {
  const fixture = await persona(page, ["legislativo.proposicoes.read"], ["legislative.production", "budget.dashboard"]);
  await fixture.login("/producao-legislativa");

  await expect(page.getByRole("heading", { name: "Produção & Tramitação Legislativa" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Macroáreas" })).toBeVisible();
  await expect(page.locator("aside").getByRole("link", { name: "Pesquisa e tramitação" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Consultar proposições" })).toBeVisible();
});

test("produção não aparece sem o destino autorizado", async ({ page }) => {
  const fixture = await persona(page, [], ["budget.dashboard"]);
  await fixture.login("/producao-legislativa");

  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tela em integração" })).toHaveCount(0);
});

test("pesquisa temática não concede consulta de tramitação por parâmetro", async ({page}) => {
  const fixture=await persona(page,["legislativo.pesquisa.read"],["legislative.research"]);
  await fixture.login("/pesquisa-legislativa?house=camara&id=123");
  await expect(page.getByRole("alert").filter({hasText:"Acesso legislativo indisponível"})).toBeVisible();
  expect(fixture.calls.some(call=>call.data.researchAction === "propositionDetail")).toBe(false);
  await page.getByRole("link",{name:"Abrir Pesquisa Legislativa"}).click();
  await expect(page.getByRole("heading",{name:"Pesquisa Legislativa",exact:true})).toBeVisible();
});

test("tramitação requer destino anunciado além da permissão", async ({page}) => {
  const fixture=await persona(page,["legislativo.pesquisa.read","legislativo.proposicoes.read"],["legislative.research"]);
  await fixture.login("/pesquisa-legislativa?view=tracking");
  await expect(page.getByRole("alert").filter({hasText:"Acesso legislativo indisponível"})).toBeVisible();
  expect(fixture.calls.some(call=>call.data.researchAction === "propositionDetail")).toBe(false);
});

test("alias de produção preserva o modo de consulta com ambos os destinos",async({page})=>{
  const fixture=await persona(page,["legislativo.pesquisa.read","legislativo.proposicoes.read"],["legislative.research","legislative.production"]);
  await fixture.login("/legislativo/producao");
  await expect(page.getByRole("button",{name:"Consultar proposições",exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Pesquisa temática",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Pesquisa Legislativa",exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Produção e tramitação",exact:true} ).click();
  await expect(page).toHaveURL(/pesquisa-legislativa\?view=tracking$/);
  await expect(page.getByRole("button",{name:"Consultar proposições",exact:true})).toBeVisible();
});

test("histórico incompatível apresenta erro local e permite repetir",async({page})=>{
  let invalid=true;
  const fixture=await persona(page,["legislativo.pesquisa.read"],["legislative.research"],false,(name,data)=>{
    if(name === "mandatoLegislativeResearch" && data.action === "history")return {result:invalid?{items:[]}:{history:[]}};
  });
  await fixture.login("/pesquisa-legislativa");
  await expect(page.getByRole("heading",{name:"Pesquisa Legislativa",exact:true})).toBeVisible();
  await expect(page.getByRole("alert").filter({hasText:"Resposta do histórico de pesquisas inválida"})).toBeVisible();
  invalid=false;
  await page.getByRole("button",{name:"Tentar novamente",exact:true}).click();
  await expect(page.getByText("Nenhuma pesquisa salva neste gabinete.",{exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Algo precisa de atenção"})).toHaveCount(0);
});
