const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador demo.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore } = require("firebase-admin/firestore");
const db = getFirestore();
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const { handleMandatoPolitical } = require("../lib/mandato-political");
after(() => db.terminate());
async function setup() {
  const f = await setupV2(db),
    leaderId = randomUUID(),
    branch = randomUUID();
  const managerProfile = await f.custom("reception-" + randomUUID(), [
    "politica.recepcao.read",
    "politica.atendimentos.create",
    "politica.recepcao.manage",
    "politica.recepcao.history.read",
  ]);
  const readerProfile = await f.custom("queue-" + randomUUID(), [
    "politica.recepcao.read",
  ]);
  const uid = await f.user([managerProfile]),
    reader = await f.user([readerProfile]);
  await db
    .doc(`sources/${leaderId}`)
    .set({
      tenantId: f.tenant,
      type: "leader",
      rootLeaderId: branch,
      name: "Visita sintética",
      active: true,
    });
  const call = (q, actor = uid) =>
    handleMandatoPolitical(db, actor, { version: 1, ...q }, true);
  return { ...f, uid, reader, leaderId, branch, call, managerProfile };
}
test("AP05 duas retiradas preservam histórico durável, paginação, horários e retry sem duplicação", async () => {
  const f = await setup(),
    create = {
      action: "createAttendance",
      leaderId: f.leaderId,
      operationId: randomUUID(),
      kind: "visit",
    };
  const attendance = await f.call(create),
    attendanceId = attendance.resourceId;
  const remove = {
    action: "transitionAttendance",
    leaderId: f.leaderId,
    attendanceId,
    operationId: randomUUID(),
    expectedRevision: 1,
    state: "withdrawn",
    reason: "Primeira retirada sintética",
  };
  const [a, b] = await Promise.all([f.call(remove), f.call(remove)]);
  assert.deepEqual(a, b);
  assert.equal(a.revision, 2);
  await f.call({
    ...remove,
    operationId: randomUUID(),
    expectedRevision: 2,
    state: "waiting",
    reason: undefined,
  });
  await f.call({
    ...remove,
    operationId: randomUUID(),
    expectedRevision: 3,
    reason: "Segunda retirada sintética",
  });
  // New invocation reads committed Firestore state, not a local dossier.
  const history = await f.call({
    action: "listAttendanceHistory",
    leaderId: f.leaderId,
    limit: 2,
  });
  assert.equal(history.items.length, 2);
  assert.ok(history.nextAfterId);
  const rest = await f.call({
    action: "listAttendanceHistory",
    leaderId: f.leaderId,
    afterId: history.nextAfterId,
  });
  const events = [...history.items, ...rest.items];
  assert.equal(events.length, 4);
  assert.deepEqual(
    events
      .filter((e) => e.toState === "withdrawn")
      .map((e) => e.reason)
      .sort(),
    ["Primeira retirada sintética", "Segunda retirada sintética"],
  );
  assert.ok(events.every((e) => !Number.isNaN(Date.parse(e.createdAt))));
  const queue = await f.call({ action: "listAttendance" });
  assert.equal(queue.items[0].state, "withdrawn");
  assert.equal(queue.items[0].revision, 4);
  assert.ok(!Number.isNaN(Date.parse(queue.items[0].createdAt)));
  assert.ok(!Number.isNaN(Date.parse(queue.items[0].updatedAt)));
  assert.ok(Date.parse(queue.items[0].updatedAt) >= Date.parse(queue.items[0].createdAt));
  assert.ok(!("reason" in queue.items[0]));
  assert.deepEqual(await f.call(remove), a);
  assert.equal(
    (
      await f.call({
        action: "inspectOperation",
        operationId: remove.operationId,
      })
    ).revision,
    2,
  );
  await assert.rejects(
    f.call({ ...remove, reason: "Alteração da mesma operação" }),
    { code: "aborted" },
  );
  await assert.rejects(
    f.call({ ...remove, operationId: randomUUID(), expectedRevision: 1 }),
    { code: "aborted" },
  );
});
test("AP05 transições válidas, motivo obrigatório, cancelamento sem escrita e histórico protegido", async () => {
  const f = await setup(),
    attendanceId = (
      await f.call({
        action: "createAttendance",
        leaderId: f.leaderId,
        operationId: randomUUID(),
        kind: "meeting",
      })
    ).resourceId;
  const change = {
    action: "transitionAttendance",
    leaderId: f.leaderId,
    attendanceId,
    operationId: randomUUID(),
    expectedRevision: 1,
    state: "withdrawn",
  };
  for (const reason of [undefined, "", "   "])
    await assert.rejects(f.call({ ...change, reason }), {
      code: "invalid-argument",
    });
  assert.equal(
    (await f.call({ action: "listAttendance" })).items[0].state,
    "waiting",
  );
  await assert.rejects(f.call({ ...change, state: "completed" }), {
    code: "invalid-argument",
  });
  await f.call({ ...change, state: "called" });
  await f.call({
    ...change,
    operationId: randomUUID(),
    expectedRevision: 2,
    state: "completed",
  });
  await assert.rejects(
    f.call({
      ...change,
      operationId: randomUUID(),
      expectedRevision: 3,
      state: "waiting",
    }),
    { code: "invalid-argument" },
  );
  const history = { action: "listAttendanceHistory", leaderId: f.leaderId };
  await assert.rejects(f.call(history, f.reader), {
    code: "permission-denied",
  });
  await assert.rejects(
    f.call({ ...change, reason: "Justificativa" }, f.reader),
    { code: "permission-denied" },
  );
  const foreign = await setup();
  await assert.rejects(foreign.call(history), { code: "not-found" });
  await db
    .doc(`users/${f.uid}`)
    .update({ role: "leader", leaderId: "other-branch" });
  await assert.rejects(f.call(history), { code: "not-found" });
  await db.doc(`users/${f.uid}`).update({ role: "admin" });
  await f.root
    .collection("profiles")
    .doc(f.managerProfile)
    .update({ permissionIds: ["politica.recepcao.read"] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(f.call(history), { code: "permission-denied" });
});

test("AP05 recibos e cursor não contornam mudança posterior do vínculo da liderança", async () => {
  const f = await setup(),
    create = {
      action: "createAttendance",
      leaderId: f.leaderId,
      operationId: randomUUID(),
      kind: "visit",
    };
  const attendanceId = (await f.call(create)).resourceId;
  const change = {
    action: "transitionAttendance",
    leaderId: f.leaderId,
    attendanceId,
    operationId: randomUUID(),
    expectedRevision: 1,
    state: "withdrawn",
    reason: "Motivo sintético protegido",
  };
  await f.call(change);
  // Source without a materialized parent profile: changing its root must still fence receipts.
  await db
    .doc(`sources/${f.leaderId}`)
    .update({ rootLeaderId: "reassigned-root" });
  for (const operationId of [create.operationId, change.operationId])
    await assert.rejects(f.call({ action: "inspectOperation", operationId }), {
      code: "not-found",
    });
  await assert.rejects(f.call(create), { code: "not-found" });
  await assert.rejects(f.call(change), { code: "not-found" });
  await assert.rejects(
    f.call({ action: "listAttendance", afterId: attendanceId }),
    { code: "invalid-argument" },
  );
  await assert.rejects(
    f.call({ action: "listAttendanceHistory", leaderId: f.leaderId }),
    { code: "failed-precondition" },
  );
});
