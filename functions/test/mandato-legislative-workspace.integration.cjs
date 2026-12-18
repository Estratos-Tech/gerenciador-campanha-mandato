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
const { handleMandatoLegislative } = require("../lib/mandato-legislative");
const { queueLegislativeWhatsApp } = require("../lib/mandato-legislative-whatsapp");
after(() => db.terminate());

async function fixture() {
  const f = await setupV2(db);
  const profile = await f.custom("legislative-" + randomUUID(), [
    "legislativo.proposicoes.read",
    "legislativo.minutas.write",
    "legislativo.monitores.manage",
  ]);
  const uid = await f.user([profile]);
  return {
    ...f,
    uid,
    call: (q, actor = uid) => handleMandatoLegislative(db, actor, { version: 1, ...q }, true),
  };
}

test("configuração completa do formulário persiste e pode ser reaberta e atualizada", async () => {
  const f = await fixture();
  const monitorId = randomUUID();
  const command = {
    action: "saveMonitor", monitorId, operationId: randomUUID(), expectedRevision: 0,
    topic: "Educação", proposition: null, enabled: true, whatsappContactIds: [],
    sourceIds: ["camara", "senado"], terms: ["Educação"], lookbackDays: 7,
  };
  const receipt = await f.call(command);
  assert.equal(receipt.status, "completed");
  assert.deepEqual(await f.call(command), receipt);
  const saved = await f.call({ action: "getMonitor", monitorId });
  assert.equal(saved.revision, 1);
  assert.equal(saved.topic, command.topic);
  assert.deepEqual(saved.sourceIds, command.sourceIds);
  assert.deepEqual(saved.terms, command.terms);
  assert.equal(saved.schedule.state, "scheduled");
  assert.ok((await f.call({ action: "listMonitors" })).items.some(item => item.id === monitorId));
  await f.call({ ...command, operationId: randomUUID(), expectedRevision: 1, enabled: false });
  assert.equal((await f.call({ action: "getMonitor", monitorId })).schedule.state, "disabled");
});
test('monitor de tramitação preserva baseline, isolamento, idempotência e cobertura parcial',async()=>{
  const f=await fixture(),other=await fixture();
  const {handleLegislativeMonitor}=require('../lib/mandato-legislative-monitors');
  const monitorId=randomUUID(),target={house:'camara',id:'123'};
  const command={action:'saveMonitor',monitorId,operationId:randomUUID(),expectedRevision:0,topic:'PL 1/2026',enabled:true,proposition:target};
  const saved=await f.call(command);
  assert.equal(saved.kind,'PROPOSITION_MONITOR');
  assert.deepEqual(await f.call(command),saved);
  await assert.rejects(f.call({...command,proposition:{...target,id:'124'}}));
  assert.deepEqual((await f.call({action:'getMonitor',monitorId})).proposition,target);
  await assert.rejects(other.call({action:'getMonitor',monitorId}));
  let fingerprint='a',status='ok';
  const collect=async t=>{assert.deepEqual(t,target);return {topic:'PL 1/2026',checkedAt:new Date().toISOString(),limits:'Teste sintético',sources:[{source:'Câmara',status,message:''}],rows:[{id:'camara-123',source:'Câmara',kind:'projeto',title:'PL 1/2026',summary:'Saúde',status:'Em comissão',url:'https://www.camara.leg.br/propostas-legislativas/123',movementHash:fingerprint}]};};
  const run=async()=>{
    await db.doc(`mandatoLegislative/${f.tenant}/monitors/${monitorId}`).update({lastAttemptAt:Timestamp.fromMillis(1)});
    return handleLegislativeMonitor(db,f.uid,{version:1,action:'runMonitor',monitorId,operationId:randomUUID(),expectedRevision:1},undefined,undefined,collect);
  };
  assert.equal((await run()).events,0);
  fingerprint='b';status='partial';assert.equal((await run()).events,0);
  status='ok';assert.equal((await run()).events,1);
  assert.equal((await run()).events,0);
});
test("interesses persistem com revisão, idempotência, paginação e isolamento", async () => {
  const a = await fixture(),
    b = await fixture();
  const q = {
    action: "saveInterest",
    house: "camara",
    propositionId: "123",
    interested: true,
    operationId: randomUUID(),
    expectedRevision: 0,
  };
  const [one, repeated] = await Promise.all([a.call(q), a.call(q)]);
  assert.deepEqual(one, repeated);
  assert.equal(
    (await a.call({ action: "getInterest", house: "camara", propositionId: "123" })).interested,
    true,
  );
  assert.equal(
    (await b.call({ action: "getInterest", house: "camara", propositionId: "123" })).interested,
    false,
  );
  await assert.rejects(a.call({ ...q, interested: false }), { code: "aborted" });
  await assert.rejects(a.call({ ...q, operationId: randomUUID() }), { code: "aborted" });
  for (const id of ["124", "125"])
    await a.call({ ...q, propositionId: id, operationId: randomUUID() });
  const first = await a.call({ action: "listInterests", limit: 2 });
  assert.equal(first.items.length, 2);
  assert.ok(first.nextAfterId);
  assert.equal(
    (await a.call({ action: "listInterests", limit: 2, afterId: first.nextAfterId })).items.length,
    1,
  );
  await a.call({ ...q, interested: false, operationId: randomUUID(), expectedRevision: 1 });
  assert.equal((await a.call({ action: "listInterests" })).items.length, 2);
  const readerProfile = await a.custom("read-" + randomUUID(), ["legislativo.proposicoes.read"]);
  const reader = await a.user([readerProfile]);
  await assert.rejects(a.call({ ...q, operationId: randomUUID(), expectedRevision: 2 }, reader), {
    code: "permission-denied",
  });
  await assert.rejects(a.call({ ...q, tenantId: b.tenant }), { code: "invalid-argument" });
});
test("minuta vincula referência declarada, conserva versões antigas e recusa autoridade forjada", async () => {
  const f = await fixture();
  const q = {
    action: "saveDraft",
    draftId: randomUUID(),
    operationId: randomUUID(),
    expectedRevision: 0,
    title: "Minuta sintética",
    body: "Texto sintético",
    status: "draft",
  };
  await f.call(q);
  await f.call({
    ...q,
    operationId: randomUUID(),
    expectedRevision: 1,
    status: "review",
    officialReference: { house: "camara", id: "123", confirmed: true },
  });
  const saved = await f.call({ action: "getDraft", draftId: q.draftId });
  assert.equal(saved.officialReference.kind, "TEAM_DECLARED_REFERENCE");
  assert.equal(saved.officialReference.declaredBy, f.uid);
  assert.equal(saved.officialProtocol, null);
  assert.equal(
    (await f.call({ action: "getDraftVersion", draftId: q.draftId, revision: 1 }))
      .officialReference,
    null,
  );
  await f.call({ ...q, operationId: randomUUID(), expectedRevision: 2, status: "ready" });
  assert.equal(
    (await f.call({ action: "getDraft", draftId: q.draftId })).officialReference.id,
    "123",
  );
  await assert.rejects(
    f.call({
      ...q,
      operationId: randomUUID(),
      expectedRevision: 3,
      officialReference: { house: "camara", id: "123", confirmed: false },
    }),
    { code: "invalid-argument" },
  );
  await assert.rejects(
    f.call({
      ...q,
      operationId: randomUUID(),
      expectedRevision: 3,
      officialReference: { house: "camara", id: "123", confirmed: true, declaredBy: "another" },
    }),
    { code: "invalid-argument" },
  );
});
test("monitor valida destinatários consentidos e fan-out WhatsApp é idempotente e cancela configuração revogada", async () => {
  const f = await fixture(),
    other = await fixture();
  const contactId = randomUUID();
  await db
    .collection("whatsappAssistantContacts")
    .doc(contactId)
    .set({
      tenantId: f.tenant,
      userId: f.uid,
      name: "Contato sintético",
      phone: "5500000000000",
      enabled: true,
      consent: true,
      modules: ["comunicacao"],
      version: "v1",
    });
  const q = {
    action: "saveMonitor",
    monitorId: randomUUID(),
    operationId: randomUUID(),
    expectedRevision: 0,
    topic: "Educação",
    enabled: true,
    whatsappContactIds: [contactId],
  };
  await f.call(q);
  const stored = await f.call({ action: "getMonitor", monitorId: q.monitorId });
  assert.deepEqual(stored.whatsappContactIds, [contactId]);
  assert.equal((await f.call({ action: "listMonitorRecipients" })).items[0].phoneHint, "••••0000");
  await assert.rejects(other.call({ ...q, monitorId: randomUUID(), operationId: randomUUID() }), {
    code: "failed-precondition",
  });
  const ref = db.doc("mandatoLegislative/" + f.tenant + "/monitors/" + q.monitorId);
  const eventId = "synthetic";
  await ref
    .collection("events")
    .doc(eventId)
    .set({
      kind: "new",
      operatorUid: f.uid,
      configRevision: 1,
      topic: q.topic,
      whatsappContactIds: [contactId],
      record: {
        title: "PL sintético",
        source: "Câmara",
        url: "https://www.camara.leg.br/propostas-legislativas/123",
      },
      observedAt: "2026-12-16T12:00:00Z",
      createdAt: Timestamp.now(),
      sequence: 1,
    });
  const results = await Promise.all([
    queueLegislativeWhatsApp(db, f.tenant, q.monitorId, eventId, true),
    queueLegislativeWhatsApp(db, f.tenant, q.monitorId, eventId, true),
  ]);
  assert.equal(
    results.reduce((sum, item) => sum + item.queued, 0),
    1,
  );
  const jobs = await db.collection("whatsappAssistantJobs").where("tenantId", "==", f.tenant).get();
  assert.equal(jobs.size, 1);
  assert.equal(jobs.docs[0].data().kind, "legislative-alert");
  assert.equal(
    (await f.call({ action: "listMonitorEvents", monitorId: q.monitorId })).items[0].deliveries[0]
      .status,
    "queued",
  );
  await ref.update({ enabled: false });
  await ref
    .collection("events")
    .doc("later")
    .set({ ...(await ref.collection("events").doc(eventId).get()).data() });
  assert.equal(
    (await queueLegislativeWhatsApp(db, f.tenant, q.monitorId, "later", true)).queued,
    0,
  );
  const cancelled = await db
    .collection("whatsappAssistantJobs")
    .where("tenantId", "==", f.tenant)
    .where("status", "==", "cancelled")
    .get();
  assert.equal(cancelled.size, 1);
  await db.collection("whatsappAssistantContacts").doc(contactId).update({ consent: false });
  await assert.rejects(f.call({ ...q, operationId: randomUUID(), expectedRevision: 1 }), {
    code: "failed-precondition",
  });
});

test("WhatsApp legislativo usa template, revalida destinatário e não repete envio aceito", async () => {
  const { createCipheriv, randomBytes } = require("node:crypto");
  const { getAuth } = require("firebase-admin/auth");
  const { processAssistantWhatsApp } = require("../lib/whatsapp-assistant");
  const f = await fixture();
  process.env.BB_BANK_CONFIG_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.MANDATO_LEGISLATIVE_ENABLED = "true";
  const config = {
    enabled: true,
    businessPhone: "5500000000001",
    phoneNumberId: "123",
    metaToken: "synthetic",
    mandateAlertTemplate: "synthetic_legislative",
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(process.env.BB_BANK_CONFIG_KEY, "base64"),
    iv,
  );
  cipher.setAAD(Buffer.from("whatsapp-assistant-v1"));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(config)),
    cipher.final(),
  ]).toString("base64");
  await db
    .doc("whatsappAssistantPrivate/integration")
    .set({
      enabled: true,
      version: "synthetic",
      encrypted: {
        iv: iv.toString("base64"),
        ciphertext,
        tag: cipher.getAuthTag().toString("base64"),
      },
    });
  const contactId = randomUUID(),
    monitorId = randomUUID();
  await db
    .doc("whatsappAssistantContacts/" + contactId)
    .set({
      tenantId: f.tenant,
      userId: f.uid,
      name: "Contato sintético",
      phone: "5500000000002",
      enabled: true,
      consent: true,
      modules: ["comunicacao"],
      version: "v1",
      enabledAt: 1,
    });
  await db
    .doc("mandatoLegislative/" + f.tenant + "/monitors/" + monitorId)
    .set({ enabled: true, revision: 1, whatsappContactIds: [contactId] });
  const job = {
    tenantId: f.tenant,
    monitorId,
    monitorRevision: 1,
    operatorUid: f.uid,
    contactId,
    contactVersion: "v1",
    userId: f.uid,
    kind: "legislative-alert",
    status: "queued",
    healthVersion: 1,
    clientName: "Gabinete sintético",
    topic: "Educação",
    title: "PL sintético",
    source: "Câmara",
    date: "2026-12-16",
    url: "https://www.camara.leg.br/propostas-legislativas/123",
    createdAt: Timestamp.now(),
  };
  const auth = getAuth(),
    originalGetUser = auth.getUser,
    originalFetch = global.fetch;
  auth.getUser = async (uid) => ({ uid, disabled: false });
  let sends = 0;
  global.fetch = async (url, options) => {
    assert.match(String(url), /^https:\/\/graph.facebook.com/);
    const payload = JSON.parse(options.body);
    assert.equal(payload.template.name, config.mandateAlertTemplate);
    assert.equal(payload.template.components[0].parameters[2].text, job.title);
    sends++;
    return Response.json({ messages: [{ id: "synthetic-provider-id" }] });
  };
  try {
    const ref = db.collection("whatsappAssistantJobs").doc(randomUUID());
    await ref.set(job);
    await processAssistantWhatsApp.run({ data: await ref.get() });
    assert.equal((await ref.get()).data().status, "accepted");
    await processAssistantWhatsApp.run({ data: await ref.get() });
    assert.equal(sends, 1);
    await db
      .doc("mandatoLegislative/" + f.tenant + "/monitors/" + monitorId)
      .update({ enabled: false });
    const revoked = db.collection("whatsappAssistantJobs").doc(randomUUID());
    await revoked.set(job);
    await processAssistantWhatsApp.run({ data: await revoked.get() });
    assert.equal((await revoked.get()).data().status, "cancelled");
    assert.equal(sends, 1);
  } finally {
    auth.getUser = originalGetUser;
    global.fetch = originalFetch;
    delete process.env.MANDATO_LEGISLATIVE_ENABLED;
  }
});

test("fontes, expressões e período persistem; timestamps de captura não geram novidade falsa", async () => {
  const f = await fixture();
  const sourceModule = require("../lib/mandato-legislative-sources");
  const original = sourceModule.collectConfiguredLegislativeSources;
  const monitorId = randomUUID();
  const config = {
    sourceIds: ["executivo-sp", "camara-comissoes"],
    terms: ["Educação", "Saúde"],
    lookbackDays: 7,
  };
  await f.call({
    action: "saveMonitor",
    monitorId,
    operationId: randomUUID(),
    expectedRevision: 0,
    topic: "Políticas públicas",
    enabled: true,
    ...config,
  });
  const saved = await f.call({ action: "getMonitor", monitorId });
  assert.deepEqual(saved.sourceIds, config.sourceIds);
  assert.deepEqual(saved.terms, config.terms);
  assert.equal(saved.lookbackDays, 7);
  assert.ok((await f.call({ action: "listMonitorSources" })).sources.includes("executivo-sp"));
  let bodySha256 = "b".repeat(64),
    capturedAt = "2026-12-16T12:00:00Z";
  sourceModule.collectConfiguredLegislativeSources = async (received) => {
    assert.deepEqual(received, config);
    return {
      checkedAt: capturedAt,
      limits: "Fonte sintética",
      topic: "Políticas públicas",
      sources: config.sourceIds.map((source) => ({ source, status: "ok" })),
      rows: [
        {
          id: "a".repeat(64),
          source: "executivo-sp",
          kind: "publication",
          title: "Portaria sintética",
          summary: "Síntese pública",
          status: "Publicada",
          url: "https://www.saopaulo.sp.gov.br/portaria-sintetica",
          contentSha256: "c".repeat(64),
          bodySha256,
          capturedAt,
          matchedTerms: ["Educação"],
        },
      ],
    };
  };
  async function run() {
    await db
      .doc("mandatoLegislative/" + f.tenant + "/monitors/" + monitorId)
      .update({ lastAttemptAt: Timestamp.fromMillis(0) });
    return f.call({
      action: "runMonitor",
      monitorId,
      expectedRevision: 1,
      operationId: randomUUID(),
    });
  }
  try {
    assert.equal((await run()).events, 0);
    capturedAt = "2026-12-16T13:00:00Z";
    assert.equal((await run()).events, 0);
    bodySha256 = "d".repeat(64);
    assert.equal((await run()).events, 1);
    const events = await f.call({ action: "listMonitorEvents", monitorId });
    assert.equal(events.items[0].source, "executivo-sp");
    assert.equal(events.items[0].kind, "changed");
    assert.equal(events.items[0].record.kind, "publication");
  } finally {
    sourceModule.collectConfiguredLegislativeSources = original;
  }
});
