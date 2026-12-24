import { createHash, createHmac } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import {
  readMandatoV2Context,
  isMandatoPlanAdministrator,
  v2ReadMember,
  v2ReadProfile,
  v2ProfileIds,
  v2Revision,
  v2Fail,
  v2Invalid,
  type V2Data,
} from "./mandato-policy-v2";
import { isCursorDocumentId } from "./mandato-page-cursor";

type Actor = { uid: string; email?: string; emailVerified?: boolean };
type Options = {
  enabled?: boolean;
  umbrellaEnabled?: boolean;
  tokenKey?: Uint8Array;
  loadTokenKey?: () => Promise<Uint8Array>;
};
type Context = Awaited<ReturnType<typeof readMandatoV2Context>>;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const permission = (action: string) =>
  action === "setMemberActive" ? "gabinete.equipe.update" : "gabinete.equipe.invite";
const fields: Record<string, string[]> = {
  createInvitation: [
    "recipient",
    "profileIds",
    "expiresAt",
    "operationId",
    "expectedPolicyRevision",
  ],
  reissueInvitation: [
    "invitationId",
    "expectedRevision",
    "expiresAt",
    "operationId",
    "expectedPolicyRevision",
  ],
  revokeInvitation: ["invitationId", "expectedRevision", "operationId", "expectedPolicyRevision"],
  getInvitation: ["invitationId"],
  acceptInvitation: ["token", "operationId"],
  inspectMembershipOperation: ["operationId"],
  setMemberActive: ["uid", "active", "expectedRevision", "operationId", "expectedPolicyRevision"],
};
function email(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    v2Invalid();
  return (value as string).trim().toLowerCase();
}
function expiry(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  )
    v2Invalid();
  return Timestamp.fromDate(new Date(value as string));
}
const recipient = (key: Uint8Array, value: string) =>
  createHmac("sha256", key)
    .update(JSON.stringify(["membership.recipient.v2", value]))
    .digest("hex");
const token = (key: Uint8Array, tenant: string, id: string, row: V2Data) =>
  createHmac("sha256", key)
    .update(
      JSON.stringify([
        "membership.invitation.v2",
        tenant,
        id,
        row.revision,
        row.expiresAt.toMillis(),
        row.recipientHash,
      ]),
    )
    .digest("base64url");
const keyHash = (key: Uint8Array) => hash(Buffer.from(key).toString("base64url"));
function summary(id: string, row: V2Data) {
  return {
    version: 2,
    invitationId: id,
    revision: row.revision,
    profileIds: row.profileIds,
    state:
      row.state === "pending" && row.expiresAt.toMillis() <= Date.now() ? "expired" : row.state,
    expiresAt: row.expiresAt.toDate().toISOString(),
  };
}
function readInvite(row: V2Data | undefined, tenant: string): V2Data {
  if (
    !row ||
    row.schemaVersion !== 2 ||
    row.tenantId !== tenant ||
    !isCursorDocumentId(row.issuerUid) ||
    !v2Revision(row.revision) ||
    row.revision < 1 ||
    !["pending", "accepted", "revoked"].includes(row.state) ||
    !(row.expiresAt instanceof Timestamp) ||
    !/^[a-f0-9]{64}$/.test(row.recipientHash) ||
    !/^[a-f0-9]{64}$/.test(row.keyHash) ||
    !/^[a-f0-9]{64}$/.test(row.tokenHash) ||
    !Array.isArray(row.profiles)
  )
    v2Fail("POLICY_UNAVAILABLE");
  const ids = v2ProfileIds(row.profileIds);
  if (
    JSON.stringify(ids) !== JSON.stringify(row.profileIds) ||
    row.profiles.length !== ids.length ||
    row.profiles.some(
      (p: V2Data, i: number) => p.id !== ids[i] || !v2Revision(p.revision) || p.revision < 1,
    )
  )
    v2Fail("POLICY_UNAVAILABLE");
  return row;
}
async function profiles(tx: Transaction, c: Context, ids: string[], expected?: V2Data[]) {
  const docs = ids.length ? await tx.getAll(...ids.map((id) => c.profiles.doc(id))) : [];
  return docs.map((doc, i) => {
    const p = v2ReadProfile(ids[i], doc.data(), c.tenantId);
    if (p.status !== "active" || !c.canDelegate(p.permissionIds))
      v2Fail("ACTION_FORBIDDEN", "permission-denied");
    if (expected && expected[i]?.revision !== p.revision) v2Fail("INVITATION_PROFILE_CHANGED");
    return { id: ids[i], revision: p.revision };
  });
}
function authorize(c: Context, action: string, active?: boolean) {
  c.assert(
    action === "setMemberActive"
      ? active
        ? "gabinete.equipe.update"
        : "gabinete.equipe.deactivate"
      : permission(action),
  );
  if (["createInvitation", "reissueInvitation"].includes(action))
    c.assert("gabinete.perfis.assign");
}
function receipt(row: V2Data, uid: string, operationId: string) {
  const r = row.result;
  if (
    row.actorUid !== uid ||
    !Object.hasOwn(fields, row.action) ||
    !r ||
    r.version !== 2 ||
    r.operationId !== operationId ||
    r.status !== "completed" ||
    !isCursorDocumentId(r.resourceId) ||
    !v2Revision(r.revision) ||
    r.revision < 1 ||
    !v2Revision(r.policyRevision) ||
    r.policyRevision < 1 ||
    !isCursorDocumentId(row.tenantId) ||
    !/^[a-f0-9]{64}$/.test(row.requestHash) ||
    !(row.completedAt instanceof Timestamp)
  )
    v2Fail("POLICY_UNAVAILABLE");
  return r;
}
/** Invitations bind an already authenticated, verified email. No Auth creation, deletion or messaging occurs here. */
export async function handleMandatoMembershipV2(
  db: Firestore,
  actor: Actor | undefined,
  input: unknown,
  options: Options = {},
) {
  if (!options.enabled) v2Fail("POLICY_UNAVAILABLE");
  assertCredentialFirestoreProject(db);
  try {
    if (!actor || !isCursorDocumentId(actor.uid)) v2Fail("AUTH_REQUIRED", "unauthenticated");
    if (!input || typeof input !== "object" || Array.isArray(input)) v2Invalid();
    const q = { ...(input as V2Data) };
    const umbrellaToken = q.umbrellaToken;
    if (umbrellaToken !== undefined && (!options.umbrellaEnabled || q.action === "acceptInvitation" || typeof umbrellaToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(umbrellaToken))) v2Fail("ACTION_FORBIDDEN", "permission-denied");
    delete q.umbrellaToken;
    const context = umbrellaToken === undefined ? undefined : { token: umbrellaToken, operation: q.action, umbrella: true };
    if (
      q.version !== 2 ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k))
    )
      v2Invalid();
    if (q.operationId !== undefined) {
      if (typeof q.operationId !== "string" || !uuid.test(q.operationId)) v2Invalid();
      q.operationId = q.operationId.toLowerCase();
    }
    if (q.invitationId !== undefined && !isCursorDocumentId(q.invitationId)) v2Invalid();
    if (
      [
        "createInvitation",
        "reissueInvitation",
        "revokeInvitation",
        "setMemberActive",
        "acceptInvitation",
        "inspectMembershipOperation",
      ].includes(q.action) &&
      !q.operationId
    )
      v2Invalid();
    if (
      ["reissueInvitation", "revokeInvitation", "getInvitation"].includes(q.action) &&
      !q.invitationId
    )
      v2Invalid();
    if (
      ["reissueInvitation", "revokeInvitation", "setMemberActive"].includes(q.action) &&
      !v2Revision(q.expectedRevision)
    )
      v2Invalid();
    if (
      ["createInvitation", "reissueInvitation", "revokeInvitation", "setMemberActive"].includes(
        q.action,
      ) &&
      !v2Revision(q.expectedPolicyRevision)
    )
      v2Invalid();
    if (
      q.action === "setMemberActive" &&
      (!isCursorDocumentId(q.uid) || typeof q.active !== "boolean")
    )
      v2Invalid();
    let key: Uint8Array | undefined;
    if (["createInvitation", "reissueInvitation", "acceptInvitation"].includes(q.action)) {
      key = options.tokenKey ?? (await options.loadTokenKey?.());
      if (!(key instanceof Uint8Array) || key.byteLength !== 32) v2Fail("POLICY_UNAVAILABLE");
    }
    if (q.action === "createInvitation") {
      q.recipientHash = recipient(key!, email(q.recipient));
      delete q.recipient;
      q.profileIds = v2ProfileIds(q.profileIds);
      q.expiresAt = expiry(q.expiresAt);
    }
    if (q.action === "reissueInvitation") q.expiresAt = expiry(q.expiresAt);
    if (
      q.action === "acceptInvitation" &&
      (typeof q.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(q.token))
    )
      v2Invalid();
    const requestHash = hash(
      Object.keys(q)
        .sort()
        .map((k) => [k, q[k] instanceof Timestamp ? q[k].toMillis() : q[k]]),
    );
    return await db.runTransaction(async (tx) => {
      const op = db.doc(
          `mandatoMembershipOperators/${actor.uid}/operations/${q.operationId ?? "read"}`,
        ),
        saved = (q.operationId ? await tx.get(op) : undefined)?.data();
      if (q.action === "inspectMembershipOperation" && saved) {
        const r = receipt(saved, actor.uid, q.operationId),
          c = await readMandatoV2Context(db, tx, actor.uid, context);
        if (c.tenantId !== saved.tenantId) v2Fail("ACTION_FORBIDDEN", "permission-denied");
        if (saved.action !== "acceptInvitation") authorize(c, saved.action, saved.active);
        return r;
      }
      if (saved) {
        if (saved.requestHash !== requestHash || saved.action !== q.action)
          v2Fail("IDEMPOTENCY_CONFLICT", "aborted");
        const r = receipt(saved, actor.uid, q.operationId),
          c = await readMandatoV2Context(db, tx, actor.uid, context);
        if (c.tenantId !== saved.tenantId) v2Fail("ACTION_FORBIDDEN", "permission-denied");
        if (saved.action !== "acceptInvitation") authorize(c, saved.action, saved.active);
        if (["createInvitation", "reissueInvitation"].includes(q.action)) {
          const row = readInvite(
            (await tx.get(c.root.collection("v2Invitations").doc(r.resourceId))).data(),
            c.tenantId,
          );
          if (
            row.state !== "pending" ||
            row.revision !== r.revision ||
            row.keyHash !== keyHash(key!) ||
            row.expiresAt.toMillis() <= Date.now()
          )
            return r;
          return { ...r, token: token(key!, c.tenantId, r.resourceId, row) };
        }
        return r;
      }
      if (q.action === "acceptInvitation") {
        if (actor.emailVerified !== true || !actor.email)
          v2Fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
        const index = (await tx.get(db.doc(`mandatoMembershipTokens/${hash(q.token)}`))).data();
        if (
          !index ||
          !isCursorDocumentId(index.tenantId) ||
          !isCursorDocumentId(index.invitationId)
        )
          v2Fail("INVITATION_UNAVAILABLE");
        const ref = db.doc(
            `mandatoGovernance/${index.tenantId}/v2Invitations/${index.invitationId}`,
          ),
          row = readInvite((await tx.get(ref)).data(), index.tenantId);
        if (
          row.state !== "pending" ||
          row.expiresAt.toMillis() <= Date.now() ||
          row.keyHash !== keyHash(key!) ||
          row.tokenHash !== hash(q.token)
        )
          v2Fail("INVITATION_UNAVAILABLE");
        if (row.recipientHash !== recipient(key!, email(actor.email)))
          v2Fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
        if (row.issuerUid === actor.uid) v2Fail("SELF_ESCALATION", "permission-denied");
        if (row.umbrellaBinding && !options.umbrellaEnabled) v2Fail("INVITATION_UNAVAILABLE");
        const c = await readMandatoV2Context(db, tx, row.issuerUid, row.umbrellaBinding ? { token: undefined, operation: "acceptInvitation", umbrellaBinding: row.umbrellaBinding } : undefined);
        authorize(c, "createInvitation");
        if (c.tenantId !== index.tenantId) v2Fail("POLICY_UNAVAILABLE");
        await profiles(tx, c, row.profileIds, row.profiles);
        const member = db.doc(`users/${actor.uid}`);
        if ((await tx.get(member)).exists)
          v2Fail("MEMBERSHIP_ALREADY_BOUND", "failed-precondition");
        const now = Timestamp.now(),
          generation = c.guard.policyRevision + 1,
          result = {
            version: 2,
            operationId: q.operationId,
            status: "completed",
            resourceId: actor.uid,
            revision: 1,
            policyRevision: generation,
          };
        if (
          !v2Revision(generation) ||
          !v2Revision(c.guard.revision + 1) ||
          !v2Revision(row.revision + 1) ||
          !Number.isSafeInteger(
            c.guard.managerCount + (row.profileIds.includes("gestor_gabinete") ? 1 : 0),
          )
        )
          v2Fail("POLICY_UNAVAILABLE");
        tx.create(member, {
          tenantId: c.tenantId,
          governanceTenantId: c.tenantId,
          active: true,
          role: "admin",
          accessScope: "full",
          platformRole: null,
          policyVersion: 2,
          revision: 1,
          profileIds: row.profileIds,
          name: "Membro",
          createdAt: now,
        });
        tx.update(ref, {
          state: "accepted",
          acceptedUid: actor.uid,
          acceptedAt: now,
          revision: row.revision + 1,
        });
        tx.update(c.root, {
          policyRevision: generation,
          revision: c.guard.revision + 1,
          managerCount: c.guard.managerCount + (row.profileIds.includes("gestor_gabinete") ? 1 : 0),
        });
        tx.create(op, {
          tenantId: c.tenantId,
          actorUid: actor.uid,
          action: q.action,
          requestHash,
          result,
          completedAt: now,
        });
        tx.create(c.root.collection("v2Audit").doc(hash([actor.uid, q.operationId])), {
          action: q.action,
          actorHash: hash(actor.uid),
          resourceHash: hash(actor.uid),
          createdAt: now,
        });
        return result;
      }
      const c = await readMandatoV2Context(db, tx, actor.uid, context);
      if (q.action === "inspectMembershipOperation")
        return { version: 2, operationId: q.operationId, status: "unknown" };
      if (q.action === "getInvitation") {
        c.assert("gabinete.equipe.read");
        const row = readInvite(
          (await tx.get(c.root.collection("v2Invitations").doc(q.invitationId))).data(),
          c.tenantId,
        );
        return summary(q.invitationId, row);
      }
      authorize(c, q.action, q.active);
      if (c.guard.policyRevision !== q.expectedPolicyRevision)
        v2Fail("REVISION_CONFLICT", "aborted");
      if (
        q.expiresAt &&
        (q.expiresAt.toMillis() <= Date.now() || q.expiresAt.toMillis() > Date.now() + 7 * 86400000)
      )
        v2Invalid();
      const now = Timestamp.now();
      let id: string, revision: number, changes: () => void, exposeToken: string | undefined;
      let managerDelta = 0;
      if (q.action === "setMemberActive") {
        const selfPlanAdministrator = q.uid === actor.uid &&
          (await isMandatoPlanAdministrator(db, tx, c));
        if (q.uid === actor.uid && !selfPlanAdministrator)
          v2Fail("SELF_ESCALATION", "permission-denied");
        const ref = db.doc(`users/${q.uid}`),
          row = v2ReadMember(q.uid, (await tx.get(ref)).data(), c.tenantId);
        if (row.platformRole === "platform_admin" && !selfPlanAdministrator)
          v2Fail("ACTION_FORBIDDEN", "permission-denied");
        if (row.revision !== q.expectedRevision) v2Fail("REVISION_CONFLICT", "aborted");
        if (q.active) await profiles(tx, c, row.profileIds);
        if (row.profileIds.includes("gestor_gabinete") && row.active !== q.active) {
          managerDelta = q.active ? 1 : -1;
          if (!q.active) {
            const peers = await tx.get(
              db
                .collection("users")
                .where("tenantId", "==", c.tenantId)
                .where("policyVersion", "==", 2)
                .where("active", "==", true)
                .where("profileIds", "array-contains", "gestor_gabinete")
                .limit(2),
            );
            const others = peers.docs.filter((d) => d.id !== q.uid);
            for (const d of others) v2ReadMember(d.id, d.data(), c.tenantId);
            if (c.guard.managerCount <= 1 || !others.length) v2Fail("LAST_MANAGER");
          }
        }
        id = q.uid;
        revision = row.revision + 1;
        changes = () => tx.update(ref, { active: q.active, revision, updatedAt: now });
      } else {
        id = q.action === "createInvitation" ? hash([actor.uid, q.operationId]) : q.invitationId;
        const ref = c.root.collection("v2Invitations").doc(id),
          old = (await tx.get(ref)).data();
        let row: V2Data;
        if (q.action === "createInvitation") {
          if (old) v2Fail("IDEMPOTENCY_CONFLICT", "aborted");
          const refs = await profiles(tx, c, q.profileIds);
          const pending = await tx.get(
            c.root
              .collection("v2Invitations")
              .where("state", "==", "pending")
              .where("expiresAt", ">", now)
              .limit(200),
          );
          if (pending.size >= 200) v2Fail("INVITATION_LIMIT", "resource-exhausted");
          row = {
            schemaVersion: 2,
            tenantId: c.tenantId,
            issuerUid: actor.uid,
            ...(c.umbrellaBinding ? { umbrellaBinding: c.umbrellaBinding } : {}),
            profileIds: q.profileIds,
            profiles: refs,
            recipientHash: q.recipientHash,
            state: "pending",
            revision: 1,
            expiresAt: q.expiresAt,
            keyHash: keyHash(key!),
            createdAt: now,
          };
        } else {
          row = readInvite(old, c.tenantId);
          if (row.revision !== q.expectedRevision) v2Fail("REVISION_CONFLICT", "aborted");
          if (row.state !== "pending") v2Fail("INVITATION_UNAVAILABLE");
          if (q.action === "reissueInvitation") {
            if (row.issuerUid !== actor.uid) v2Fail("ACTION_FORBIDDEN", "permission-denied");
            row = {
              ...row,
              ...(c.umbrellaBinding ? { umbrellaBinding: c.umbrellaBinding } : {}),
              profiles: await profiles(tx, c, row.profileIds),
              expiresAt: q.expiresAt,
              keyHash: keyHash(key!),
            };
          }
          row = {
            ...row,
            revision: row.revision + 1,
            state: q.action === "revokeInvitation" ? "revoked" : "pending",
          };
        }
        revision = row.revision;
        if (q.action !== "revokeInvitation") {
          exposeToken = token(key!, c.tenantId, id, row);
          row.tokenHash = hash(exposeToken);
        }
        changes = () => {
          tx.set(ref, { ...row, updatedAt: now });
          if (exposeToken)
            tx.set(db.doc(`mandatoMembershipTokens/${hash(exposeToken)}`), {
              tenantId: c.tenantId,
              invitationId: id,
              revision,
            });
        };
      }
      const generation = c.guard.policyRevision + 1;
      if (!v2Revision(generation) || !v2Revision(revision) || !v2Revision(c.guard.revision + 1))
        v2Fail("POLICY_UNAVAILABLE");
      const result = {
        version: 2,
        operationId: q.operationId,
        status: "completed",
        resourceId: id,
        revision,
        policyRevision: generation,
      };
      changes();
      tx.update(c.root, {
        policyRevision: generation,
        revision: c.guard.revision + 1,
        managerCount: c.guard.managerCount + managerDelta,
      });
      tx.create(op, {
        tenantId: c.tenantId,
        actorUid: actor.uid,
        action: q.action,
        active: q.active ?? null,
        requestHash,
        result,
        completedAt: now,
      });
      tx.create(c.root.collection("v2Audit").doc(hash([actor.uid, q.operationId])), {
        action: q.action,
        actorHash: hash(actor.uid),
        resourceHash: hash(id),
        createdAt: now,
      });
      return exposeToken ? { ...result, token: exposeToken } : result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    v2Fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
