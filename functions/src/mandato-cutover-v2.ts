import { FieldPath, FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { mandatoMigrationDigest as hash, systemProfileSeedV2 } from "./mandato-migration-v2";
import {
  v2Fail,
  v2Invalid,
  v2ReadMember,
  v2ReadProfile,
  v2PermissionIds,
  v2ProfileIds,
  v2Revision,
} from "./mandato-policy-v2";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { assertCredentialFirestoreProject } from "./integration-credentials";
type Data = Record<string, any>;
export const MANDATO_V2_CUTOVER_PROTOCOL = 1;
function local(db: Firestore, enabled: boolean) {
  const projectId = (db as unknown as { projectId: string }).projectId;
  if (
    !enabled ||
    !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "") ||
    !["demo-campanha-bb", "demo-mandato-governance"].includes(projectId) ||
    process.env.GCLOUD_PROJECT !== projectId
  )
    v2Fail("LOCAL_REHEARSAL_ONLY");
  assertCredentialFirestoreProject(db);
}
function platform(row: Data | undefined) {
  if (
    row?.active !== true ||
    row.role !== "admin" ||
    row.platformRole !== "platform_admin" ||
    (row.accessScope && row.accessScope !== "full")
  )
    v2Fail("ACTION_FORBIDDEN", "permission-denied");
}
function input(q: unknown): Data {
  if (!q || typeof q !== "object" || Array.isArray(q)) v2Invalid();
  const v = q as Data;
  if (
    v.version !== 2 ||
    !["applyMigration", "resumeMigration", "rollbackMigration", "inspectMigration"].includes(
      v.action,
    ) ||
    !isCursorDocumentId(v.tenantId) ||
    !isCursorDocumentId(v.planId) ||
    Object.keys(v).some(
      (k) =>
        ![
          "version",
          "action",
          "tenantId",
          "planId",
          "expectedSourceHash",
          "convergenceRevision",
          "pageSize",
        ].includes(k),
    ) ||
    (v.pageSize !== undefined &&
      (!Number.isInteger(v.pageSize) || v.pageSize < 1 || v.pageSize > 40))
  )
    v2Invalid();
  return v;
}
const authority = (row: Data) => ({
  policyVersion: row.policyVersion,
  revision: row.revision,
  profileIds: row.profileIds,
  governanceTenantPresent: Object.hasOwn(row, "governanceTenantId"),
  governanceTenantId: row.governanceTenantId ?? null,
});
/** Local-only rehearsal protocol. Remote execution requires a separate reviewed operational adapter. */
export async function handleMandatoV2Cutover(
  db: Firestore,
  actorUid: string | undefined,
  raw: unknown,
  options: { enabled?: boolean; convergenceRevision?: string } = {},
) {
  local(db, options.enabled === true);
  try {
    if (!isCursorDocumentId(actorUid)) v2Fail("AUTH_REQUIRED", "unauthenticated");
    const q = input(raw);
    if (
      q.action === "applyMigration" &&
      (q.convergenceRevision !== options.convergenceRevision ||
        !options.convergenceRevision ||
        !/^[a-f0-9]{64}$/.test(q.expectedSourceHash))
    )
      v2Fail("CONVERGENCE_REQUIRED");
    return await db.runTransaction(async (tx) => {
      platform((await tx.get(db.doc(`users/${actorUid}`))).data());
      const root = db.doc(`mandatoGovernance/${q.tenantId}`),
        planRef = root.collection("v2MigrationPlans").doc(q.planId),
        opRef = root.collection("v2Cutovers").doc(q.planId);
      const [tenant, g, p, o] = await tx.getAll(
          db.doc(`tenants/${q.tenantId}`),
          root,
          planRef,
          opRef,
        ),
        guard = g.data() ?? {},
        plan = p.data(),
        op = o.data();
      if (tenant.get("status") !== "active" || tenant.get("systemMode") !== "mandate")
        v2Fail("TENANT_UNAVAILABLE");
      if (
        !plan ||
        plan.schemaVersion !== 2 ||
        plan.state !== "prepared" ||
        !v2Revision(plan.sourceRevision) ||
        !Number.isSafeInteger(plan.memberCount) ||
        plan.memberCount < 1 ||
        plan.memberCount > 200 ||
        !Number.isSafeInteger(plan.profileCount) ||
        plan.profileCount < 6 ||
        plan.profileCount > 200 ||
        !/^[a-f0-9]{64}$/.test(plan.sourceHash)
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      if (op && op.actorUid !== actorUid) v2Fail("ACTION_FORBIDDEN", "permission-denied");
      if (
        op &&
        (op.schemaVersion !== 2 ||
          op.protocolVersion !== MANDATO_V2_CUTOVER_PROTOCOL ||
          !v2Revision(op.profilePosition) ||
          op.profilePosition > plan.profileCount ||
          !v2Revision(op.memberPosition) ||
          op.memberPosition > plan.memberCount ||
          !(op.startedAt instanceof Timestamp) ||
          !["applying", "completed", "rolling_back", "rolled_back"].includes(op.state) ||
          !["profiles", "members", "verify", "rollback", "done"].includes(op.phase))
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      const response = (row: Data) => ({
        version: 2,
        planId: q.planId,
        state: row.state,
        phase: row.phase,
        profilePosition: row.profilePosition,
        memberPosition: row.memberPosition,
        activation: row.state === "completed" ? "local_only" : "not_performed",
      });
      if (q.action === "inspectMigration") {
        if (!op)
          return { version: 2, planId: q.planId, state: "unknown", activation: "not_performed" };
        return response(op);
      }
      if (!op && q.action !== "applyMigration") v2Fail("MIGRATION_UNAVAILABLE");
      if (op?.state === "rolled_back") return response(op);
      if (op?.state === "completed" && q.action !== "rollbackMigration") return response(op);
      const source = await tx.get(
        db
          .collection("users")
          .where("tenantId", "==", q.tenantId)
          .orderBy(FieldPath.documentId())
          .limit(201),
      );
      const memberDocs = await tx.get(
          planRef.collection("members").orderBy(FieldPath.documentId()).limit(201),
        ),
        profileDocs = await tx.get(
          planRef.collection("profiles").orderBy(FieldPath.documentId()).limit(201),
        );
      if (
        source.size !== plan.memberCount ||
        memberDocs.size !== plan.memberCount ||
        profileDocs.size !== plan.profileCount ||
        source.size > 200 ||
        profileDocs.size > 200
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      const members = memberDocs.docs,
        profiles = profileDocs.docs;
      if (source.docs.some((d, i) => d.id !== members[i]?.id))
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      const seeds = systemProfileSeedV2(q.tenantId);
      for (const doc of profiles) {
        const row = v2ReadProfile(doc.id, doc.data(), q.tenantId);
        const seed = seeds.find((p) => p.id === doc.id);
        if (
          seed &&
          hash({ ...row, name: seed.name, nameKey: seed.nameKey }) !==
            hash((({ id: _id, ...data }) => data)(seed))
        )
          v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      }
      if (
        new Set(profiles.map((d) => d.get("nameKey"))).size !== profiles.length ||
        seeds.some((s) => !profiles.some((p) => p.id === s.id))
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      v2PermissionIds(plan.delegablePermissionIds);
      const requestHash = hash({
        tenantId: q.tenantId,
        expectedSourceRevision: plan.sourceRevision,
        profiles: profiles
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => a.id.localeCompare(b.id)),
        members: members
          .map((d) => ({
            uid: d.id,
            expectedRevision: d.get("expectedRevision"),
            profileIds: v2ProfileIds(d.get("profileIds")),
          }))
          .sort((a, b) => a.uid.localeCompare(b.uid)),
        delegablePermissionIds: plan.delegablePermissionIds,
      });
      if (
        requestHash !== plan.requestHash ||
        (q.action === "applyMigration" && q.expectedSourceHash !== plan.sourceHash)
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      if (!op) {
        if (
          guard?.policyVersion !== 1 ||
          guard.state !== "ready" ||
          guard.revision !== plan.sourceRevision ||
          plan.sourceHash !== q.expectedSourceHash ||
          hash([guard, source.docs.map((d) => [d.id, hash(d.data())])]) !== plan.sourceHash
        )
          v2Fail("REVISION_CONFLICT", "aborted");
        for (let i = 0; i < members.length; i++) {
          const m = members[i].data(),
            row = source.docs[i].data();
          if (
            m.uid !== members[i].id ||
            m.sourceHash !== hash(row) ||
            m.expectedRevision !== row.revision ||
            m.targetRevision !== row.revision + 1 ||
            m.governanceTenantId !== q.tenantId ||
            m.targetPolicyVersion !== 2 ||
            m.profileIds.some((id: string) => !profiles.some((p) => p.id === id))
          )
            v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
        }
        if (
          !v2Revision(guard.revision + 1) ||
          members.filter(
            (d, i) =>
              source.docs[i].get("active") === true &&
              d.get("profileIds").includes("gestor_gabinete"),
          ).length !== plan.targetManagerCount ||
          plan.targetManagerCount < 1
        )
          v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
        if (
          (await tx.get(root.collection("profiles").limit(1))).size ||
          (await tx.get(root.collection("profileNames").limit(1))).size
        )
          v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
        const state = {
          schemaVersion: 2,
          protocolVersion: MANDATO_V2_CUTOVER_PROTOCOL,
          actorUid,
          state: "applying",
          phase: "profiles",
          profilePosition: 0,
          memberPosition: 0,
          sourceGuard: guard,
          sourceHash: plan.sourceHash,
          convergenceRevision: options.convergenceRevision,
          profileHash: hash(profiles.map((d) => [d.id, d.data()])),
          memberHash: hash(members.map((d) => [d.id, d.data()])),
          startedAt: Timestamp.now(),
        };
        tx.create(opRef, state);
        tx.update(root, {
          policyVersion: 2,
          state: "migrating",
          legacyConverged: false,
          cutoverId: q.planId,
        });
        return response(state);
      }
      if (
        hash([op.sourceGuard, members.map((d) => [d.id, d.get("sourceHash")])]) !== plan.sourceHash
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      if (
        op.sourceHash !== plan.sourceHash ||
        op.profileHash !== hash(profiles.map((d) => [d.id, d.data()])) ||
        op.memberHash !== hash(members.map((d) => [d.id, d.data()]))
      )
        v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
      if (
        guard?.cutoverId !== q.planId ||
        guard.policyVersion !== 2 ||
        !["migrating", "ready"].includes(guard.state)
      )
        v2Fail("POLICY_UNAVAILABLE");
      const rolling = q.action === "rollbackMigration" || op.state === "rolling_back",
        size = q.pageSize ?? 25;
      if (rolling) {
        if (
          op.state === "completed" &&
          (guard.policyRevision !== 1 || guard.revision !== op.sourceGuard.revision + 1)
        )
          v2Fail("ROLLBACK_REQUIRES_REVIEW");
        const staged = await tx.get(root.collection("profiles")),
          stagedNames = await tx.get(root.collection("profileNames"));
        if (
          staged.size !== op.profilePosition ||
          stagedNames.size !== op.profilePosition ||
          staged.docs.some((d) => {
            const { createdAt: _createdAt, updatedAt: _updatedAt, ...row } = d.data();
            return hash(row) !== hash(profiles.find((p) => p.id === d.id)?.data());
          }) ||
          staged.docs.some(
            (d) =>
              stagedNames.docs.find((n) => n.id === hash(d.get("nameKey")))?.get("profileId") !==
              d.id,
          )
        )
          v2Fail("ROLLBACK_REQUIRES_REVIEW");
        const end = op.memberPosition,
          start = Math.max(0, end - size),
          rollback = [];
        for (let i = start; i < end; i++) {
          const backup = (await tx.get(opRef.collection("members").doc(members[i].id))).data(),
            current = source.docs[i].data();
          if (!backup || hash(current) !== backup.targetHash) v2Fail("ROLLBACK_REQUIRES_REVIEW");
          const original: Data = {
            ...current,
            policyVersion: backup.authority?.policyVersion,
            revision: backup.authority?.revision,
            profileIds: backup.authority?.profileIds,
          };
          if (backup.authority?.governanceTenantPresent)
            original.governanceTenantId = backup.authority.governanceTenantId;
          else delete original.governanceTenantId;
          if (hash(original) !== members[i].get("sourceHash")) v2Fail("ROLLBACK_REQUIRES_REVIEW");
          rollback.push({ ref: source.docs[i].ref, backup });
        }
        // Validate every untouched/staged member, so foreign edits never become an implicit rollback.
        for (let i = end; i < members.length; i++)
          if (hash(source.docs[i].data()) !== members[i].get("sourceHash"))
            v2Fail("ROLLBACK_REQUIRES_REVIEW");
        const state: Data = {
          ...op,
          state: "rolling_back",
          phase: "rollback",
          memberPosition: start,
        };
        for (const { ref, backup } of rollback)
          tx.update(ref, {
            policyVersion: backup.authority.policyVersion,
            revision: backup.authority.revision,
            profileIds: backup.authority.profileIds,
            governanceTenantId: backup.authority.governanceTenantPresent
              ? backup.authority.governanceTenantId
              : FieldValue.delete(),
          });
        if (start === 0) {
          // At most 400 profile/name deletes + 40 members + guard/receipt stay below 500 writes.
          for (const doc of profiles) {
            tx.delete(root.collection("profiles").doc(doc.id));
            tx.delete(root.collection("profileNames").doc(hash(doc.get("nameKey"))));
          }
          tx.set(root, op.sourceGuard);
          state.state = "rolled_back";
          state.phase = "done";
          state.profilePosition = 0;
          tx.create(root.collection("v2MigrationAudit").doc(hash(["rollback", q.planId])), {
            action: "localRollbackMigration",
            planId: q.planId,
            sourceHash: op.sourceHash,
            actorHash: hash(actorUid),
            createdAt: Timestamp.now(),
          });
        } else tx.update(root, { state: "migrating", legacyConverged: false });
        tx.set(opRef, { ...state, updatedAt: Timestamp.now() });
        return response(state);
      }
      if (op.state !== "applying" || guard.state !== "migrating") v2Fail("POLICY_UNAVAILABLE");
      // Before every page revalidate all members, including earlier pages and the exact untouched inventory.
      const backups = op.memberPosition
        ? await tx.getAll(
            ...source.docs
              .slice(0, op.memberPosition)
              .map((d) => opRef.collection("members").doc(d.id)),
          )
        : [];
      for (let i = 0; i < source.size; i++) {
        const expected =
          i < op.memberPosition ? backups[i]?.get("targetHash") : members[i].get("sourceHash");
        if (hash(source.docs[i].data()) !== expected) v2Fail("REVISION_CONFLICT", "aborted");
      }
      const state = { ...op };
      if (op.phase === "profiles") {
        const page = profiles.slice(op.profilePosition, op.profilePosition + size);
        for (const doc of page) {
          const row = doc.data();
          tx.create(root.collection("profiles").doc(doc.id), {
            ...row,
            createdAt: op.startedAt,
            updatedAt: op.startedAt,
          });
          tx.create(root.collection("profileNames").doc(hash(row.nameKey)), { profileId: doc.id });
        }
        state.profilePosition += page.length;
        if (state.profilePosition === profiles.length) state.phase = "members";
      } else if (op.phase === "members") {
        const end = Math.min(members.length, op.memberPosition + size);
        for (let i = op.memberPosition; i < end; i++) {
          const current = source.docs[i].data(),
            m = members[i].data(),
            target = {
              ...current,
              policyVersion: 2,
              revision: m.targetRevision,
              profileIds: m.profileIds,
              governanceTenantId: q.tenantId,
            };
          v2ReadMember(source.docs[i].id, target, q.tenantId);
          tx.create(opRef.collection("members").doc(source.docs[i].id), {
            authority: authority(current),
            targetHash: hash(target),
          });
          tx.update(source.docs[i].ref, {
            policyVersion: 2,
            revision: m.targetRevision,
            profileIds: m.profileIds,
            governanceTenantId: q.tenantId,
          });
        }
        state.memberPosition = end;
        if (end === members.length) state.phase = "verify";
      } else if (op.phase === "verify") {
        const actual = await tx.get(root.collection("profiles")),
          names = await tx.get(root.collection("profileNames"));
        if (
          actual.size !== profiles.length ||
          names.size !== profiles.length ||
          actual.docs.some((d) => {
            const { createdAt: _createdAt, updatedAt: _updatedAt, ...data } = d.data();
            return hash(data) !== hash(profiles.find((p) => p.id === d.id)?.data());
          }) ||
          profiles.some(
            (p) =>
              names.docs.find((n) => n.id === hash(p.get("nameKey")))?.get("profileId") !== p.id,
          )
        )
          v2Fail("MIGRATION_RECONCILIATION_REQUIRED");
        const managers = source.docs.filter(
          (d) => d.get("active") === true && d.get("profileIds").includes("gestor_gabinete"),
        ).length;
        if (managers < 1 || managers !== plan.targetManagerCount) v2Fail("LAST_MANAGER");
        tx.set(root, {
          policyVersion: 2,
          catalogVersion: 2,
          state: "ready",
          legacyConverged: true,
          cutoverId: q.planId,
          policyRevision: 1,
          revision: op.sourceGuard.revision + 1,
          managerCount: managers,
          profileCount: profiles.length,
          delegablePermissionIds: plan.delegablePermissionIds,
          convergenceRevision: op.convergenceRevision,
        });
        state.state = "completed";
        state.phase = "done";
        tx.create(root.collection("v2MigrationAudit").doc(hash(["apply", q.planId])), {
          action: "localApplyMigration",
          planId: q.planId,
          sourceHash: op.sourceHash,
          actorHash: hash(actorUid),
          createdAt: Timestamp.now(),
        });
      } else v2Fail("POLICY_UNAVAILABLE");
      tx.set(opRef, { ...state, updatedAt: Timestamp.now() });
      return response(state);
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    v2Fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
