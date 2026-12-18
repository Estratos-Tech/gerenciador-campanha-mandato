import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("dossiê consulta detalhes do Portal somente ao abrir documento vinculado", async ({ page }) => {
  const amendment = "202643600007", document = "257001000012026OB029378";
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.amendments"], false, (name, data) => {
    if (name !== "manageAmendments") return;
    if (data.action === "savedDetail") return { result: {
      rows: [{ id: "public-doc", source: "transparencia", year: 2026, amendment, documentCode: document,
        beneficiary: "Fundo público", status: "Pagamento", date: "2026-12-17", amount: null,
        detail: "Vínculo no CSV oficial." }], financial: { metrics: {} }, sources: [],
    } };
    if (data.action === "executionDocument") return { result: {
      document, beneficiary: "Banco intermediário", beneficiaryDocument: "00000000000000",
      phase: "Pagamento", date: "2026-12-17", amount: 200, finalBeneficiariesStatus: "complete",
      finalBeneficiaries: [{ id: "1", name: "Fundo destinatário", document: "11111111000111", amount: 200,
        municipality: "Porto Velho", uf: "RO" }], sourcePublishedAt: "2026-12-17T00:00:00Z",
    } };
  });
  await p.login(`/detalhe-emenda?codigo=${amendment}`);
  await expect(page.getByRole("button", { name: "Ver detalhes do documento" })).toBeVisible();
  expect(p.calls.some(call => call.data.action === "executionDocument")).toBe(false);
  await page.getByRole("button", { name: "Ver detalhes do documento" }).click();
  await expect(page.getByText("Fundo destinatário")).toBeVisible();
  await expect(page.getByText("Porto Velho/RO")).toBeVisible();
  expect(p.calls.filter(call => call.data.action === "executionDocument")).toHaveLength(1);
});
