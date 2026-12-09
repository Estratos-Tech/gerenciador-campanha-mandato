import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { MANDATO_PROFILES } from "./mandato-policy";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { v2Fail, v2Invalid, v2Revision } from "./mandato-policy-v2";
import { assertCredentialFirestoreProject } from "./integration-credentials";
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
/** Explicit first grant after verified activation. No Auth creation or implicit grants from legacy roles. */
export async function initializeMandatoGovernance(
  db: Firestore,
  actorUid: string | undefined,
  input: unknown,
  enabled = false,
) {
  if (!enabled) v2Fail("POLICY_UNAVAILABLE");
  assertCredentialFirestoreProject(db);
  try {
    if (!isCursorDocumentId(actorUid)) v2Fail("AUTH_REQUIRED", "unauthenticated");
    if (!input || typeof input !== "object" || Array.isArray(input)) v2Invalid();
    const q = input as Record<string, any>;
    if (
      q.version !== 1 ||
      q.action !== "initializeGovernance" ||
      !isCursorDocumentId(q.tenantId) ||
      !v2Revision(q.expectedRevision) ||
      typeof q.operationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        q.operationId,
      ) ||
      !Array.isArray(q.profileIds) ||
      !q.profileIds.includes("gestor_gabinete") ||
      q.profileIds.some(
        (id: unknown) => typeof id !== "string" || !Object.hasOwn(MANDATO_PROFILES, id),
      ) ||
      new Set(q.profileIds).size !== q.profileIds.length ||
      Object.keys(q).some(
        (k) =>
          ![
            "version",
            "action",
            "tenantId",
            "expectedRevision",
            "operationId",
            "profileIds",
          ].includes(k),
      )
    )
      v2Invalid();
    const operationId = q.operationId.toLowerCase(),
      profileIds = [...q.profileIds].sort(),
      requestHash = hash([q.tenantId, q.expectedRevision, profileIds]);
    return await db.runTransaction(async (tx) => {
      const actor = (await tx.get(db.doc(`users/${actorUid}`))).data();
      if (
        actor?.active !== true ||
        actor.role !== "admin" ||
        actor.platformRole !== "platform_admin" ||
        (actor.accessScope && actor.accessScope !== "full")
      )
        v2Fail("ACTION_FORBIDDEN", "permission-denied");
      const tenantRef = db.doc(`tenants/${q.tenantId}`),
        root = db.doc(`mandatoGovernance/${q.tenantId}`),
        op = db.doc(`mandatoActivation/v1/provisioning/${hash([actorUid, operationId])}`);
      const [tenant, guard, receipt] = await tx.getAll(tenantRef, root, op),
        saved = receipt.data();
      if (saved) {
        if (saved.requestHash !== requestHash || saved.actorUid !== actorUid)
          v2Fail("IDEMPOTENCY_CONFLICT", "aborted");
        return saved.result;
      }
      const uid = tenant.get("ownerUserId");
      if (
        tenant.get("status") !== "onboarding" ||
        tenant.get("systemMode") !== "mandate" ||
        !isCursorDocumentId(uid) ||
        uid === actorUid ||
        guard.exists
      )
        v2Fail("INITIAL_GOVERNANCE_UNAVAILABLE");
      if (tenant.get("revision") !== q.expectedRevision) v2Fail("REVISION_CONFLICT", "aborted");
      if (
        !(await tx.get(db.collection("users").where("tenantId", "==", q.tenantId).limit(1))).empty
      )
        v2Fail("INITIAL_GOVERNANCE_UNAVAILABLE");
      const user = db.doc(`users/${uid}`),
        [bound, current] = await tx.getAll(db.doc(`mandatoActivation/v1/bindings/${uid}`), user);
      if (
        bound.get("tenantId") !== q.tenantId ||
        bound.get("status") !== "onboarding" ||
        current.exists
      )
        v2Fail("MEMBERSHIP_ALREADY_BOUND");
      const inviteId = bound.get("invitationId");
      if (!isCursorDocumentId(inviteId)) v2Fail("INITIAL_GOVERNANCE_UNAVAILABLE");
      const invite = await tx.get(db.doc(`mandatoActivation/v1/invitations/${inviteId}`));
      if (invite.get("state") !== "accepted" || invite.get("tenantId") !== q.tenantId)
        v2Fail("INITIAL_GOVERNANCE_UNAVAILABLE");
      const revision = q.expectedRevision + 1;
      if (!v2Revision(revision)) v2Fail("POLICY_UNAVAILABLE");
      const now = Timestamp.now(),
        result = { version: 1, operationId, status: "completed", resourceId: q.tenantId, revision };
      tx.create(user, {
        tenantId: q.tenantId,
        active: true,
        onboardingOnly: true,
        role: "admin",
        accessScope: "full",
        platformRole: null,
        policyVersion: 1,
        revision: 1,
        profileIds,
        name: "Responsável do gabinete",
        createdAt: now,
      });
      tx.create(root, { policyVersion: 1, state: "ready", managerCount: 1, revision: 1 });
      tx.update(tenantRef, { revision, updatedAt: now });
      tx.create(op, { actorUid, requestHash, result, createdAt: now });
      tx.create(
        db.doc(
          `mandatoActivation/v1/onboardingAudit/${hash(["initialize", operationId, actorUid])}`,
        ),
        {
          action: q.action,
          tenantId: q.tenantId,
          actorHash: hash(actorUid),
          profileIds,
          createdAt: now,
        },
      );
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    v2Fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
