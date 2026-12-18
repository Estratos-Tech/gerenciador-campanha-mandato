const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = getFirestore();
after(() => db.terminate());
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const {
  handleDeliveryHealth,
  trackedWhatsAppSend,
  deliveryHealthId,
  deliveryHealthRow,
  recordWhatsAppDeliveryStatus,
} = require("../lib/delivery-health");
async function fixture() {
  const f = await setupV2(db);
  const p = await f.custom("health-" + randomUUID(), [
    "gabinete.entregas.read",
    "gabinete.entregas.test",
  ]);
  const uid = await f.user([p]),
    other = await f.user([p]),
    unauthorized = await f.user([]);
  for (const id of [uid, other, unauthorized])
    await db.doc(`users/${id}`).update({ platformRole: "cabinet" });
  let sent = 0;
  const options = {
    cursorKey: f.key,
    account: async () => ({ email: "self@example.invalid" }),
    sendEmail: async () => {
      sent++;
      return "smtp-" + randomUUID();
    },
    sendWhatsApp: async () => {
      sent++;
      return "wamid-" + randomUUID();
    },
  };
  const call = (actor, action, extra = {}, override = {}) =>
    handleDeliveryHealth(
      db,
      actor,
      { version: 1, action, ...extra },
      { ...options, ...override },
    );
  return { ...f, uid, other, unauthorized, call, sends: () => sent };
}
test("resumo cobre todas as páginas; isolamento, cursor e recibos por versão/administrador", async () => {
  const f = await fixture();
  const batch = db.batch();
  for (let i = 0; i < 53; i++)
    batch.set(
      db.doc(`deliveryHealthEntries/${deliveryHealthId(f.tenant + i)}`),
      {
        tenantId: f.tenant,
        channel: "email",
        source: "delivery_test",
        test: i % 2 === 0,
        status: "accepted",
        healthVersion: 1,
        providerId: `smtp-${f.tenant}-${i}`,
        createdAt: Timestamp.fromMillis(Date.now() + i),
        updatedAt: Timestamp.fromMillis(Date.now() + i),
      },
    );
  batch.set(db.doc(`platformEmailDeliveries/legacy-${f.tenant}`), {
    tenantId: f.tenant,
    type: "invitation",
    status: "accepted",
    createdAt: Timestamp.now(),
  });
  batch.set(
    db.doc(`deliveryHealthEntries/${deliveryHealthId(f.tenant + "foreign")}`),
    {
      tenantId: "foreign",
      channel: "email",
      status: "accepted",
      healthVersion: 1,
    },
  );
  batch.set(
    db.doc(`deliveryHealthEntries/${deliveryHealthId(f.tenant + "global")}`),
    { tenantId: null, channel: "email", status: "accepted", healthVersion: 1 },
  );
  await batch.commit();
  assert.equal((await f.call(f.uid, "summary")).unread, 53);
  const first = await f.call(f.uid, "page");
  assert.equal(first.events.length, 50);
  assert.equal(first.historicalCount, 1);
  assert.ok(first.nextCursor);
  assert.equal(
    (await f.call(f.uid, "page", { cursor: first.nextCursor })).events.length,
    4,
  );
  await assert.rejects(f.call(f.other, "page", { cursor: first.nextCursor }), {
    code: "invalid-argument",
  });
  await assert.rejects(
    f.call(f.uid, "page", { cursor: first.nextCursor, channel: "email" }),
    { code: "invalid-argument" },
  );
  await assert.rejects(f.call(f.uid, "summary", { tenantId: "foreign" }), {
    code: "permission-denied",
  });
  await assert.rejects(f.call(f.uid, "summary", { scope: "platform" }), {
    code: "permission-denied",
  });
  await assert.rejects(f.call(f.unauthorized, "page"), {
    code: "permission-denied",
  });
  const selected = first.events.find((x) => !x.historical);
  assert.equal(selected.status, "accepted");
  assert.equal(selected.read, false);
  await f.call(f.uid, "item", { id: selected.id });
  assert.equal((await f.call(f.uid, "summary")).unread, 53);
  await f.call(f.uid, "review", {
    id: selected.id,
    revision: selected.version,
  });
  assert.equal((await f.call(f.uid, "summary")).unread, 52);
  assert.equal((await f.call(f.other, "summary")).unread, 53);
  await db
    .doc(`deliveryHealthEntries/${selected.id}`)
    .update({ status: "delivered", updatedAt: Timestamp.now() });
  assert.equal((await f.call(f.uid, "summary")).unread, 53);
  await assert.rejects(
    f.call(f.uid, "review", { id: selected.id, revision: selected.version }),
    { code: "aborted" },
  );
  const next = await f.call(f.uid, "item", { id: selected.id });
  await f.call(f.uid, "review", {
    id: selected.id,
    revision: next.event.version,
  });
  await db
    .doc(`deliveryHealthEntries/${selected.id}`)
    .update({ updatedAt: Timestamp.now() });
  assert.equal((await f.call(f.uid, "summary")).unread, 52);
  const filter = await f.call(f.uid, "page", { channel: "email", test: true });
  assert.equal(filter.events.length, 27);
  await f.root
    .collection("profiles")
    .doc((await db.doc(`users/${f.uid}`).get()).get("profileIds")[0])
    .update({ permissionIds: [] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(f.call(f.uid, "page"), { code: "permission-denied" });
  assert.equal(f.sends(), 0);
});
test("superadmin global inclui não identificados; gabinete usa apenas seu recorte e histórico sem backlog", async () => {
  const f = await fixture();
  const globalId = randomUUID();
  await db.doc(`users/${globalId}`).set({
    active: true,
    role: "admin",
    platformRole: "platform_admin",
    accessScope: "full",
  });
  const id = deliveryHealthId(randomUUID());
  await db.doc(`deliveryHealthEntries/${id}`).set({
    tenantId: null,
    channel: "whatsapp",
    status: "read",
    healthVersion: 1,
    createdAt: Timestamp.now(),
  });
  const all = await f.call(globalId, "page", { scope: "platform" });
  assert.ok(all.events.some((x) => x.id === id));
  assert.ok(!(await f.call(f.uid, "page")).events.some((x) => x.id === id));
  await assert.rejects(f.call(f.uid, "item", { id }), { code: "not-found" });
});
test("teste manual exige confirmação, permissão, identidade e idempotência; incerto só consulta", async () => {
  const f = await fixture(),
    operationId = randomUUID();
  await assert.rejects(
    f.call(f.uid, "test", { channel: "email", operationId }),
    { code: "invalid-argument" },
  );
  await assert.rejects(
    f.call(f.unauthorized, "test", {
      channel: "email",
      operationId,
      confirm: true,
    }),
    { code: "permission-denied" },
  );
  const value = await f.call(f.uid, "test", {
    channel: "email",
    operationId,
    confirm: true,
  });
  assert.equal(value.deliveryState, "accepted");
  assert.equal(f.sends(), 1);
  assert.deepEqual(
    await f.call(f.uid, "test", {
      channel: "email",
      operationId,
      confirm: true,
    }),
    { version: 1, ...value },
  );
  assert.equal(f.sends(), 1);
  await assert.rejects(
    f.call(f.uid, "test", {
      channel: "whatsapp",
      operationId,
      contactId: "other",
      confirm: true,
    }),
    { code: "permission-denied" },
  );
  const inspected = await f.call(f.uid, "inspect", { operationId });
  assert.equal(inspected.deliveryState, "accepted");
  assert.equal(f.sends(), 1);
  const uncertainId = randomUUID();
  let calls = 0;
  const failed = {
    sendEmail: async () => {
      calls++;
      throw Error("simulated provider timeout");
    },
  };
  const unknown = await f.call(
    f.uid,
    "test",
    { channel: "email", operationId: uncertainId, confirm: true },
    failed,
  );
  assert.equal(unknown.deliveryState, "delivery_unknown");
  await f.call(
    f.uid,
    "test",
    { channel: "email", operationId: uncertainId, confirm: true },
    failed,
  );
  await f.call(f.uid, "inspect", { operationId: uncertainId });
  assert.equal(calls, 1);
  await assert.rejects(
    f.call(
      f.uid,
      "test",
      { channel: "email", operationId: randomUUID(), confirm: true },
      failed,
    ),
    { code: "failed-precondition" },
  );
  assert.equal(calls, 1);
  const record = (
    await db.doc(`deliveryHealthEntries/${unknown.id}`).get()
  ).data();
  assert.equal(record.recipientHint, "s•••@example.invalid");
  assert.ok(!JSON.stringify(record).includes("timeout"));
  assert.equal(record.message, undefined);
  await f.call(f.uid, "options");
  assert.equal(f.sends(), 1);
  const contactId = randomUUID();
  await db
    .doc(`whatsappAssistantContacts/${contactId}`)
    .set({ tenantId: "foreign", userId: f.uid, consent: true, enabled: true });
  await assert.rejects(
    f.call(f.uid, "test", {
      channel: "whatsapp",
      contactId,
      operationId: randomUUID(),
      confirm: true,
    }),
    { code: "permission-denied" },
  );
  await db.doc(`whatsappAssistantContacts/${contactId}`).set({
    tenantId: f.tenant,
    userId: f.uid,
    consent: true,
    enabled: true,
    phone: "5500000000000",
  });
  const wa = await f.call(f.uid, "test", {
    channel: "whatsapp",
    contactId,
    operationId: randomUUID(),
    confirm: true,
  });
  assert.equal(wa.deliveryState, "accepted");
  assert.equal(f.sends(), 2);
  const key = deliveryHealthId(f.uid + ":" + Math.floor(Date.now() / 3600000));
  await db.doc(`deliveryHealthLimits/${key}`).set({ count: 32 });
  await assert.rejects(
    f.call(f.uid, "test", {
      channel: "whatsapp",
      contactId,
      operationId: randomUUID(),
      confirm: true,
    }),
    { code: "resource-exhausted" },
  );
});
test("envelope WhatsApp concorrente não envia duas vezes; repetição incerta exige conciliação", async () => {
  const tenant = randomUUID(),
    key = randomUUID();
  let calls = 0,
    release;
  const pending = new Promise((resolve) => (release = resolve));
  const send = async () => {
    calls++;
    await pending;
    return "provider-" + key;
  };
  const first = trackedWhatsAppSend(
    db,
    { key, tenantId: tenant, source: "test", recipient: "5500000000000" },
    send,
  );
  while (
    !(await db.doc(`deliveryHealthEntries/${deliveryHealthId(key)}`).get())
      .exists
  )
    await new Promise((r) => setTimeout(r, 10));
  await assert.rejects(
    trackedWhatsAppSend(
      db,
      { key, tenantId: tenant, source: "test", recipient: "5500000000000" },
      send,
    ),
    { code: "failed-precondition" },
  );
  release();
  const provider = await first;
  assert.equal(
    await trackedWhatsAppSend(
      db,
      { key, tenantId: tenant, source: "test", recipient: "5500000000000" },
      send,
    ),
    provider,
  );
  assert.equal(calls, 1);
  const unknownKey = randomUUID();
  await assert.rejects(
    trackedWhatsAppSend(
      db,
      {
        key: unknownKey,
        tenantId: tenant,
        source: "test",
        recipient: "5500000000000",
      },
      async () => {
        throw Error("timeout");
      },
    ),
  );
  await assert.rejects(
    trackedWhatsAppSend(
      db,
      {
        key: unknownKey,
        tenantId: tenant,
        source: "test",
        recipient: "5500000000000",
      },
      send,
    ),
    { code: "failed-precondition" },
  );
});
test("versão ignora repetição de timestamp, preserva estados e reduz metadados", () => {
  const id = deliveryHealthId("test"),
    base = {
      status: "accepted",
      providerId: "id",
      recipientHint: "m•••@example.invalid",
      healthVersion: 1,
      body: "NEVER",
      secret: "NEVER",
    };
  assert.equal(
    deliveryHealthRow(id, "email", base, "test").version,
    deliveryHealthRow(
      id,
      "email",
      { ...base, updatedAt: Timestamp.now() },
      "test",
    ).version,
  );
  assert.notEqual(
    deliveryHealthRow(id, "email", base, "test").version,
    deliveryHealthRow(id, "email", { ...base, status: "delivered" }, "test")
      .version,
  );
  assert.ok(
    !JSON.stringify(deliveryHealthRow(id, "email", base, "test")).includes(
      "NEVER",
    ),
  );
});

test("callbacks reais repetidos/fora de ordem preservam confirmação e atualizam ambos os históricos", async () => {
  const f = await fixture(),
    id = deliveryHealthId(randomUUID()),
    messageId = "wamid-" + randomUUID();
  const entry = db.doc(`deliveryHealthEntries/${id}`),
    job = db.doc(`whatsappAssistantJobs/${id}`);
  await entry.set({
    channel: "whatsapp",
    tenantId: f.tenant,
    providerId: messageId,
    status: "accepted",
    healthVersion: 1,
    createdAt: Timestamp.now(),
  });
  await job.set({
    tenantId: f.tenant,
    messageId,
    status: "accepted",
    healthVersion: 1,
    createdAt: Timestamp.now(),
  });
  await recordWhatsAppDeliveryStatus(db, messageId, "delivered");
  assert.equal((await entry.get()).get("status"), "delivered");
  assert.equal((await job.get()).get("status"), "delivered");
  const version = deliveryHealthRow(
    id,
    "whatsapp",
    (await entry.get()).data(),
    "test",
  ).version;
  await recordWhatsAppDeliveryStatus(db, messageId, "sent");
  await recordWhatsAppDeliveryStatus(db, messageId, "failed");
  await recordWhatsAppDeliveryStatus(db, messageId, "delivered");
  assert.equal(
    deliveryHealthRow(id, "whatsapp", (await entry.get()).data(), "test")
      .version,
    version,
  );
  await recordWhatsAppDeliveryStatus(db, messageId, "read");
  assert.equal((await entry.get()).get("status"), "read");
  assert.equal((await job.get()).get("status"), "read");
  assert.notEqual(
    deliveryHealthRow(id, "whatsapp", (await entry.get()).data(), "test")
      .version,
    version,
  );
  const page = await f.call(f.uid, "page");
  assert.equal(
    page.events.filter((row) => row.providerId === messageId).length,
    1,
  );
});

test("teste administrativo WhatsApp usa consentimento e conta ativa, com provedor simulado e sem assinar origens", async () => {
  const f = await fixture();
  process.env.BB_BANK_CONFIG_KEY = Buffer.alloc(32, 7).toString("base64");
  const { getAuth } = require("firebase-admin/auth"),
    auth = getAuth(),
    oldAuth = auth.getUser;
  const {
    sealProtectedConfiguration,
  } = require("../lib/integration-credentials");
  const {
    sendDeliveryHealthWhatsAppTest,
  } = require("../lib/whatsapp-assistant");
  const oldFetch = global.fetch;
  let sent = 0;
  auth.getUser = async (uid) => ({ uid, disabled: false });
  await db.doc("whatsappAssistantPrivate/integration").set({
    enabled: true,
    version: randomUUID(),
    encrypted: sealProtectedConfiguration(
      {
        businessPhone: "5561999990001",
        phoneNumberId: "123",
        metaToken: "synthetic-token",
        mandateAlertTemplate: "synthetic_health",
      },
      process.env.BB_BANK_CONFIG_KEY,
      "whatsapp-assistant-v1",
    ),
  });
  const id = randomUUID();
  await db.doc(`whatsappAssistantContacts/${id}`).set({
    tenantId: f.tenant,
    userId: f.uid,
    phone: "5500000000000",
    enabled: true,
    consent: true,
    modules: ["configuracoes"],
    version: randomUUID(),
  });
  global.fetch = async (url, init) => {
    sent++;
    assert.match(String(url), /graph.facebook.com/);
    const body = JSON.parse(init.body);
    assert.equal(body.to, "5500000000000");
    assert.match(init.body, /Teste de entrega/);
    return Response.json({
      messages: [{ id: "wamid-health-" + randomUUID() }],
    });
  };
  try {
    const receipt = await f.call(
      f.uid,
      "test",
      {
        channel: "whatsapp",
        contactId: id,
        operationId: randomUUID(),
        confirm: true,
      },
      { sendWhatsApp: sendDeliveryHealthWhatsAppTest },
    );
    assert.equal(receipt.deliveryState, "accepted");
    assert.equal(sent, 1);
    assert.equal(
      (await db.collection(`alertDeliveryTenants/${f.tenant}/recipients`).get())
        .size,
      0,
    );
    await db.doc(`whatsappAssistantContacts/${id}`).update({ consent: false });
    await assert.rejects(
      f.call(
        f.uid,
        "test",
        {
          channel: "whatsapp",
          contactId: id,
          operationId: randomUUID(),
          confirm: true,
        },
        { sendWhatsApp: sendDeliveryHealthWhatsAppTest },
      ),
      { code: "permission-denied" },
    );
    assert.equal(sent, 1);
  } finally {
    global.fetch = oldFetch;
    auth.getUser = oldAuth;
  }
});

test("falha isolada de fonte conserva eventos e torna a contagem desconhecida", async () => {
  const f = await fixture();
  const id = deliveryHealthId(randomUUID());
  await db.doc(`deliveryHealthEntries/${id}`).set({
    tenantId: f.tenant,
    channel: "whatsapp",
    status: "accepted",
    healthVersion: 1,
    createdAt: Timestamp.now(),
  });
  const partial = new Proxy(db, {
    get(target, key) {
      if (key === "collection")
        return (name) =>
          name === "platformEmailDeliveries"
            ? {
                where() {
                  return this;
                },
                select() {
                  return {
                    get: async () => {
                      throw Error("simulated unavailable");
                    },
                  };
                },
              }
            : target.collection(name);
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const options = {
    cursorKey: f.key,
    account: async () => ({}),
    sendEmail: async () => {
      throw Error("no send");
    },
    sendWhatsApp: async () => {
      throw Error("no send");
    },
  };
  const summary = await handleDeliveryHealth(
    partial,
    f.uid,
    { version: 1, action: "summary" },
    options,
  );
  assert.equal(summary.unread, null);
  assert.equal(summary.coverage.platformEmailDeliveries, "unavailable");
  const page = await handleDeliveryHealth(
    partial,
    f.uid,
    { version: 1, action: "page" },
    options,
  );
  assert.equal(page.events.length, 1);
  assert.equal(page.events[0].id, id);
  await assert.rejects(f.call(f.uid, "page", { from: "2026-99-99" }), {
    code: "invalid-argument",
  });
});

test("histórico de testes WhatsApp é consultável mesmo com pais ausentes e não cria pendências", async () => {
  const f = await fixture();
  await db
    .doc(
      `alertDeliveryTenants/${f.tenant}/testUsers/${f.uid}/events/${randomUUID()}`,
    )
    .set({
      tenantId: f.tenant,
      createdAt: Timestamp.now(),
      whatsapp: { status: "accepted", providerId: "legacy-" + randomUUID() },
      to: "NEVER_RETURN",
      detail: "NEVER_RETURN",
    });
  const page = await f.call(f.uid, "page");
  assert.equal(page.events.length, 1);
  assert.equal(page.events[0].channel, "whatsapp");
  assert.equal(page.events[0].historical, true);
  assert.equal(page.historicalCount, 1);
  assert.equal((await f.call(f.uid, "summary")).unread, 0);
  assert.ok(!JSON.stringify(page).includes("NEVER_RETURN"));
});
