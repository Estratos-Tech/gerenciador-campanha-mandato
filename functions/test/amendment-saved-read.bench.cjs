const { createRequire } = require("node:module"),
  R = createRequire(require("node:path").resolve(__dirname, "../package.json"));
const { randomUUID, createHash } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Emulador obrigatório");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
process.env.BB_BANK_CONFIG_KEY = Buffer.alloc(32, 7).toString("base64");
R("firebase-admin/app").initializeApp({
  projectId: process.env.GCLOUD_PROJECT,
});
const { getFirestore, DocumentReference, Query, Transaction } = R(
    "firebase-admin/firestore",
  ),
  db = getFirestore();
R("firebase-admin/auth").getAuth().getUser = async (uid) => ({
  uid,
  disabled: false,
});
const { assistantData } = R("./lib/whatsapp-assistant");
const { materializeAmendments, readMaterializedAmendments } =
  R("./lib/amendments");
const { searchSaved, readScope, searchFilters } = R(
  "./lib/amendment-saved-read",
);
const { amendmentIdentityFingerprint } = R("./lib/amendment-cache");
const { sealProtectedConfiguration } = R("./lib/integration-credentials");
let reads = 0;
for (const [prototype, name] of [
  [Transaction.prototype, "get"],
  [Transaction.prototype, "getAll"],
  [Query.prototype, "get"],
  [DocumentReference.prototype, "get"],
]) {
  const original = prototype[name];
  prototype[name] = async function (...args) {
    const s = await original.apply(this, args);
    reads += Array.isArray(s) ? s.length : (s.docs?.length ?? 1);
    return s;
  };
}
async function run() {
  const tenant = randomUUID(),
    userId = randomUUID(),
    monitor = db.doc("amendmentMonitors/" + tenant);
  const year = 2026,
    code = "202643600009",
    authorCode = "4360",
    name = "Autoria sintética";
  const config = { name, authorCode, year, enabled: false },
    owner = {
      name,
      budgetAuthorCode: authorCode,
      id: "99999",
      source: "camara",
    };
  const scope = createHash("sha256")
    .update(JSON.stringify([name, year, authorCode]))
    .digest("hex");
  const metadata = {
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [{ year, scope, verified: true, authorCode }],
    encrypted: sealProtectedConfiguration(
      config,
      process.env.BB_BANK_CONFIG_KEY,
      "amendments:" + tenant,
    ),
  };
  await db
    .doc("tenants/" + tenant)
    .set({ status: "active", parliamentarian: owner });
  await db
    .doc("users/" + userId)
    .set({ active: true, role: "admin", tenantId: tenant });
  await monitor.set(metadata);
  const rows = [];
  for (let i = 1; i <= 25; i++)
    for (let j = 1; j <= 24; j++)
      rows.push({
        id: "row-" + i + "-" + j,
        year,
        source: "transparencia",
        amendment: "20264360" + String(i).padStart(4, "0"),
        date: "2026-07-22",
        detail: "Documento da emenda",
        status: "Pagamento",
        amount: null,
        beneficiary: "Entidade " + i,
        payment: true,
        documentCode: "250110000012026OB" + String(j).padStart(6, "0"),
      });
  await monitor
    .collection("sources")
    .doc("transparencia")
    .set({ rows, year, source: "transparencia", scope, status: "ok" });
  await materializeAmendments(tenant, config, scope, "benchmark");
  const leaderId = randomUUID(),
    uid = randomUUID(),
    branch = randomUUID();
  const batch = db.batch();
  batch.update(db.doc("tenants/" + tenant), { systemMode: "mandate" });
  batch.set(db.doc("users/" + uid), {
    tenantId: tenant,
    active: true,
    role: "admin",
    leaderId: branch,
    policyVersion: 1,
    revision: 0,
    profileIds: ["articulacao_territorial", "assessor_orcamento"],
  });
  batch.set(db.doc("sources/" + leaderId), {
    tenantId: tenant,
    rootLeaderId: branch,
    type: "leader",
    name: "Liderança sintética",
    active: true,
  });
  // Use an independent actor for political reads; the original benchmark contact uses the legacy role.
  batch.set(db.doc("mandatoGovernance/" + tenant), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await batch.commit();
  const { handleMandatoPoliticalRelations } = R(
    "./lib/mandato-political-relations",
  );
  const call = (q) =>
    handleMandatoPoliticalRelations(
      db,
      uid,
      { version: 1, leaderId, ...q },
      true,
    );
  for (let i = 1; i <= 25; i++)
    await call({
      action: "linkAmendment",
      year,
      amendment: "20264360" + String(i).padStart(4, "0"),
      operationId: randomUUID(),
      expectedRevision: i - 1,
    });
  const contact = {
    userId,
    tenantId: tenant,
    enabled: true,
    consent: true,
    modules: ["emendas"],
  };
  for (const [label, fn] of [
    [
      "consulta anterior",
      () => readMaterializedAmendments(tenant, config, 1, false),
    ],
    [
      "consulta atual",
      () =>
        db.runTransaction(
          async (tx) =>
            searchSaved(
              tx,
              [await readScope(tx, monitor, owner, metadata, year)],
              searchFilters(),
              1,
            ),
          { readOnly: true },
        ),
    ],
    ["dossie atual", () => call({ action: "listAmendmentSummaries" })],
    [
      "assistente anterior",
      () =>
        assistantData(contact, "emendas", {
          module: "emendas",
          year,
          id: code,
        }),
    ],
    [
      "assistente atual",
      () =>
        assistantData(contact, "emendas", {
          module: "emendas",
          year,
          id: code,
          view: "bankOrders",
        }),
    ],
  ]) {
    const samples = [];
    for (let i = 0; i < 6; i++) {
      reads = 0;
      const t = performance.now(),
        result = await fn();
      samples.push({
        ms: Math.round((performance.now() - t) * 10) / 10,
        reads,
        bytes: Buffer.byteLength(JSON.stringify(result)),
      });
    }
    console.log(label, JSON.stringify(samples));
  }
  await db.terminate();
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
