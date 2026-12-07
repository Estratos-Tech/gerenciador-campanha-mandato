const { test, after } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = require("firebase-admin/firestore").getFirestore();
const { prepareMandatoV2Migration } = require("../lib/mandato-migration-v2"),
  { handleMandatoV2Cutover: handle } = require("../lib/mandato-cutover-v2");
const {
  V2_PERMISSIONS,
  V2_ADMIN_ACTIONS,
  readMandatoV2Context,
} = require("../lib/mandato-policy-v2");
const { requireLegacyMandatoBoundary } = require("../lib/mandato-authorization");
const reason = (r) => (e) => e.details?.reason === r;
after(() => db.terminate());
async function setup() {
  const tenant = randomUUID(),
    actor = randomUUID(),
    a = randomUUID(),
    b = randomUUID(),
    root = db.doc(`mandatoGovernance/${tenant}`),
    batch = db.batch();
  batch.set(db.doc(`users/${actor}`), {
    active: true,
    role: "admin",
    platformRole: "platform_admin",
    accessScope: "full",
  });
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  const guard = { policyVersion: 1, state: "ready", revision: 4, managerCount: 1 };
  batch.set(root, guard);
  for (const [uid, profileIds] of [
    [a, ["gestor_gabinete"]],
    [b, ["recepcao"]],
  ])
    batch.set(db.doc(`users/${uid}`), {
      tenantId: tenant,
      active: true,
      role: "admin",
      policyVersion: 1,
      revision: 2,
      profileIds,
      name: "Membro sintético",
    });
  await batch.commit();
  const q = {
    version: 2,
    action: "prepareMigration",
    tenantId: tenant,
    operationId: randomUUID(),
    expectedSourceRevision: 4,
    profiles: [
      {
        id: "explicit-admin",
        name: "Administração explícita",
        permissionIds: [...V2_ADMIN_ACTIONS],
      },
    ],
    members: [
      { uid: a, expectedRevision: 2, profileIds: ["gestor_gabinete", "explicit-admin"] },
      { uid: b, expectedRevision: 2, profileIds: ["recepcao"] },
    ],
    delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id),
  };
  const plan = await prepareMandatoV2Migration(db, actor, q, true),
    options = { enabled: true, convergenceRevision: "local-contract-surface-v1" };
  const call = (action = "resumeMigration", extra = {}, uid = actor) =>
    handle(
      db,
      uid,
      { version: 2, action, tenantId: tenant, planId: plan.planId, ...extra },
      options,
    );
  const begin = () =>
    call("applyMigration", {
      expectedSourceHash: plan.sourceHash,
      convergenceRevision: options.convergenceRevision,
    });
  const finish = async () => {
    let result;
    for (let i = 0; i < 30; i++) {
      result = await call("resumeMigration", { pageSize: 1 });
      if (result.state === "completed") return result;
    }
    throw Error("Migração não concluiu.");
  };
  const context = (uid) => db.runTransaction((tx) => readMandatoV2Context(db, tx, uid));
  return { tenant, actor, a, b, root, guard, q, plan, options, call, begin, finish, context };
}
test("corte paginado fecha acessos durante todas as etapas e só libera após conferência final", async () => {
  const f = await setup(),
    before = (await db.doc(`users/${f.a}`).get()).data();
  const start = await f.begin();
  assert.equal(start.phase, "profiles");
  assert.equal((await f.root.get()).get("state"), "migrating");
  await assert.rejects(f.context(f.a));
  await assert.rejects(requireLegacyMandatoBoundary(db, f.a));
  assert.deepEqual((await db.doc(`users/${f.a}`).get()).data(), before);
  const done = await f.finish();
  assert.equal(done.state, "completed");
  assert.equal(done.activation, "local_only");
  const c = await f.context(f.a);
  assert.ok(c.permissionIds.includes("gabinete.perfis.read"));
  assert.equal(c.guard.policyRevision, 1);
  assert.equal(c.guard.managerCount, 1);
  assert.deepEqual(await f.call(), done);
  assert.deepEqual(await f.begin(), done);
  assert.equal((await f.call("inspectMigration")).state, "completed");
  assert.equal((await f.root.collection("profiles").get()).size, 7);
  for (const uid of [f.a, f.b])
    assert.equal((await db.doc(`users/${uid}`).get()).get("revision"), 3);
});
test("retomada concorrente não duplica páginas, nomes ou backups", async () => {
  const f = await setup();
  await f.begin();
  await Promise.all([
    f.call("resumeMigration", { pageSize: 1 }),
    f.call("resumeMigration", { pageSize: 1 }),
  ]);
  assert.equal((await f.call("inspectMigration")).profilePosition, 2);
  await f.finish();
  assert.equal((await f.root.collection("profileNames").get()).size, 7);
  assert.equal(
    (await f.root.collection("v2Cutovers").doc(f.plan.planId).collection("members").get()).size,
    2,
  );
});
test("rollback parcial restaura guard e autoridade v1 sem copiar contatos ou apagar histórico", async () => {
  const f = await setup(),
    before = (await db.doc(`users/${f.a}`).get()).data();
  await f.begin();
  for (let i = 0; i < 8; i++) await f.call("resumeMigration", { pageSize: 1 });
  assert.equal((await f.call("inspectMigration")).memberPosition, 1);
  const result = await f.call("rollbackMigration", { pageSize: 1 });
  assert.equal(result.state, "rolled_back");
  assert.deepEqual((await f.root.get()).data(), f.guard);
  assert.deepEqual((await db.doc(`users/${f.a}`).get()).data(), before);
  assert.equal((await f.root.collection("profiles").get()).size, 0);
  assert.equal((await f.root.collection("profileNames").get()).size, 0);
  assert.equal((await f.root.collection("v2MigrationPlans").doc(f.plan.planId).get()).exists, true);
  assert.deepEqual(await f.call("rollbackMigration"), result);
});
test("rollback completo sem uso operacional é paginado e restaura somente a autoridade de origem", async () => {
  const f = await setup(),
    before = await Promise.all(
      [f.a, f.b].map(async (uid) => (await db.doc(`users/${uid}`).get()).data()),
    );
  await f.begin();
  await f.finish();
  assert.equal((await f.call("rollbackMigration", { pageSize: 1 })).state, "rolling_back");
  await assert.rejects(f.context(f.a));
  assert.equal((await f.call("rollbackMigration", { pageSize: 1 })).state, "rolled_back");
  assert.deepEqual((await f.root.get()).data(), f.guard);
  assert.deepEqual(
    await Promise.all([f.a, f.b].map(async (uid) => (await db.doc(`users/${uid}`).get()).data())),
    before,
  );
});
test("snapshot alterado, membro novo ou plano adulterado não são adotados durante o corte", async () => {
  for (const kind of ["source", "inventory", "plan"]) {
    const f = await setup();
    if (kind === "source") await db.doc(`users/${f.b}`).update({ active: false });
    if (kind === "inventory")
      await db.doc(`users/${randomUUID()}`).set({ tenantId: f.tenant, active: true });
    if (kind === "plan")
      await f.root
        .collection("v2MigrationPlans")
        .doc(f.plan.planId)
        .collection("profiles")
        .doc("explicit-admin")
        .update({ permissionIds: [] });
    await assert.rejects(f.begin());
    assert.deepEqual((await f.root.get()).data(), f.guard);
  }
});
test("mudança entre páginas bloqueia aplicação e rollback conservador mantém gabinete fechado", async () => {
  const f = await setup();
  await f.begin();
  for (let i = 0; i < 8; i++) await f.call("resumeMigration", { pageSize: 1 });
  const op = await f.call("inspectMigration"),
    members = await db
      .collection("users")
      .where("tenantId", "==", f.tenant)
      .orderBy(require("firebase-admin/firestore").FieldPath.documentId())
      .get();
  assert.equal(op.memberPosition, 1);
  await members.docs[0].ref.update({ name: "Alteração sintética externa" });
  await assert.rejects(f.call(), reason("REVISION_CONFLICT"));
  await assert.rejects(f.call("rollbackMigration"), reason("ROLLBACK_REQUIRES_REVIEW"));
  assert.equal((await f.root.get()).get("state"), "migrating");
});
test("perfil aplicado adulterado impede verificação e rollback, sem sobrescrever conteúdo divergente", async () => {
  const f = await setup();
  await f.begin();
  for (let i = 0; i < 9; i++) await f.call("resumeMigration", { pageSize: 1 });
  await f.root
    .collection("profiles")
    .doc("explicit-admin")
    .update({ name: "Alteração sintética externa" });
  await assert.rejects(f.call());
  await assert.rejects(f.call("rollbackMigration"), reason("ROLLBACK_REQUIRES_REVIEW"));
  assert.equal((await f.root.get()).get("state"), "migrating");
});
test("uso operacional após completar exige revisão para rollback e não desfaz novas permissões", async () => {
  const f = await setup();
  await f.begin();
  await f.finish();
  await f.root.update({ policyRevision: 2 });
  await assert.rejects(f.call("rollbackMigration"), reason("ROLLBACK_REQUIRES_REVIEW"));
  assert.equal((await f.root.get()).get("state"), "ready");
});
test("executor exige gate, operador persistido e prova de convergência; não aceita ambiente remoto", async () => {
  const f = await setup();
  await assert.rejects(handle(db, f.actor, {}, { enabled: false }), reason("LOCAL_REHEARSAL_ONLY"));
  await assert.rejects(
    handle({ projectId: "production" }, f.actor, {}, f.options),
    reason("LOCAL_REHEARSAL_ONLY"),
  );
  await assert.rejects(
    f.call("applyMigration", {
      expectedSourceHash: f.plan.sourceHash,
      convergenceRevision: "other",
    }),
    reason("CONVERGENCE_REQUIRED"),
  );
  await db.doc(`users/${f.actor}`).update({ active: false });
  await assert.rejects(f.begin(), reason("ACTION_FORBIDDEN"));
  assert.deepEqual((await f.root.get()).data(), f.guard);
});
test("corrupção de backup ou guard original não é usada para restaurar autoridade", async () => {
  for (const kind of ["backup", "guard"]) {
    const f = await setup();
    await f.begin();
    await f.finish();
    const op = f.root.collection("v2Cutovers").doc(f.plan.planId);
    if (kind === "guard") await op.update({ "sourceGuard.managerCount": 99 });
    else {
      const members = await op.collection("members").get();
      await members.docs[0].ref.update({ "authority.profileIds": ["assessor_orcamento"] });
    }
    await assert.rejects(f.call("rollbackMigration"));
    assert.equal((await f.root.get()).get("state"), "ready");
  }
});
test("guarda e plano incompatíveis não permitem trocar o gabinete ou inspecionar corte alheio", async () => {
  const f = await setup();
  await f.begin();
  const other = await setup();
  await assert.rejects(f.call("inspectMigration", {}, other.actor), reason("ACTION_FORBIDDEN"));
  await f.root.update({ cutoverId: randomUUID() });
  await assert.rejects(f.call());
});
