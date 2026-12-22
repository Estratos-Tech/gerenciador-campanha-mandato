const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoEvents } = require("../lib/mandato-events");
after(() => db.terminate());
async function setup(role = "admin", v2 = false) {
  const tenant = randomUUID(),
    uid = randomUUID(),
    branch = randomUUID(),
    eventId = randomUUID(),
    tokenKey = randomBytes(32),
    batch = db.batch();
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  batch.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    active: true,
    role,
    leaderId: branch,
    policyVersion: 1,
    revision: 0,
    profileIds: ["articulacao_territorial"],
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await batch.commit();
  if (v2) {
    const { V2_PERMISSIONS } = require("../lib/mandato-permission-catalog");
    const { systemProfileSeedV2 } = require("../lib/mandato-migration-v2");
    const b = db.batch(),
      root = db.doc(`mandatoGovernance/${tenant}`),
      seeds = systemProfileSeedV2(tenant);
    b.set(root, {
      policyVersion: 2,
      catalogVersion: 2,
      state: "ready",
      legacyConverged: true,
      policyRevision: 1,
      revision: 1,
      managerCount: 1,
      profileCount: seeds.length + 1,
      delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id).sort(),
    });
    for (const { id, ...row } of seeds) b.set(root.collection("profiles").doc(id), row);
    b.set(root.collection("profiles").doc("events-fixture"), {
      schemaVersion: 2,
      tenantId: tenant,
      name: "Eventos sintéticos",
      nameKey: "eventos sintéticos",
      kind: "custom",
      status: "active",
      revision: 1,
      permissionIds: [
        "politica.eventos.read",
        "politica.eventos.write",
        "politica.eventos.ata.read",
        "politica.eventos.ata.write",
      ].sort(),
    });
    b.update(db.doc(`users/${uid}`), {
      policyVersion: 2,
      governanceTenantId: tenant,
      profileIds: ["events-fixture"],
    });
    await b.commit();
  }
  const call = (q) =>
    handleMandatoEvents(db, uid, { version: 1, ...q }, { enabled: true, tokenKey });
  const publicCall = (q) =>
    handleMandatoEvents(db, undefined, { version: 1, ...q }, { enabled: true, tokenKey });
  const fields = {
    title: "Evento sintético",
    startsAt: "2027-01-01T12:00:00Z",
    endsAt: null,
    location: "Local de teste",
    active: true,
    publicRegistrationEnabled: true,
  };
  await call({
    action: "saveEvent",
    eventId,
    operationId: randomUUID(),
    expectedRevision: 0,
    fields,
  });
  const inviteQuery = {
    action: "createInvite",
    eventId,
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const invite = await call(inviteQuery);
  return { tenant, uid, branch, eventId, tokenKey, call, publicCall, fields, invite, inviteQuery };
}
function registration(token, overrides = {}) {
  return {
    action: "registerPublic",
    token,
    registrationId: randomUUID(),
    name: "Participante sintético",
    phone: "5500000000000",
    email: "fixture@example.test",
    consentVersion: "v1",
    consents: { participation: true, whatsapp: false, email: false, photos: false },
    ...overrides,
  };
}
test("C08 conta retiradas antes da entrada uma única vez e preserva o total histórico", async () => {
  const f = await setup();
  const details = () => f.call({ action: "getEvent", eventId: f.eventId });
  const receipt = await f.publicCall(registration(f.invite.token));
  assert.equal((await details()).waitingCount, 1);
  const withdraw = () => f.publicCall({ action: "withdrawRegistration", token: receipt.managementToken });
  await Promise.all([withdraw(), withdraw()]);
  assert.equal((await details()).waitingCount, 0);
  assert.equal((await details()).registrationCount, 1);
  assert.equal((await details()).checkInCount, 0);
});
test("C08 convite manual pode vencer no início do evento mesmo após sete dias", async () => {
  const f = await setup();
  const startsAt = new Date(Date.now() + 30 * 86400000).toISOString();
  await f.call({ action: "saveEvent", eventId: f.eventId, operationId: randomUUID(),
    expectedRevision: 1, fields: { ...f.fields, startsAt } });
  const command = { action: "createInvite", eventId: f.eventId, operationId: randomUUID(), expiresAt: startsAt };
  const invite = await f.call(command);
  assert.equal(invite.expiresAt, startsAt);
  assert.deepEqual(await f.call(command), invite);
  await assert.rejects(f.call({ ...command, operationId: randomUUID(),
    expiresAt: new Date(Date.parse(startsAt) + 60000).toISOString() }), { code: "invalid-argument" });
  await f.call({ action: "saveEvent", eventId: f.eventId, operationId: randomUUID(),
    expectedRevision: 2, fields: { ...f.fields, startsAt: new Date(Date.now() - 60000).toISOString() } });
  await assert.rejects(f.call({ ...command, operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 60000).toISOString() }), { code: "invalid-argument" });
});

test("C08 origem opaca, consentimentos separados e recibo sem token persistido", async () => {
  const f = await setup(),
    q = registration(f.invite.token);
  assert.deepEqual(await f.call(f.inviteQuery), f.invite);
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: f.inviteQuery.operationId }),
    f.invite,
  );
  const receipt = await db
    .doc(`mandatoEvents/${f.tenant}/operators/${f.uid}/operations/${f.inviteQuery.operationId}`)
    .get();
  assert.equal(receipt.get("result.token"), undefined);
  assert.doesNotMatch(JSON.stringify(receipt.data()), new RegExp(f.invite.token));
  const preview = await f.publicCall({ action: "getPublicEvent", token: f.invite.token });
  assert.equal(preview.title, "Evento sintético");
  assert.equal(preview.tenantId, undefined);
  const [a, b] = await Promise.all([f.publicCall(q), f.publicCall(q)]);
  assert.deepEqual(a, b);
  const saved = await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/registrations/${q.registrationId}`)
    .get();
  assert.equal(saved.get("issuerUid"), f.uid);
  assert.equal(saved.get("consents.whatsapp"), false);
  assert.ok(saved.get("consentedAt"));
  assert.equal((await f.call({ action: "getEvent", eventId: f.eventId })).registrationCount, 1);
  assert.equal(
    (await f.call({ action: "getEvent", eventId: f.eventId })).publicRegistrationEnabled,
    true,
  );
  assert.equal((await f.call({ action: "listEvents" })).items[0].publicRegistrationEnabled, true);
  assert.equal(
    (await f.publicCall({ action: "getPublicEvent", token: f.invite.token }))
      .publicRegistrationEnabled,
    undefined,
  );
  assert.equal(a.channelOwnership, "unverified");
  assert.equal(a.checkIn, false);
  for (const extra of [
    { tenantId: "other" },
    { issuerUid: "other" },
    { eventId: randomUUID() },
    { consents: { participation: true } },
  ])
    await assert.rejects(f.publicCall({ ...q, ...extra }), { code: "invalid-argument" });
  await assert.rejects(f.publicCall({ ...q, name: "Outro cadastro sintético" }), {
    code: "aborted",
  });
  const list = await f.call({ action: "listRegistrations", eventId: f.eventId });
  assert.equal(list.items[0].phone, undefined);
  assert.equal(list.items[0].email, undefined);
});
test("C08 presença é ato interno único e retirada funciona após desativação", async () => {
  const f = await setup(),
    q = registration(f.invite.token),
    registered = await f.publicCall(q);
  const commands = Array.from({ length: 3 }, () => ({
    action: "checkIn",
    eventId: f.eventId,
    registrationId: q.registrationId,
    operationId: randomUUID(),
  }));
  const results = await Promise.all(commands.map(f.call));
  assert.equal(new Set(results.map((r) => r.checkedAt)).size, 1);
  assert.equal((await f.call({ action: "getEvent", eventId: f.eventId })).checkInCount, 1);
  const withdraw = () =>
    handleMandatoEvents(db, undefined, {
      version: 1,
      action: "withdrawRegistration",
      token: registered.managementToken,
    });
  assert.equal((await withdraw()).status, "withdrawn");
  assert.equal((await withdraw()).status, "withdrawn");
  const saved = await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/registrations/${q.registrationId}`)
    .get();
  assert.equal(saved.get("state"), "withdrawn");
  assert.equal((await f.call({ action: "getEvent", eventId: f.eventId })).waitingCount, 0);
  for (const purpose of ["participation", "whatsapp", "email", "photos"])
    assert.equal(saved.get(`consents.${purpose}`), false);
  await assert.rejects(f.call({ ...commands[0], operationId: randomUUID() }), {
    code: "failed-precondition",
  });
  assert.equal((await f.publicCall(q)).status, "withdrawn");
  assert.equal((await f.call({ action: "getEvent", eventId: f.eventId })).checkInCount, 1);
});
test("C08 nega ramo, tenant, emissor revogado, data inválida e convite invalidado por revisão", async () => {
  const f = await setup("leader"),
    other = await setup();
  await assert.rejects(f.call({ action: "getEvent", eventId: other.eventId }), {
    code: "not-found",
  });
  await assert.rejects(
    f.call({
      action: "saveEvent",
      eventId: randomUUID(),
      operationId: randomUUID(),
      expectedRevision: 0,
      fields: { ...f.fields, startsAt: "2027-02-30T12:00:00Z" },
    }),
    { code: "invalid-argument" },
  );
  await db.doc(`users/${f.uid}`).update({ leaderId: "another-branch" });
  await assert.rejects(f.call({ action: "getEvent", eventId: f.eventId }), { code: "not-found" });
  await assert.rejects(f.publicCall({ action: "getPublicEvent", token: f.invite.token }), {
    code: "failed-precondition",
  });
  await db.doc(`users/${f.uid}`).update({ leaderId: f.branch, active: false });
  await assert.rejects(f.publicCall(registration(f.invite.token)), { code: "failed-precondition" });
  await db.doc(`users/${f.uid}`).update({ active: true });
  await f.call({
    action: "saveEvent",
    eventId: f.eventId,
    operationId: randomUUID(),
    expectedRevision: 1,
    fields: f.fields,
  });
  await assert.rejects(f.publicCall({ action: "getPublicEvent", token: f.invite.token }), {
    code: "failed-precondition",
  });
  await assert.rejects(handleMandatoEvents(db, f.uid, { version: 1, action: "listEvents" }), {
    code: "failed-precondition",
  });
});

test("C08 revoga uma finalidade sem cancelar participação e concilia mudança de chave", async () => {
  const f = await setup(),
    q = registration(f.invite.token, {
      consents: { participation: true, whatsapp: true, email: true, photos: true },
    }),
    registered = await f.publicCall(q);
  const command = {
    version: 1,
    action: "revokeConsent",
    token: registered.managementToken,
    purposes: ["whatsapp", "photos"],
  };
  await handleMandatoEvents(db, undefined, command);
  const saved = await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/registrations/${q.registrationId}`)
    .get();
  assert.equal(saved.get("state"), "registered");
  assert.equal(saved.get("consents.participation"), true);
  assert.equal(saved.get("consents.email"), true);
  assert.equal(saved.get("consents.whatsapp"), false);
  assert.equal(saved.get("consents.photos"), false);
  assert.ok(saved.get("consentRevocations.whatsapp"));
  await assert.rejects(
    handleMandatoEvents(
      db,
      f.uid,
      { version: 1, ...f.inviteQuery },
      { enabled: true, tokenKey: randomBytes(32) },
    ),
    { code: "failed-precondition" },
  );
  // Receipts unrelated to invites can be inspected without loading a signing key.
  const operationId = randomUUID();
  await f.call({
    action: "saveEvent",
    eventId: f.eventId,
    operationId,
    expectedRevision: 1,
    fields: f.fields,
  });
  const receipt = await handleMandatoEvents(
    db,
    f.uid,
    { version: 1, action: "inspectOperation", operationId },
    {
      enabled: true,
      loadTokenKey: async () => {
        throw Error("Não deve carregar chave");
      },
    },
  );
  assert.equal(receipt.revision, 2);
});

test("C08 limite cumulativo não impede conciliar inscrição existente nem grava inscrição excedente", async () => {
  const f = await setup(),
    q = registration(f.invite.token);
  await f.publicCall(q);
  await db.doc(`mandatoEvents/${f.tenant}/events/${f.eventId}`).update({ registrationCount: 5000 });
  assert.equal((await f.publicCall(q)).status, "registered");
  const extra = registration(f.invite.token);
  await assert.rejects(f.publicCall(extra), { code: "resource-exhausted" });
  assert.equal(
    (
      await db
        .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/registrations/${extra.registrationId}`)
        .get()
    ).exists,
    false,
  );
});

test("C08 dados adicionais permanecem privados e conciliam a inscrição", async () => {
  const f = await setup();
  await f.call({
    action: "saveEvent",
    eventId: f.eventId,
    operationId: randomUUID(),
    expectedRevision: 1,
    fields: {
      ...f.fields,
      requester: "Contato sintético",
      officeResponsible: "Responsável sintético",
      assessors: "Equipe sintética",
      amendmentReferences: "Referência declarada",
    },
  });
  const details = await f.call({ action: "getEvent", eventId: f.eventId });
  assert.equal(details.requester, "Contato sintético");
  const invitation = await f.call({
    action: "createInvite",
    eventId: f.eventId,
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  const publicEvent = await f.publicCall({ action: "getPublicEvent", token: invitation.token });
  assert.equal(publicEvent.requester, undefined);
  const request = registration(invitation.token, {
    municipality: "Cidade sintética",
    topic: "Saúde",
    organization: "Entidade sintética",
  });
  const first = await f.publicCall(request);
  assert.deepEqual(await f.publicCall(request), first);
  await assert.rejects(f.publicCall({ ...request, topic: "Educação" }), { code: "aborted" });
  const list = await f.call({ action: "listRegistrations", eventId: f.eventId });
  assert.equal(list.items[0].municipality, undefined);
  assert.equal(list.items[0].organization, undefined);
});

test("C08 propostas das emendas exigem leitura orçamentária e preservam projetos de lei", async () => {
  const f = await setup("admin", true);
  await assert.rejects(f.call({ action: "listEventProposalOptions", year: 2026 }), { code: "permission-denied" });
  await assert.rejects(f.call({ action: "saveEvent", eventId: f.eventId, operationId: randomUUID(), expectedRevision: 1,
    fields: { ...f.fields, budgetProposals: [{ id: "a".repeat(64), amendment: "202600000001" }] } }), { code: "permission-denied" });
  await f.call({ action: "saveEvent", eventId: f.eventId, operationId: randomUUID(), expectedRevision: 1,
    fields: { ...f.fields, amendmentReferences: "PL 1842/2026" } });
  const event = await f.call({ action: "getEvent", eventId: f.eventId });
  assert.equal(event.amendmentReferences, "PL 1842/2026");
  assert.deepEqual(event.budgetProposals, []);
  assert.equal(event.budgetProposalDetails, null);
});

test("C08 consulta propostas reais das emendas para o seletor do evento", async () => {
  const f = await setup();
  const owner = { source: "camara", id: "99999", name: "Parlamentar Sintético", budgetAuthorCode: "1234" };
  const { amendmentIdentityFingerprint, amendmentScopeHash } = require("../lib/amendment-cache");
  const { mergeAmendments } = require("../lib/amendments-unified");
  const { stageSavedRevision } = require("../lib/amendment-saved-read");
  const amendment = "202612340001";
  const scope = db.doc(`amendmentMonitors/${f.tenant}/scopes/${amendmentScopeHash(2026, "1234")}`);
  const batch = db.batch();
  batch.update(db.doc(`users/${f.uid}`), { profileIds: ["articulacao_territorial", "assessor_orcamento"] });
  batch.update(db.doc(`tenants/${f.tenant}`), { parliamentarian: owner });
  batch.set(db.doc(`amendmentMonitors/${f.tenant}`), {
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [{ year: 2026, authorCode: "1234", verified: true, scope: "a".repeat(64) }],
  });
  batch.set(scope, { schemaVersion: 2, year: 2026, authorCode: "1234", generatedAt: Timestamp.now() });
  batch.set(scope.collection("amendments").doc(amendment), { active: true, amendment, row: { amendment } });
  await batch.commit();
  const sources = [{ source: "transparencia", status: "ok" }];
  const rows = mergeAmendments([{
    id: "001", proposalNumber: "8716/2026", source: "transparencia", amendment, year: 2026,
    beneficiary: "Município sintético", status: "Proposta", date: "", amount: null, payment: false, detail: "",
  }], 2026, "1234", sources);
  const revision = await stageSavedRevision(scope, rows, [], sources, new Date());
  await scope.update({ consultationRevision: revision, consultationSources: sources });
  const page = await f.call({ action: "listEventProposalOptions", year: 2026 });
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].amendment, amendment);
  assert.equal(page.items[0].title, "8716/2026");
});

test("AP10 ata persiste autoria e estado, concilia recibo e rejeita revisão concorrente", async () => {
  const f = await setup("admin", true),
    blockId = randomUUID();
  const command = {
    action: "saveMinuteBlock",
    eventId: f.eventId,
    blockId,
    operationId: randomUUID(),
    expectedRevision: 0,
    fields: { kind: "follow_up", text: "Encaminhamento sintético", completed: false },
  };
  const result = await f.call(command);
  assert.equal(result.revision, 1);
  assert.deepEqual(await f.call(command), result);
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: command.operationId }),
    result,
  );
  let page = await f.call({ action: "listMinuteBlocks", eventId: f.eventId });
  assert.equal(page.items[0].authorUid, f.uid);
  assert.equal(page.items[0].text, command.fields.text);
  assert.equal(page.items[0].completed, false);
  const updates = [true, false].map((completed) => ({
    ...command,
    operationId: randomUUID(),
    expectedRevision: 1,
    fields: { ...command.fields, completed },
  }));
  const concurrent = await Promise.allSettled(updates.map(f.call));
  assert.equal(concurrent.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(concurrent.find((r) => r.status === "rejected").reason.code, "aborted");
  page = await f.call({ action: "listMinuteBlocks", eventId: f.eventId });
  assert.equal(page.items[0].revision, 2);
  assert.equal(page.items[0].authorUid, f.uid);
  await assert.rejects(f.call({ ...command, fields: { ...command.fields, text: "Alterado" } }), {
    code: "aborted",
  });
  await assert.rejects(
    f.call({
      ...command,
      blockId: randomUUID(),
      operationId: randomUUID(),
      fields: { ...command.fields, text: "  " },
    }),
    { code: "invalid-argument" },
  );
});

test("AP07/AP10 paginação mantém evento/tenant/ramo e AP12 projeta checkedAt real", async () => {
  const f = await setup("leader", true),
    other = await setup("admin", true);
  const anotherEvent = randomUUID();
  await f.call({
    action: "saveEvent",
    eventId: anotherEvent,
    operationId: randomUUID(),
    expectedRevision: 0,
    fields: f.fields,
  });
  const first = await f.call({ action: "listEvents", limit: 1 });
  const second = await f.call({ action: "listEvents", limit: 1, afterId: first.nextAfterId });
  assert.notEqual(first.items[0].id, second.items[0].id);
  const blocks = [randomUUID(), randomUUID()].sort();
  for (const blockId of blocks)
    await f.call({
      action: "saveMinuteBlock",
      eventId: f.eventId,
      blockId,
      operationId: randomUUID(),
      expectedRevision: 0,
      fields: { kind: "text", text: "Texto sintético", completed: false },
    });
  const page = await f.call({ action: "listMinuteBlocks", eventId: f.eventId, limit: 1 });
  assert.equal(page.nextAfterId, blocks[0]);
  assert.equal(
    (await f.call({ action: "listMinuteBlocks", eventId: f.eventId, afterId: page.nextAfterId }))
      .items[0].id,
    blocks[1],
  );
  assert.equal(
    (await f.call({ action: "listMinuteBlocks", eventId: anotherEvent })).items.length,
    0,
  );
  await assert.rejects(
    f.call({
      action: "saveMinuteBlock",
      eventId: anotherEvent,
      blockId: blocks[0],
      operationId: randomUUID(),
      expectedRevision: 1,
      fields: { kind: "text", text: "Outro evento", completed: false },
    }),
    { code: "aborted" },
  );
  await assert.rejects(other.call({ action: "listMinuteBlocks", eventId: f.eventId }), {
    code: "not-found",
  });
  await assert.rejects(
    other.call({
      action: "saveMinuteBlock",
      eventId: f.eventId,
      blockId: blocks[0],
      operationId: randomUUID(),
      expectedRevision: 1,
      fields: { kind: "text", text: "Outro gabinete", completed: false },
    }),
    { code: "not-found" },
  );
  const r = registration(f.invite.token);
  await f.publicCall(r);
  assert.equal(
    (await f.call({ action: "listRegistrations", eventId: f.eventId })).items[0].checkedAt,
    null,
  );
  const checkin = await f.call({
    action: "checkIn",
    eventId: f.eventId,
    registrationId: r.registrationId,
    operationId: randomUUID(),
  });
  assert.equal(
    (await f.call({ action: "listRegistrations", eventId: f.eventId })).items[0].checkedAt,
    checkin.checkedAt,
  );
  await db.doc(`users/${f.uid}`).update({ leaderId: "another-branch" });
  await assert.rejects(f.call({ action: "listMinuteBlocks", eventId: f.eventId }), {
    code: "not-found",
  });
});

test("AP10 autorização é revalidada para leitura, escrita e recibos da ata", async () => {
  const f = await setup("admin", true),
    operationId = randomUUID();
  await f.call({
    action: "saveMinuteBlock",
    eventId: f.eventId,
    blockId: randomUUID(),
    operationId,
    expectedRevision: 0,
    fields: { kind: "agenda", text: "Pauta sintética", completed: false },
  });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["recepcao"] });
  for (const command of [
    { action: "listMinuteBlocks", eventId: f.eventId },
    {
      action: "saveMinuteBlock",
      eventId: f.eventId,
      blockId: randomUUID(),
      operationId: randomUUID(),
      expectedRevision: 0,
      fields: { kind: "text", text: "Sem autorização", completed: false },
    },
    { action: "inspectOperation", operationId },
  ])
    await assert.rejects(f.call(command), { code: "permission-denied" });
});

test("C08 exporta o relatório pós-evento com ata, check-ins e fotos autorizadas", async () => {
  const { handleMandatoEventMedia } = require("../lib/mandato-event-media");
  const { PDFDocument } = require("pdf-lib");
  const { PDFParse } = require("pdf-parse");
  const { createCanvas } = require("@napi-rs/canvas");
  const f = await setup("admin", true);
  const r = registration(f.invite.token, {
    consents: { participation: true, whatsapp: false, email: false, photos: true },
  });
  await f.publicCall(r);
  await f.call({ action: "checkIn", eventId: f.eventId, registrationId: r.registrationId, operationId: randomUUID() });
  for (const [kind, text, completed] of [
    ["agenda", "Pauta de teste", false],
    ["text", "Anotação de teste 🧪", false],
    ["follow_up", "Encaminhamento de teste", true],
  ]) await f.call({
    action: "saveMinuteBlock", eventId: f.eventId,
    blockId: randomUUID(), operationId: randomUUID(), expectedRevision: 0,
    fields: { kind, text, completed },
  });
  const png = createCanvas(10, 10).toBuffer("image/png");
  const store = {
    put: async () => ({ generation: "123" }),
    download: async (_path, generation) => {
      assert.equal(generation, "123");
      return png;
    },
    sign: async () => { throw Error("O relatório não deve emitir URL de foto."); },
  };
  const media = (uid, q) => handleMandatoEventMedia(db, uid, { version: 1, ...q }, true, store);
  await media(f.uid, {
    action: "uploadPhoto", eventId: f.eventId, operationId: randomUUID(),
    base64: png.toString("base64"), mime: "image/png",
    registrationIds: [r.registrationId], subjectsDeclaration: "listed_participants_only",
  });
  const command = { action: "exportEventReport", eventId: f.eventId };
  const report = await media(f.uid, command);
  assert.equal(report.mime, "application/pdf");
  assert.equal(report.eventId, f.eventId);
  const pdf = Buffer.from(report.base64, "base64");
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), report.pages);
  assert.ok(report.pages >= 2);
  const parser = new PDFParse({ data: pdf });
  try {
    const text = (await parser.getText()).text;
    assert.match(text, /Check-ins internos: 1/);
    assert.match(text, /Inscrições cumulativas: 1/);
    assert.match(text, /Pauta de teste/);
    assert.match(text, /Anotação de teste/);
    assert.match(text, /\[U\+1F9EA\]/);
    assert.match(text, /Concluído - Encaminhamento de teste/);
    assert.match(text, /Acervo fotográfico interno/);
    assert.doesNotMatch(text, /fixture@example.test|5500000000000/);
  } finally { await parser.destroy(); }

  const other = await setup("admin", true);
  await assert.rejects(media(other.uid, command), { code: "not-found" });
  const legacy = await setup();
  await assert.rejects(media(legacy.uid, { ...command, eventId: legacy.eventId }), { code: "permission-denied" });
  const original = store.download;
  store.download = async (...args) => {
    const bytes = await original(...args);
    await db.doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/registrations/${r.registrationId}`)
      .update({ "consents.photos": false });
    return bytes;
  };
  await assert.rejects(media(f.uid, command), { code: "failed-precondition" });
  store.download = original;
  const withoutPhoto = await media(f.uid, command);
  assert.ok(withoutPhoto.pages < report.pages);
});
