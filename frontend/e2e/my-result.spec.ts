import { test, expect } from "@playwright/test";
import { persona } from "./support/persona";
const binding = { year: 2026, office: 6, uf: "sp", number: "1234", sequence: "123456" };
const candidate = {
  name: "Candidatura de teste",
  number: "1234",
  party: "TESTE",
  votes: 20,
  percent: 31.973701752,
  status: "Eleito",
};
const overview = {
  version: 1,
  state: "linked",
  binding,
  revision: 1,
  turn: 1,
  checkedAt: "2026-12-14T15:00:00Z",
  election: { state: "available", candidate },
  costs: { state: "available", amountCents: 10000, costPerVoteCents: 500, expenseCount: 3 },
  instagram: { state: "not_connected" },
};
const permissions = ["politica.resultados.meu.read", "politica.resultados.meu.manage"];

test("voltar a Meu Resultado mantém o recorte em cache até concluir a atualização", async ({ page }) => {
  let holdRefresh = false;
  let denyRefresh = false;
  let releaseRefresh!: () => void;
  const refresh = new Promise<void>(resolve => { releaseRefresh = resolve; });
  const p = await persona(page, [...permissions, "politica.territorio.read"], ["political.myResult", "political.territory"], false, async (name, q) => {
    if (name === "mandatoMyResult" && q.action === "get") {
      if (denyRefresh) return { error: { status: "PERMISSION_DENIED", message: "Permissão revogada" } };
      if (holdRefresh) await refresh;
      return { result: {
        ...overview,
        binding: { ...binding, office: 3, year: q.year ?? 2026 },
        election: { state: "available", candidate: { ...candidate, name: holdRefresh ? "Candidatura atualizada" : "Candidatura em cache" } },
      } };
    }
    if (name === "mandatoMyResult" && q.action === "territory") return {
      result: { territory: { state: "available", total: 1, rows: [{ name: "Município em cache", votes: 20 }] } },
    };
    if (name === "mandatePublicData") return { result: { rows: [], warnings: [] } };
  });
  await p.login("/meu-resultado?ano=2022");
  await page.getByRole("combobox", { name: "Turno", exact: true }).selectOption("2");
  await expect(page).toHaveURL(/ano=2022&turno=2/);
  await expect(page.getByRole("heading", { name: "Candidatura em cache" })).toBeVisible();
  await expect(page.getByText("Município em cache").first()).toBeVisible();
  await page.getByRole("link", { name: "Mapa Territorial", exact: true }).first().click();
  await expect(page).toHaveURL(/\/mapa-territorial$/);
  holdRefresh = true;
  await page.goBack();
  await expect(page).toHaveURL(/ano=2022&turno=2/);
  await expect(page.getByRole("heading", { name: "Candidatura em cache" })).toBeVisible();
  await expect(page.getByText("Atualizando resultado…")).toBeVisible();
  await expect(page.getByText("Município em cache").first()).toBeVisible();
  releaseRefresh();
  await expect(page.getByRole("heading", { name: "Candidatura atualizada" })).toBeVisible();
  expect(p.calls.filter(call => call.name === "getMandatoAccess")).toHaveLength(1);
  expect(p.calls.filter(call => call.data.action === "getNavigationContext")).toHaveLength(1);
  expect(p.calls.some(call => call.data.action === "get" && call.data.year === 2022 && call.data.turn === 2)).toBe(true);
  denyRefresh = true;
  await page.getByRole("button", { name: "Atualizar Meu Resultado" }).click();
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Candidatura atualizada" })).toHaveCount(0);
});

test("parlamentar do gabinete abre por padrão no exercício mais recente e troca de ano sem troca de identidade", async ({
  page,
}) => {
  const parliamentarian = {
    source: "camara",
    id: "123456",
    name: "Parlamentar sintético do gabinete",
    uf: "sp",
  };
  const p = await persona(page, permissions, ["political.myResult"], false, (name, q) => {
    if (name !== "mandatoMyResult") return;
    if (q.action === "get") {
      const year = q.year ?? 2022;
      if (year === 2026)
        return {
          result: {
            version: 1,
            state: "identity_pending",
            parliamentarian,
            year,
            years: [2026, 2022, 2018],
            revision: 1,
          },
        };
      return {
        result: {
          ...overview,
          parliamentarian,
          binding: { ...binding, year },
          years: [2026, 2022, 2018],
          election: {
            state: "available",
            candidate: {
              ...candidate,
              name: `Parlamentar do gabinete em ${year}`,
              number: year === 2018 ? "5678" : "1234",
            },
          },
        },
      };
    }
  });
  await p.login("/meu-resultado");
  const exercise = page.getByRole("combobox", { name: "Exercício eleitoral", exact: true });
  await expect(exercise).toHaveValue("2022");
  await expect(
    page.getByRole("heading", { name: "Parlamentar do gabinete em 2022", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Vincular candidatura", exact: true })).toHaveCount(
    0,
  );
  await exercise.selectOption("2018");
  await expect(
    page.getByRole("heading", { name: "Parlamentar do gabinete em 2018", exact: true }),
  ).toBeVisible();
  await exercise.selectOption("2026");
  await expect(
    page.getByText(/Não foi possível confirmar a candidatura deste parlamentar na eleição de 2026/),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: /Parlamentar do gabinete em/ })).toHaveCount(0);
  expect(
    p.calls
      .filter((call) => call.name === "mandatoMyResult")
      .every((call) => ["get", "territory"].includes(call.data.action)),
  ).toBe(true);
  await exercise.selectOption("2022");
  await page.reload();
  await expect(exercise).toHaveValue("2022");
  await expect(
    page.getByRole("heading", { name: "Parlamentar do gabinete em 2022", exact: true }),
  ).toBeVisible();
});

test("resultado mostra os valores do backend e distribuição com cobertura parcial", async ({
  page,
}) => {
  const p = await persona(page, permissions, ["political.myResult"], false, (name, q) => {
    if (name !== "mandatoMyResult") return;
    if (q.action === "get") return { result: overview };
    if (q.action === "territory")
      return {
        result: {
          territory: {
            state: "partial",
            total: 2,
            rows: [{ name: "Local confirmado", votes: 10 }],
          },
        },
      };
  });
  await p.login("/meu-resultado");
  await expect(page.getByLabel("31,97 por cento dos votos válidos")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Candidatura de teste", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("R$ 100,00", { exact: true })).toBeVisible();
  await expect(page.getByText(/de todos os períodos cadastrados/)).toBeVisible();
  await expect(page.getByText("Dep. Elena Vance")).toHaveCount(0);
  await page.getByRole("button", { name: "Consultar distribuição", exact: true }).click();
  await expect(page.getByText(/1 de 2 locais confirmados/)).toBeVisible();
  await expect(page.getByText("Local confirmado", { exact: true })).toHaveCount(2);
  await expect(
    page.getByRole("heading", { name: "Conversa com a IA sobre o candidato", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Mensagem sobre o candidato", exact: true }),
  ).toHaveCount(0);
  expect(
    p.calls.some((call) => ["chat", "chatHistory", "clearChat"].includes(call.data.action)),
  ).toBe(false);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator("html").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `/tmp/meu-resultado-${width}-claro.png`, fullPage: true });
  }
  await page.getByRole("button", { name: "Alternar modo escuro", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator("html").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `/tmp/meu-resultado-${width}-escuro.png`, fullPage: true });
  }
});

test("vínculo exige revisão da candidatura e concilia resposta incerta sem nova gravação", async ({
  page,
}) => {
  let bound = false;
  const p = await persona(page, permissions, ["political.myResult"], false, (name, q) => {
    if (name !== "mandatoMyResult") return;
    if (q.action === "get")
      return { result: bound ? overview : { version: 1, state: "not_linked", revision: 0 } };
    if (q.action === "searchCandidate") return { result: { candidate, binding, revision: 0 } };
    if (q.action === "saveBinding") {
      bound = true;
      return { error: { status: "DEADLINE_EXCEEDED", message: "Resposta incerta" } };
    }
    if (q.action === "inspectOperation") return { result: { status: "completed", revision: 1 } };
  });
  await p.login("/meu-resultado");
  await expect(page.getByText("Candidatura ainda não vinculada")).toBeVisible();
  await page.getByRole("button", { name: "Vincular candidatura", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Vincular candidatura · 2026", exact: true });
  await dialog.getByLabel("UF", { exact: true }).selectOption("sp");
  await dialog.getByLabel("Número do candidato").fill("1234");
  await dialog.getByRole("button", { name: "Consultar candidatura no TSE" }).click();
  await expect(dialog.getByText("Candidatura de teste", { exact: true })).toBeVisible();
  expect(p.calls.some((call) => call.data.action === "saveBinding")).toBe(false);
  await dialog.getByRole("button", { name: "Confirmar vínculo da candidatura" }).click();
  await dialog.getByRole("button", { name: "Consultar resultado da operação" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Candidatura de teste", exact: true }),
  ).toBeVisible();
  expect(p.calls.filter((call) => call.data.action === "saveBinding")).toHaveLength(1);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Candidatura de teste", exact: true }),
  ).toBeVisible();
});

test("blocos indisponíveis mantêm lacunas e perfil sem destino permanece bloqueado", async ({
  page,
  browser,
}) => {
  const p = await persona(page, [permissions[0]], ["political.myResult"], false, (name, q) => {
    if (name === "mandatoMyResult" && q.action === "get")
      return {
        result: {
          ...overview,
          election: { state: "unavailable" },
          costs: { state: "forbidden" },
          instagram: { state: "unavailable" },
        },
      };
  });
  await p.login("/meu-resultado");
  await expect(
    page.getByRole("heading", { name: "Resultado não confirmado pelo TSE", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Vincular candidatura", exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByText("R$ 0,00")).toHaveCount(0);
  const other = await browser.newPage();
  const denied = await persona(other, [], ["office.team"]);
  await denied.login("/meu-resultado");
  await expect(
    other.getByRole("heading", { name: "Acesso indisponível", exact: true }),
  ).toBeVisible();
  expect(denied.calls.some((call) => call.name === "mandatoMyResult")).toBe(false);
  await other.close();
});

test("Instagram tem período, seis indicadores e análise conciliada, sem conversa em Meu Resultado", async ({
  page,
}) => {
  const instagram = {
    state: "available",
    username: "conta_sintetica",
    followers: 1000,
    followersGained: 20,
    posts: 3,
    reels: 2,
    likes: 120,
    comments: 12,
    period: { start: "2026-10-01", end: "2026-10-31" },
    notes: ["Dados sintéticos de teste."],
    byType: [
      { type: "Reel", count: 2, totalInteractions: 100 },
      { type: "Carrossel", count: 3, totalInteractions: 32 },
    ],
    topContent: [
      {
        id: "1",
        type: "Reel",
        caption: "Prestação de contas sintética",
        permalink: "https://www.instagram.com/p/synthetic/",
        likes: 80,
        comments: 8,
      },
    ],
  };
  const p = await persona(
    page,
    [...permissions, "politica.instagram.read", "politica.resultados.custos.read"],
    ["political.myResult"],
    false,
    (name, q) => {
      if (name !== "mandatoMyResult") return;
      if (q.action === "get") return { result: { ...overview, instagram } };
      if (q.action === "territory")
        return {
          result: {
            territory: {
              state: "available",
              total: 2,
              rows: [
                { name: "Município sintético A", votes: 15 },
                { name: "Município sintético B", votes: 5 },
              ],
            },
          },
        };
      if (q.action === "analyzeInstagram")
        return { error: { status: "DEADLINE_EXCEEDED", message: "Resposta incerta" } };
      if (q.action === "inspectOperation")
        return { result: { status: "completed", answer: "Análise sintética confirmada." } };
      if (q.action === "instagram")
        return {
          result: {
            instagram: { ...instagram, followersGained: 4, period: { start: q.start, end: q.end } },
          },
        };
    },
  );
  await p.login("/meu-resultado");
  await expect(
    page.getByRole("heading", { name: "Regiões com mais votos", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Conteúdo por formato", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Publicações com maior resultado", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("@conta_sintetica · Conectado", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ganhos no período", exact: true })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Mensagem sobre o candidato", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Analisar resultados", exact: true }).click();
  await page.getByRole("button", { name: "Consultar resultado da análise", exact: true }).click();
  await expect(page.getByText("Análise sintética confirmada.", { exact: true })).toBeVisible();
  expect(p.calls.filter((call) => call.data.action === "analyzeInstagram")).toHaveLength(1);
  await page.getByLabel("Data inicial do Instagram", { exact: true }).fill("2026-10-02");
  await page.getByLabel("Data final do Instagram", { exact: true }).fill("2026-10-20");
  await page.getByRole("button", { name: "Aplicar período", exact: true }).click();
  await expect(page.getByText("Análise sintética confirmada.", { exact: true })).toHaveCount(0);
  expect([...p.calls].reverse().find((call) => call.data.action === "instagram")?.data).toMatchObject({
    start: "2026-10-02",
    end: "2026-10-20",
  });
  expect(
    p.calls.some((call) => ["chat", "chatHistory", "clearChat"].includes(call.data.action)),
  ).toBe(false);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.locator("html").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page
      .getByRole("heading", { name: "Meu Resultado", exact: true })
      .scrollIntoViewIfNeeded();
    const hero = await page
      .getByRole("heading", { name: "Candidatura de teste", exact: true })
      .boundingBox();
    expect(hero?.height).toBeLessThan(110);
    if (width === 390) expect(hero?.width).toBeGreaterThan(160);
    await page.screenshot({
      path: `/tmp/meu-resultado-completo-${width}-claro.png`,
      fullPage: true,
    });
  }
  await page.getByRole("button", { name: "Alternar modo escuro", exact: true }).click();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.locator("html").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page
      .getByRole("heading", { name: "Meu Resultado", exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `/tmp/meu-resultado-completo-${width}-escuro.png`,
      fullPage: true,
    });
  }
});

test("callback sintético da Meta conclui vínculo no gabinete e retira o código da URL", async ({
  page,
}) => {
  const p = await persona(
    page,
    [
      ...permissions,
      "politica.instagram.read",
      "gabinete.integracoes.read",
      "gabinete.integracoes.manage",
    ],
    ["political.myResult"],
    false,
    (name, q) => {
      if (name !== "mandatoMyResult") return;
      if (q.action === "get") return { result: overview };
      if (q.action === "completeInstagram") return { result: { connected: true } };
      if (q.action === "instagram")
        return {
          result: {
            instagram: {
              state: "available",
              username: "conta_autorizada_sintetica",
              followers: 100,
              followersGained: null,
              posts: 0,
              reels: 0,
              likes: 0,
              comments: 0,
              byType: [],
              topContent: [],
            },
          },
        };
      if (q.action === "territory") return { result: { territory: { state: "unavailable" } } };
    },
  );
  await p.login("/meu-resultado?code=synthetic-code&state=" + "a".repeat(48));
  await expect(
    page.getByText("@conta_autorizada_sintetica · Conectado", { exact: true }),
  ).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  expect(p.calls.filter((call) => call.data.action === "completeInstagram")).toHaveLength(1);
  expect(p.calls.find((call) => call.data.action === "completeInstagram")?.data).not.toHaveProperty(
    "year",
  );
});
