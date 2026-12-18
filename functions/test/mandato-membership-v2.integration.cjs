const { test, after } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const { handleMandatoMembershipV2: handle } = require("../lib/mandato-membership-v2");
const { requireLegacyMandatoGlobal } = require("../lib/mandato-authorization");
after(() => db.terminate());
const reason = (r) => (e) => e.details?.reason === r;
async function setup() {
  const f = await setupV2(db),
    actor = { uid: f.a, email: "issuer@example.test", emailVerified: true },
    options = { enabled: true, tokenKey: randomBytes(32) };
  const call = (q, a = actor, extra = {}) =>
    handle(db, a, { version: 2, ...q }, { ...options, ...extra });
  const generation = async () => (await f.root.get()).get("policyRevision");
  const create = async (extra = {}) => ({
    action: "createInvitation",
    recipient: "recipient@example.test",
    profileIds: ["recepcao"],
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    operationId: randomUUID(),
    expectedPolicyRevision: await generation(),
    ...extra,
  });
  const accept = (token, uid = randomUUID(), extra = {}) => ({
    q: { action: "acceptInvitation", token, operationId: randomUUID() },
    actor: { uid, email: "recipient@example.test", emailVerified: true, ...extra },
  });
  return { ...f, actor, options, call, generation, create, accept };
}
test("convite v2 é idempotente, opaco, privado e não persiste email/token no recibo", async () => {
  const f = await setup(),
    q = await f.create(),
    first = await f.call(q),
    same = await f.call(q);
  assert.deepEqual(first, same);
  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
  const invite = (await f.root.collection("v2Invitations").doc(first.resourceId).get()).data();
  assert.equal(invite.state, "pending");
  assert.ok(invite.expiresAt instanceof Timestamp);
  const rows = (await db.collection(`mandatoMembershipOperators/${f.a}/operations`).get()).docs.map(
    (d) => d.data(),
  );
  assert.doesNotMatch(JSON.stringify([invite, rows]), /recipient@example|issuer@example/);
  assert.doesNotMatch(JSON.stringify(rows), new RegExp(first.token));
  await assert.rejects(f.call({ ...q, profileIds: [] }), reason("IDEMPOTENCY_CONFLICT"));
  assert.equal(
    (await f.call({ action: "getInvitation", invitationId: first.resourceId })).profileIds[0],
    "recepcao",
  );
});
test("aceite exige email verificado, vincula UID único sem criar Auth e concilia repetição concorrente", async () => {
  const f = await setup(),
    created = await f.call(await f.create()),
    a = f.accept(created.token);
  for (const patch of [{ emailVerified: false }, { email: "other@example.test" }])
    await assert.rejects(f.call(a.q, { ...a.actor, ...patch }));
  assert.equal((await db.doc(`users/${a.actor.uid}`).get()).exists, false);
  const [one, two] = await Promise.all([f.call(a.q, a.actor), f.call(a.q, a.actor)]);
  assert.deepEqual(one, two);
  const member = (await db.doc(`users/${a.actor.uid}`).get()).data();
  assert.equal(member.tenantId, f.tenant);
  assert.equal(member.governanceTenantId, f.tenant);
  assert.equal(member.policyVersion, 2);
  assert.equal(member.platformRole, null);
  assert.deepEqual(member.profileIds, ["recepcao"]);
  assert.equal(member.active, true);
  assert.equal(
    (await f.call({ action: "inspectMembershipOperation", operationId: a.q.operationId }, a.actor))
      .status,
    "completed",
  );
  const other = f.accept(created.token);
  await assert.rejects(f.call(other.q, other.actor));
  assert.equal((await db.doc(`users/${other.actor.uid}`).get()).exists, false);
});
test("conta já vinculada, conta inativa e autoaceite não são promovidos ou reassociados", async () => {
  for (const data of [
    { tenantId: randomUUID(), active: true },
    { active: false },
    { role: "admin", platformRole: "platform_admin" },
  ]) {
    const f = await setup(),
      created = await f.call(await f.create()),
      a = f.accept(created.token);
    await db.doc(`users/${a.actor.uid}`).set(data);
    await assert.rejects(f.call(a.q, a.actor), reason("MEMBERSHIP_ALREADY_BOUND"));
    assert.deepEqual((await db.doc(`users/${a.actor.uid}`).get()).data(), data);
  }
  const f = await setup(),
    created = await f.call(await f.create({ recipient: f.actor.email }));
  await assert.rejects(
    f.call(
      { action: "acceptInvitation", token: created.token, operationId: randomUUID() },
      f.actor,
    ),
    reason("SELF_ESCALATION"),
  );
});
test("mudança de perfil exige reemissão; token antigo, revogação e rotação de chave negam aceite", async () => {
  const f = await setup(),
    profile = await f.custom("invite-custom", ["politica.recepcao.read"]),
    q = await f.create({ profileIds: [profile] }),
    created = await f.call(q);
  await f.as(f.a, {
    action: "updateProfile",
    profileId: profile,
    name: "Perfil alterado",
    permissionIds: ["politica.recepcao.read"],
    expectedRevision: 1,
    expectedPolicyRevision: await f.generation(),
    operationId: randomUUID(),
  });
  const a = f.accept(created.token);
  await assert.rejects(f.call(a.q, a.actor), reason("INVITATION_PROFILE_CHANGED"));
  const reissued = await f.call({
    action: "reissueInvitation",
    invitationId: created.resourceId,
    expectedRevision: 1,
    expectedPolicyRevision: await f.generation(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    operationId: randomUUID(),
  });
  await assert.rejects(f.call(a.q, a.actor));
  const latest = f.accept(reissued.token);
  await assert.rejects(f.call(latest.q, latest.actor, { tokenKey: randomBytes(32) }));
  const revoked = await f.call({
    action: "revokeInvitation",
    invitationId: created.resourceId,
    expectedRevision: 2,
    expectedPolicyRevision: await f.generation(),
    operationId: randomUUID(),
  });
  assert.equal(revoked.revision, 3);
  await assert.rejects(f.call(latest.q, latest.actor));
});
test("emissor sem grant ou delegação não cria nem autoriza convite, mesmo com plataforma", async () => {
  const f = await setup(),
    created = await f.call(await f.create()),
    a = f.accept(created.token);
  await db.doc(`users/${f.a}`).update({ profileIds: ["recepcao"] });
  await assert.rejects(f.call(await f.create()), reason("ACTION_FORBIDDEN"));
  await assert.rejects(f.call(a.q, a.actor), reason("ACTION_FORBIDDEN"));
  const uid = await f.user(["gestor_gabinete"]);
  await assert.rejects(
    f.call(await f.create({ profileIds: ["assessor_orcamento"] }), { uid }),
    reason("ACTION_FORBIDDEN"),
  );
});
test("convite válido impede arquivar perfil; expirado permite arquivo e não permite aceite", async () => {
  const f = await setup(),
    profile = await f.custom("pending-profile", ["politica.recepcao.read"]),
    q = await f.create({ profileIds: [profile] }),
    created = await f.call(q);
  await assert.rejects(
    f.as(f.a, {
      action: "archiveProfile",
      profileId: profile,
      expectedRevision: 1,
      expectedPolicyRevision: await f.generation(),
      operationId: randomUUID(),
    }),
    reason("PROFILE_IN_USE"),
  );
  await f.root
    .collection("v2Invitations")
    .doc(created.resourceId)
    .update({ expiresAt: Timestamp.fromMillis(0) });
  const a = f.accept(created.token);
  await assert.rejects(f.call(a.q, a.actor));
  const replay = await f.call(q);
  assert.equal(replay.status, "completed");
  assert.equal(replay.token, undefined);
  await f.as(f.a, {
    action: "archiveProfile",
    profileId: profile,
    expectedRevision: 1,
    expectedPolicyRevision: await f.generation(),
    operationId: randomUUID(),
  });
});
test("estado v2 é transacional, protege próprio usuário/plataforma e exige delegação na reativação", async () => {
  const f = await setup(),
    uid = await f.user(["recepcao"]);
  const q = {
    action: "setMemberActive",
    uid,
    active: false,
    expectedRevision: 1,
    expectedPolicyRevision: await f.generation(),
    operationId: randomUUID(),
  };
  const [one, two] = await Promise.all([f.call(q), f.call(q)]);
  assert.deepEqual(one, two);
  assert.equal((await db.doc(`users/${uid}`).get()).get("active"), false);
  assert.equal(
    (await f.call({ action: "inspectMembershipOperation", operationId: q.operationId })).status,
    "completed",
  );
  for (const target of [f.a, f.b])
    await assert.rejects(
      f.call({
        ...q,
        uid: target,
        operationId: randomUUID(),
        expectedPolicyRevision: await f.generation(),
      }),
    );
  const restored = await f.call({
    ...q,
    active: true,
    expectedRevision: 2,
    expectedPolicyRevision: await f.generation(),
    operationId: randomUUID(),
  });
  assert.equal(restored.revision, 3);
  const other = await setup();
  await assert.rejects(
    f.call({
      ...q,
      uid: other.b,
      operationId: randomUUID(),
      expectedPolicyRevision: await f.generation(),
    }),
  );
});
test("administrador do plano pode desativar o próprio acesso se outro gestor permanecer", async () => {
  const f = await setup();
  await f.custom("plan_administrator", [...require("../lib/mandato-policy-v2").V2_ADMIN_ACTIONS]);
  const actor = db.doc(`users/${f.a}`);
  await actor.update({
    platformRole: null,
    profileIds: [...(await actor.get()).get("profileIds"), "plan_administrator"].sort(),
  });
  const request = {
    action: "setMemberActive", uid: f.a, active: false,
    expectedRevision: 1, expectedPolicyRevision: await f.generation(), operationId: randomUUID(),
  };
  await assert.rejects(f.call(request), reason("SELF_ESCALATION"));
  await db.doc(`mandatoBillingAgreements/${f.tenant}`).set({ tenantId: f.tenant, administratorUid: f.a });
  await db.doc(`users/${f.b}`).update({ active: false });
  await assert.rejects(f.call(request), reason("LAST_MANAGER"));
  await db.doc(`users/${f.b}`).update({ active: true });
  const receipt = await f.call(request);
  assert.equal(receipt.revision, 2);
  assert.equal((await actor.get()).get("active"), false);
  await assert.rejects(f.call({ action: "getInvitation", invitationId: randomUUID() }), reason("ACTION_FORBIDDEN"));
});
test("último gestor real é preservado mesmo com contador corrompido alto", async () => {
  const f = await setup(),
    manager = await f.user(["gestor_gabinete"]);
  await db.doc(`users/${f.b}`).update({ active: false });
  await db
    .doc(`users/${f.a}`)
    .update({ profileIds: ["v2-administration", "recepcao", "comunicacao"] });
  const admin = await f.custom("state-admin", ["gabinete.equipe.deactivate"]);
  await db.doc(`users/${f.a}`).update({ profileIds: [admin] });
  await f.root.update({ managerCount: 99 });
  await assert.rejects(
    f.call({
      action: "setMemberActive",
      uid: manager,
      active: false,
      expectedRevision: 1,
      expectedPolicyRevision: await f.generation(),
      operationId: randomUUID(),
    }),
    reason("LAST_MANAGER"),
  );
  assert.equal((await db.doc(`users/${manager}`).get()).get("active"), true);
});
test("fronteiras globais e workers de música não executam efeito ambíguo na presença de v2", async () => {
  await setup();
  await assert.rejects(requireLegacyMandatoGlobal(db), reason("LEGACY_GLOBAL_SCOPE_UNAVAILABLE"));
  const music = require("../lib/music-monitor");
  await assert.rejects(music.auditMusicEvents.run({}), reason("LEGACY_GLOBAL_SCOPE_UNAVAILABLE"));
});
test("entrada estrita e gate recusam autoridade enviada pelo cliente", async () => {
  const f = await setup();
  for (const extra of [
    { tenantId: f.tenant },
    { role: "admin" },
    { uid: f.a },
    { platformRole: "platform_admin" },
  ])
    await assert.rejects(f.call({ ...(await f.create()), ...extra }), { code: "invalid-argument" });
  await assert.rejects(f.call(await f.create(), f.actor, { enabled: false }));
  await assert.rejects(f.call(await f.create(), undefined, { tokenKey: new Uint8Array(1) }));
});
