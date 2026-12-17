const { mkdir, writeFile } = require("node:fs/promises");
const { randomBytes } = require("node:crypto");
const { resolve } = require("node:path");

const projectId = "demo-mandato-ap01";
if (process.env.GCLOUD_PROJECT !== projectId ||
    process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8287" ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9187") {
  throw new Error("O AP01 aceita somente o projeto e os emuladores locais de teste.");
}

const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { systemProfileSeedV2 } = require("../../lib/mandato-migration-v2");
const { V2_PERMISSIONS, v2NameKey } = require("../../lib/mandato-policy-v2");

async function seed() {
  const app = initializeApp({ projectId });
  const auth = getAuth(app);
  const db = getFirestore(app);
  const tenantId = "ap01-gabinete-alfa";
  const otherTenantId = "ap01-gabinete-beta";
  const rootLeaderId = "ap01-raiz-alfa";
  const password = randomBytes(15).toString("base64url");
  const users = [
    { uid: "ap01-demo-alfa", email: "alfa.ap01@example.invalid", profileIds: ["ap01-leitor"] },
    { uid: "ap01-demo-bloqueado", email: "sem-acesso.ap01@example.invalid", profileIds: [] },
    { uid: "ap02-demo-operador", email: "operador.ap02@example.invalid", profileIds: ["ap02-cadastro"] },
  ];
  try {
    for (const { uid, email } of users) {
      const record = { email, password, emailVerified: true, displayName: "Pessoa fictícia AP01" };
      try {
        await auth.createUser({ ...record, uid });
      } catch (error) {
        if (error.code !== "auth/uid-already-exists") throw error;
        await auth.updateUser(uid, record);
      }
    }
    const batch = db.batch();
    const governance = db.doc(`mandatoGovernance/${tenantId}`);
    const profiles = [...systemProfileSeedV2(tenantId), {
      id: "ap01-leitor", schemaVersion: 2, tenantId, kind: "custom", status: "active", revision: 1,
      name: "Leitura AP01", nameKey: v2NameKey("Leitura AP01"), permissionIds: ["politica.liderancas.read"],
    }, {
      id: "ap02-cadastro", schemaVersion: 2, tenantId, kind: "custom", status: "active", revision: 1,
      name: "Cadastro AP02", nameKey: v2NameKey("Cadastro AP02"),
      permissionIds: ["politica.liderancas.read", "politica.liderancas.write"],
    }];
    batch.set(db.doc(`tenants/${tenantId}`), { status: "active", systemMode: "mandate", name: "Gabinete fictício Alfa" });
    batch.set(db.doc(`tenants/${otherTenantId}`), { status: "active", systemMode: "mandate", name: "Gabinete fictício Beta" });
    batch.set(governance, {
      policyVersion: 2, catalogVersion: 2, state: "ready", legacyConverged: true, policyRevision: 1,
      revision: 1, managerCount: 1, profileCount: profiles.length,
      delegablePermissionIds: V2_PERMISSIONS.map(item => item.id).sort(),
    });
    for (const { id, ...profile } of profiles) batch.set(governance.collection("profiles").doc(id), profile);
    for (const { uid, profileIds } of users) {
      batch.set(db.doc(`users/${uid}`), {
        active: true, role: "leader", leaderId: rootLeaderId, accessScope: "full",
        policyVersion: 2, revision: 1, tenantId, governanceTenantId: tenantId, profileIds,
        name: "Pessoa fictícia AP01",
      });
    }
    for (let index = 0; index < 100; index++) {
      batch.set(db.doc(`sources/ap01-base-${String(index).padStart(3, "0")}`), {
        name: `Liderança fictícia ${index + 1}`, tenantId, rootLeaderId, type: "leader", active: true,
      });
    }
    function addLeader(id, owner, root, city, cityCode) {
      batch.set(db.doc(`sources/${id}`), {
        name: "Alex Fictício", tenantId: owner, rootLeaderId: root, type: "leader",
        active: true, phone: "5500000000000", email: "contato.ap01@example.invalid",
      });
      batch.set(db.doc(`mandatoPolitical/${owner}/leaderProfiles/${id}`), {
        scopeVersion: 1, sourceTenantId: owner, sourceRootLeaderId: root, revision: 1,
        officeDeclared: "councillor", partyDeclared: "TESTE", uf: "SP",
        municipalityNameDeclared: city, municipalityCodeDeclared: cityCode,
      });
    }
    addLeader("ap01-z-homonimo-a", tenantId, rootLeaderId, "São Paulo", "3550308");
    addLeader("ap01-z-homonimo-b", tenantId, rootLeaderId, "Campinas", "3509502");
    addLeader("ap01-z-outra-raiz", tenantId, "ap01-outra-raiz", "Santos", "3548500");
    addLeader("ap01-z-outro-gabinete", otherTenantId, "ap01-raiz-beta", "Santos", "3548500");
    await batch.commit();
    const folder = resolve(".local");
    await mkdir(folder, { recursive: true });
    await writeFile(resolve(folder, "ap01-acessos-ficticios.json"),
      JSON.stringify({ users: users.map(({ email }) => ({ email, password })) }, null, 2));
    console.log("Dados fictícios AP01 disponíveis no Auth e no Firestore locais.");
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}

seed().catch(error => {
  console.error("Falha ao preparar dados locais AP01:", error.message);
  process.exitCode = 1;
});
