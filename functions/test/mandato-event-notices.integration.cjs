const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const {
  handleMandatoEventNotices,
  processEventNoticeRecipient,
} = require("../lib/mandato-event-notices");
after(() => db.terminate());
async function setup() {
  const tenant = randomUUID(),
    uid = randomUUID(),
    eventId = randomUUID(),
    registrationId = randomUUID(),
    batch = db.batch(),
    email = "fixture@example.test";
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  batch.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    active: true,
    role: "admin",
    policyVersion: 1,
    revision: 0,
    profileIds: ["comunicacao"],
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  batch.set(db.doc(`mandatoEvents/${tenant}/events/${eventId}`), {
    schemaVersion: 1,
    revision: 1,
    active: true,
    rootLeaderId: null,
    title: "Evento sintético",
    startsAt: "2027-01-01T12:00:00Z",
    location: "Local de teste",
  });
  const registration = db.doc(
    `mandatoEvents/${tenant}/events/${eventId}/registrations/${registrationId}`,
  );
  batch.set(registration, {
    state: "registered",
    email,
    consents: { version: "v1", participation: true, email: true, whatsapp: false },
    channelOwnership: "unverified",
  });
  await batch.commit();
  const call = (q) => handleMandatoEventNotices(db, uid, { version: 1, ...q }, true);
  const prepare = {
    action: "prepareNotice",
    eventId,
    operationId: randomUUID(),
    channel: "email",
    registrationIds: [registrationId],
  };
  const proof = () =>
    registration.update({
      channelVerification: {
        email: {
          status: "verified",
          contactHash: createHash("sha256").update(JSON.stringify(email)).digest("hex"),
          verifiedAt: Timestamp.now(),
        },
      },
    });
  const run = (noticeId, transport) =>
    processEventNoticeRecipient(db, tenant, uid, noticeId, registrationId, true, transport);
  return { tenant, uid, eventId, registrationId, email, registration, call, prepare, proof, run };
}
test("C08 preparação idempotente não envia e não presume titularidade de telefone/e-mail", async () => {
  const f = await setup(),
    [a, b] = await Promise.all([f.call(f.prepare), f.call(f.prepare)]);
  assert.deepEqual(a, b);
  assert.equal(a.counts.ownership_unverified, 1);
  assert.equal(a.eligibilityScope, "REGISTRATION_ONLY");
  assert.equal(a.eventState, "active");
  assert.equal(a.transport, "not_configured");
  assert.equal(a.delivery.pending, 1);
  let sends = 0;
  assert.equal(
    (
      await f.run(a.noticeId, {
        send: async () => {
          sends++;
          return "accepted";
        },
      })
    ).status,
    "blocked",
  );
  assert.equal(sends, 0);
  await f.proof();
  assert.equal((await f.run(a.noticeId)).status, "not_configured");
  await db.doc(`mandatoEvents/${f.tenant}/events/${f.eventId}`).update({ revision: 2 });
  assert.equal(
    (await f.call({ action: "getNotice", eventId: f.eventId, noticeId: a.noticeId })).eventState,
    "changed",
  );
  for (const extra of [{ body: "Texto livre" }, { party: "SINT" }, { tenantId: "other" }])
    await assert.rejects(f.call({ ...f.prepare, ...extra }), { code: "invalid-argument" });
});
test("C08 revalida consentimento/cancelamento e só entrega aviso operacional fixo por transporte simulado", async () => {
  const f = await setup();
  await f.proof();
  const prepared = await f.call(f.prepare);
  let sends = 0;
  const transport = {
    send: async (message) => {
      sends++;
      assert.equal(message.recipient, f.email);
      assert.match(message.body, /Aviso operacional/);
      return "accepted";
    },
  };
  await f.registration.update({ "consents.email": false });
  assert.equal((await f.run(prepared.noticeId, transport)).status, "blocked");
  assert.equal(sends, 0);
  await f.registration.update({ "consents.email": true });
  assert.equal((await f.run(prepared.noticeId, transport)).status, "accepted");
  assert.equal((await f.run(prepared.noticeId, transport)).status, "accepted");
  assert.equal(sends, 1);
  const view = await f.call({
    action: "getNotice",
    eventId: f.eventId,
    noticeId: prepared.noticeId,
  });
  assert.equal(view.delivery.accepted, 1);
  assert.equal(view.recipient, undefined);
  const next = await f.call({ ...f.prepare, operationId: randomUUID() });
  await f.call({ action: "cancelNotice", eventId: f.eventId, noticeId: next.noticeId });
  assert.equal((await f.run(next.noticeId, transport)).status, "blocked");
  assert.equal(sends, 1);
});
test("C08 resposta incerta não é reenviada; mudança de contato e revogação bloqueiam outros jobs", async () => {
  const f = await setup();
  await f.proof();
  const first = await f.call(f.prepare);
  let sends = 0;
  const uncertain = {
    send: async () => {
      sends++;
      throw Error("Resposta incerta sintética");
    },
  };
  assert.equal((await f.run(first.noticeId, uncertain)).status, "uncertain");
  assert.equal((await f.run(first.noticeId, uncertain)).status, "uncertain");
  assert.equal(sends, 1);
  const second = await f.call({ ...f.prepare, operationId: randomUUID() });
  await f.registration.update({ email: "changed@example.test" });
  assert.equal((await f.run(second.noticeId, uncertain)).status, "blocked");
  assert.equal(sends, 1);
  await f.registration.update({ email: f.email });
  await db.doc(`users/${f.uid}`).update({ active: false });
  assert.equal((await f.run(second.noticeId, uncertain)).status, "blocked");
  assert.equal(sends, 1);
  await assert.rejects(
    f.call({ action: "getNotice", eventId: f.eventId, noticeId: first.noticeId }),
    { code: "failed-precondition" },
  );
});

test("C08 claim concorrente envia uma vez e lease vencido conserva incerteza", async () => {
  const f = await setup();
  await f.proof();
  const notice = await f.call(f.prepare);
  let started,
    release,
    sends = 0;
  const waiting = new Promise((resolve) => {
    started = resolve;
  });
  const running = f.run(notice.noticeId, {
    send: async () => {
      sends++;
      started();
      await new Promise((resolve) => {
        release = resolve;
      });
      return "accepted";
    },
  });
  await waiting;
  assert.equal(
    (
      await f.run(notice.noticeId, {
        send: async () => {
          sends++;
          return "accepted";
        },
      })
    ).status,
    "processing",
  );
  release();
  assert.equal((await running).status, "accepted");
  assert.equal(sends, 1);
  const next = await f.call({ ...f.prepare, operationId: randomUUID() });
  await db
    .doc(
      `mandatoEvents/${f.tenant}/noticeOperators/${f.uid}/notices/${next.noticeId}/recipients/${f.registrationId}`,
    )
    .update({ state: "processing", leaseUntil: Timestamp.fromMillis(0) });
  assert.equal(
    (
      await f.run(next.noticeId, {
        send: async () => {
          sends++;
          return "accepted";
        },
      })
    ).status,
    "uncertain",
  );
  assert.equal(sends, 1);
});
