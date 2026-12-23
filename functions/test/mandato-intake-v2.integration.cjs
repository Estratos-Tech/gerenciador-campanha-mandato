const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador demo.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({
  projectId: process.env.GCLOUD_PROJECT,
});
const db = require("firebase-admin/firestore").getFirestore();
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const { handleMandatoIntake } = require("../lib/mandato-intake");
after(() => db.terminate());
test("AP04 V2 token liga emissor, revogação bloqueia novas capturas e não cria liderança", async () => {
  const f = await setupV2(db),
    profile = await f.custom("intake-" + randomUUID(), [
      "politica.liderancas.read",
      "politica.liderancas.write",
    ]),
    uid = await f.user([profile]);
  const call = (q, user = uid) =>
    handleMandatoIntake(
      db,
      user,
      { version: 1, ...q },
      { enabled: true, tokenKey: f.key },
    );
  const operationId = randomUUID(),
    link = await call({
      action: "createLink",
      operationId,
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
  const submit = {
    action: "submit",
    token: link.token,
    submissionId: randomUUID(),
    name: "Pessoa sintética",
    phone: "5500000000000",
    email: null,
    category: "leadership",
    consentVersion: "intake_v1",
    consents: { service: true, whatsapp: false, email: false },
  };
  const result = await call(submit, undefined);
  assert.equal(result.status, "received");
  const capture = await db
    .doc(
      `mandatoPolitical/${f.tenant}/intakeOperators/${uid}/captures/${submit.submissionId}`,
    )
    .get();
  assert.equal(capture.get("issuerUid"), uid);
  assert.equal(capture.get("tenantId"), f.tenant);
  assert.equal(capture.get("linkId"), link.linkId);
  assert.equal(
    (await db.collection("sources").where("tenantId", "==", f.tenant).get())
      .size,
    0,
  );
  await call({
    action: "revokeLink",
    operationId: randomUUID(),
    linkId: link.linkId,
  });
  await assert.rejects(
    call({ ...submit, submissionId: randomUUID() }, undefined),
    { code: "failed-precondition" },
  );
  await assert.rejects(
    call({ action: "getPublicForm", token: link.token }, undefined),
    { code: "failed-precondition" },
  );
  assert.equal((await call({ action: "listCaptures" })).items.length, 1);
  await call({ action: "withdraw", token: result.managementToken }, undefined);
  assert.equal(
    (await call({ action: "listCaptures" })).items[0].state,
    "withdrawn",
  );
  const foreign = await setupV2(db);
  await assert.rejects(
    call({ action: "getCapture", captureId: submit.submissionId }, foreign.a),
    { code: "not-found" },
  );
});

test("AP04 links emitidos reabrem em nova chamada sem armazenamento no navegador e podem ser revogados", async () => {
  const f = await setupV2(db),
    profile = await f.custom("reopen-" + randomUUID(), [
      "politica.liderancas.read",
      "politica.liderancas.write",
    ]),
    uid = await f.user([profile]);
  const call = (q) =>
    handleMandatoIntake(
      db,
      uid,
      { version: 1, ...q },
      { enabled: true, tokenKey: f.key },
    );
  const first = await call({
    action: "createLink",
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  const second = await call({
    action: "createLink",
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 7200000).toISOString(),
  });
  const page = await call({ action: "listLinks", limit: 1 });
  assert.equal(page.items.length, 1);
  assert.ok(page.nextAfterLinkId);
  assert.deepEqual(
    Object.keys(page.items[0]).sort(),
    ["linkId", "state", "expiresAt", "createdAt", "issuerUid", "issuerDisplayName", "received", "accepted", "withdrawn"].sort(),
  );
  const next = await call({
    action: "listLinks",
    afterLinkId: page.nextAfterLinkId,
  });
  assert.equal(next.items.length, 1);
  assert.equal(next.nextAfterLinkId, null);
  assert.deepEqual(
    new Set([...page.items, ...next.items].map((x) => x.linkId)),
    new Set([first.linkId, second.linkId]),
  );
  const reloaded = await handleMandatoIntake(
    db,
    uid,
    { version: 1, action: "getLink", linkId: first.linkId },
    { enabled: true, tokenKey: f.key },
  );
  assert.equal(reloaded.token, first.token);
  assert.equal(reloaded.expiresAt, first.expiresAt);
  await call({
    action: "revokeLink",
    linkId: first.linkId,
    operationId: randomUUID(),
  });
  const revoked = await call({ action: "getLink", linkId: first.linkId });
  assert.equal(revoked.state, "revoked");
  assert.equal(revoked.token, undefined);
  await assert.rejects(
    handleMandatoIntake(
      db,
      undefined,
      { version: 1, action: "getPublicForm", token: reloaded.token },
      { enabled: true, tokenKey: f.key },
    ),
    { code: "failed-precondition" },
  );
  assert.equal(
    (await call({ action: "getLink", linkId: second.linkId })).token,
    second.token,
  );
});

test("AP04 getLink não cria outra capacidade após rotação e revogação continua disponível sem chave", async () => {
  const f = await setupV2(db),
    profile = await f.custom("key-" + randomUUID(), [
      "politica.liderancas.write",
    ]),
    uid = await f.user([profile]);
  const call = (q, options = { tokenKey: f.key }) =>
    handleMandatoIntake(
      db,
      uid,
      { version: 1, ...q },
      { enabled: true, ...options },
    );
  const link = await call({
    action: "createLink",
    operationId: randomUUID(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  });
  const wrongKey = Buffer.alloc(32, 123);
  const changed = await call(
    { action: "getLink", linkId: link.linkId },
    { tokenKey: wrongKey },
  );
  assert.equal(changed.token, undefined);
  assert.equal(changed.tokenUnavailable, true);
  assert.equal(
    (
      await db
        .collection("mandatoIntakeInvites")
        .where("issuerUid", "==", uid)
        .get()
    ).size,
    1,
  );
  const noKey = {
    loadTokenKey: async () => {
      throw Error("Sem chave");
    },
  };
  await call(
    { action: "revokeLink", linkId: link.linkId, operationId: randomUUID() },
    noKey,
  );
  const revoked = await call({ action: "getLink", linkId: link.linkId }, noKey);
  assert.equal(revoked.state, "revoked");
  assert.equal(revoked.token, undefined);
});

test("AP04 recuperar links e recibos revalida grant, emissor, tenant, raiz e validade", async () => {
  const f = await setupV2(db),
    profile = await f.custom("links-" + randomUUID(), [
      "politica.liderancas.read",
      "politica.liderancas.write",
    ]),
    uid = await f.user([profile]);
  const call = (q, actor = uid) =>
    handleMandatoIntake(
      db,
      actor,
      { version: 1, ...q },
      { enabled: true, tokenKey: f.key },
    );
  const operationId = randomUUID(),
    link = await call({
      action: "createLink",
      operationId,
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
  const other = await f.user([profile]);
  assert.equal((await call({ action: "listLinks" }, other)).items.length, 0);
  for (const actor of [other, (await setupV2(db)).a]) {
    await assert.rejects(
      call({ action: "getLink", linkId: link.linkId }, actor),
      { code: "not-found" },
    );
    await assert.rejects(
      call({ action: "listLinks", afterLinkId: link.linkId }, actor),
      { code: "not-found" },
    );
  }
  const none = await f.user([]);
  await assert.rejects(call({ action: "getLink", linkId: link.linkId }, none), {
    code: "permission-denied",
  });
  for (const action of ["getLink", "listLinks"])
    await assert.rejects(
      call({
        action,
        ...(action === "getLink" ? { linkId: link.linkId } : {}),
        issuerUid: uid,
      }),
      { code: "invalid-argument" },
    );
  await db
    .doc(
      `mandatoPolitical/${f.tenant}/intakeOperators/${uid}/links/${link.linkId}`,
    )
    .update({
      expiresAt: require("firebase-admin/firestore").Timestamp.fromMillis(
        Date.now() - 1000,
      ),
    });
  const expired = await call({ action: "getLink", linkId: link.linkId });
  assert.equal(expired.token, undefined);
  await db
    .doc(`users/${uid}`)
    .update({ role: "leader", leaderId: "changed-root" });
  assert.equal((await call({ action: "listLinks" })).items.length, 0);
  await assert.rejects(call({ action: "getLink", linkId: link.linkId }), {
    code: "not-found",
  });
  await assert.rejects(call({ action: "inspectOperation", operationId }), {
    code: "not-found",
  });
  await db.doc(`users/${uid}`).update({ role: "admin" });
  await f.root
    .collection("profiles")
    .doc(profile)
    .update({ permissionIds: ["politica.liderancas.read"] });
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(call({ action: "listLinks" }), {
    code: "permission-denied",
  });
  await assert.rejects(call({ action: "getLink", linkId: link.linkId }), {
    code: "permission-denied",
  });
  await assert.rejects(call({ action: "inspectOperation", operationId }), {
    code: "permission-denied",
  });
});
