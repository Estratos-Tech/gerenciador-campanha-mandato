const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoEvents } = require("../lib/mandato-events");
const { handleMandatoEventSurveys } = require("../lib/mandato-event-surveys");
after(() => db.terminate());
async function setup(role = "admin") {
  const tenant = randomUUID(),
    uid = randomUUID(),
    branch = randomUUID(),
    eventId = randomUUID(),
    surveyId = randomUUID(),
    tokenKey = randomBytes(32),
    b = db.batch();
  b.set(db.doc(`tenants/${tenant}`), { status: "active" });
  b.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    role,
    leaderId: branch,
    active: true,
    policyVersion: 1,
    revision: 0,
    profileIds: ["articulacao_territorial", "comunicacao"],
    platformRole: "platform_admin",
  });
  b.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await b.commit();
  const call = (q) =>
      handleMandatoEventSurveys(db, uid, { version: 1, ...q }, { enabled: true, tokenKey }),
    publicCall = (q) =>
      handleMandatoEventSurveys(db, undefined, { version: 1, ...q }, { enabled: true, tokenKey }),
    events = (q) => handleMandatoEvents(db, uid, { version: 1, ...q }, { enabled: true, tokenKey }),
    publicEvents = (q) =>
      handleMandatoEvents(db, undefined, { version: 1, ...q }, { enabled: true, tokenKey }),
    fields = {
      title: "Evento sintético",
      startsAt: "2027-01-01T12:00:00Z",
      endsAt: null,
      location: "Local sintético",
      active: true,
      publicRegistrationEnabled: true,
    };
  await events({
    action: "saveEvent",
    eventId,
    operationId: randomUUID(),
    expectedRevision: 0,
    fields,
  });
  const eventInvite = await events({
    action: "createInvite",
    eventId,
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  const save = {
    action: "saveSurvey",
    eventId,
    surveyId,
    operationId: randomUUID(),
    expectedRevision: 0,
    state: "open",
    templateVersion: "event_feedback_v1",
  };
  await call(save);
  const register = async () => {
    const registrationId = randomUUID(),
      registered = await publicEvents({
        action: "registerPublic",
        token: eventInvite.token,
        registrationId,
        name: "Participante sintético",
        phone: "5500000000000",
        consentVersion: "v1",
        consents: { participation: true, whatsapp: false, email: false, photos: false },
      });
    return { registrationId, registered };
  };
  const invite = (registrationId) =>
    call({
      action: "createSurveyInvite",
      eventId,
      surveyId,
      registrationId,
      operationId: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
  const ref = db.doc(`mandatoEvents/${tenant}/events/${eventId}/surveys/${surveyId}`),
    get = () => call({ action: "getSurvey", eventId, surveyId });
  return {
    tenant,
    uid,
    branch,
    eventId,
    surveyId,
    tokenKey,
    call,
    publicCall,
    events,
    publicEvents,
    fields,
    save,
    register,
    invite,
    ref,
    get,
  };
}
const response = (token) => ({
  action: "respond",
  token,
  consent: true,
  consentVersion: "event_feedback_v1",
  answers: { organization: 4, accessibility: 3, information: 5 },
});
test("C08 pesquisa operacional integra inscrição real, consentimento próprio e capacidade sem ampliar token anterior", async () => {
  const f = await setup(),
    { registrationId, registered } = await f.register(),
    invite = await f.invite(registrationId),
    q = response(invite.token);
  const preview = await f.publicCall({ action: "getPublicSurvey", token: invite.token });
  assert.equal(preview.template.version, "event_feedback_v1");
  assert.equal(preview.template.questions.length, 3);
  assert.doesNotMatch(
    JSON.stringify(preview),
    /5500000000000|Participante sintético|issuerUid|tenantId|registrationId/,
  );
  await assert.rejects(
    f.publicCall({ action: "getPublicSurvey", token: registered.managementToken }),
    { code: "failed-precondition" },
  );
  const [a, b] = await Promise.all([f.publicCall(q), f.publicCall(q)]);
  assert.deepEqual(a, b);
  assert.equal(a.status, "recorded");
  const secondInvite = await f.invite(registrationId);
  assert.deepEqual(await f.publicCall(response(secondInvite.token)), a);
  const result = await f.get();
  assert.equal(result.responseCount, 1);
  assert.equal(result.activeResponses, 1);
  assert.equal(result.statistics, null);
  assert.equal(result.statisticsState, "insufficient_responses");
  const row = (await f.ref.collection("responses").doc(registrationId).get()).data();
  assert.ok(row.consentedAt);
  assert.equal(row.consentVersion, "event_feedback_v1");
  assert.equal(row.answers.organization, 4);
  assert.equal(row.phone, undefined);
  assert.equal(row.name, undefined);
  assert.doesNotMatch(JSON.stringify(row), new RegExp(invite.token + "|" + a.managementToken));
  const registration = await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/registrations/${registrationId}`)
    .get();
  assert.equal(registration.get("consents.whatsapp"), false);
  assert.equal(registration.get("consents.photos"), false);
  assert.equal((await f.events({ action: "getEvent", eventId: f.eventId })).checkInCount, 0);
});
test("C08 estatística usa respostas vigentes, suprime grupos pequenos e retirada não conta duas vezes", async () => {
  const f = await setup(),
    results = [];
  for (let i = 0; i < 5; i++) {
    const { registrationId } = await f.register(),
      invite = await f.invite(registrationId);
    results.push(
      await f.publicCall({
        ...response(invite.token),
        answers: { organization: i + 1, accessibility: 3, information: 5 },
      }),
    );
  }
  let result = await f.get();
  assert.equal(result.statisticsState, "available");
  assert.deepEqual(result.statistics.organization, [1, 1, 1, 1, 1]);
  assert.deepEqual(result.statistics.accessibility, [0, 0, 5, 0, 0]);
  assert.deepEqual(result.statistics.information, [0, 0, 0, 0, 5]);
  const q = { version: 1, action: "withdrawResponse", token: results[0].managementToken };
  assert.deepEqual(
    await handleMandatoEventSurveys(db, undefined, q),
    await handleMandatoEventSurveys(db, undefined, q),
  );
  result = await f.get();
  assert.equal(result.activeResponses, 4);
  assert.equal(result.responseCount, 5);
  assert.equal(result.statistics, null);
  const stored = (await f.ref.get()).data();
  assert.deepEqual(stored.histogram.organization, [0, 1, 1, 1, 1]);
  const responses = await f.ref.collection("responses").where("state", "==", "withdrawn").get();
  assert.equal(responses.size, 1);
  assert.equal(responses.docs[0].get("answers"), null);
  await f.ref.update({ "histogram.organization": [0, 0, 0, 0, 0] });
  await assert.rejects(f.get(), { code: "failed-precondition" });
});
test("C08 pesquisa recusa texto livre, origem controlada pelo cliente e respostas fora do template", async () => {
  const f = await setup(),
    { registrationId } = await f.register(),
    invite = await f.invite(registrationId),
    q = response(invite.token);
  for (const extra of [
    { registrationId },
    { tenantId: "other" },
    { issuerUid: "other" },
    { eventId: f.eventId },
    { body: "Texto não permitido" },
    { consent: false },
    { consentVersion: "v1" },
    { answers: { organization: 4 } },
    { answers: { organization: 0, accessibility: 3, information: 5 } },
    { answers: { organization: 4, accessibility: 3, information: 6 } },
    { answers: { organization: 4, accessibility: 3, information: 5, party: "SINT" } },
  ])
    await assert.rejects(f.publicCall({ ...q, ...extra }), { code: "invalid-argument" });
  for (const extra of [
    { questions: ["Preferência política"] },
    { templateVersion: "custom" },
    { title: "Livre" },
    { rootLeaderId: "other" },
  ])
    await assert.rejects(f.call({ ...f.save, ...extra }), { code: "invalid-argument" });
  assert.equal((await f.get()).responseCount, 0);
  await assert.rejects(f.publicCall({ action: "withdrawResponse", token: invite.token }), {
    code: "failed-precondition",
  });
});
test("C08 pesquisas respeitam tenant, raiz e grants sem privilégio operacional de plataforma", async () => {
  const f = await setup("leader"),
    other = await setup();
  const { registrationId } = await f.register();
  await assert.rejects(
    other.call({ action: "getSurvey", eventId: f.eventId, surveyId: f.surveyId }),
    { code: "not-found" },
  );
  await db.doc(`users/${f.uid}`).update({ profileIds: ["recepcao"] });
  await assert.rejects(f.get(), { code: "permission-denied" });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["comunicacao"] });
  assert.equal((await f.get()).state, "open");
  const invite = await f.invite(registrationId);
  await db.doc(`users/${f.uid}`).update({ leaderId: randomUUID() });
  await assert.rejects(f.get(), { code: "not-found" });
  await assert.rejects(f.publicCall(response(invite.token)), { code: "not-found" });
  await db
    .doc(`users/${f.uid}`)
    .update({ leaderId: f.branch, profileIds: ["articulacao_territorial"] });
  await assert.rejects(f.publicCall(response(invite.token)), { code: "permission-denied" });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["comunicacao"], tenantId: other.tenant });
  await assert.rejects(f.publicCall(response(invite.token)), { code: "not-found" });
});
test("C08 convite e revogação concorrentes serializam; token emitido perde autoridade", { timeout: 30000 }, async () => {
  const f = await setup(),
    { registrationId } = await f.register(),
    q = {
      action: "createSurveyInvite",
      eventId: f.eventId,
      surveyId: f.surveyId,
      registrationId,
      operationId: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    };
  let releaseKey, signalKey;
  const keyEntered = new Promise((resolve) => { signalKey = resolve; });
  const keyReleased = new Promise((resolve) => { releaseKey = resolve; });
  const pendingInvite = handleMandatoEventSurveys(
    db, f.uid, { version: 1, ...q },
    { enabled: true, loadTokenKey: async () => {
      signalKey();
      await keyReleased;
      return f.tokenKey;
    } },
  );
  await keyEntered;
  const revoke = db.doc(`users/${f.uid}`).update({ profileIds: ["recepcao"] });
  releaseKey();
  const [inviteResult] = await Promise.all([pendingInvite.then(
    (value) => ({ status: "fulfilled", value }),
    (reason) => ({ status: "rejected", reason }),
  ), revoke]);
  if (inviteResult.status === "fulfilled") {
    await assert.rejects(f.publicCall({ action: "getPublicSurvey", token: inviteResult.value.token }),
      { code: "permission-denied" });
  } else {
    assert.equal(inviteResult.reason.code, "permission-denied");
  }
  await assert.rejects(f.call({ ...q, operationId: randomUUID() }), { code: "permission-denied" });
  const invites = await db.collection("mandatoSurveyInvites").where("tenantId", "==", f.tenant).get();
  assert.equal(invites.size, inviteResult.status === "fulfilled" ? 1 : 0);
});
test("C08 versão de pesquisa/evento invalida convite e pesquisa encerrada não reabre", async () => {
  const f = await setup(),
    { registrationId } = await f.register(),
    invite = await f.invite(registrationId);
  const update = { ...f.save, operationId: randomUUID(), expectedRevision: 1 };
  await f.call(update);
  await assert.rejects(f.publicCall(response(invite.token)), { code: "failed-precondition" });
  const current = await f.invite(registrationId);
  await f.publicCall(response(current.token));
  await assert.rejects(f.call({ ...f.save, operationId: randomUUID() }), { code: "aborted" });
  await f.events({
    action: "saveEvent",
    eventId: f.eventId,
    operationId: randomUUID(),
    expectedRevision: 1,
    fields: f.fields,
  });
  await assert.rejects(f.publicCall({ action: "getPublicSurvey", token: current.token }), {
    code: "failed-precondition",
  });
  await f.call({ ...f.save, operationId: randomUUID(), expectedRevision: 2, state: "closed" });
  await assert.rejects(
    f.call({ ...f.save, operationId: randomUUID(), expectedRevision: 3, state: "open" }),
    { code: "failed-precondition" },
  );
  assert.equal((await f.get()).responseCount, 1);
  assert.equal((await f.get()).revision, 3);
});
test("C08 retirada da resposta permanece disponível após encerramento, revogação e desativação", async () => {
  const f = await setup(),
    { registrationId } = await f.register(),
    invite = await f.invite(registrationId),
    result = await f.publicCall(response(invite.token));
  await f.call({ ...f.save, operationId: randomUUID(), expectedRevision: 1, state: "closed" });
  await db.doc(`users/${f.uid}`).update({ active: false });
  await db.doc(`tenants/${f.tenant}`).update({ status: "inactive" });
  await db.doc(`mandatoEvents/${f.tenant}/events/${f.eventId}`).update({ active: false });
  const withdraw = () =>
    handleMandatoEventSurveys(db, undefined, {
      version: 1,
      action: "withdrawResponse",
      token: result.managementToken,
    });
  assert.equal((await withdraw()).status, "withdrawn");
  assert.equal((await withdraw()).status, "withdrawn");
  assert.equal((await f.ref.get()).get("activeResponses"), 0);
  assert.equal((await f.ref.get()).get("responseCount"), 1);
  assert.equal(
    (await f.ref.collection("responses").doc(registrationId).get()).get("answers"),
    null,
  );
  await assert.rejects(f.publicCall(response(invite.token)), { code: "failed-precondition" });
});
test("C08 participação retirada, convite vencido e chave ausente impedem novas respostas", async () => {
  const f = await setup(),
    { registrationId, registered } = await f.register(),
    invite = await f.invite(registrationId);
  await f.publicEvents({ action: "withdrawRegistration", token: registered.managementToken });
  await assert.rejects(f.publicCall(response(invite.token)), { code: "failed-precondition" });
  const another = await f.register(),
    second = await f.invite(another.registrationId),
    inviteRef = db.doc(
      `mandatoSurveyInvites/${require("node:crypto").createHash("sha256").update(JSON.stringify(second.token)).digest("hex")}`,
    );
  await inviteRef.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  await assert.rejects(f.publicCall({ action: "getPublicSurvey", token: second.token }), {
    code: "failed-precondition",
  });
  const third = await f.invite(another.registrationId);
  await assert.rejects(
    handleMandatoEventSurveys(
      db,
      undefined,
      { version: 1, ...response(third.token) },
      { enabled: true },
    ),
    { code: "failed-precondition" },
  );
  assert.equal((await f.get()).responseCount, 0);
  await assert.rejects(
    handleMandatoEventSurveys(db, f.uid, {
      version: 1,
      action: "getSurvey",
      eventId: f.eventId,
      surveyId: f.surveyId,
    }),
    { code: "failed-precondition" },
  );
});
test("C08 concorrência, recibo e limites não duplicam pesquisa/resposta ou retornam segredo persistido", async () => {
  const f = await setup(),
    surveyId = randomUUID(),
    save = { ...f.save, surveyId, operationId: randomUUID() };
  const [a, b] = await Promise.all([f.call(save), f.call(save)]);
  assert.deepEqual(a, b);
  assert.equal(
    (await f.call({ action: "listSurveys", eventId: f.eventId, limit: 1 })).items.length,
    1,
  );
  assert.deepEqual(
    await f.call({ action: "inspectOperation", eventId: f.eventId, operationId: save.operationId }),
    a,
  );
  const { registrationId } = await f.register(),
    invite = await f.invite(registrationId),
    command = response(invite.token);
  const results = await Promise.allSettled([
    f.publicCall(command),
    f.publicCall({ ...command, answers: { ...command.answers, organization: 1 } }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.find((r) => r.status === "rejected").reason.code, "aborted");
  assert.equal((await f.get()).responseCount, 1);
  const receipts = await db
    .collection(`mandatoEvents/${f.tenant}/surveyOperators/${f.uid}/operations`)
    .get();
  assert.doesNotMatch(JSON.stringify(receipts.docs.map((d) => d.data())), new RegExp(invite.token));
  await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}/surveyMeta/limits`)
    .set({ count: 20 });
  await assert.rejects(f.call({ ...f.save, surveyId: randomUUID(), operationId: randomUUID() }), {
    code: "resource-exhausted",
  });
  assert.deepEqual(await f.call(save), a);
});
test("C08 rotação não muda respostas confirmadas e retry após retirada não as reativa", async () => {
  const f = await setup(),
    { registrationId } = await f.register(),
    q = {
      action: "createSurveyInvite",
      eventId: f.eventId,
      surveyId: f.surveyId,
      registrationId,
      operationId: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    },
    invite = await f.call(q),
    command = response(invite.token),
    result = await f.publicCall(command);
  await assert.rejects(
    handleMandatoEventSurveys(
      db,
      f.uid,
      { version: 1, ...q },
      { enabled: true, tokenKey: randomBytes(32) },
    ),
    { code: "failed-precondition" },
  );
  await assert.rejects(
    handleMandatoEventSurveys(
      db,
      undefined,
      { version: 1, ...command },
      { enabled: true, tokenKey: randomBytes(32) },
    ),
    { code: "failed-precondition" },
  );
  await handleMandatoEventSurveys(db, undefined, {
    version: 1,
    action: "withdrawResponse",
    token: result.managementToken,
  });
  assert.equal((await f.publicCall(command)).status, "withdrawn");
  assert.equal((await f.get()).activeResponses, 0);
  assert.equal(
    (await f.ref.collection("responses").doc(registrationId).get()).get("answers"),
    null,
  );
});

test("C08 reassociação externa de raiz não transfere respostas ou recibos e mantém retirada negativa", async () => {
  for (const role of ["leader", "admin"]) {
    const f = await setup(role),
      { registrationId } = await f.register(),
      invite = await f.invite(registrationId),
      result = await f.publicCall(response(invite.token));
    const branch = randomUUID();
    await db.doc(`mandatoEvents/${f.tenant}/events/${f.eventId}`).update({ rootLeaderId: branch });
    await db.doc(`users/${f.uid}`).update({ leaderId: branch });
    await assert.rejects(f.get(), { code: "failed-precondition" });
    await assert.rejects(
      f.call({ ...f.save, operationId: randomUUID(), expectedRevision: 1, state: "closed" }),
      { code: "failed-precondition" },
    );
    await assert.rejects(f.call({ action: "listSurveys", eventId: f.eventId }), {
      code: "failed-precondition",
    });
    await assert.rejects(
      f.call({ action: "inspectOperation", eventId: f.eventId, operationId: f.save.operationId }),
      { code: role === "leader" ? "not-found" : "failed-precondition" },
    );
    assert.equal(
      (
        await handleMandatoEventSurveys(db, undefined, {
          version: 1,
          action: "withdrawResponse",
          token: result.managementToken,
        })
      ).status,
      "withdrawn",
    );
    assert.equal((await f.ref.get()).get("activeResponses"), 0);
  }
});

test("C08 cota diária de convite não afeta recibo confirmado nem deixa novo índice opaco", async () => {
  const f = await setup(),
    { registrationId } = await f.register(),
    q = {
      action: "createSurveyInvite",
      eventId: f.eventId,
      surveyId: f.surveyId,
      registrationId,
      operationId: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    },
    invite = await f.call(q);
  await db
    .doc(`mandatoEvents/${f.tenant}/surveyOperators/${f.uid}/limits/invites`)
    .set({ day: new Date().toISOString().slice(0, 10), count: 1000 });
  await assert.rejects(f.call({ ...q, operationId: randomUUID() }), { code: "resource-exhausted" });
  assert.deepEqual(await f.call(q), invite);
  const query = await db.collection("mandatoSurveyInvites").where("tenantId", "==", f.tenant).get();
  assert.equal(query.size, 1);
});
