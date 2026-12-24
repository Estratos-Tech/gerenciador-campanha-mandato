const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = require("firebase-admin/firestore").getFirestore();
const {
  migrateMandatoHmlSingleton: run,
  HML_MIGRATION_TENANT: tenant,
} = require("../lib/mandato-hml-migration");
const { readMandatoV2Context } = require("../lib/mandato-policy-v2");
const { handleMandatoTeamV2 } = require("../lib/mandato-team-v2");
const { MANDATO_PROFILES } = require("../lib/mandato-policy");
const operatorHash = "a".repeat(64);
const options = () => ({
  enabled: true,
  operatorHash,
  convergence: {
    revision: "b".repeat(64),
    checkedAt: Date.now(),
    gateDisabled: true,
    drained: true,
  },
});
const root = db.doc(`mandatoGovernance/${tenant}`);
after(async () => {
  await db.recursiveDelete(root);
  const members = await db.collection("users").where("tenantId", "==", tenant).get();
  for (const d of members.docs) await d.ref.delete();
  await db.doc(`tenants/${tenant}`).delete();
  await db.terminate();
});
async function setup() {
  await db.recursiveDelete(root);
  const old = await db.collection("users").where("tenantId", "==", tenant).get();
  for (const d of old.docs) await d.ref.delete();
  const uid = randomUUID(),
    ref = db.doc("users/" + uid);
  const member = {
    tenantId: tenant,
    active: true,
    role: "admin",
    accessScope: "full",
    policyVersion: 1,
    revision: 1,
    profileIds: ["assessor_orcamento", "gestor_gabinete"],
    name: "Conta sintética",
    unrelated: "preservar",
  };
  const guard = {
    policyVersion: 1,
    state: "ready",
    revision: 1,
    managerCount: 1,
    reconciliationId: "synthetic-reconciliation",
  };
  await db.doc(`tenants/${tenant}`).set({ status: "active", systemMode: "mandate" });
  await root.set(guard);
  await ref.set(member);
  const preview = await run(db, { action: "preview" });
  const operationId = randomUUID(),
    request = { action: "apply", operationId, expectedSourceHash: preview.sourceHash };
  return { uid, ref, member, guard, preview, operationId, request };
}
test("prévia não grava nem migra autoridade; projetos externos e prova ausente são recusados", async () => {
  const f = await setup();
  assert.equal(f.preview.state, "preview");
  assert.deepEqual(f.preview.addedPermissions, []);
  assert.deepEqual((await f.ref.get()).data(), f.member);
  assert.deepEqual((await root.get()).data(), f.guard);
  assert.equal((await root.collection("profiles").get()).size, 0);
  await assert.rejects(run({ projectId: "projeto-externo" }, { action: "preview" }), /HML_SCOPE/);
  await assert.rejects(run(db, f.request, { operatorHash }), /HML_CONVERGENCE/);
  await assert.rejects(
    run(db, f.request, { ...options(), convergence: { ...options().convergence, drained: false } }),
    /HML_CONVERGENCE/,
  );
  await assert.rejects(
    run(db, f.request, {
      ...options(),
      convergence: { ...options().convergence, checkedAt: Date.now() - 600001 },
    }),
    /HML_CONVERGENCE/,
  );
});
test("corte atômico preserva grants e dados; navegação real do handler funciona; repetição e rollback preservam histórico", async () => {
  const f = await setup();
  const applied = await run(db, f.request, options());
  assert.equal(applied.state, "applied");
  const member = (await f.ref.get()).data();
  assert.equal(member.unrelated, "preservar");
  assert.equal(member.name, f.member.name);
  assert.equal(member.revision, 2);
  assert.equal(member.governanceTenantId, tenant);
  const c = await db.runTransaction((tx) => readMandatoV2Context(db, tx, f.uid));
  const previous = [
    ...new Set(f.member.profileIds.flatMap((id) => [...MANDATO_PROFILES[id]])),
  ].sort();
  assert.deepEqual([...c.permissionIds].sort(), previous);
  assert.equal(c.guard.managerCount, 1);
  assert.equal(c.permissionIds.includes("gabinete.perfis.create"), false);
  const nav = await handleMandatoTeamV2(
    db,
    f.uid,
    { version: 2, action: "getNavigationContext" },
    { enabled: true },
  );
  assert.ok(nav.destinationIds.includes("office.team"));
  // Names use the same canonical digest as the application, so no duplicate reservation can arise.
  const { mandatoMigrationDigest: hash } = require("../lib/mandato-migration-v2");
  const profile = (await root.collection("profiles").doc("gestor_gabinete").get()).data();
  assert.equal(
    (await root.collection("profileNames").doc(hash(profile.nameKey)).get()).get("profileId"),
    "gestor_gabinete",
  );
  assert.deepEqual(await run(db, f.request, options()), applied);
  await assert.rejects(
    run(db, { ...f.request, expectedSourceHash: "c".repeat(64) }, options()),
    /IDEMPOTENCY/,
  );
  await assert.rejects(
    run(
      db,
      { action: "rollback", operationId: f.operationId },
      { ...options(), convergence: { ...options().convergence, gateDisabled: false } },
    ),
    /GATE_MUST/,
  );
  const rolled = await run(db, { action: "rollback", operationId: f.operationId }, options());
  assert.equal(rolled.state, "rolled_back");
  assert.deepEqual((await f.ref.get()).data(), f.member);
  assert.deepEqual((await root.get()).data(), f.guard);
  assert.equal((await root.collection("profiles").get()).size, 0);
  assert.equal((await root.collection("profileNames").get()).size, 0);
  assert.equal((await root.collection("v2MigrationAudit").get()).size, 2);
  assert.equal(
    (await root.collection("hmlCutovers").doc(f.operationId).get()).get("state"),
    "rolled_back",
  );
});
test("membro extra, revisão concorrente, plano de faturamento e campo v2 parcial bloqueiam sem escrita", async () => {
  const f = await setup();
  await root.update({ unexpected: "não copiar" });
  await assert.rejects(run(db, { action: "preview" }), /REQUIRES_REVIEW/);
  await root.update({ unexpected: require("firebase-admin/firestore").FieldValue.delete() });
  const other = db.doc("users/" + randomUUID());
  await other.set(f.member);
  await assert.rejects(run(db, f.request, options()), /SINGLETON/);
  await other.delete();
  await f.ref.update({ revision: 2 });
  await assert.rejects(run(db, f.request, options()), /SOURCE_CHANGED/);
  assert.equal((await root.get()).get("policyVersion"), 1);
  await f.ref.update({ revision: 1, governanceTenantId: tenant });
  await assert.rejects(run(db, { action: "preview" }), /REQUIRES_REVIEW/);
  await f.ref.update({
    governanceTenantId: require("firebase-admin/firestore").FieldValue.delete(),
  });
  await db.doc(`tenants/${tenant}`).update({ platformBillingVersion: 1 });
  await assert.rejects(run(db, { action: "preview" }), /REQUIRES_REVIEW/);
});
test("rollback recusa mutação operacional posterior e preserva o estado mais recente", async () => {
  const f = await setup();
  await run(db, f.request, options());
  await root.update({ policyRevision: 2 });
  await assert.rejects(
    run(db, { action: "rollback", operationId: f.operationId }, options()),
    /ROLLBACK_REQUIRES_REVIEW/,
  );
  assert.equal((await root.get()).get("policyRevision"), 2);
  assert.equal((await f.ref.get()).get("policyVersion"), 2);
});
