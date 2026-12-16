const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const db = getFirestore();
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const bridge = require("../lib/mandato-authorization");
const { handleMandatoSelf } = require("../lib/mandato-self");
const {
  handleMandatoIntegrationHealth,
  handleMandatoIntegrations,
} = require("../lib/mandato-integrations");
const { handleMandatoLegislative } = require("../lib/mandato-legislative");
const { handleMandatoPolitical } = require("../lib/mandato-political");
const { handleMandatoEvents } = require("../lib/mandato-events");
const { handleMandatoBriefs } = require("../lib/mandato-briefs");
const {
  handleMandatoBriefExports,
  processMandatoBriefExport,
} = require("../lib/mandato-brief-exports");
const scope = require("../lib/amendment-scope");
let duringMandates;
scope.clientMandates = async () => {
  if (duringMandates) await duringMandates();
  return { years: [2026] };
};
scope.clientAuthor = async (_owner, year) => ({ name: "TEST AUTHOR", authorCode: "9999", year });
const { handleAmendments } = require("../lib/amendments");
const { amendmentScopeHash } = require("../lib/amendment-cache");
const { initializeApp: clientApp, deleteApp } = require("../../node_modules/firebase/app");
const sdk = require("../../node_modules/firebase/firestore");
const apps = [];
after(async () => {
  await Promise.all(apps.map(deleteApp));
  await db.terminate();
});
const deny = { code: "permission-denied" };
const permission = "orcamento.emendas.read";
async function fixture(grants) {
  const f = await setupV2(db),
    profile = await f.custom("operational", grants),
    uid = await f.user([profile]);
  await db.doc(`tenants/${f.tenant}`).update({
    parliamentarian: {
      source: "camara",
      id: "999999",
      name: "TEST AUTHOR",
      budgetAuthorCode: "9999",
    },
  });
  const revoke = async (permissionIds = []) => {
    const saved = (await f.root.collection("profiles").doc(profile).get()).data();
    return f.call({
      action: "updateProfile",
      profileId: profile,
      operationId: randomUUID(),
      name: saved.name,
      permissionIds,
      expectedRevision: saved.revision,
      expectedPolicyRevision: (await f.root.get()).get("policyRevision"),
    });
  };
  return { ...f, profile, uid, revoke };
}
const briefInput = {
  version: 1,
  action: "getBrief",
  config: { kind: "coach", years: [2025, 2026] },
};
const unavailableBudget = async (_db, _tenant, query) => ({
  records: [],
  query,
  notice: "Retratos sintéticos indisponíveis.",
});
const brief = (f, q = briefInput, budgetReader = unavailableBudget) =>
  handleMandatoBriefs(db, f.uid, q, { enabled: true, budgetReader });
const amendment = (f, data) =>
  handleAmendments({
    auth: { uid: f.uid, token: { email: "fixture@example.test" } },
    data: { tenantId: f.tenant, ...data },
  });

test("v2 usa somente contexto criado no servidor e relê perfis sem depender da revisão do membro", async () => {
  const f = await fixture([permission]);
  const context = await db.runTransaction((tx) => bridge.readMandatoAuthorization(db, tx, f.uid));
  bridge.assertMandatoOperationalAction(context.actor, permission, f.tenant);
  assert.equal(context.actor.policyVersion, 2);
  assert.ok(Object.isFrozen(context.actor.permissions));
  assert.throws(() =>
    bridge.assertMandatoOperationalAction({ ...context.actor }, permission, f.tenant),
  );
  assert.throws(() =>
    bridge.assertMandatoOperationalAction(context.actor, permission, randomUUID()),
  );
  await f.revoke();
  const current = await db.runTransaction((tx) => bridge.readMandatoAuthorization(db, tx, f.uid));
  assert.equal(current.actor.revision, context.actor.revision);
  assert.ok(current.actor.policyRevision > context.actor.policyRevision);
  assert.throws(() => bridge.assertMandatoOperationalAction(current.actor, permission, f.tenant));
});
test("v2 nunca recua para v1 quando gabinete, vínculo ou convergência estão inconsistentes", async () => {
  const f = await fixture([permission]),
    ref = db.doc(`users/${f.uid}`);
  const read = () => db.runTransaction((tx) => bridge.readMandatoAuthorization(db, tx, f.uid));
  await ref.update({ policyVersion: 1 });
  await assert.rejects(read());
  await ref.update({ policyVersion: 2, governanceTenantId: randomUUID() });
  await assert.rejects(read());
  await ref.update({ governanceTenantId: f.tenant });
  await f.root.update({ legacyConverged: false });
  await assert.rejects(read());
  await f.root.update({ legacyConverged: true, policyVersion: 1 });
  await assert.rejects(read());
});
test("C03 v2 distingue leitura de gestão e revoga acesso sem privilégio implícito de plataforma", async () => {
  const f = await fixture(["gabinete.integracoes.read"]),
    q = { version: 1, action: "getHealth", year: 2026 };
  const result = await handleMandatoIntegrationHealth(db, f.uid, q, true);
  assert.equal(result.year, 2026);
  assert.ok(result.sources.every((s) => s.lastAttempt === null));
  await assert.rejects(
    handleMandatoIntegrations(
      db,
      f.uid,
      {
        version: 1,
        action: "saveCredentials",
        source: "siop_graphql",
        year: 2026,
        revision: null,
        activateEnriched: true,
        credential: { method: "token", token: "SYNTHETIC-NOT-A-REAL-CREDENTIAL" },
      },
      { enabled: true },
    ),
    deny,
  );
  await db.doc(`users/${f.uid}`).update({ platformRole: "platform_admin" });
  await f.revoke();
  await assert.rejects(handleMandatoIntegrationHealth(db, f.uid, q, true), deny);
});
test("perfil próprio v2 mantém contrato de preferências e não altera autoridade ou cadastro legado", async () => {
  const f = await fixture(["gabinete.perfil.self.read", "gabinete.perfil.self.update"]);
  const before = (await db.doc(`users/${f.uid}`).get()).data();
  const q = {
    version: 1,
    action: "update",
    operationId: randomUUID(),
    expectedRevision: 0,
    displayName: "Exibição sintética",
    preferences: { theme: "dark", density: "compact", reduceMotion: true },
  };
  const first = await handleMandatoSelf(db, f.uid, q, true);
  assert.equal(first.revision, 1);
  assert.deepEqual(await handleMandatoSelf(db, f.uid, q, true), first);
  assert.deepEqual((await db.doc(`users/${f.uid}`).get()).data(), before);
  await f.revoke(["gabinete.perfil.self.read"]);
  assert.equal(
    (await handleMandatoSelf(db, f.uid, { version: 1, action: "get" }, true)).displayName,
    q.displayName,
  );
  await assert.rejects(handleMandatoSelf(db, f.uid, q, true), deny);
});
test("C06 v2 grava minuta idempotente e revogação do perfil impede alteração e replay", async () => {
  const f = await fixture(["legislativo.proposicoes.read", "legislativo.minutas.write"]);
  const q = {
    version: 1,
    action: "saveDraft",
    draftId: randomUUID(),
    operationId: randomUUID(),
    expectedRevision: 0,
    title: "Minuta sintética",
    body: "Texto interno sintético.",
    status: "draft",
  };
  const call = (q) => handleMandatoLegislative(db, f.uid, q, true);
  const saved = await call(q);
  assert.deepEqual(await call(q), saved);
  await f.revoke(["legislativo.proposicoes.read"]);
  assert.equal(
    (await call({ version: 1, action: "getDraftVersion", draftId: q.draftId, revision: 1 })).body,
    q.body,
  );
  await assert.rejects(call(q), deny);
  await assert.rejects(call({ ...q, operationId: randomUUID(), expectedRevision: 1 }), deny);
});
test("C07 v2 preserva ramo territorial e projeção mínima da recepção", async () => {
  const f = await fixture(["politica.liderancas.read", "politica.recepcao.read"]),
    branch = randomUUID(),
    ids = [randomUUID(), randomUUID()];
  await db.doc(`users/${f.uid}`).update({ role: "leader", leaderId: branch });
  for (let i = 0; i < 2; i++)
    await db.doc(`sources/${ids[i]}`).set({
      tenantId: f.tenant,
      rootLeaderId: i ? randomUUID() : branch,
      type: "leader",
      active: true,
      name: "Liderança sintética",
      phone: "5500000000000",
      email: "fixture@example.test",
    });
  const call = (q) => handleMandatoPolitical(db, f.uid, { version: 1, ...q }, true);
  assert.deepEqual(
    (await call({ action: "listLeaders" })).items.map((x) => x.id),
    [ids[0]],
  );
  await assert.rejects(call({ action: "getLeader", leaderId: ids[1] }), { code: "not-found" });
  const view = await call({ action: "getReceptionLeader", leaderId: ids[0] });
  assert.equal(view.phone, undefined);
  assert.equal(view.email, undefined);
  await assert.rejects(call({ action: "getLeaderContacts", leaderId: ids[0] }), deny);
});
test("C08 v2 convite público deixa de autorizar inscrição quando o grant do emissor é revogado", async () => {
  const f = await fixture(["politica.eventos.read", "politica.eventos.write"]),
    eventId = randomUUID();
  const options = { enabled: true, tokenKey: f.key };
  const call = (q) => handleMandatoEvents(db, f.uid, { version: 1, ...q }, options);
  await call({
    action: "saveEvent",
    eventId,
    operationId: randomUUID(),
    expectedRevision: 0,
    fields: {
      title: "Evento sintético",
      startsAt: "2027-01-01T12:00:00Z",
      endsAt: null,
      location: "Local de teste",
      active: true,
      publicRegistrationEnabled: true,
    },
  });
  const invite = await call({
    action: "createInvite",
    eventId,
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  const register = () =>
    handleMandatoEvents(
      db,
      undefined,
      {
        version: 1,
        action: "registerPublic",
        token: invite.token,
        registrationId: randomUUID(),
        name: "Participante sintético",
        phone: "5500000000000",
        email: "fixture@example.test",
        consentVersion: "v1",
        consents: { participation: true, whatsapp: false, email: false, photos: false },
      },
      options,
    );
  await register();
  await f.revoke(["politica.eventos.read"]);
  await assert.rejects(register());
  assert.equal(
    (await db.collection(`mandatoEvents/${f.tenant}/events/${eventId}/registrations`).get()).size,
    1,
  );
});
test("C09 v2 cobre múltiplos exercícios e retém relatório se o grant cair durante a leitura", async () => {
  const f = await fixture([permission]),
    result = await brief(f);
  assert.equal(result.generator, "DETERMINISTIC_V1");
  assert.equal(result.actionsExecuted, false);
  assert.equal(result.facts.budget.coverage, "unavailable");
  assert.ok(result.questions.length);
  await assert.rejects(
    brief(
      f,
      { version: 1, action: "createReport", operationId: randomUUID(), config: briefInput.config },
      async (...args) => {
        await f.revoke();
        return unavailableBudget(...args);
      },
    ),
    deny,
  );
  assert.equal(
    (await db.collection(`mandatoBriefs/${f.tenant}/operators/${f.uid}/reports`).get()).size,
    0,
  );
});
test("C09 v2 job enfileirado é cancelado após revogar exportação, antes de gravar arquivo", async () => {
  const f = await fixture([permission, "orcamento.relatorios.export"]);
  const report = await brief(f, {
    version: 1,
    action: "createReport",
    operationId: randomUUID(),
    config: briefInput.config,
  });
  const store = {
    inspect: async () => null,
    put: async () => {
      throw Error("Não deve gravar.");
    },
    sign: async () => {
      throw Error("Não deve assinar.");
    },
  };
  const job = await handleMandatoBriefExports(
    db,
    f.uid,
    {
      version: 1,
      action: "createExport",
      reportId: report.reportId,
      operationId: randomUUID(),
      format: "txt",
    },
    true,
    store,
  );
  await f.revoke([permission]);
  assert.equal(
    (await processMandatoBriefExport(db, job.jobId, true, { store })).state,
    "cancelled",
  );
  await assert.rejects(
    handleMandatoBriefExports(
      db,
      f.uid,
      { version: 1, action: "getExport", jobId: job.jobId },
      true,
      store,
    ),
    deny,
  );
});
test("C04 v2 separa consulta de acompanhamento e preserva dado financeiro oficial", async () => {
  const f = await fixture([permission]),
    code = "202699990001";
  await db.doc(`users/${f.uid}`).update({ role: "leader", leaderId: randomUUID() });
  assert.deepEqual((await amendment(f, { action: "context" })).years, [2026]);
  const uncached = await amendment(f, { action: "unifiedSearch", filter: { year: 2026, page: 1, programKey: "all" } });
  assert.equal(uncached.cacheStatus, "miss");
  assert.equal(uncached.total, 0);
  const source = db.doc(`amendmentMonitors/${f.tenant}/scopes/${amendmentScopeHash(2026, "9999")}`);
  await source.set({ year: 2026, authorCode: "9999", schemaVersion: 2 });
  const official = source.collection("amendments").doc(code);
  await official.set({
    active: true,
    row: { amendment: code, paymentStatus: "Empenhado sem pagamento" },
  });
  const before = (await official.get()).updateTime;
  const q = { action: "trackAmendment", amendment: code, active: true };
  await assert.rejects(amendment(f, q), deny);
  await f.revoke([permission, "orcamento.registros.write"]);
  await amendment(f, q);
  assert.equal(
    (await amendment(f, { action: "trackedList" })).items[0].row.paymentStatus,
    "Empenhado sem pagamento",
  );
  await f.revoke([permission]);
  await assert.rejects(amendment(f, q), deny);
  assert.ok((await official.get()).updateTime.isEqual(before));
  for (const action of ["save", "sync", "readAll", "readProgram", "diagnostics"])
    await assert.rejects(amendment(f, { action }), deny);
  await f.revoke([permission, "gabinete.integracoes.manage"]);
  await assert.rejects(
    amendment(f, { action: "sync", year: "invalid" }),
    (error) => error.code === "invalid-argument",
  );
});
test("C04 v2 revalida depois da consulta e não entrega resposta após revogação", async () => {
  const f = await fixture([permission]);
  duringMandates = () => f.revoke();
  try {
    await assert.rejects(amendment(f, { action: "context" }), deny);
  } finally {
    duringMandates = undefined;
  }
});
test("C04 v2 retém resposta quando a identidade parlamentar muda durante a consulta", async () => {
  const f = await fixture([permission]);
  duringMandates = () => db.doc(`tenants/${f.tenant}`).update({ "parliamentarian.id": "999998" });
  try {
    await assert.rejects(amendment(f, { action: "context" }), { code: "aborted" });
  } finally {
    duringMandates = undefined;
  }
});
test("fronteira legada fecha contas e gabinetes v2, inclusive plataforma v1 de outro gabinete", async () => {
  const f = await fixture([permission]);
  await assert.rejects(bridge.requireLegacyMandatoBoundary(db, f.a), deny);
  const uid = randomUUID(),
    tenant = randomUUID();
  await db.doc(`users/${uid}`).set({
    tenantId: tenant,
    active: true,
    role: "admin",
    platformRole: "platform_admin",
    policyVersion: 1,
  });
  await db.doc(`mandatoGovernance/${tenant}`).set({ policyVersion: 1 });
  await bridge.requireLegacyMandatoBoundary(db, uid, tenant);
  await assert.rejects(bridge.requireLegacyMandatoBoundary(db, uid, f.tenant), deny);
  await assert.rejects(bridge.requireLegacyMandatoTenant(db, f.tenant), {
    code: "failed-precondition",
  });
  await assert.rejects(
    db.runTransaction((tx) => bridge.authorizeMandatoLegacyBoundary(db, tx, f.uid, f.tenant, [])),
  );
});
test("Callables legadas negam v2 antes de efeitos e o dispatcher mantém Emendas com grants atuais", async () => {
  const f = await fixture([permission]);
  const { createPerson, createStaff, createGroup } = require("../lib/index");
  const auth = { uid: f.a, token: { email: "fixture@example.test" } };
  for (const endpoint of [createPerson, createStaff, createGroup])
    await assert.rejects(
      endpoint.run({ auth, data: { tenantId: f.tenant, action: "compliance" } }),
      deny,
    );
  const response = await createPerson.run({
    auth: { ...auth, uid: f.uid },
    data: { tenantId: f.tenant, action: "amendments", amendmentsAction: "context" },
  });
  assert.deepEqual(response.years, [2026]);
});
test("WhatsApp v2 intersecta módulos vinculados e grants, sem agenda ou propostas eleitorais implícitas", async () => {
  const f = await fixture([permission, "gabinete.perfil.self.read"]);
  const auth = require("firebase-admin/auth").getAuth(),
    original = auth.getUser;
  auth.getUser = async (uid) => ({ uid, disabled: false });
  const { assistantData, assistantAdmin } = require("../lib/whatsapp-assistant");
  const contact = {
    tenantId: f.tenant,
    userId: f.uid,
    name: "Contato sintético",
    phone: "5500000000000",
    enabled: true,
    modules: ["emendas", "configuracoes", "agenda", "propostas"],
    paymentAlerts: false,
    consent: true,
    version: "fixture",
    enabledAt: 0,
  };
  try {
    assert.equal((await assistantData(contact, "configuracoes")).records.length, 1);
    assert.deepEqual((await assistantData(contact, "emendas")).records, []);
    for (const module of ["agenda", "propostas"])
      await assert.rejects(assistantData(contact, module), /Módulo não autorizado/);
    await assert.rejects(
      assistantData({ ...contact, modules: ["emendas"] }, "configuracoes"),
      /Módulo não autorizado/,
    );
    const run = db.runTransaction;
    try {
      db.runTransaction = async function (...args) {
        if (args[1]?.readOnly) throw Error("synthetic-authority-read-failure");
        return run.apply(db, args);
      };
      await assert.rejects(
        assistantData(contact, "configuracoes"),
        /synthetic-authority-read-failure/,
      );
    } finally {
      db.runTransaction = run;
    }
    await assert.rejects(
      assistantAdmin({ auth: { uid: f.a, token: {} }, data: { tenantId: f.tenant } }),
      deny,
    );
    await f.revoke(["gabinete.perfil.self.read"]);
    await assert.rejects(assistantData(contact, "emendas"), /Módulo não autorizado/);
    auth.getUser = async (uid) => ({ uid, disabled: true });
    await assert.rejects(assistantData(contact, "configuracoes"), /Login vinculado inativo/);
  } finally {
    auth.getUser = original;
  }
});
test("job legado de e-mail v2 cancela por política e conserva retentativa quando a leitura falha antes do envio", async () => {
  const f = await fixture([permission]),
    ref = db.collection("mandateAlertEmailJobs").doc(randomUUID());
  await ref.set({
    tenantId: f.tenant,
    userId: f.a,
    eventId: randomUUID(),
    status: "queued",
    readyAt: Timestamp.fromMillis(0),
  });
  const auth = require("firebase-admin/auth").getAuth(),
    getUser = auth.getUser,
    run = db.runTransaction;
  const { sendEmailJob } = require("../lib/mandate-alerts");
  auth.getUser = async (uid) => ({ uid, disabled: false });
  try {
    db.runTransaction = async function (...args) {
      if (args[1]?.readOnly) throw Error("synthetic-authority-read-failure");
      return run.apply(db, args);
    };
    await sendEmailJob(ref);
    const deferred = (await ref.get()).data();
    assert.equal(deferred.status, "queued");
    assert.ok(deferred.readyAt.toMillis() > Date.now());
    assert.match(deferred.error, /envio não iniciado/);
    assert.doesNotMatch(deferred.error, /synthetic/);
    db.runTransaction = run;
    await ref.update({ readyAt: Timestamp.fromMillis(0) });
    await sendEmailJob(ref);
    assert.equal((await ref.get()).get("status"), "cancelled");
  } finally {
    auth.getUser = getUser;
    db.runTransaction = run;
  }
});
test("entrega de e-mail C02 revalida grant e inscrição antes do transporte", async () => {
  const f = await fixture(["politica.noticias.read"]),
    ref = db.collection("mandateAlertEmailJobs").doc(randomUUID()),
    observedAt = Timestamp.fromMillis(Date.now() - 60_000),
    eventId = randomUUID();
  const tenant = (await db.doc(`tenants/${f.tenant}`).get()).data();
  const { monitorIdentity } = require("../lib/mandate-alert-model");
  await db.doc(`users/${f.uid}`).update({ email: "invalid-email" });
  await db.doc(`mandateAlertTenants/${f.tenant}/events/${eventId}`).set({
    identityKey: monitorIdentity(tenant.parliamentarian).key, observedAt,
    category: "official", source: "camara", title: "Evento sintético", url: "https://example.test/evento",
  });
  await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${f.uid}`).set({
    tenantId: f.tenant, userId: f.uid, emailOfficial: true,
    emailOfficialAt: Timestamp.fromMillis(observedAt.toMillis() - 1_000),
  });
  const job = { tenantId: f.tenant, userId: f.uid, eventId, category: "official",
    identityKey: monitorIdentity(tenant.parliamentarian).key, status: "queued", readyAt: Timestamp.fromMillis(0) };
  const auth = require("firebase-admin/auth").getAuth(), original = auth.getUser;
  const { sendEmailJob } = require("../lib/mandate-alerts");
  auth.getUser = async uid => ({ uid, disabled: false, email: "invalid-email" });
  try {
    await ref.set(job);
    await sendEmailJob(ref);
    assert.equal((await ref.get()).get("status"), "blocked_configuration");
    await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${f.uid}`).update({ emailOfficial: false });
    await ref.set(job);
    await sendEmailJob(ref);
    assert.equal((await ref.get()).get("status"), "cancelled");
    await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${f.uid}`).update({ emailOfficial: true });
    await ref.set(job);
    await f.root.collection("profiles").doc(f.profile).update({ permissionIds: [] });
    await f.root.update({ policyRevision: 2 });
    await sendEmailJob(ref);
    assert.equal((await ref.get()).get("status"), "cancelled");
  } finally { auth.getUser = original; }
});
test("fila de e-mail C02 seleciona membro inscrito com grant sem exigir papel legado", async () => {
  const f = await fixture(["politica.noticias.read"]),
    { queueEmail } = require("../lib/mandate-alerts"),
    { monitorIdentity } = require("../lib/mandate-alert-model"),
    observedAt = Timestamp.fromMillis(Date.now());
  await db.doc(`users/${f.uid}`).update({ role: "staff" });
  await db.doc(`alertDeliveryTenants/${f.tenant}/recipients/email_${f.uid}`).set({
    tenantId: f.tenant, userId: f.uid, emailOfficial: true,
    emailOfficialAt: Timestamp.fromMillis(observedAt.toMillis() - 1000),
  });
  const tenant = (await db.doc(`tenants/${f.tenant}`).get()).data();
  const event = { category: "official", observedAt, identityKey: monitorIdentity(tenant.parliamentarian).key };
  await queueEmail(f.tenant, randomUUID(), event);
  const queued = await db.collection("mandateAlertEmailJobs").where("tenantId", "==", f.tenant).get();
  assert.equal(queued.size, 1);
  assert.equal(queued.docs[0].get("userId"), f.uid);
  await f.root.collection("profiles").doc(f.profile).update({ permissionIds: [] });
  await f.root.update({ policyRevision: 2 });
  await queueEmail(f.tenant, randomUUID(), event);
  assert.equal((await db.collection("mandateAlertEmailJobs").where("tenantId", "==", f.tenant).get()).size, 1);
});
test("WhatsApp C02 seleciona alertas pelo grant sem abrir consultas de Comunicação", async () => {
  const f = await fixture(["politica.noticias.read"]),
    observedAt = Timestamp.fromMillis(Date.now());
  const auth = require("firebase-admin/auth").getAuth(), original = auth.getUser;
  const { selectMandateWhatsAppRecipients, assistantData } = require("../lib/whatsapp-assistant");
  const contact = { tenantId: f.tenant, userId: f.uid, name: "Contato sintético",
    phone: "5500000000000", modules: ["comunicacao"], enabled: true, consent: true,
    communicationAlerts: true, communicationAlertsAt: observedAt.toMillis() - 1000,
    version: "fixture", enabledAt: observedAt.toMillis() - 1000 };
  auth.getUser = async uid => ({ uid, disabled: false });
  try {
    await db.collection("whatsappAssistantContacts").doc(randomUUID()).set(contact);
    const alert = { observedAt, category: "official" };
    assert.equal((await selectMandateWhatsAppRecipients(f.tenant, alert)).length, 1);
    await assert.rejects(assistantData(contact, "comunicacao"), /Login vinculado inativo ou não autorizado/);
    await f.root.collection("profiles").doc(f.profile).update({ permissionIds: [] });
    await f.root.update({ policyRevision: 2 });
    assert.equal((await selectMandateWhatsAppRecipients(f.tenant, alert)).length, 0);
  } finally { auth.getUser = original; }
});
test("link público legado de grupo confere a versão dentro da transação e preserva o fluxo v1", async () => {
  const { trackGroupClick } = require("../lib/index");
  const managed = await fixture([permission]),
    legacy = randomUUID();
  for (const tenant of [managed.tenant, legacy]) {
    const person = db.collection("people").doc(randomUUID()),
      group = db.collection("groups").doc(randomUUID()),
      token = "synthetic-click-capability";
    await group.set({ tenantId: tenant, joinUrl: "https://example.test/group", clickCount: 0 });
    await person.set({ tenantId: tenant, status: "active", clickToken: token, groupId: group.id });
    const click = () => trackGroupClick.run({ data: { personId: person.id, token } });
    if (tenant === managed.tenant) {
      await assert.rejects(click(), { code: "failed-precondition" });
      assert.equal((await group.get()).get("clickCount"), 0);
      assert.equal((await person.get()).get("groupClickedAt"), undefined);
    } else {
      assert.equal((await click()).joinUrl, "https://example.test/group");
      assert.equal((await group.get()).get("clickCount"), 1);
      await db.doc(`mandatoGovernance/${tenant}`).set({ policyVersion: 2, state: "pending" });
      await assert.rejects(click(), { code: "failed-precondition" });
      assert.equal((await group.get()).get("clickCount"), 1);
    }
  }
});
test("SDK v2 bloqueia coleções legadas e mantém somente bootstrap próprio; v1 não ganha acesso ao gabinete migrado", async () => {
  const f = await fixture([permission]);
  function client(uid) {
    const app = clientApp({ projectId: process.env.GCLOUD_PROJECT }, randomUUID());
    apps.push(app);
    const client = sdk.getFirestore(app);
    sdk.connectFirestoreEmulator(
      client,
      "127.0.0.1",
      Number(process.env.FIRESTORE_EMULATOR_HOST.split(":")[1]),
      { mockUserToken: { sub: uid, email: "fixture@example.test" } },
    );
    return client;
  }
  const v2 = client(f.a),
    foreign = randomUUID();
  await db.doc(`tenants/${foreign}`).set({ status: "active" });
  for (const path of [
    `sources/${randomUUID()}`,
    `people/${randomUUID()}`,
    `events/${randomUUID()}`,
    `campaignExpenses/${randomUUID()}`,
    `users/${f.b}`,
    `tenants/${foreign}`,
  ]) {
    if (!["users/", "tenants/"].some((x) => path.startsWith(x)))
      await db.doc(path).set({ tenantId: f.tenant, fixture: true });
    const ref = sdk.doc(v2, path);
    await assert.rejects(sdk.getDoc(ref), deny);
    await assert.rejects(sdk.setDoc(ref, { tenantId: f.tenant }), deny);
  }
  assert.equal((await sdk.getDoc(sdk.doc(v2, `users/${f.a}`))).exists(), true);
  assert.equal((await sdk.getDoc(sdk.doc(v2, `tenants/${f.tenant}`))).exists(), true);
  const old = randomUUID(),
    own = randomUUID();
  await db.doc(`users/${old}`).set({
    active: true,
    role: "admin",
    platformRole: "platform_admin",
    policyVersion: 1,
    tenantId: own,
  });
  await db.doc(`tenants/${own}`).set({ status: "active" });
  const v1 = client(old),
    source = db.doc(`sources/${randomUUID()}`);
  await source.set({ tenantId: own, fixture: true });
  assert.equal((await sdk.getDoc(sdk.doc(v1, source.path))).exists(), true);
  await assert.rejects(sdk.getDoc(sdk.doc(v1, `users/${f.b}`)), deny);
  await assert.rejects(sdk.setDoc(sdk.doc(v1, `tenants/${f.tenant}`), { status: "paused" }), deny);
  await db.doc(`users/${old}`).update({ tenantId: f.tenant });
  await source.update({ tenantId: f.tenant });
  await assert.rejects(sdk.getDoc(sdk.doc(v1, source.path)), deny);
});
