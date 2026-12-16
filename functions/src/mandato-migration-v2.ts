import { createHash } from "node:crypto";
import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  MANDATO_PROFILES,
  readMandatoPolicyFields,
  assertMandatoGovernanceReady,
} from "./mandato-policy";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import {
  v2Fail,
  v2Invalid,
  v2Revision,
  v2Name,
  v2NameKey,
  v2PermissionIds,
  v2ProfileIds,
  v2SystemProfilePermissions,
  type V2Data,
} from "./mandato-policy-v2";

const systemNames: Record<keyof typeof MANDATO_PROFILES, string> = {
  gestor_gabinete: "Gestor do gabinete",
  assessor_orcamento: "Assessoria de orçamento",
  assessor_legislativo: "Assessoria legislativa",
  articulacao_territorial: "Articulação territorial",
  recepcao: "Recepção",
  comunicacao: "Comunicação",
};
export function systemProfileSeedV2(tenantId: string) {
  if (!isCursorDocumentId(tenantId)) v2Invalid();
  return Object.entries(MANDATO_PROFILES).map(([id]) => ({
    id,
    schemaVersion: 2,
    tenantId,
    name: systemNames[id as keyof typeof systemNames],
    nameKey: v2NameKey(systemNames[id as keyof typeof systemNames]),
    kind: "system",
    status: "active",
    revision: 1,
    permissionIds: v2SystemProfilePermissions(id as keyof typeof MANDATO_PROFILES),
  }));
}
const stable = (value: any): any =>
  Array.isArray(value)
    ? value.map(stable)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, stable(v)]),
        )
      : value;
const digest = (value: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex");
export const mandatoMigrationDigest=digest;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fields(v: unknown, allowed: string[]): V2Data {
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !allowed.includes(k))
  )
    v2Invalid();
  return v as V2Data;
}

/** Prepare a bounded, reviewable plan only. It never changes users, v1 guard, rules, Auth or rollout state. */
export async function prepareMandatoV2Migration(
  db: Firestore,
  actorUid: string | undefined,
  input: unknown,
  enabled = false,
) {
  if (!enabled) v2Fail("POLICY_UNAVAILABLE");
  assertCredentialFirestoreProject(db);
  try {
    if (!isCursorDocumentId(actorUid)) v2Fail("AUTH_REQUIRED", "unauthenticated");
    const q = fields(input, [
      "version",
      "action",
      "tenantId",
      "operationId",
      "expectedSourceRevision",
      "profiles",
      "members",
      "delegablePermissionIds",
    ]);
    if (
      q.version !== 2 ||
      q.action !== "prepareMigration" ||
      !isCursorDocumentId(q.tenantId) ||
      !v2Revision(q.expectedSourceRevision) ||
      typeof q.operationId !== "string" ||
      !uuid.test(q.operationId) ||
      !Array.isArray(q.profiles) ||
      q.profiles.length > 194 ||
      !Array.isArray(q.members) ||
      !q.members.length ||
      q.members.length > 200
    )
      v2Invalid();
    const operationId = q.operationId.toLowerCase(),
      profiles = [
        ...systemProfileSeedV2(q.tenantId),
        ...(q.profiles as unknown[]).map((p: unknown) => {
          const v = fields(p, ["id", "name", "permissionIds"]);
          if (!isCursorDocumentId(v.id) || Object.hasOwn(MANDATO_PROFILES, v.id)) v2Invalid();
          const name = v2Name(v.name);
          return {
            id: v.id,
            schemaVersion: 2,
            tenantId: q.tenantId,
            name,
            nameKey: v2NameKey(name),
            kind: "custom",
            status: "active",
            revision: 1,
            permissionIds: v2PermissionIds(v.permissionIds),
          };
        }),
      ].sort((a, b) => a.id.localeCompare(b.id)),
      members = (q.members as unknown[])
        .map((m: unknown) => {
          const v = fields(m, ["uid", "expectedRevision", "profileIds"]);
          if (!isCursorDocumentId(v.uid) || !v2Revision(v.expectedRevision)) v2Invalid();
          return {
            uid: v.uid as string,
            expectedRevision: v.expectedRevision as number,
            profileIds: v2ProfileIds(v.profileIds),
          };
        })
        .sort((a, b) => a.uid.localeCompare(b.uid)),
      delegablePermissionIds = v2PermissionIds(q.delegablePermissionIds);
    if (
      new Set(profiles.map((p) => p.id)).size !== profiles.length ||
      new Set(profiles.map((p) => p.nameKey)).size !== profiles.length ||
      new Set(members.map((m) => m.uid)).size !== members.length ||
      members.some((m) => m.profileIds.some((id) => !profiles.some((p) => p.id === id)))
    )
      v2Invalid();
    const requestHash = digest({
      tenantId: q.tenantId,
      expectedSourceRevision: q.expectedSourceRevision,
      profiles,
      members,
      delegablePermissionIds,
    });
    return await db.runTransaction(async (tx) => {
      const actor = (await tx.get(db.doc(`users/${actorUid}`))).data();
      if (
        actor?.active !== true ||
        actor.role !== "admin" ||
        actor.platformRole !== "platform_admin" ||
        (actor.accessScope !== undefined && actor.accessScope !== "full")
      )
        v2Fail("ACTION_FORBIDDEN", "permission-denied");
      const root = db.doc(`mandatoGovernance/${q.tenantId}`),
        [t, g] = await tx.getAll(db.doc(`tenants/${q.tenantId}`), root),
        guard = g.data();
      if (t.get("status") !== "active") v2Fail("TENANT_UNAVAILABLE");
      try {
        assertMandatoGovernanceReady(guard);
      } catch {
        v2Fail("POLICY_UNAVAILABLE");
      }
      const ref = root.collection("v2MigrationPlans").doc(operationId),
        saved = (await tx.get(ref)).data();
      if (saved) {
        if (saved.actorUid !== actorUid || saved.requestHash !== requestHash)
          v2Fail("IDEMPOTENCY_CONFLICT", "aborted");
        if (
          saved.schemaVersion !== 2 ||
          saved.state !== "prepared" ||
          saved.activation !== "not_performed" ||
          !v2Revision(saved.sourceRevision) ||
          !Number.isSafeInteger(saved.memberCount) ||
          saved.memberCount < 1 ||
          saved.memberCount > 200 ||
          !Number.isSafeInteger(saved.profileCount) ||
          saved.profileCount < 6 ||
          saved.profileCount > 200 ||
          typeof saved.sourceHash !== "string" ||
          !/^[a-f0-9]{64}$/.test(saved.sourceHash) ||
          !(saved.createdAt instanceof Timestamp)
        )
          v2Fail("POLICY_UNAVAILABLE");
        return {
          version: 2,
          operationId,
          status: "prepared",
          planId: operationId,
          sourceRevision: saved.sourceRevision,
          memberCount: saved.memberCount,
          profileCount: saved.profileCount,
          sourceHash: saved.sourceHash,
          activation: "not_performed",
        };
      }
      if (guard!.revision !== q.expectedSourceRevision) v2Fail("REVISION_CONFLICT", "aborted");
      const source = await tx.get(
        db
          .collection("users")
          .where("tenantId", "==", q.tenantId)
          .orderBy(FieldPath.documentId())
          .limit(201),
      );
      if (source.size > 200) v2Fail("MIGRATION_BATCH_LIMIT", "resource-exhausted");
      if (
        source.size !== members.length ||
        source.docs.some((d) => !members.some((m) => m.uid === d.id))
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      let sourceManagers = 0,
        targetManagers = 0;
      const snapshots = source.docs.map((doc) => {
        const row = doc.data(),
          plan = members.find((m) => m.uid === doc.id)!;
        if (
          typeof row.active !== "boolean" ||
          !["admin", "leader"].includes(row.role) ||
          (row.role === "leader" && !isCursorDocumentId(row.leaderId))
        )
          v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
        let metadata: ReturnType<typeof readMandatoPolicyFields>;
        try {
          metadata = readMandatoPolicyFields(row);
        } catch {
          v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
        }
        if (metadata.revision !== plan.expectedRevision) v2Fail("REVISION_CONFLICT", "aborted");
        if (metadata.revision >= Number.MAX_SAFE_INTEGER - 1) v2Fail("POLICY_UNAVAILABLE");
        if (row.active && metadata.profileIds.includes("gestor_gabinete")) sourceManagers++;
        if (row.active && plan.profileIds.includes("gestor_gabinete")) targetManagers++;
        return {
          uid: doc.id,
          sourceHash: digest(row),
          expectedRevision: metadata.revision,
          targetRevision: metadata.revision + 1,
          governanceTenantId: q.tenantId,
          targetPolicyVersion: 2,
          profileIds: plan.profileIds,
        };
      });
      if (sourceManagers !== guard!.managerCount) v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      if (targetManagers < 1) v2Fail("LAST_MANAGER");
      const sourceHash = digest([guard, snapshots.map((s) => [s.uid, s.sourceHash])]),
        now = Timestamp.now();
      tx.create(ref, {
        schemaVersion: 2,
        state: "prepared",
        actorUid,
        requestHash,
        sourceRevision: guard!.revision,
        sourceHash,
        memberCount: members.length,
        profileCount: profiles.length,
        targetManagerCount: targetManagers,
        delegablePermissionIds,
        createdAt: now,
        activation: "not_performed",
        legacyConverged: false,
      });
      for (const { id, ...row } of profiles) tx.create(ref.collection("profiles").doc(id), row);
      for (const m of snapshots) tx.create(ref.collection("members").doc(m.uid), m);
      tx.create(root.collection("v2MigrationAudit").doc(digest([actorUid, operationId])), {
        action: "prepareMigration",
        actorHash: digest(actorUid),
        operationId,
        sourceHash,
        createdAt: now,
      });
      return {
        version: 2,
        operationId,
        status: "prepared",
        planId: operationId,
        sourceRevision: guard!.revision,
        memberCount: members.length,
        profileCount: profiles.length,
        sourceHash,
        activation: "not_performed",
      };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    v2Fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
