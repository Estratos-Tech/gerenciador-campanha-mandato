import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
const id = "00000000-0000-4000-8000-000000000011";
const r1 = id.slice(0, -1) + "2",
  r2 = id.slice(0, -1) + "3";
const at = "2026-12-20T13:20:00.000Z";
const event = {
  version: 1,
  id,
  active: true,
  title: "Encontro de teste",
  location: "Local de teste",
  startsAt: at,
  registrationCount: 2,
  checkInCount: 0,
};
const people = [r1, r2].map((id) => ({
  id,
  name: "Nome de teste",
  state: "registered",
  checkedAt: null,
}));
const grants = ["politica.eventos.read", "politica.eventos.write"];
const destinations = ["political.events", "political.eventCheckIn"];
test("AP11 marca o segundo homônimo, envia e amplia com restauração de foco", async ({
  page,
}) => {
  let sent = false;
  const operator = await persona(
    page,
    grants,
    destinations,
    false,
    (_, data) => {
      switch (data.action) {
        case "getEvent":
          return { result: event };
        case "listRegistrations":
          return { result: { items: people, nextAfterId: null } };
        case "listPhotos":
          return {
            result: {
              items: sent
                ? [{ id: "a".repeat(64), subjectCount: 1, createdAt: at }]
                : [],
              nextAfterId: null,
            },
          };
        case "uploadPhoto":
          sent = true;
          return { result: { status: "completed", photoId: "a".repeat(64) } };
        case "getPhotoLink":
          return {
            result: {
              url: "https://media.example.test/image.png",
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            },
          };
      }
    },
  );
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route("https://media.example.test/**", (route) =>
    route.fulfill({ body: png, contentType: "image/png" }),
  );
  await operator.login("/eventos/acervo?event=" + id);
  await page.getByRole("button", { name: "Enviar fotos" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name: "teste.png", mimeType: "image/png", buffer: png });
  await dialog
    .getByRole("checkbox", { name: /Nome de teste/ })
    .nth(1)
    .check();
  await dialog.getByRole("checkbox", { name: /Confirmo/ }).check();
  await dialog.getByRole("button", { name: "Enviar fotos" }).click();
  const thumbnail = page.getByRole("button", { name: /Ampliar foto/ });
  await thumbnail.click();
  await expect(dialog.getByRole("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(thumbnail).toBeFocused();
  expect(
    operator.calls.find((c) => c.data.action === "uploadPhoto")?.data
      .registrationIds,
  ).toEqual([r2]);
  await page.reload();
  await expect(thumbnail).toBeVisible();
});
test("AP12 seleciona segundo inscrito, recupera recibo e relê a presença", async ({
  page,
}) => {
  let checked = false;
  const operator = await persona(
    page,
    grants,
    destinations,
    false,
    (_, data) => {
      switch (data.action) {
        case "getEvent":
          return {
            result: {
              ...event,
              registrationCount: 12,
              waitingCount: 11 - Number(checked),
              checkInCount: Number(checked),
            },
          };
        case "listRegistrations":
          return {
            result: {
              items: [
                people[0],
                { ...people[1], checkedAt: checked ? at : null },
                { id: "retirada", name: "Retirada teste", state: "withdrawn" },
              ],
              nextAfterId: null,
            },
          };
        case "checkIn":
          checked = true;
          return {
            error: { status: "UNAVAILABLE", message: "Resposta interrompida" },
          };
        case "inspectOperation":
          return {
            result: {
              status: "completed",
              operationId: data.operationId,
              resourceId: r2,
              checkedAt: at,
            },
          };
      }
    },
  );
  await operator.login("/eventos/portaria?event=" + id);
  const buttons = page.getByRole("button", { name: "Confirmar entrada" });
  await expect(buttons).toHaveCount(2);
  await expect(page.getByText("11", { exact: true })).toBeVisible();
  await buttons.nth(1).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(r2)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirmar entrada" }).click();
  await expect(dialog.getByText(/Recibo de check-in/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(buttons).toHaveCount(1);
  await expect(page.getByText("10", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Presente ·/)).toBeVisible();
  expect(
    operator.calls
      .filter((c) => c.data.action === "checkIn")
      .map((c) => c.data.registrationId),
  ).toEqual([r2]);
  expect(
    operator.calls.find((c) => c.data.action === "inspectOperation")?.data
      .operationId,
  ).toBe(
    operator.calls.find((c) => c.data.action === "checkIn")?.data.operationId,
  );
});
test("AP11 leitor sem escrita não envia e AP12 bloqueia acesso direto", async ({
  page,
}) => {
  const operator = await persona(
    page,
    [grants[0]],
    [destinations[0]],
    false,
    (_, data) => (data.action === "getEvent" ? { result: event } : undefined),
  );
  await operator.login("/acervo-fotos?event=" + id);
  await expect(
    page.getByRole("heading", { name: /Acervo de Fotos —/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar fotos" })).toHaveCount(
    0,
  );
  await page.goto("/portaria-checkin?event=" + id);
  await expect(
    page.getByRole("heading", { name: "Acesso indisponível" }),
  ).toBeVisible();
  expect(
    operator.calls.some((c) =>
      ["listRegistrations", "checkIn", "uploadPhoto"].includes(c.data.action),
    ),
  ).toBe(false);
});
