import { expect as playwrightExpect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const site = "http://127.0.0.1:5195";
const local = new Set([site, "http://127.0.0.1:9189", "http://127.0.0.1:8289", "http://127.0.0.1:5089"]);
const folder = resolve(process.cwd(), "../.local");
const expect = playwrightExpect.configure({ timeout: 18_000 });
test.skip(process.env.PRIME_E2E_BASE_URL !== site, "Requer a prévia AP03 com Firebase emulado.");

async function login(page: Page, email: string) {
  const fixture = JSON.parse(readFileSync(resolve(folder, "ap01-acessos-ficticios.json"), "utf8"));
  const user = fixture.users.find((u: { email: string }) => u.email === email);
  await page.route("**/*", route => local.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await page.goto("/entrar?destino=diretorio-liderancas");
  await page.locator("input[type=email]").fill(user.email);
  await page.locator("input[type=password]").fill(user.password);
  await page.getByRole("button", { name: "Entrar com E-mail e Senha" }).click();
  await expect(page).toHaveURL(`${site}/diretorio-liderancas`, { timeout: 35_000 });
  await page.goto("/liderancas/ap03-lideranca");
  await expect(page.getByRole("heading", { name: "Liderança fictícia AP03" })).toBeVisible({ timeout: 25_000 });
}

test("AP03 leitor básico recebe perfil e notas sem contatos ou consultas de outros módulos", async ({ page }) => {
  const actions: string[] = [];
  const reads: Promise<unknown>[] = [];
  page.on("response", response => {
    if (!/\/mandatoPolitical(?:Relations)?$/.test(response.url()) || response.request().method() !== "POST") return;
    const action = response.request().postDataJSON().data.action;
    actions.push(action);
    if (action === "getLeader" || action === "listLeaderNotes") reads.push(response.json());
  });
  await login(page, "alfa.ap01@example.invalid");
  await expect(page.getByText("Anotação interna de teste.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Consultar contatos" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Emendas" }).click();
  await expect(page.getByText("Seu perfil não tem permissão para consultar emendas.")).toBeVisible();
  await page.getByRole("tab", { name: "Eventos" }).click();
  await expect(page.getByText("Seu perfil não tem permissão para consultar eventos.")).toBeVisible();
  await page.getByRole("tab", { name: "Fotos" }).click();
  await expect(page.getByText("Acervo da liderança em integração.")).toBeVisible();
  expect(actions).not.toContain("getLeaderContacts");
  expect(actions).not.toContain("listRelations");
  expect(JSON.stringify(await Promise.all(reads))).not.toMatch(/"phone"|"email"|5500000000000|ap03@example\.invalid/);
});

test("AP03 mostra declaração, alvo indisponível e desvínculo histórico em ambos os temas", async ({ page }) => {
  await login(page, "operador.ap03@example.invalid");
  await page.getByRole("tab", { name: "Emendas" }).click();
  const available = page.getByRole("heading", { name: "202612340001" });
  const unavailable = page.getByRole("heading", { name: "Emenda · Alvo indisponível" });
  await expect(available).toBeVisible();
  await expect(unavailable).toBeVisible();
  await expect(page.getByRole("tabpanel").getByText("Declaração do gabinete · Revisão 4")).toHaveCount(2);
  await expect(page.getByText(/999[.,]?999|R\$/)).toHaveCount(0);

  for (const [screen, width, height] of [["desktop", 1440, 900], ["celular", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: resolve(folder, `ap03-next-${screen}-claro.png`), fullPage: true });
    await page.getByRole("button", { name: "Alternar modo escuro" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: resolve(folder, `ap03-next-${screen}-escuro.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Ativar modo claro" }).click();
  }
  await page.getByRole("tab", { name: "Histórico" }).click();
  await page.getByLabel("Categoria do histórico").selectOption("amendments");
  const unavailableCard = page.getByRole("article", { name: "Emenda · Alvo indisponível" });
  await unavailableCard.getByRole("button", { name: "Ver versões" }).click();
  await expect(page.getByText("Revisão 3 · Vínculo removido")).toBeVisible();
  await expect(page.getByText("Revisão 4 · Vínculo ativo")).toBeVisible();
  await expect(page.getByText(/Retiradas e recolocações da recepção aguardam/)).toBeVisible();
  await expect(page.getByText(/999[.,]?999|R\$/)).toHaveCount(0);
  await page.getByRole("button", { name: "Consultar contatos" }).click();
  await expect(page.getByText("Telefone · 5500000000000")).toBeVisible();
  await page.getByRole("button", { name: "Ocultar contatos" }).click();
  await expect(page.getByText("Telefone · 5500000000000")).toHaveCount(0);
});

test("AP03 grava nota, visita e demanda e preserva resolução no histórico ao reabrir", async ({ page }) => {
  await login(page, "operador.ap03@example.invalid");
  const tag = String(Date.now());
  const note = `Nota AP03 escrita no emulador ${tag}.`;
  const visit = `Visita automatizada AP03 ${tag}`;
  const demand = `Demanda automatizada AP03 ${tag}`;
  await page.getByRole("button", { name: "Nova anotação" }).click();
  await page.getByRole("textbox", { name: "Anotação", exact: true }).fill(note);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText(note)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("tab", { name: "Visitas" }).click();
  await page.getByRole("button", { name: "Registrar visita" }).click();
  await page.getByLabel("Assunto").fill(visit);
  await page.getByLabel("Relato").fill("Registro de teste no emulador.");
  await page.getByLabel("Data da visita").fill("2026-12-17");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("heading", { name: visit })).toBeVisible();
  await page.getByRole("tab", { name: "Demandas" }).click();
  await page.getByRole("button", { name: "Abrir demanda" }).click();
  await page.getByLabel("Assunto").fill(demand);
  await page.getByLabel("Relato").fill("Registro de teste no emulador.");
  await page.getByLabel("Situação do registro").selectOption("closed");
  await page.getByLabel("Resolução").fill("Resolução de teste preservada.");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  const demandCard = page.getByRole("article", { name: demand });
  await expect(demandCard.getByText("Resolução · Resolução de teste preservada.")).toBeVisible();
  await demandCard.getByRole("button", { name: "Editar registro" }).click();
  await page.getByLabel("Situação do registro").selectOption("open");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(demandCard.getByText("Resolução · Resolução de teste preservada.")).toHaveCount(0);
  await demandCard.getByRole("button", { name: "Ver versões" }).click();
  await expect(demandCard.getByText("Resolução de teste preservada.", { exact: true })).toBeVisible();
});
