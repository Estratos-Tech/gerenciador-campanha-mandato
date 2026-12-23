import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
const idA = "00000000-0000-4000-8000-000000000001",
  idB = "00000000-0000-4000-8000-000000000002";
const grants = [
  "politica.eventos.read",
  "politica.eventos.write",
  "politica.eventos.ata.read",
  "politica.eventos.ata.write",
  "politica.fotos.read",
];
const policy = {
  version: "v1",
  participation: "Participar do evento",
  whatsapp: "Receber WhatsApp",
  email: "Receber e-mail",
  photos: "Autorizar imagem",
};
const event = (id: string) => ({
  version: 1,
  id,
  title: id === idA ? "Evento sintético A" : "Evento sintético B",
  startsAt: "2027-01-01T12:00:00.000Z",
  endsAt: null,
  location: "Local sintético",
  active: true,
  publicRegistrationEnabled: true,
  revision: 1,
  registrationCount: 3,
  checkInCount: 1,
  consentPolicy: policy,
});

test("AP07/AP09 pagina por cursor e propaga o segundo evento a todas as ações", async ({
  page,
}) => {
  const operator = await persona(
    page,
    grants,
    ["political.events"],
    false,
    (name, data) => {
      if (name !== "mandatoEvents") return;
      if (data.action === "listEvents")
        return {
          result: {
            version: 1,
            items: [event(data.afterId ? idB : idA)],
            nextAfterId: data.afterId ? null : idA,
          },
        };
      if (data.action === "getEvent")
        return { result: event(String(data.eventId)) };
    },
  );
  await operator.login("/eventos");
  await page.getByRole("link", { name: "Próxima página" }).click();
  await page
    .getByRole("link", { name: "Abrir evento Evento sintético B" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Evento sintético B", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Portaria" })).toHaveAttribute(
    "href",
    `/portaria-checkin?event=${idB}`,
  );
  await expect(page.getByRole("link", { name: "Ata" })).toHaveAttribute(
    "href",
    new RegExp(`event=${idB}`),
  );
  await expect(
    page.getByRole("link", { name: "Acervo", exact: true }),
  ).toHaveAttribute("href", `/acervo-fotos?event=${idB}`);
  await page.getByRole("link", { name: "Voltar à agenda" }).click();
  await expect(
    page.getByRole("heading", { name: "Evento sintético B", exact: true }),
  ).toBeVisible();
  expect(
    operator.calls.filter(
      (c) => c.data.action === "listEvents" && c.data.afterId === idA,
    ).length,
  ).toBe(1);
});

test("AP08 data inválida bloqueia chamada e resultado incerto reutiliza o mesmo comando", async ({
  page,
}) => {
  let saved: Record<string, unknown> | null = null;
  const operator = await persona(
    page,
    grants,
    ["political.events"],
    false,
    (name, data) => {
      if (name !== "mandatoEvents") return;
      if (data.action === "saveEvent") {
        saved = data;
        return {
          error: { status: "UNAVAILABLE", message: "Resposta perdida" },
        };
      }
      if (data.action === "inspectOperation")
        return {
          result: {
            version: 1,
            status: "completed",
            operationId: data.operationId,
            resourceId: saved!.eventId,
            revision: 1,
          },
        };
      if (data.action === "getEvent")
        return { result: event(String(data.eventId)) };
    },
  );
  await operator.login("/cadastro-evento");
  await page.getByLabel("Título do evento").fill("Evento sintético");
  await page.getByLabel("Local").fill("Local sintético");
  await page.getByLabel("Início").fill("2027-01-01T12:00");
  await page.getByLabel("Fim", { exact: true }).fill("2026-12-31T12:00");
  await page
    .getByRole("button", { name: "Salvar evento", exact: true })
    .click();
  await expect(
    page.getByText("O fim deve ser igual ou posterior ao início."),
  ).toBeVisible();
  expect(operator.calls.some((c) => c.data.action === "saveEvent")).toBe(false);
  await page.getByLabel("Fim", { exact: true }).fill("2027-01-01T13:00");
  await page
    .getByRole("button", { name: "Salvar evento", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Conferir recibo" }),
  ).toBeVisible();
  await expect(page.getByLabel("Título do evento")).toHaveValue(
    "Evento sintético",
  );
  await page.getByRole("button", { name: "Conferir recibo" }).click();
  await expect(page).toHaveURL(/eventos\/detalhe\?event=/);
  expect(
    operator.calls.filter((c) => c.data.action === "saveEvent"),
  ).toHaveLength(1);
});

test("AP08 seleciona proposta da emenda separada do projeto de lei", async ({ page }) => {
  const proposalId = "a".repeat(64);
  let saved: Record<string, unknown> | undefined;
  const actor = await persona(page, [...grants, "orcamento.emendas.read"], ["political.events", "budget.amendments"], false, (name, data) => {
    if (name !== "mandatoEvents") return;
    if (data.action === "listEventProposalOptions") return { result: { version: 1, items: [{ id: proposalId, amendment: "202643600002", title: "8716/2026", source: "discricionárias", beneficiary: "Instituto sintético", object: "Aquisição de equipamentos" }], next: null } };
    if (data.action === "saveEvent") { saved = data; return { result: { version: 1, status: "completed", operationId: data.operationId, resourceId: data.eventId, revision: 1 } }; }
    if (data.action === "getEvent") return { result: { ...event(String(data.eventId)), budgetProposals: [{ id: proposalId, amendment: "202643600002" }], amendmentReferences: "PL 1842/2026" } };
  });
  await actor.login("/cadastro-evento");
  await page.getByRole("combobox", { name: "Propostas de emendas vinculadas" }).click();
  await expect(page.getByText("8716/2026", { exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: /8716\/2026/ }).check();
  await page.getByRole("combobox", { name: "Propostas de emendas vinculadas" }).press("Escape");
  await page.getByLabel("Título do evento").fill("Evento sintético");
  await page.getByLabel("Local").fill("Local sintético");
  await page.getByLabel("Início").fill("2027-01-01T12:00");
  await page.getByRole("button", { name: "Salvar evento", exact: true }).click();
  await expect.poll(() => saved && (saved.fields as { budgetProposals?: unknown }).budgetProposals).toEqual([{ id: proposalId, amendment: "202643600002" }]);
  await expect(page.getByRole("link", { name: /PL 1842\/2026.*Ver no Legislativo/ })).toHaveAttribute("href", /pesquisa-legislativa\?view=tracking/);
});

test("AP10 usa revisão ao editar bloco persistido", async ({ page }) => {
  const blockId = "00000000-0000-4000-8000-000000000010";
  let blocks = [
    {
      id: blockId,
      kind: "text",
      text: "Bloco persistido",
      completed: false,
      revision: 2,
      authorUid: "autor-sintetico",
      updatedByUid: "autor-sintetico",
      createdAt: "2026-12-21T12:00:00Z",
      updatedAt: "2026-12-21T12:00:00Z",
    },
  ];
  const operator = await persona(
    page,
    grants,
    ["political.events"],
    false,
    (name, data) => {
      if (name !== "mandatoEvents") return;
      if (data.action === "getEvent") return { result: event(idA) };
      if (data.action === "listMinuteBlocks")
        return { result: { version: 1, items: blocks, nextAfterId: null } };
      if (data.action === "saveMinuteBlock") {
        const f = data.fields as {
          text: string;
          kind: string;
          completed: boolean;
        };
        blocks = [{ ...blocks[0], ...f, revision: 3 }];
        return {
          result: {
            version: 1,
            status: "completed",
            operationId: data.operationId,
            resourceId: data.blockId,
            eventId: idA,
            revision: 3,
          },
        };
      }
    },
  );
  await operator.login(`/anotacoes-evento?event=${idA}`);
  await page.getByRole("button", { name: "Editar bloco" }).click();
  await page.getByLabel("Texto do bloco").fill("Bloco editado");
  await page.getByRole("button", { name: "Salvar alteração" }).click();
  await expect(page.getByText("Bloco editado", { exact: true })).toBeVisible();
  const command = operator.calls.find(
    (c) => c.data.action === "saveMinuteBlock",
  )!.data;
  expect(command.eventId).toBe(idA);
  expect(command.expectedRevision).toBe(2);
  expect(command.blockId).toBe(blockId);
});

test("AP09 inscrição anônima separa consentimentos, mantém ID incerto e permite retirada", async ({
  page,
}) => {
  const token = "A".repeat(43),
    managementToken = "B".repeat(43);
  let first = true;
  const operator = await persona(page, [], [], false, (name, data) => {
    if (name !== "mandatoEvents") return;
    if (data.action === "getPublicEvent") {
      const { version, id, title, startsAt, endsAt, location, consentPolicy } = event(idA);
      return { result: { version, id, title, startsAt, endsAt, location, consentPolicy } };
    }
    if (data.action === "registerPublic") {
      if (first) {
        first = false;
        return {
          error: { status: "UNAVAILABLE", message: "Resposta perdida" },
        };
      }
      return {
        result: {
          version: 1,
          status: "registered",
          registrationId: data.registrationId,
          managementToken,
          channelOwnership: "unverified",
          checkIn: false,
        },
      };
    }
    if (data.action === "withdrawRegistration")
      return { result: { version: 1, status: "withdrawn" } };
  });
  await page.goto(`/inscricao-publica?token=${token}`);
  await expect(
    page.getByRole("heading", { name: "Evento sintético A" }),
  ).toBeVisible();
  await page
    .getByLabel("Nome completo", { exact: true })
    .fill("Participante sintético");
  await expect(
    page.getByLabel("Receber WhatsApp (opcional)"),
  ).not.toBeChecked();
  await page.getByLabel("Participar do evento (obrigatório)").check();
  await page.getByRole("button", { name: "Registrar inscrição" }).click();
  await expect(page.getByLabel("Nome completo", { exact: true })).toHaveValue(
    "Participante sintético",
  );
  await page.getByRole("button", { name: "Repetir mesma inscrição" }).click();
  await expect(
    page.getByRole("heading", { name: "Inscrição registrada" }),
  ).toBeVisible();
  const requests = operator.calls.filter(
    (c) => c.data.action === "registerPublic",
  );
  expect(requests).toHaveLength(2);
  expect(requests[0].data).toEqual(requests[1].data);
  expect(requests[0].data.consents).toEqual({
    participation: true,
    whatsapp: false,
    email: false,
    photos: false,
  });
  await page
    .getByRole("button", { name: "Cancelar inscrição", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Inscrição cancelada" }),
  ).toBeVisible();
  expect(
    operator.calls.filter((c) => c.data.action === "withdrawRegistration")[0]
      .data.token,
  ).toBe(managementToken);
  expect(
    operator.calls.some((c) =>
      ["getEvent", "listEvents", "checkIn"].includes(c.data.action),
    ),
  ).toBe(false);
});

test("AP09 detalhe recusado não mostra título e acesso sem grant não consulta evento", async ({
  page,
  browser,
  baseURL,
}) => {
  const operator = await persona(
    page,
    ["politica.eventos.read"],
    ["political.events"],
    false,
    (name, data) => {
      if (name === "mandatoEvents" && data.action === "getEvent")
        return {
          error: { status: "PERMISSION_DENIED", message: "Acesso revogado" },
        };
    },
  );
  await operator.login(`/eventos/detalhe?event=${idA}`);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Seu acesso a estes dados está indisponível." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Evento sintético A" }),
  ).toHaveCount(0);
  const denied = await browser.newPage({ baseURL });
  const other = await persona(denied, [], ["political.events"]);
  await other.login(`/anotacoes-evento?event=${idA}`);
  await expect(
    denied.getByRole("heading", { name: "Acesso indisponível" }),
  ).toBeVisible();
  expect(other.calls.some((c) => c.name === "mandatoEvents")).toBe(false);
  await denied.close();
});

test("AP09 QR público de inscrição após recibo e download de relatório do evento selecionado", async ({ page }) => {
  const token = "a".repeat(43);
  const startsAt = new Date(Date.now() + 30 * 86400000).toISOString();
  const operator = await persona(page, grants, ["political.events"], false, (name, data) => {
    if (name === "mandatoEvents" && data.action === "getEvent")
      return { result: { ...event(String(data.eventId)), startsAt } };
    if (name === "mandatoEvents" && data.action === "createInvite")
      return { result: { version: 1, status: "completed", operationId: data.operationId,
        resourceId: "b".repeat(64), token, expiresAt: data.expiresAt } };
    if (name === "mandatoEventMedia" && data.action === "exportEventReport")
      return { result: { version: 1, eventId: data.eventId, mime: "application/pdf",
        base64: Buffer.from("%PDF-1.7\n").toString("base64"), pages: 1 } };
  });
  await operator.login(`/detalhe-evento?event=${idB}`);
  await expect(page.getByRole("heading", { name: "Evento sintético B" })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR Code de inscrição pública do evento" })).toHaveCount(0);
  await expect(page.getByLabel("Vencimento do convite")).not.toBeEditable();
  expect(operator.calls.some((c) => c.data.action === "createInvite")).toBe(false);
  await page.getByRole("button", { name: "Emitir convite" }).click();
  const qr = page.getByRole("img", { name: "QR Code de inscrição pública do evento" });
  await expect(qr).toHaveAttribute("src", /^data:image\/png;base64,/);
  expect(operator.calls.find((c) => c.data.action === "createInvite")?.data.expiresAt).toBe(startsAt);
  await expect(page.getByRole("link", { name: "Abrir página pública" }))
    .toHaveAttribute("href", `/inscricao-publica?token=${token}`);
  if (process.env.EVENT_VISUAL_QA_DIR) {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      for (const dark of [false, true]) {
        await page.evaluate((enabled) => document.documentElement.classList.toggle("dark", enabled), dark);
        await page.screenshot({
          path: `${process.env.EVENT_VISUAL_QA_DIR}/${width}-${dark ? "dark" : "light"}-implementation.png`,
          fullPage: true, animations: "disabled",
        });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  const png = page.waitForEvent("download");
  await page.getByRole("link", { name: "Baixar QR de inscrição" }).click();
  expect((await png).suggestedFilename()).toBe(`inscricao-evento-${idB}.png`);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar relatório pós-evento" }).click();
  expect((await download).suggestedFilename()).toBe(`relatorio-pos-evento-${idB}.pdf`);
  expect(operator.calls.some((c) => c.name === "mandatoEventMedia" &&
    c.data.action === "exportEventReport" && c.data.eventId === idB)).toBe(true);
});
