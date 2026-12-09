const { test, after } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = require("firebase-admin/firestore").getFirestore();
const { handleMandatoActivation } = require("../lib/mandato-activation"),
  { initializeMandatoGovernance } = require("../lib/mandato-initial-governance");
const { handleMandatoOnboarding } = require("../lib/mandato-onboarding"),
  { prepareMandatoV2Migration } = require("../lib/mandato-migration-v2");
const { handleMandatoV2Cutover } = require("../lib/mandato-cutover-v2"),
  { handleMandatoMembershipV2 } = require("../lib/mandato-membership-v2");
const { V2_ADMIN_ACTIONS, V2_PERMISSIONS } = require("../lib/mandato-policy-v2");
after(() => db.terminate());
async function setup() {
  const admin = { uid: randomUUID() },
    owner = { uid: randomUUID(), email: "owner@example.test", emailVerified: true },
    key = randomBytes(32);
  await db
    .doc(`users/${admin.uid}`)
    .set({ active: true, role: "admin", platformRole: "platform_admin", accessScope: "full" });
  const options = {
    enabled: true,
    recipientKey: key,
    resolveIdentity: async (source, id) => ({
      source,
      id,
      name: "Parlamentar sintético",
      uf: "ro",
      party: "SINT",
    }),
  };
  const activation = (actor, q) =>
    handleMandatoActivation(db, actor, { version: 1, ...q }, options);
  const created = await activation(admin, {
    action: "createActivation",
    operationId: randomUUID(),
    identity: { source: "camara", id: String(Math.floor(Math.random() * 80000000) + 10000000) },
    recipient: owner.email,
  });
  await activation(owner, { action: "accept", operationId: randomUUID(), token: created.token });
  const tenant = created.resourceId,
    root = db.doc(`mandatoGovernance/${tenant}`),
    query = {
      version: 1,
      action: "initializeGovernance",
      tenantId: tenant,
      operationId: randomUUID(),
      expectedRevision: 1,
      profileIds: ["gestor_gabinete", "recepcao"],
    };
  return {
    admin,
    owner,
    tenant,
    root,
    query,
    call: (q = query, actor = admin.uid) => initializeMandatoGovernance(db, actor, q, true),
  };
}
test("primeiro gestor exige aceite comprovado, plataforma persistida e concessão explícita; recibo é atômico", async () => {
  const f = await setup(),
    [a, b] = await Promise.all([f.call(), f.call()]);
  assert.deepEqual(a, b);
  const user = (await db.doc(`users/${f.owner.uid}`).get()).data();
  assert.deepEqual(user.profileIds, ["gestor_gabinete", "recepcao"]);
  assert.equal(user.platformRole, null);
  assert.equal(user.policyVersion, 1);
  assert.equal((await f.root.get()).get("managerCount"), 1);
  await assert.rejects(
    f.call({ ...f.query, profileIds: ["gestor_gabinete"] }),
    (e) => e.details?.reason === "IDEMPOTENCY_CONFLICT",
  );
});
test("provisionamento inicial nega autoatribuição, conta ocupada, guard existente e revisão obsoleta", async () => {
  for (const kind of ["bound", "guard", "revision", "binding"]) {
    const f = await setup();
    if (kind === "bound")
      await db.doc(`users/${f.owner.uid}`).set({ tenantId: randomUUID(), active: true });
    if (kind === "guard") await f.root.set({ policyVersion: 2 });
    if (kind === "revision") await db.doc(`tenants/${f.tenant}`).update({ revision: 2 });
    if (kind === "binding")
      await db.doc(`mandatoActivation/v1/bindings/${f.owner.uid}`).update({ status: "revoked" });
    await assert.rejects(f.call());
  }
  const f = await setup();
  await assert.rejects(f.call(f.query, f.owner.uid), { code: "permission-denied" });
  await assert.rejects(f.call({ ...f.query, profileIds: ["recepcao"] }), {
    code: "invalid-argument",
  });
});
test("ativação → primeiro gestor → onboarding → corte v2 → convite constitui fluxo local completo", async () => {
  const f = await setup();
  await f.call();
  let revision = 2;
  for (const [step, data] of [
    ["exercise", { baseYear: 2026 }],
    ["integration", { sourceMode: "public" }],
  ]) {
    const result = await handleMandatoOnboarding(
      db,
      f.owner.uid,
      {
        version: 1,
        action: "save",
        step,
        data,
        operationId: randomUUID(),
        expectedRevision: revision,
      },
      true,
    );
    revision = result.revision;
  }
  const ready = await handleMandatoOnboarding(db, f.owner.uid, { version: 1, action: "get" }, true);
  assert.ok(ready.requirements.every((r) => r.status === "ready"));
  await handleMandatoOnboarding(
    db,
    f.owner.uid,
    { version: 1, action: "complete", operationId: randomUUID(), expectedRevision: revision },
    true,
  );
  assert.equal((await db.doc(`tenants/${f.tenant}`).get()).get("status"), "active");
  const plan = await prepareMandatoV2Migration(
    db,
    f.admin.uid,
    {
      version: 2,
      action: "prepareMigration",
      tenantId: f.tenant,
      operationId: randomUUID(),
      expectedSourceRevision: 1,
      profiles: [
        { id: "admin-v2", name: "Administração v2", permissionIds: [...V2_ADMIN_ACTIONS] },
      ],
      members: [
        {
          uid: f.owner.uid,
          expectedRevision: 1,
          profileIds: ["gestor_gabinete", "recepcao", "admin-v2"],
        },
      ],
      delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id),
    },
    true,
  );
  const options = { enabled: true, convergenceRevision: "local-contract-surface-v1" },
    q = { version: 2, tenantId: f.tenant, planId: plan.planId };
  await handleMandatoV2Cutover(
    db,
    f.admin.uid,
    {
      ...q,
      action: "applyMigration",
      expectedSourceHash: plan.sourceHash,
      convergenceRevision: options.convergenceRevision,
    },
    options,
  );
  let done;
  for (let i = 0; i < 5; i++) {
    done = await handleMandatoV2Cutover(
      db,
      f.admin.uid,
      { ...q, action: "resumeMigration" },
      options,
    );
    if (done.state === "completed") break;
  }
  assert.equal(done.state, "completed");
  const after = await handleMandatoOnboarding(db, f.owner.uid, { version: 1, action: "get" }, true);
  assert.ok(after.requirements.every((r) => r.status === "ready"));
  const membershipOptions = { enabled: true, tokenKey: randomBytes(32) },
    invitation = await handleMandatoMembershipV2(
      db,
      f.owner,
      {
        version: 2,
        action: "createInvitation",
        recipient: "member@example.test",
        profileIds: ["recepcao"],
        operationId: randomUUID(),
        expectedPolicyRevision: 1,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      },
      membershipOptions,
    );
  const member = { uid: randomUUID(), email: "member@example.test", emailVerified: true };
  await handleMandatoMembershipV2(
    db,
    member,
    { version: 2, action: "acceptInvitation", token: invitation.token, operationId: randomUUID() },
    membershipOptions,
  );
  assert.equal((await db.doc(`users/${member.uid}`).get()).get("governanceTenantId"), f.tenant);
});
test("Callables de plataforma e ativação permanecem fechadas quando gate está desligado", async () => {
  const api = require("../lib/index");
  for (const name of [
    "mandatoPlatform",
    "mandatoActivation",
    "mandatoOnboarding",
    "mandatoMembership",
  ])
    await assert.rejects(api[name].run({ data: { version: 1, action: "get" } }), {
      code: "failed-precondition",
    });
});
