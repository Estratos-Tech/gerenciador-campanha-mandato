import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const monitorId = "12345678-1234-4123-8123-123456789abc";
const eventId = monitorId + "_0000000000000001-" + "a".repeat(64);
const monitor = { id: monitorId, topic: "Saúde pública", enabled: true, revision: 1,
  whatsappContactIds: [], sourceIds: ["camara"], terms: ["Saúde"], lookbackDays: 7,
  schedule: { state: "scheduled", nextRunAt: null, jobStatus: null } };

for (const width of [390, 1280]) test(`monitores e alertas integrados em ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 950 });
  let read = false;
  const p = await persona(page, ["legislativo.proposicoes.read", "legislativo.monitores.manage"],
    ["legislative.monitors"], false, (name, data) => {
      if (name === "mandatoLegislative") {
        if (data.action === "listMonitors") return { result: { items: [monitor], nextAfterId: null } };
        if (data.action === "getMonitor") return { result: monitor };
        if (data.action === "listMonitorEvents" || data.action === "listMonitorRecipients") return { result: { items: [], nextAfterId: null } };
        if (data.action === "listMonitorSources") return { result: { details: [{ id: "camara", label: "Câmara" }] } };
      }
      if (name !== "mandatoAlertCenter" || data.origin !== "legislative") return;
      const event = { id: eventId, monitorId, title: "PL sintético atualizado", note: "Movimentação oficial",
        createdAt: "2026-12-18T12:00:00Z", read };
      if (data.action === "summary") return { result: { version: 1, unread: read ? 0 : 1 } };
      if (data.action === "page") return { result: { version: 1, events: [event], nextCursor: null } };
      if (data.action === "item") return { result: { version: 1, event } };
      if (data.action === "read") { read = true; return { result: { version: 1, id: eventId, read: true } }; }
    });
  await p.login("/monitoramento-legislativo");
  // The legislative area may initially display the news tab.
  const tab = page.getByRole("button", { name: "Temas acompanhados e alertas" });
  if (await tab.isVisible()) await tab.click();
  await expect(page.getByRole("heading", { name: "Monitores acompanhados" })).toBeVisible();
  await page.getByRole("button", { name: /Saúde pública/ }).click();
  await expect(page.getByRole("heading", { name: "Alertas gerados" })).toBeVisible();
  await page.getByRole("link", { name: "Abrir alerta" }).click();
  await expect(page).toHaveURL(/\/alertas\?tipo=legislative&alerta=/);
  await expect(page.getByRole("heading", { name: "PL sintético atualizado" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Marcar como lido" }).first().click();
  await expect(page.getByText("Lido", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "Abrir monitor" }).first().click();
  await expect(page).toHaveURL(/monitoramento-legislativo\?monitor=/);
  await expect.poll(() => p.calls.some(c => c.data.action === "getMonitor" && c.data.monitorId === monitorId)).toBe(true);
});
