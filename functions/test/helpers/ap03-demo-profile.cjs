const { createHash } = require("node:crypto");
const { Timestamp } = require("firebase-admin/firestore");
const { amendmentIdentityFingerprint, amendmentScopeHash } = require("../../lib/amendment-cache");

function seedProfile(batch, db, tenantId, rootLeaderId) {
  const leaderId = "ap03-lideranca";
  const root = db.doc(`mandatoPolitical/${tenantId}/leaderProfiles/${leaderId}`);
  const owner = { source: "camara", id: "99999", name: "Parlamentar de teste", budgetAuthorCode: "1234" };
  const now = Timestamp.fromDate(new Date("2026-12-17T15:00:00Z"));
  batch.set(db.doc(`tenants/${tenantId}`), { parliamentarian: owner }, { merge: true });
  batch.set(db.doc(`sources/${leaderId}`), {
    tenantId, rootLeaderId, active: true, type: "leader", name: "Liderança fictícia AP03",
    phone: "5500000000000", email: "ap03@example.invalid",
  });
  batch.set(root, {
    scopeVersion: 1, sourceTenantId: tenantId, sourceRootLeaderId: rootLeaderId, revision: 4, updatedAt: now,
    officeDeclared: "councillor", partyDeclared: "TESTE", uf: "SP",
    municipalityCodeDeclared: "3509502", municipalityNameDeclared: "Campinas",
  });
  batch.set(root.collection("notes").doc("nota-ap03"), { body: "Anotação interna de teste.", revision: 1, createdAt: now });
  const scopeId = amendmentScopeHash(2026, "1234");
  const monitor = db.doc(`amendmentMonitors/${tenantId}`);
  batch.set(monitor, {
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [{ year: 2026, authorCode: "1234", verified: true, scope: scopeId }],
  });
  const scope = monitor.collection("scopes").doc(scopeId);
  batch.set(scope, { schemaVersion: 2, year: 2026, authorCode: "1234", generatedAt: now });
  for (const [amendment, available] of [["202612340001", true], ["202612340002", false]]) {
    const relationId = createHash("sha256").update(JSON.stringify(["amendment", 2026, amendment])).digest("hex");
    if (available) batch.set(scope.collection("amendments").doc(amendment), {
      amendment, active: true, row: { amendment, paid: 999999 },
    });
    const ref = root.collection("relations").doc(relationId);
    const version = {
      leaderId, schemaVersion: 1, sourceTenantId: tenantId, sourceRootLeaderId: rootLeaderId,
      active: true, kind: "amendment", year: 2026, amendment, revision: 4, createdAt: now, updatedAt: now,
    };
    batch.set(ref, version);
    for (const [revision, active] of [[2, true], [3, false], [4, true]])
      batch.set(ref.collection("versions").doc(String(revision).padStart(16, "0")), { ...version, revision, active });
  }
}

module.exports = { seedProfile };
