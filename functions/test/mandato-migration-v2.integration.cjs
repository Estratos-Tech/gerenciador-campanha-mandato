const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = require("firebase-admin/firestore").getFirestore(),
  { prepareMandatoV2Migration, systemProfileSeedV2 } = require("../lib/mandato-migration-v2");
const { V2_PERMISSIONS, V2_ADMIN_ACTIONS } = require("../lib/mandato-policy-v2");
const { handleMandatoTeam, firestoreMandatoTeamStore } = require("../lib/mandato-team");
const { MANDATO_PROFILES } = require("../lib/mandato-policy");
const reason = (r) => (e) => e.details?.reason === r;
after(() => db.terminate());
async function setup() {
  const tenant = randomUUID(),
    actor = randomUUID(),
    a = randomUUID(),
    b = randomUUID(),
    batch = db.batch(),
    root = db.doc(`mandatoGovernance/${tenant}`);
  batch.set(db.doc(`users/${actor}`), {
    active: true,
    role: "admin",
    platformRole: "platform_admin",
    accessScope: "full",
  });
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  batch.set(root, { policyVersion: 1, state: "ready", managerCount: 1, revision: 4 });
  batch.set(db.doc(`users/${a}`), {
    active: true,
    role: "admin",
    name: "Gestor sintético",
    tenantId: tenant,
    policyVersion: 1,
    revision: 2,
    profileIds: ["gestor_gabinete"],
  });
  batch.set(db.doc(`users/${b}`), {
    active: true,
    role: "leader",
    leaderId: randomUUID(),
    name: "Membro sintético",
    tenantId: tenant,
    policyVersion: 1,
    revision: 3,
    profileIds: ["recepcao"],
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
        name: "Administração v2 explícita",
        permissionIds: [...V2_ADMIN_ACTIONS],
      },
    ],
    members: [
      { uid: a, expectedRevision: 2, profileIds: ["gestor_gabinete", "explicit-admin"] },
      { uid: b, expectedRevision: 3, profileIds: ["recepcao"] },
    ],
    delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id),
  };
  return {
    tenant,
    actor,
    a,
    b,
    root,
    q,
    call: (q2 = q) => prepareMandatoV2Migration(db, actor, q2, true),
  };
}
test("C02 v2 preparação produz plano íntegro, com gestor explícito e hashes, sem migrar/ativar v1", async () => {
  const f = await setup(),
    before = await Promise.all(
      [f.root, db.doc(`users/${f.a}`), db.doc(`users/${f.b}`)].map(async (ref) =>
        (await ref.get()).data(),
      ),
    );
  const [a, b] = await Promise.all([
    f.call(),
    f.call({
      ...f.q,
      operationId: f.q.operationId.toUpperCase(),
      members: [...f.q.members].reverse(),
    }),
  ]);
  assert.deepEqual(a, b);
  assert.equal(a.status, "prepared");
  assert.equal(a.activation, "not_performed");
  assert.equal(a.memberCount, 2);
  assert.equal(a.profileCount, 7);
  assert.deepEqual(
    await Promise.all(
      [f.root, db.doc(`users/${f.a}`), db.doc(`users/${f.b}`)].map(async (ref) =>
        (await ref.get()).data(),
      ),
    ),
    before,
  );
  const plan = f.root.collection("v2MigrationPlans").doc(f.q.operationId),
    data = (await plan.get()).data();
  assert.equal(data.legacyConverged, false);
  assert.equal(data.targetManagerCount, 1);
  assert.match(data.sourceHash, /^[a-f0-9]{64}$/);
  const members = (await plan.collection("members").get()).docs.map((d) => d.data());
  assert.doesNotMatch(JSON.stringify(members), /Gestor sintético|Membro sintético|leaderId/);
  assert.equal(
    members.every((m) => m.governanceTenantId === f.tenant && m.targetPolicyVersion === 2),
    true,
  );
  const system = (await plan.collection("profiles").doc("gestor_gabinete").get()).data();
  assert.deepEqual(system.permissionIds, [...MANDATO_PROFILES.gestor_gabinete].sort());
  assert.equal(system.permissionIds.includes("gabinete.perfis.create"), false);
  const original = await handleMandatoTeam(
    f.a,
    { version: 1, action: "listAssignableProfiles" },
    firestoreMandatoTeamStore(db),
    true,
  );
  assert.equal(original.version, 1);
});
test("C02 v2 preparação exige plataforma persistida, inventário exato e revisões atuais", async () => {
  const f = await setup();
  await db.doc(`users/${f.actor}`).update({ platformRole: null });
  await assert.rejects(f.call(), reason("ACTION_FORBIDDEN"));
  await db.doc(`users/${f.actor}`).update({ platformRole: "platform_admin" });
  await assert.rejects(
    f.call({ ...f.q, members: [f.q.members[0]] }),
    reason("MIGRATION_RECONCILIATION_REQUIRED"),
  );
  await assert.rejects(f.call({ ...f.q, expectedSourceRevision: 3 }), reason("REVISION_CONFLICT"));
  await assert.rejects(
    f.call({ ...f.q, members: [{ ...f.q.members[0], expectedRevision: 1 }, f.q.members[1]] }),
    reason("REVISION_CONFLICT"),
  );
  assert.equal((await f.root.collection("v2MigrationPlans").get()).size, 0);
});
test("C02 v2 preparação recusa concessão por nome, wildcard, campos arbitrários e perda do gestor", async () => {
  const f = await setup();
  for (const q of [
    { ...f.q, role: "admin" },
    { ...f.q, profiles: [{ id: "gestor_gabinete", name: "Sistema", permissionIds: [] }] },
    { ...f.q, profiles: [{ id: "custom", name: "Outro", permissionIds: ["platform.*"] }] },
    { ...f.q, profiles: [{ id: "custom", name: "GESTOR DO GABINETE", permissionIds: [] }] },
    { ...f.q, members: [{ ...f.q.members[0], profileIds: ["unknown"] }, f.q.members[1]] },
  ])
    await assert.rejects(f.call(q), { code: "invalid-argument" });
  await assert.rejects(
    f.call({
      ...f.q,
      members: [{ ...f.q.members[0], profileIds: ["explicit-admin"] }, f.q.members[1]],
    }),
    reason("LAST_MANAGER"),
  );
  assert.equal((await f.root.collection("v2MigrationPlans").get()).size, 0);
  assert.equal((await f.root.get()).get("policyVersion"), 1);
});
test("C02 v2 origem não reconciliada ou conta legada desconhecida impede preparação parcial", async () => {
  const f = await setup();
  await f.root.update({ managerCount: 2 });
  await assert.rejects(f.call(), reason("MIGRATION_RECONCILIATION_REQUIRED"));
  await f.root.update({ managerCount: 1 });
  await db.doc(`users/${f.b}`).update({ policyVersion: 0 });
  await assert.rejects(f.call(), reason("MIGRATION_RECONCILIATION_REQUIRED"));
  assert.equal((await f.root.collection("v2MigrationPlans").get()).size, 0);
  await assert.rejects(prepareMandatoV2Migration(db, f.actor, f.q), reason("POLICY_UNAVAILABLE"));
});
test("C02 v2 plano é histórico e namespace de operação não permite substituir manifesto", async () => {
  const f = await setup(),
    result = await f.call();
  await assert.rejects(
    f.call({ ...f.q, profiles: [{ ...f.q.profiles[0], name: "Outro nome" }] }),
    reason("IDEMPOTENCY_CONFLICT"),
  );
  await db.doc(`users/${f.b}`).update({ revision: 4 });
  assert.deepEqual(await f.call(), result);
  await assert.rejects(f.call({ ...f.q, operationId: randomUUID() }), reason("REVISION_CONFLICT"));
  assert.equal((await f.root.get()).get("state"), "ready");
  assert.equal((await f.root.get()).get("policyVersion"), 1);
});
test("C02 v2 semente de assessoria legislativa inclui leitura de planos TSE", () => {
  const seed = systemProfileSeedV2("synthetic-office");
  assert.equal(seed.length, Object.keys(MANDATO_PROFILES).length);
  for (const p of seed) {
    assert.equal(p.kind, "system");
    assert.ok(p.permissionIds.every(permission => typeof permission === "string"));
    if (p.id === "assessor_legislativo") assert.ok(p.permissionIds.includes("legislativo.planos-eleitorais.read"));
  }
});

test("C02 v2 preparação não confirma plano persistido corrompido como sucesso", async () => {
  const f = await setup();
  await f.call();
  await f.root
    .collection("v2MigrationPlans")
    .doc(f.q.operationId)
    .update({ sourceHash: "invalid" });
  await assert.rejects(f.call(), reason("POLICY_UNAVAILABLE"));
  assert.equal((await db.doc(`users/${f.a}`).get()).get("policyVersion"), 1);
});
