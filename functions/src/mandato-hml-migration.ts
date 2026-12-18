/** Administrative singleton adapter. Never exported as a Callable or scheduler. */
import { FieldPath, FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { systemProfileSeedV2, mandatoMigrationDigest as digest } from "./mandato-migration-v2";
import {
  MANDATO_PROFILES,
  assertMandatoGovernanceReady,
  readMandatoPolicyFields,
} from "./mandato-policy";
import { v2ReadMember, v2ReadProfile } from "./mandato-policy-v2";

export const HML_MIGRATION_PROJECT = "campanha-ulissis-lima-hml";
export const HML_MIGRATION_TENANT = "fernando-maximo-mandato";
const profiles = ["assessor_orcamento", "gestor_gabinete"];
const authorityFields = ["policyVersion", "revision", "profileIds", "governanceTenantId"];
const hash = (v: unknown) => digest(v);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const sha = /^[a-f0-9]{64}$/;
type Row = Record<string, any>;
type Request = {
  action: "preview" | "apply" | "rollback";
  operationId?: string;
  expectedSourceHash?: string;
};
type Options = {
  enabled?: boolean;
  operatorHash?: string;
  /** Supplied only by the administrative transport after fresh deployment/maintenance verification. */
  convergence?: { revision: string; checkedAt: number; gateDisabled: boolean; drained: boolean };
};
function fail(reason: string): never {
  throw new Error(reason);
}
function environment(db: Firestore) {
  const projectId = (db as unknown as { projectId: string }).projectId;
  const demo =
    projectId === "demo-campanha-bb" &&
    /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "") &&
    process.env.GCLOUD_PROJECT === projectId;
  if (
    !demo &&
    ((process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== HML_MIGRATION_PROJECT) ||
      projectId !== HML_MIGRATION_PROJECT ||
      process.env.FIRESTORE_EMULATOR_HOST ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST)
  )
    fail("HML_SCOPE_REQUIRED");
}
function source(
  tenant: Row | undefined,
  guard: Row | undefined,
  members: { id: string; row: Row }[],
) {
  if (
    tenant?.status !== "active" ||
    tenant.systemMode !== "mandate" ||
    tenant.platformBillingVersion !== undefined
  )
    fail("HML_SOURCE_REQUIRES_REVIEW");
  try {
    assertMandatoGovernanceReady(guard);
  } catch {
    fail("HML_SOURCE_REQUIRES_REVIEW");
  }
  if (
    Object.keys(guard!).some(
      (k) =>
        !["policyVersion", "state", "revision", "managerCount", "reconciliationId"].includes(k),
    )
  )
    fail("HML_SOURCE_REQUIRES_REVIEW");
  if (guard!.managerCount !== 1 || members.length !== 1) fail("HML_SINGLETON_REQUIRED");
  const member = members[0].row;
  if (
    member.active !== true ||
    member.role !== "admin" ||
    member.accessScope !== "full" ||
    member.platformRole === "platform_admin" ||
    member.onboardingOnly === true ||
    member.tenantId !== HML_MIGRATION_TENANT ||
    Object.hasOwn(member, "governanceTenantId")
  )
    fail("HML_SOURCE_REQUIRES_REVIEW");
  try {
    const metadata = readMandatoPolicyFields(member);
    if (
      JSON.stringify(metadata.profileIds) !== JSON.stringify(profiles) ||
      metadata.revision >= Number.MAX_SAFE_INTEGER - 1 ||
      (guard!.revision as number) >= Number.MAX_SAFE_INTEGER - 1
    )
      fail("HML_SOURCE_REQUIRES_REVIEW");
  } catch {
    fail("HML_SOURCE_REQUIRES_REVIEW");
  }
  return hash([tenant, guard, members.map((m) => [m.id, hash(m.row)])]);
}
function convergence(options: Options) {
  const proof = options.convergence;
  if (
    !options.enabled ||
    !sha.test(options.operatorHash ?? "") ||
    !proof ||
    !sha.test(proof.revision) ||
    proof.gateDisabled !== true ||
    proof.drained !== true ||
    !Number.isFinite(proof.checkedAt) ||
    proof.checkedAt > Date.now() ||
    Date.now() - proof.checkedAt > 600000
  )
    fail("HML_CONVERGENCE_REQUIRED");
  return proof;
}
const authority = (row: Row) =>
  Object.fromEntries(authorityFields.filter((k) => Object.hasOwn(row, k)).map((k) => [k, row[k]]));

export async function migrateMandatoHmlSingleton(
  db: Firestore,
  input: Request,
  options: Options = {},
) {
  environment(db);
  if (
    !input ||
    !["preview", "apply", "rollback"].includes(input.action) ||
    Object.keys(input).some((k) => !["action", "operationId", "expectedSourceHash"].includes(k))
  )
    fail("HML_INVALID_REQUEST");
  if (
    input.action !== "preview" &&
    (!uuid.test(input.operationId ?? "") || !sha.test(options.operatorHash ?? ""))
  )
    fail("HML_INVALID_REQUEST");
  if (input.action === "apply" && !sha.test(input.expectedSourceHash ?? ""))
    fail("HML_INVALID_REQUEST");
  if (input.action === "apply") convergence(options);
  const root = db.doc(`mandatoGovernance/${HML_MIGRATION_TENANT}`);
  return db.runTransaction(
    async (tx) => {
      const [tenantDoc, guardDoc, membersDoc, storedProfiles, storedNames] = await Promise.all([
        tx.get(db.doc(`tenants/${HML_MIGRATION_TENANT}`)),
        tx.get(root),
        tx.get(
          db
            .collection("users")
            .where("tenantId", "==", HML_MIGRATION_TENANT)
            .orderBy(FieldPath.documentId())
            .limit(2),
        ),
        tx.get(root.collection("profiles").limit(201)),
        tx.get(root.collection("profileNames").limit(201)),
      ]);
      const tenant = tenantDoc.data(),
        guard = guardDoc.data();
      const members = membersDoc.docs.map((d) => ({ id: d.id, row: d.data() }));
      const operation = input.operationId
        ? root.collection("hmlCutovers").doc(input.operationId.toLowerCase())
        : null;
      const saved = operation ? (await tx.get(operation)).data() : undefined;
      const response = (row: Row) => ({
        version: 2,
        state: row.state,
        operationId: input.operationId,
        sourceHash: row.sourceHash,
        memberCount: 1,
        profileCount: row.profileCount,
        activation: "gate_not_changed",
      });
      if (input.action === "rollback") {
        if (!options.enabled || options.convergence?.gateDisabled !== true)
          fail("HML_GATE_MUST_BE_DISABLED");
        if (!saved || saved.schemaVersion !== 1 || saved.operatorHash !== options.operatorHash)
          fail("HML_OPERATION_UNAVAILABLE");
        if (saved.state === "rolled_back") return response(saved);
        if (
          saved.state !== "applied" ||
          members.length !== 1 ||
          members[0].id !== saved.memberUid ||
          hash(tenant) !== saved.tenantHash ||
          hash(guard) !== saved.targetGuardHash ||
          hash(members[0].row) !== saved.targetMemberHash ||
          hash(storedProfiles.docs.map((d) => [d.id, d.data()]).sort()) !==
            saved.targetProfilesHash ||
          hash(storedNames.docs.map((d) => [d.id, d.data()]).sort()) !== saved.targetNamesHash
        )
          fail("HML_ROLLBACK_REQUIRES_REVIEW");
        const restored: Row = { ...members[0].row };
        for (const key of authorityFields) {
          if (Object.hasOwn(saved.memberAuthority, key)) restored[key] = saved.memberAuthority[key];
          else delete restored[key];
        }
        if (hash(restored) !== saved.sourceMemberHash) fail("HML_ROLLBACK_REQUIRES_REVIEW");
        tx.update(
          membersDoc.docs[0].ref,
          Object.fromEntries(
            authorityFields.map((k) => [
              k,
              Object.hasOwn(saved.memberAuthority, k)
                ? saved.memberAuthority[k]
                : FieldValue.delete(),
            ]),
          ),
        );
        tx.set(root, saved.sourceGuard);
        for (const doc of [...storedProfiles.docs, ...storedNames.docs]) tx.delete(doc.ref);
        tx.update(operation!, { state: "rolled_back", rolledBackAt: Timestamp.now() });
        tx.create(
          root.collection("v2MigrationAudit").doc(hash(["hmlRollback", input.operationId])),
          {
            action: "hmlRollbackMigration",
            operationId: input.operationId,
            operatorHash: options.operatorHash,
            createdAt: Timestamp.now(),
          },
        );
        return response({ ...saved, state: "rolled_back" });
      }
      if (saved) {
        if (
          saved.operatorHash !== options.operatorHash ||
          saved.sourceHash !== input.expectedSourceHash
        )
          fail("HML_IDEMPOTENCY_CONFLICT");
        if (
          saved.state !== "applied" ||
          hash(guard) !== saved.targetGuardHash ||
          members.length !== 1 ||
          members[0].id !== saved.memberUid ||
          hash(members[0].row) !== saved.targetMemberHash ||
          hash(storedProfiles.docs.map((d) => [d.id, d.data()]).sort()) !==
            saved.targetProfilesHash ||
          hash(storedNames.docs.map((d) => [d.id, d.data()]).sort()) !== saved.targetNamesHash
        )
          fail("HML_TARGET_REQUIRES_REVIEW");
        return response(saved);
      }
      const sourceHash = source(tenant, guard, members);
      if (storedProfiles.size || storedNames.size) fail("HML_TARGET_NOT_EMPTY");
      const seed = systemProfileSeedV2(HML_MIGRATION_TENANT);
      const delegablePermissionIds = [
        ...new Set(
          profiles.flatMap((id) => [...MANDATO_PROFILES[id as keyof typeof MANDATO_PROFILES]]),
        ),
      ].sort();
      if (input.action === "preview")
        return {
          version: 2,
          state: "preview",
          sourceHash,
          memberCount: 1,
          sourcePolicyVersion: 1,
          targetPolicyVersion: 2,
          sourceRevision: guard!.revision,
          profileCount: seed.length,
          profileIds: profiles,
          addedPermissions: [],
          delegablePermissionIds,
          activation: "not_performed",
        };
      const proof = convergence(options);
      if (sourceHash !== input.expectedSourceHash) fail("HML_SOURCE_CHANGED");
      const targetMember = {
        ...members[0].row,
        policyVersion: 2,
        revision: members[0].row.revision + 1,
        profileIds: profiles,
        governanceTenantId: HML_MIGRATION_TENANT,
      };
      v2ReadMember(members[0].id, targetMember, HML_MIGRATION_TENANT);
      const targetGuard = {
        ...guard,
        policyVersion: 2,
        catalogVersion: 2,
        policyRevision: 1,
        revision: guard!.revision + 1,
        legacyConverged: true,
        managerCount: 1,
        profileCount: seed.length,
        delegablePermissionIds,
        hmlCutoverId: input.operationId,
        convergenceRevision: proof.revision,
      };
      const now = Timestamp.now();
      const targetProfiles = seed
        .map(({ id, ...row }) => {
          v2ReadProfile(id, row, HML_MIGRATION_TENANT);
          return [id, { ...row, createdAt: now, updatedAt: now }] as const;
        })
        .sort();
      const targetNames = seed
        .map((row) => [hash(row.nameKey), { profileId: row.id }] as const)
        .sort();
      const backup = {
        schemaVersion: 1,
        state: "applied",
        sourceHash,
        tenantHash: hash(tenant),
        sourceGuard: guard,
        memberUid: members[0].id,
        memberAuthority: authority(members[0].row),
        sourceMemberHash: hash(members[0].row),
        targetMemberHash: hash(targetMember),
        targetGuardHash: hash(targetGuard),
        targetProfilesHash: hash(targetProfiles),
        targetNamesHash: hash(targetNames),
        operatorHash: options.operatorHash,
        profileCount: seed.length,
        convergenceRevision: proof.revision,
        createdAt: Timestamp.now(),
      };
      // All validation/reads precede the atomic write set; no partial cutover is exposed.
      for (const [id, row] of targetProfiles) tx.create(root.collection("profiles").doc(id), row);
      for (const [id, row] of targetNames) tx.create(root.collection("profileNames").doc(id), row);
      tx.update(membersDoc.docs[0].ref, authority(targetMember));
      tx.set(root, targetGuard);
      tx.create(operation!, backup);
      tx.create(root.collection("v2MigrationAudit").doc(hash(["hmlApply", input.operationId])), {
        action: "hmlApplyMigration",
        operationId: input.operationId,
        sourceHash,
        operatorHash: options.operatorHash,
        convergenceRevision: proof.revision,
        createdAt: Timestamp.now(),
      });
      return response(backup);
    },
    { readOnly: input.action === "preview" },
  );
}
