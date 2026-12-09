const { randomUUID, randomBytes, createHash } = require("node:crypto");
const { Timestamp } = require("firebase-admin/firestore");
const { systemProfileSeedV2 } = require("../../lib/mandato-migration-v2");
const { V2_PERMISSIONS, V2_ADMIN_ACTIONS, v2NameKey } = require("../../lib/mandato-policy-v2");
const { handleMandatoTeamV2 } = require("../../lib/mandato-team-v2");
const hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
async function setupV2(db) {
  const tenant = randomUUID(),
    a = randomUUID(),
    b = randomUUID(),
    root = db.doc(`mandatoGovernance/${tenant}`),
    key = randomBytes(32),
    batch = db.batch(),
    now = Timestamp.now();
  const profiles = [
    ...systemProfileSeedV2(tenant),
    {
      id: "v2-administration",
      schemaVersion: 2,
      tenantId: tenant,
      name: "Administração de perfis",
      nameKey: v2NameKey("Administração de perfis"),
      kind: "custom",
      status: "active",
      revision: 1,
      permissionIds: [...V2_ADMIN_ACTIONS].sort(),
    },
  ];
  batch.set(db.doc(`tenants/${tenant}`), { status: "active", systemMode: "mandate" });
  batch.set(root, {
    policyVersion: 2,
    catalogVersion: 2,
    state: "ready",
    legacyConverged: true,
    policyRevision: 1,
    revision: 1,
    managerCount: 2,
    profileCount: profiles.length,
    delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id).sort(),
  });
  for (const { id, ...row } of profiles) {
    batch.set(root.collection("profiles").doc(id), { ...row, createdAt: now, updatedAt: now });
    batch.set(root.collection("profileNames").doc(hash(row.nameKey)), { profileId: id });
  }
  const base = {
    active: true,
    role: "admin",
    accessScope: "full",
    platformRole: "platform_admin",
    policyVersion: 2,
    revision: 1,
    tenantId: tenant,
    governanceTenantId: tenant,
    name: "Pessoa sintética",
    phone: "5500000000000",
    email: "fixture@example.test",
  };
  batch.set(db.doc(`users/${a}`), { ...base, profileIds: profiles.map((p) => p.id).sort() });
  batch.set(db.doc(`users/${b}`), { ...base, profileIds: ["gestor_gabinete"] });
  await batch.commit();
  const options = { enabled: true, cursorKey: key },
    call = (q) => handleMandatoTeamV2(db, a, { version: 2, ...q }, options),
    as = (uid, q, extra = {}) =>
      handleMandatoTeamV2(db, uid, { version: 2, ...q }, { ...options, ...extra });
  async function custom(id, permissionIds, name = "Perfil sintético " + id) {
    const batch = db.batch(),
      row = {
        schemaVersion: 2,
        tenantId: tenant,
        name,
        nameKey: v2NameKey(name),
        kind: "custom",
        status: "active",
        revision: 1,
        permissionIds: [...permissionIds].sort(),
        createdAt: now,
        updatedAt: now,
      };
    batch.create(root.collection("profiles").doc(id), row);
    batch.create(root.collection("profileNames").doc(hash(row.nameKey)), { profileId: id });
    const guard = (await root.get()).data();
    batch.update(root, { profileCount: guard.profileCount + 1 });
    await batch.commit();
    return id;
  }
  async function user(profileIds = [], active = true) {
    const uid = randomUUID();
    await db
      .doc(`users/${uid}`)
      .set({ ...base, platformRole: null, profileIds: [...profileIds].sort(), active });
    return uid;
  }
  return {
    tenant,
    a,
    b,
    root,
    key,
    options,
    call,
    as,
    custom,
    user,
    create: (name = "Perfil novo", permissionIds = []) => ({
      action: "createProfile",
      name,
      permissionIds,
      expectedPolicyRevision: 1,
      operationId: randomUUID(),
    }),
  };
}
module.exports = { setupV2, hash };
