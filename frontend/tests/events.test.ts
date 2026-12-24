import test from "node:test";
import assert from "node:assert/strict";
import {
  parseEventPage,
  parseEventReceipt,
  parsePublicEvent,
  parseRegistrationResult,
  validatePublicContact,
  type EventCommand,
} from "../src/lib/backend/events";

const eventId = "00000000-0000-4000-8000-000000000001",
  blockId = "00000000-0000-4000-8000-000000000002",
  operationId = "00000000-0000-4000-8000-000000000003";
const publicEvent = {
  version: 1,
  id: eventId,
  title: "Evento sintético",
  startsAt: "2027-01-01T12:00:00.000Z",
  endsAt: null,
  location: "Local sintético",
  consentPolicy: {
    version: "v1",
    participation: "Participar",
    whatsapp: "WhatsApp",
    email: "E-mail",
    photos: "Fotos",
  },
};
const command: EventCommand = {
  action: "saveMinuteBlock",
  eventId,
  blockId,
  operationId,
  expectedRevision: 2,
  fields: { kind: "text", text: "Bloco sintético", completed: false },
};
const receipt = {
  version: 1,
  status: "completed",
  operationId,
  resourceId: blockId,
  eventId,
  revision: 3,
};
const incompatible = (issue: unknown) =>
  issue instanceof Error && issue.message.includes("incompatível");

test("projeção pública rejeita dados administrativos e política incompatível", () => {
  assert.equal(parsePublicEvent(publicEvent).id, eventId);
  for (const value of [
    { ...publicEvent, requester: "Dado privado" },
    { ...publicEvent, registrationCount: 1 },
    { ...publicEvent, consentPolicy: null },
    { ...publicEvent, startsAt: "data inválida" },
  ])
    assert.throws(() => parsePublicEvent(value), incompatible);
});

test("recibo de ata precisa corresponder à operação, bloco e próxima revisão", () => {
  assert.equal(parseEventReceipt(receipt, operationId, command)?.revision, 3);
  assert.equal(
    parseEventReceipt(
      { version: 1, status: "unknown", operationId },
      operationId,
      command,
    ),
    null,
  );
  for (const value of [
    { ...receipt, operationId: eventId },
    { ...receipt, resourceId: eventId },
    { ...receipt, revision: 2 },
    { ...receipt, status: "pending" },
  ])
    assert.throws(
      () => parseEventReceipt(value, operationId, command),
      incompatible,
    );
});

test("convite só libera token opaco e vencimento correspondentes ao comando confirmado", () => {
  const invite: EventCommand = {
    action: "createInvite",
    eventId,
    operationId,
    expiresAt: "2027-01-01T12:00:00.000Z",
  };
  const issued = {
    version: 1,
    status: "completed",
    operationId,
    resourceId: "a".repeat(64),
    token: "B".repeat(43),
    expiresAt: invite.expiresAt,
  };
  assert.equal(
    parseEventReceipt(issued, operationId, invite)?.token,
    issued.token,
  );
  for (const value of [
    { ...issued, token: undefined },
    { ...issued, token: "falso" },
    { ...issued, expiresAt: "2027-01-02T12:00:00.000Z" },
    { ...issued, resourceId: eventId },
  ])
    assert.throws(
      () => parseEventReceipt(value, operationId, invite),
      incompatible,
    );
});

test("página de ata recusa repetição de cursor, duplicatas e blocos sem estado ou autoria", () => {
  const block = {
    id: blockId,
    kind: "follow_up",
    text: "Encaminhamento",
    completed: false,
    revision: 1,
    authorUid: "pessoa-sintetica",
    updatedByUid: "pessoa-sintetica",
    createdAt: "2027-01-01T12:00:00Z",
    updatedAt: "2027-01-01T12:00:00Z",
  };
  assert.equal(
    parseEventPage(
      { version: 1, items: [block], nextAfterId: null },
      "listMinuteBlocks",
      null,
    ).items.length,
    1,
  );
  for (const value of [
    { version: 1, items: [block, block], nextAfterId: null },
    {
      version: 1,
      items: [{ ...block, completed: undefined }],
      nextAfterId: null,
    },
    { version: 1, items: [{ ...block, authorUid: null }], nextAfterId: null },
  ])
    assert.throws(
      () => parseEventPage(value, "listMinuteBlocks", null),
      incompatible,
    );
  assert.throws(
    () =>
      parseEventPage(
        { version: 1, items: [block], nextAfterId: blockId },
        "listMinuteBlocks",
        blockId,
      ),
    incompatible,
  );
});

test("inscrição confirmada precisa manter ID autodeclarado e não confirma check-in", () => {
  const result = {
    version: 1,
    status: "registered",
    registrationId: eventId,
    managementToken: "C".repeat(43),
    channelOwnership: "unverified",
    checkIn: false,
  };
  assert.equal(parseRegistrationResult(result, eventId).status, "registered");
  for (const value of [
    { ...result, registrationId: blockId },
    { ...result, status: "completed" },
    { ...result, checkIn: true },
    { ...result, managementToken: "falso" },
    { ...result, channelOwnership: "verified" },
  ])
    assert.throws(() => parseRegistrationResult(value, eventId), incompatible);
});

test("contatos opcionais validam formato e finalidades separadas", () => {
  assert.equal(
    validatePublicContact("", "", { whatsapp: false, email: false }),
    null,
  );
  assert.equal(
    validatePublicContact("5511000000000", "sintetico@example.test", {
      whatsapp: true,
      email: true,
    }),
    null,
  );
  assert.match(
    validatePublicContact("123", "", { whatsapp: false, email: false })!,
    /telefone/,
  );
  assert.match(
    validatePublicContact("", "inválido", { whatsapp: false, email: false })!,
    /e-mail/,
  );
  assert.match(
    validatePublicContact("", "", { whatsapp: true, email: false })!,
    /consentimento/,
  );
});
