import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const read = "politica.estrategias.read";
const write = "politica.estrategias.write";
const analyze = "politica.estrategias.analyze";
const bootstrap = {
  profile: { name: "Candidatura de teste", context: "Contexto de teste" },
  strategies: [{ id: "strategy-1", title: "Estratégia de teste", objective: "Objetivo de teste", context: "", scripts: "", status: "active", selectedPosts: [] }],
  overviewMessages: [],
  intelligence: { election: null, finance: null, instagram: null },
};
function reply(name: string, data: { namespace?: string; action?: string }) {
  if (name !== "bootstrapAdmin" || data.namespace !== "strategy") return;
  if (data.action === "bootstrap") return { result: bootstrap };
  if (data.action === "strategyMessages") return { result: { messages: [], posts: [], postsAvailable: true } };
  if (data.action === "strategyOverviewChat") return { result: { answer: "Recomendação de teste." } };
}

test("sem leitura, a URL direta não consulta Estratégias", async ({ page }) => {
  const p = await persona(page, [], [], false, reply);
  await p.login("/estrategias");
  await expect(page.getByText("Acesso indisponível")).toBeVisible();
  expect(p.calls.some(call => call.name === "bootstrapAdmin" && call.data.namespace === "strategy")).toBe(false);
});

test("leitura abre portfólio e detalhe sem oferecer escrita ou IA", async ({ page }) => {
  const p = await persona(page, [read], ["political.strategies"], false, reply);
  await p.login("/estrategias");
  await expect(page.getByText("Estratégia de teste", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar perfil" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Analisar portfólio" })).toHaveCount(0);
  await page.getByRole("link", { name: "Abrir estratégia" }).click();
  await expect(page.getByRole("heading", { name: "Plano da estratégia" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar estratégia" })).toHaveCount(0);
  expect(p.calls.some(call => call.data.action === "strategyMessages")).toBe(true);
  expect(p.calls.some(call => ["saveStrategy", "strategyOverviewChat"].includes(call.data.action))).toBe(false);
});

test("escrita sem análise não oferece IA", async ({ page }) => {
  const p = await persona(page, [read, write], ["political.strategies"], false, reply);
  await p.login("/estrategias");
  await expect(page.getByRole("button", { name: "Salvar perfil" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Analisar portfólio" })).toHaveCount(0);
  expect(p.calls.some(call => call.data.action === "strategyOverviewChat")).toBe(false);
});

test("análise com os três grants chama o namespace autorizado", async ({ page }) => {
  const p = await persona(page, [read, write, analyze], ["political.strategies"], false, reply);
  await p.login("/estrategias");
  await page.getByRole("button", { name: "Analisar portfólio" }).click();
  await expect(page.getByText("Recomendação de teste.")).toBeVisible();
  expect(p.calls.some(call => call.data.action === "strategyOverviewChat" && call.data.namespace === "strategy")).toBe(true);
});

test("entrada direta de estratégia consulta o histórico em paralelo à visão geral", async ({ page }) => {
  let releaseOverview!: () => void;
  const overview = new Promise<void>(resolve => { releaseOverview = resolve; });
  const p = await persona(page, [read], ["political.strategies"], false, async (name, data) => {
    if (name === "bootstrapAdmin" && data.namespace === "strategy") {
      if (data.action === "bootstrap") await overview;
      if (data.action === "strategyMessages") return {
        result: { messages: [{ role: "assistant", content: "Histórico de teste" }], posts: [], postsAvailable: true },
      };
    }
    return reply(name, data);
  });
  try {
    await p.login("/estrategias/strategy-1");
    await expect.poll(() => p.calls.filter(call => call.data.action === "strategyMessages").length).toBe(1);
  } finally {
    releaseOverview();
  }
  await expect(page.getByText("Histórico de teste", { exact: true })).toBeVisible();
  expect(p.calls.filter(call => call.data.action === "bootstrap")).toHaveLength(1);
});
