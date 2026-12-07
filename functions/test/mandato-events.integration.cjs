const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoEvents } = require("../lib/mandato-events");
after(() => db.terminate());
async function setup(role = "admin") {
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
  assert.equal((await f.call({ action: "getEvent", eventId: f.eventId })).publicRegistrationEnabled, true);
  assert.equal((await f.call({ action: "listEvents" })).items[0].publicRegistrationEnabled, true);
  assert.equal((await f.publicCall({ action: "getPublicEvent", token: f.invite.token })).publicRegistrationEnabled, undefined);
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
  await f.call({ action: "saveEvent", eventId: f.eventId, operationId: randomUUID(), expectedRevision: 1,
    fields: { ...f.fields, requester: "Contato sintético", officeResponsible: "Responsável sintético", assessors: "Equipe sintética", amendmentReferences: "Referência declarada" } });
  const details = await f.call({ action: "getEvent", eventId: f.eventId });
  assert.equal(details.requester, "Contato sintético");
  const invitation = await f.call({ action: "createInvite", eventId: f.eventId, operationId: randomUUID(), expiresAt: new Date(Date.now() + 3600000).toISOString() });
  const publicEvent = await f.publicCall({ action: "getPublicEvent", token: invitation.token });
  assert.equal(publicEvent.requester, undefined);
  const request = registration(invitation.token, { municipality: "Cidade sintética", topic: "Saúde", organization: "Entidade sintética" });
  const first = await f.publicCall(request);
  assert.deepEqual(await f.publicCall(request), first);
  await assert.rejects(f.publicCall({ ...request, topic: "Educação" }), { code: "aborted" });
  const list = await f.call({ action: "listRegistrations", eventId: f.eventId });
  assert.equal(list.items[0].municipality, undefined);
  assert.equal(list.items[0].organization, undefined);
});
