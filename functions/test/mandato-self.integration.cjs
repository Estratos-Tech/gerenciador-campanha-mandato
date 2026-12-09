const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoSelf } = require("../lib/mandato-self");
after(() => db.terminate());
async function setup() {
  const tenant = randomUUID(),
    uid = randomUUID(),
    batch = db.batch();
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  batch.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    active: true,
    role: "leader",
    name: "Nome legado sintético",
    leaderId: randomUUID(),
    policyVersion: 1,
    revision: 0,
    profileIds: ["recepcao"],
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await batch.commit();
  const call = (q) => handleMandatoSelf(db, uid, { version: 1, ...q }, true),
    update = {
      action: "update",
      operationId: randomUUID(),
      expectedRevision: 0,
      displayName: "Nome de exibição sintético",
      preferences: { theme: "dark", density: "compact", reduceMotion: true },
    };
  return { tenant, uid, call, update };
}
test("C02 perfil próprio tem revisão/recibo e não altera nome ou privilégios legados", async () => {
  const f = await setup(),
    before = (await db.doc(`users/${f.uid}`).get()).data(),
    initial = await f.call({ action: "get" });
  assert.equal(initial.revision, 0);
  assert.equal(initial.displayName, before.name);
  assert.equal(initial.preferences.theme, "system");
  const [a, b] = await Promise.all([f.call(f.update), f.call(f.update)]);
  assert.deepEqual(a, b);
  assert.equal(a.revision, 1);
  assert.equal((await f.call({ action: "get" })).provenance, "SELF_DECLARED_DISPLAY");
  assert.deepEqual((await f.call({ action: "get" })).preferences, f.update.preferences);
  const next = await f.call({
    ...f.update,
    operationId: randomUUID(),
    expectedRevision: 1,
    displayName: "Nome reservado sintético",
  });
  assert.equal(next.revision, 2);
  assert.deepEqual((await db.doc(`users/${f.uid}`).get()).data(), before);
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: f.update.operationId }),
    a,
  );
  await assert.rejects(f.call({ ...f.update, operationId: randomUUID() }), { code: "aborted" });
  await assert.rejects(f.call({ ...f.update, displayName: "Outro nome" }), { code: "aborted" });
  const audit = (await db.collection(`mandatoSelf/${f.tenant}/audit`).get()).docs.map((d) =>
    d.data(),
  );
  assert.doesNotMatch(JSON.stringify(audit), /Nome de exibição|Nome reservado/);
});
test("C02 edição própria recusa outros UIDs, tenant, Auth e campos de autoridade", async () => {
  const f = await setup();
  for (const extra of [
    { uid: randomUUID() },
    { tenantId: "other" },
    { role: "admin" },
    { profileIds: ["gestor_gabinete"] },
    { email: "fixture@example.test" },
    { password: "FIXTURE-NOT-A-SECRET" },
    { name: "Nome legado" },
    { phone: "5500000000000" },
  ])
    await assert.rejects(f.call({ ...f.update, ...extra }), { code: "invalid-argument" });
  await assert.rejects(
    f.call({ ...f.update, preferences: { ...f.update.preferences, accessScope: "full" } }),
    { code: "invalid-argument" },
  );
  await assert.rejects(
    f.call({
      ...f.update,
      preferences: { theme: "arbitrary", density: "compact", reduceMotion: false },
    }),
    { code: "invalid-argument" },
  );
  const other = await setup();
  assert.equal(
    (await other.call({ action: "inspectOperation", operationId: f.update.operationId })).status,
    "unknown",
  );
  await assert.rejects(f.call({ action: "get", uid: other.uid }), { code: "invalid-argument" });
});
test("C02 revogação, governança pendente e troca de vínculo impedem reutilizar perfil/recibo", async () => {
  const f = await setup();
  await f.call(f.update);
  await db.doc(`users/${f.uid}`).update({ active: false, platformRole: "platform_admin" });
  await assert.rejects(f.call({ action: "get" }), { code: "failed-precondition" });
  await assert.rejects(f.call(f.update), { code: "failed-precondition" });
  await db.doc(`users/${f.uid}`).update({ active: true });
  await db.doc(`mandatoGovernance/${f.tenant}`).update({ state: "pending" });
  await assert.rejects(f.call({ action: "get" }), { code: "failed-precondition" });
  const other = await setup();
  await db.doc(`users/${f.uid}`).update({ tenantId: other.tenant });
  const fresh = await f.call({ action: "get" });
  assert.equal(fresh.revision, 0);
  assert.equal(fresh.displayName, "Nome legado sintético");
  assert.equal(
    (await f.call({ action: "inspectOperation", operationId: f.update.operationId })).status,
    "unknown",
  );
  await assert.rejects(handleMandatoSelf(db, f.uid, { version: 1, action: "get" }), {
    code: "failed-precondition",
  });
});

test("C02 complemento próprio com vínculo ou preferência corrompido não é promovido", async () => {
  const f = await setup();
  await f.call(f.update);
  const ref = db.doc(`mandatoSelf/${f.tenant}/members/${f.uid}`);
  await ref.update({ uid: "other-user" });
  await assert.rejects(f.call({ action: "get" }), { code: "failed-precondition" });
  await ref.update({ uid: f.uid, preferences: { theme: "arbitrary" } });
  await assert.rejects(f.call({ action: "get" }), { code: "failed-precondition" });
});
