const { test, after } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomUUID, createHash } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = require("firebase-admin/firestore").getFirestore(),
  { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const { handleMandatoPolitical } = require("../lib/mandato-political"),
  { handleAmendments } = require("../lib/amendments");
const { amendmentIdentityFingerprint } = require("../lib/amendment-cache");
const hash = (v) => createHash("sha256").update(v).digest("hex");
after(() => db.terminate());
async function setup(grants) {
  const f = await setupV2(db),
    profile = await f.custom("closure-profile", grants),
    uid = await f.user([profile]);
  return { ...f, uid, profile };
}
test("cadastro de liderança v2 é idempotente e deriva gabinete/raiz sem criar conta Auth", async () => {
  for (const role of ["admin", "leader"]) {
    const f = await setup(["politica.liderancas.read", "politica.liderancas.write"]),
      branch = randomUUID();
    await db
      .doc(`users/${f.uid}`)
      .update({ role, ...(role === "leader" ? { leaderId: branch } : {}) });
    const call = (q) => handleMandatoPolitical(db, f.uid, { version: 1, ...q }, true),
      q = {
        action: "createLeader",
        operationId: randomUUID(),
        fields: {
          name: "Liderança sintética",
          active: true,
          phone: "5500000000000",
          officeDeclared: "community",
        },
      };
    const [a, b] = await Promise.all([call(q), call(q)]);
    assert.deepEqual(a, b);
    assert.equal(a.revision, 1);
    const row = (await db.doc(`sources/${a.resourceId}`).get()).data();
    assert.equal(row.tenantId, f.tenant);
    assert.equal(row.rootLeaderId, role === "leader" ? branch : a.resourceId);
    assert.equal(row.ownerUserId, undefined);
    assert.equal((await db.collection("users").where("tenantId", "==", f.tenant).get()).size, 3);
    const view = await call({ action: "getLeader", leaderId: a.resourceId });
    assert.equal(view.phone, undefined);
    assert.equal(view.provenance, "CABINET_DECLARATION");
    assert.equal(
      (await call({ action: "inspectOperation", operationId: q.operationId })).resourceId,
      a.resourceId,
    );
    for (const extra of [
      { tenantId: randomUUID() },
      { rootLeaderId: randomUUID() },
      { role: "admin" },
      { ownerUserId: f.uid },
    ])
      await assert.rejects(
        call({ ...q, operationId: randomUUID(), fields: { ...q.fields, ...extra } }),
        { code: "invalid-argument" },
      );
    await db.doc(`users/${f.uid}`).update({ profileIds: ["recepcao"] });
    await assert.rejects(call(q), { code: "permission-denied" });
  }
});
async function notifications() {
  const f = await setup(["orcamento.emendas.read"]),
    owner = {
      source: "camara",
      id: "999999",
      name: "Parlamentar sintético",
      budgetAuthorCode: "9999",
    },
    scope = hash(randomUUID()),
    id = hash(randomUUID());
  await db.doc(`tenants/${f.tenant}`).update({ parliamentarian: owner });
  const root = db.doc(`amendmentMonitors/${f.tenant}`);
  await root.set({
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [{ year: 2026, authorCode: "9999", scope }],
    sourceMode: "public",
  });
  const source = root.collection("notifications").doc(id);
  await source.set({ scope, source: "siop", message: "Alerta sintético" });
  const receipts = (uid) =>
    db.collection(`alertReadTenants/${f.tenant}/users/${uid}/kinds/amendments/items`);
  const call = (data) =>
    handleAmendments({ auth: { uid: f.uid, token: {} }, data: { tenantId: f.tenant, ...data } });
  return { ...f, root, source, scope, id, call, receipts };
}
test("marcação v2 é individual, exige somente consulta e não expõe configuração de integração", async () => {
  const f = await notifications(),
    q = { action: "markNotificationRead", kind: "amendments", id: f.id },
    before = (await f.source.get()).data();
  assert.deepEqual(await f.call(q), { version: 1, kind: "amendments", id: f.id, read: true });
  await f.call(q);
  assert.equal((await f.receipts(f.uid).get()).size, 1);
  assert.equal((await f.receipts(f.b).get()).size, 0);
  assert.deepEqual((await f.source.get()).data(), before);
  await assert.rejects(f.call({ ...q, id: hash(randomUUID()) }), { code: "not-found" });
  await assert.rejects(f.call({ ...q, uid: f.b }), { code: "invalid-argument" });
});
test("marcação em lote revalida grant no commit e recusa revogação depois da consulta", async () => {
  const f = await notifications(),
    run = db.runTransaction;
  let inject = true;
  db.runTransaction = async function (work, options) {
    if (inject && !options?.readOnly) {
      inject = false;
      await f.as(f.a, {
        action: "updateProfile",
        profileId: f.profile,
        name: "Perfil sem consulta",
        permissionIds: [],
        expectedRevision: 1,
        expectedPolicyRevision: (
          await f.root.firestore.doc(`mandatoGovernance/${f.tenant}`).get()
        ).get("policyRevision"),
        operationId: randomUUID(),
      });
    }
    return run.call(db, work, options);
  };
  try {
    await assert.rejects(f.call({ action: "markAllNotificationsRead", kind: "amendments" }), {
      code: "permission-denied",
    });
    assert.equal((await f.receipts(f.uid).get()).size, 0);
  } finally {
    db.runTransaction = run;
  }
});
test("marcação em lote repete sem alterar evento oficial ou o estado de leitura de outro membro", async () => {
  const f = await notifications(),
    before = (await f.source.get()).updateTime;
  await f.call({ action: "markAllNotificationsRead" });
  await f.call({ action: "markAllNotificationsRead" });
  assert.equal((await f.receipts(f.uid).get()).size, 1);
  assert.equal((await f.receipts(f.b).get()).size, 0);
  assert.ok((await f.source.get()).updateTime.isEqual(before));
});
test("provisionamento legado bloqueia gabinete v2 antes de criar identidade Auth", async () => {
  const f = await setup([]),
    { provisionLegacyTenantAdmin } = require("../lib/legacy-tenant-provisioning");
  let calls = 0;
  const auth = {
    getUserByEmail: async () => {
      calls++;
      throw Error("Não deveria consultar Auth.");
    },
    createUser: async () => {
      calls++;
      throw Error("Não deveria criar Auth.");
    },
  };
  await assert.rejects(
    provisionLegacyTenantAdmin(db, auth, {
      actorUid: f.a,
      legacyBootstrapAccount: false,
      tenantId: f.tenant,
      name: "Nome sintético",
      email: "fixture@example.test",
      password: "synthetic-local-only",
    }),
  );
  assert.equal(calls, 0);
});
test("Instagram agendado ignora conexão de gabinete migrado antes de chamar provedor", async () => {
  const f = await setup([]),
    { snapshotInstagramAnalytics } = require("../lib/instagram-analytics"),
    ref = db.doc(`instagramConnections/${f.tenant}`);
  await ref.set({
    tenantId: f.tenant,
    accessToken: "synthetic-local-only",
    instagramUserId: "999999",
  });
  const fetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls++;
    throw Error("Rede externa bloqueada.");
  };
  try {
    await snapshotInstagramAnalytics.run({});
    assert.equal(calls, 0);
    assert.equal((await ref.get()).get("lastError"), undefined);
  } finally {
    global.fetch = fetch;
  }
});
