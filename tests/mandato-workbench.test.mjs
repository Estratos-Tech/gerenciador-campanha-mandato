import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compile = (s) =>
  `data:text/javascript;base64,${Buffer.from(ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString("base64")}`;
const boundary = compile(
  await readFile(new URL("../lib/mandato-workbench.ts", import.meta.url), "utf8"),
);
const api = await import(boundary);
let source = await readFile(
  new URL("./fixtures/mandato-contract-source.ts", import.meta.url),
  "utf8",
);
source = source
  .replaceAll('"../../lib/mandato-workbench"', JSON.stringify(boundary))
  .replaceAll('"pdf-lib"', JSON.stringify(import.meta.resolve("pdf-lib")));
const { createContractFixture, allWorkbenchGrants, fixtureId } = await import(compile(source));
const scope = () => ({
  uid: "synthetic-worker",
  tenantId: "synthetic-office",
  identityKey: "synthetic-author",
  years: [2026, 2025],
  permissions: [...allWorkbenchGrants],
});
test("C06 draft projection, immutable history, concurrency, receipt and allowed fields", async () => {
  const { source } = createContractFixture(scope()),
    id = crypto.randomUUID(),
    op = crypto.randomUUID();
  const q = {
    version: 1,
    action: "saveDraft",
    draftId: id,
    operationId: op,
    expectedRevision: 0,
    title: "Texto sintético",
    body: "<script>literal</script>",
    status: "draft",
  };
  const receipt = await source.request("legislative", q);
  assert.equal(api.confirmedOperation(receipt, "legislative", op), true);
  assert.deepEqual(await source.request("legislative", q), receipt);
  await assert.rejects(source.request("legislative", { ...q, title: "Outro conteúdo" }), {
    code: "aborted",
  });
  const d = await source.request("legislative", { version: 1, action: "getDraft", draftId: id });
  assert.equal(api.validDraft(d), true);
  assert.equal(d.officialProtocol, null);
  assert.equal(api.validDraft({ ...d, officialProtocol: "inventado" }), false);
  await source.request("legislative", {
    ...q,
    operationId: crypto.randomUUID(),
    expectedRevision: 1,
    body: "Segunda versão",
  });
  const historical = await source.request("legislative", {
    version: 1,
    action: "getDraftVersion",
    draftId: id,
    revision: 1,
  });
  assert.equal(historical.body, "<script>literal</script>");
  assert.deepEqual(await source.request("legislative", q), receipt);
  await assert.rejects(source.request("legislative", { ...q, operationId: crypto.randomUUID() }), {
    code: "aborted",
  });
  await assert.rejects(
    source.request("legislative", { version: 1, action: "listDrafts", tenantId: "other" }),
    { code: "invalid-argument" },
  );
  const list = await source.request("legislative", { version: 1, action: "listDrafts", limit: 20 });
  assert.equal(list.items.length, 20);
  assert.equal(list.items[0].body, undefined);
});
test("C07 reception never expands to contacts or private notes; mutations share revision", async () => {
  const s = scope(),
    { source } = createContractFixture(s);
  const list = await source.request("political", { version: 1, action: "listReception" });
  assert.ok(list.items.every(api.validReception));
  assert.equal(api.validReception({ ...list.items[0], phone: "private" }), false);
  const leader = await source.request("political", {
    version: 1,
    action: "getLeader",
    leaderId: "leader-1",
  });
  assert.equal(api.validLeader(leader), true);
  assert.equal(api.validLeader({ ...leader, email: "private@example.test" }), false);
  const operationId = crypto.randomUUID();
  await source.request("political", {
    version: 1,
    action: "addLeaderNote",
    leaderId: "leader-1",
    operationId,
    expectedRevision: 0,
    body: "Nota sintética",
  });
  await assert.rejects(
    source.request("political", {
      version: 1,
      action: "saveLeader",
      leaderId: "leader-1",
      operationId: crypto.randomUUID(),
      expectedRevision: 0,
      fields: { name: "Novo", active: true },
    }),
    { code: "aborted" },
  );
  s.permissions = ["politica.recepcao.read"];
  await assert.rejects(
    source.request("political", { version: 1, action: "getLeaderContacts", leaderId: "leader-1" }),
    { code: "permission-denied" },
  );
});
test("C08 consent revocation persists through registration replay; check-in is unique", async () => {
  const { source } = createContractFixture(scope()),
    eventId = fixtureId(1),
    registrationId = crypto.randomUUID();
  const q = {
    version: 1,
    action: "registerPublic",
    token: "synthetic-invite",
    registrationId,
    name: "Participante fictício",
    consentVersion: "v1",
    consents: { participation: true, photos: true, whatsapp: false, email: false },
  };
  const r = await source.request("events", q);
  assert.equal(r.checkIn, false);
  assert.equal(r.channelOwnership, "unverified");
  await source.request("events", {
    version: 1,
    action: "revokeConsent",
    token: r.managementToken,
    purposes: ["photos"],
  });
  await source.request("events", q);
  await assert.rejects(
    source.request("media", {
      version: 1,
      action: "uploadPhoto",
      eventId,
      operationId: crypto.randomUUID(),
      base64: "iVBORw0KGgo=",
      mime: "image/png",
      registrationIds: [registrationId],
      subjectsDeclaration: "listed_participants_only",
    }),
    { code: "failed-precondition" },
  );
  const before = (await source.request("events", { version: 1, action: "getEvent", eventId }))
    .checkInCount;
  for (let i = 0; i < 2; i++)
    await source.request("events", {
      version: 1,
      action: "checkIn",
      eventId,
      registrationId,
      operationId: crypto.randomUUID(),
    });
  const after = await source.request("events", { version: 1, action: "getEvent", eventId });
  assert.equal(after.checkInCount, before + 1);
  assert.equal(api.validEvent(after), true);
  await source.request("events", {
    version: 1,
    action: "withdrawRegistration",
    token: r.managementToken,
  });
  assert.equal((await source.request("events", q)).status, "withdrawn");
  await assert.rejects(
    source.request("events", {
      version: 1,
      action: "checkIn",
      eventId,
      registrationId,
      operationId: crypto.randomUUID(),
    }),
    { code: "failed-precondition" },
  );
});
test("C09 brief, immutable export bytes and coach without invented inference", async () => {
  const { source } = createContractFixture(scope()),
    config = { kind: "executive", years: [2026] },
    operationId = crypto.randomUUID();
  const receipt = await source.request("briefs", {
    version: 1,
    action: "createReport",
    config,
    operationId,
  });
  assert.equal(api.confirmedOperation(receipt, "briefs", operationId), true);
  const report = await source.request("briefs", {
    version: 1,
    action: "getReport",
    reportId: receipt.reportId,
  });
  assert.equal(report.actionsExecuted, false);
  assert.equal(report.generator, "DETERMINISTIC_V1");
  for (const format of ["txt", "json", "pdf"]) {
    const file = await source.request("briefs", {
      version: 1,
      action: "exportReport",
      reportId: receipt.reportId,
      format,
    });
    const bytes = Buffer.from(file.base64, "base64");
    const hash = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
    assert.equal(hash, file.sha256);
    if (format === "pdf") assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
  }
  const coach = await source.request("coach", {
    version: 1,
    action: "generate",
    operationId: crypto.randomUUID(),
    years: [2026],
    focus: "all",
  });
  assert.equal(coach.selection, "DETERMINISTIC_INSUFFICIENT_CONTEXT");
  assert.equal(coach.actionsExecuted, false);
  assert.equal(api.confirmedOperation({ ...coach, version: 2 }, "coach", coach.operationId), false);
  assert.equal(api.safeDownloadUrl("javascript:alert(1)"), null);
});
