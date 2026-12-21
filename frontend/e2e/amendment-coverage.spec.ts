import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
const revision = "a".repeat(64),
  code = (n: number) => `20264360${String(n).padStart(4, "0")}`;
const allItems = Array.from({ length: 26 }, (_, i) => ({
  amendment: code(i + 1),
  year: 2026,
  type: "individual",
  confirmed: [{ key: "paid", label: "Pago", amount: i === 8 ? 38671 : 100 }],
  issues: [
    {
      id: `issue-${i}`,
      source: i === 25 ? "investsus-fns" : "fnas",
      provider: null,
      kind: i === 25 ? "deferred" : "document_missing",
      area: i === 25 ? "Atualização da fonte" : "Ordem bancária",
      reason:
        i === 25
          ? "Consulta desta emenda adiada pelo orçamento de execução; continuará em uma próxima coleta."
          : "OB não publicada nesta exportação. Isso não confirma ausência de pagamento pela emenda.",
      checkedAt: "2026-12-16T20:00:00Z",
      lastSuccessAt: "2026-12-15T12:00:00Z",
      sourcePublishedAt: "2026-12-14",
      preserved: true,
      reference: `P-${i + 1}`,
      evidence: [],
    },
  ],
}));
function service(denyExport = false) {
  return (name: string, data: any) => {
    if (name !== "manageAmendments") return;
    if (data.action === "coveragePage") {
      const f = data.filter || {},
        filtered = allItems.filter(
          (item) =>
            (!f.query || item.amendment.includes(f.query)) &&
            (f.source === "all" || item.issues[0].source === f.source) &&
            (f.kind === "all" || item.issues[0].kind === f.kind) &&
            f.type !== "collective",
        );
      return {
        result: {
          version: 1,
          year: 2026,
          revision,
          generatedAt: "2026-12-16T20:00:00Z",
          readMode: "materialized",
          compatibility: false,
          page: data.page,
          pageSize: 20,
          total: filtered.length,
          issueCount: filtered.length,
          totalAmendments: 26,
          items: filtered.slice((data.page - 1) * 20, data.page * 20),
          general: [
            {
              source: "parcerias",
              kind: "query_failed",
              reason:
                "A fonte respondeu HTTP 500. O impacto por emenda não foi individualizado neste retrato.",
              checkedAt: "2026-12-16T20:00:00Z",
              sourcePublishedAt: null,
            },
          ],
          options: { sources: ["fnas", "investsus-fns", "parcerias"] },
          hasMore: data.page * 20 < filtered.length,
        },
      };
    }
    if (data.action === "coveragePdf")
      return denyExport
        ? { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } }
        : {
            result: {
              version: 1,
              year: 2026,
              revision,
              mime: "application/pdf",
              filename: "cobertura-emendas-2026.pdf",
              base64: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"),
              pages: 1,
            },
          };
  };
}
for (const mobile of [false, true])
  test(`cobertura sob demanda, filtros globais, paginação e PDF (${mobile ? "celular escuro" : "desktop claro"})`, async ({
    page,
  }) => {
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    );
    await page.addInitScript(
      (theme) => localStorage.setItem("mp-theme", theme),
      mobile ? "dark" : "light",
    );
    const p = await persona(
      page,
      ["orcamento.emendas.read", "orcamento.relatorios.export"],
      ["budget.dashboard"],
      false,
      service(),
    );
    await p.login("/dashboard");
    await page.getByText("Limites da Consulta & Regras de Interpretação").click();
    await expect(page.getByText("Fontes e atualização", { exact: false })).toBeVisible();
    expect(p.calls.some((call) => call.data.action === "coveragePage")).toBe(false);
    await page.getByText("Fontes e atualização", { exact: false }).click();
    await page.getByText("Cobertura por emenda", { exact: false }).click();
    await expect(
      page.getByText("26 emenda(s) afetada(s) · 26 pendência(s) · 26 emenda(s) no retrato."),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: `Cobertura da emenda ${code(9)}` }),
    ).toContainText("R$ 38.671,00");
    await page.getByRole("button", { name: "Próxima", exact: true }).click();
    await expect(
      page.getByRole("region", { name: `Cobertura da emenda ${code(26)}` }),
    ).toBeVisible();
    await page.getByLabel("Código da emenda", { exact: true }).fill(code(26));
    await expect(
      page.getByText("1 emenda(s) afetada(s) · 1 pendência(s) · 26 emenda(s) no retrato."),
    ).toBeVisible();
    await expect(page.getByText("Coleta adiada", { exact: true }).last()).toBeVisible();
    await page.getByLabel("Código da emenda", { exact: true }).fill("");
    await page
      .getByRole("combobox", { name: "Tipo de pendência", exact: true })
      .selectOption("document_missing");
    await expect(
      page.getByText("25 emenda(s) afetada(s) · 25 pendência(s) · 26 emenda(s) no retrato."),
    ).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar cobertura em PDF", exact: true }).click();
    expect((await download).suggestedFilename()).toBe("cobertura-emendas-2026.pdf");
    const pdf = p.calls.find((call) => call.data.action === "coveragePdf")!;
    expect(pdf.data.filter.kind).toBe("document_missing");
    expect(pdf.data.revision).toBe(revision);
    expect(pdf.data.page).toBeUndefined();
    await expect(
      page.getByRole("region", { name: "Limitações gerais da cobertura" }),
    ).toContainText("HTTP 500");
    expect(p.calls.some((call) => call.data.action === "sync")).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page
      .getByRole("region", { name: `Cobertura da emenda ${code(9)}` })
      .screenshot({ path: `/tmp/coverage-item-${mobile ? "mobile" : "desktop"}.png` });
    await page.screenshot({
      path: `/tmp/coverage-${mobile ? "mobile-dark" : "desktop-light"}.png`,
      fullPage: true,
    });
  });
test("exportação revogada remove o diagnóstico privado e leitura sem exportação não mostra botão", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["orcamento.emendas.read", "orcamento.relatorios.export"],
    ["budget.dashboard"],
    false,
    service(true),
  );
  await p.login("/dashboard");
  await page.getByText("Limites da Consulta & Regras de Interpretação").click();
  await page.getByText("Fontes e atualização", { exact: false }).click();
  await page.getByText("Cobertura por emenda", { exact: false }).click();
  await page.getByRole("button", { name: "Exportar cobertura em PDF" }).click();
  await expect(
    page.getByText("Diagnóstico de cobertura indisponível para esta conta."),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: `Cobertura da emenda ${code(1)}` })).toHaveCount(0);
});
test("conta sem exportação consulta a cobertura sem receber ação de PDF", async ({ page }) => {
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, service());
  await p.login("/dashboard");
  await page.getByText("Limites da Consulta & Regras de Interpretação").click();
  await page.getByText("Fontes e atualização", { exact: false }).click();
  await page.getByText("Cobertura por emenda", { exact: false }).click();
  await expect(page.getByRole("region", { name: `Cobertura da emenda ${code(1)}` })).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar cobertura em PDF" })).toHaveCount(0);
});

test("foco prepara cobertura salva e a abertura reutiliza a consulta", async ({ page }) => {
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, service());
  await p.login("/dashboard");
  await page.getByText("Limites da Consulta & Regras de Interpretação").click();
  await page.getByText("Fontes e atualização", { exact: false }).click();
  const trigger = page.locator("summary").filter({ hasText: "Cobertura por emenda" });
  await trigger.focus();
  await expect.poll(() => p.calls.filter(call => call.data.action === "coveragePage").length).toBe(1);
  await page.waitForTimeout(150);
  await trigger.click();
  await expect(page.getByText("26 emenda(s) afetada(s) · 26 pendência(s) · 26 emenda(s) no retrato.")).toBeVisible();
  expect(p.calls.filter(call => call.data.action === "coveragePage")).toHaveLength(1);
  expect(p.calls.some(call => call.data.action === "coveragePdf")).toBe(false);
});

test("benchmark da cobertura salva", async ({ browser, baseURL }) => {
  test.skip(process.env.BENCH_COVERAGE !== "1", "Medição local optativa");
  const samples = [];
  for (const saveData of [true, false]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 1000 } });
    try {
      await page.addInitScript(saveData => Object.defineProperty(navigator, "connection", {
        configurable: true, value: { saveData, effectiveType: "4g" },
      }), saveData);
      const respond = service();
      const p = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, async (name, data) => {
        if (data.action === "coveragePage") await new Promise(resolve => setTimeout(resolve, 400));
        return respond(name, data);
      });
      await p.login("/dashboard");
      await page.getByText("Limites da Consulta & Regras de Interpretação").click();
      await page.getByText("Fontes e atualização", { exact: false }).click();
      const trigger = page.locator("summary").filter({ hasText: "Cobertura por emenda" });
      await trigger.hover();
      await page.waitForTimeout(800);
      const start = performance.now();
      await trigger.click();
      await expect(page.getByText("26 emenda(s) afetada(s) · 26 pendência(s) · 26 emenda(s) no retrato.")).toBeVisible();
      samples.push({ prefetch: !saveData, ms: Math.round(performance.now() - start) });
      expect(p.calls.filter(call => call.data.action === "coveragePage")).toHaveLength(1);
    } finally { await page.close(); }
  }
  console.log("BENCH_COVERAGE", JSON.stringify(samples));
});
