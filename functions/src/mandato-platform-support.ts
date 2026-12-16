import { assertIamPlatformGrant, type IamPlatformProof } from "./mandato-platform-iam-admin";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { isCursorDocumentId } from "./mandato-page-cursor";

type Data = Record<string, any>;
const root = "mandatoPlatformSupport/v1";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const denied = (reason: string, code: ConstructorParameters<typeof HttpsError>[0] = "failed-precondition"): never => {
  throw new HttpsError(code, "Não foi possível concluir o acesso temporário de suporte.", { reason });
};

function parseCreate(input: unknown, allowedPermissions: ReadonlySet<string>) {
  if (!input || typeof input !== "object" || Array.isArray(input)) denied("INVALID_REQUEST", "invalid-argument");
  const q = input as Data;
  if (Object.keys(q).some(key => !["version", "action", "operationId", "tenantId", "permissionIds", "justification", "expiresInMinutes"].includes(key)) ||
      q.version !== 1 || q.action !== "createSupportSession" || typeof q.operationId !== "string" || !uuid.test(q.operationId) ||
      !isCursorDocumentId(q.tenantId) || !Array.isArray(q.permissionIds) || q.permissionIds.length < 1 || q.permissionIds.length > 100 ||
      q.permissionIds.some((id: unknown) => typeof id !== "string" || !allowedPermissions.has(id)) ||
      new Set(q.permissionIds).size !== q.permissionIds.length ||
      typeof q.justification !== "string" || q.justification.trim().length < 20 || q.justification.trim().length > 500 ||
      ![15, 30, 60].includes(q.expiresInMinutes)) denied("INVALID_REQUEST", "invalid-argument");
  return { ...q, permissionIds: [...q.permissionIds].sort(), justification: q.justification.trim() } as {
    version: 1; action: "createSupportSession"; operationId: string; tenantId: string;
    permissionIds: string[]; justification: string; expiresInMinutes: 15 | 30 | 60;
  };
}

function platformAdmin(profile: Data | undefined) {
  return profile?.active === true && profile.role === "admin" && profile.platformRole === "platform_admin" &&
    (profile.accessScope === undefined || profile.accessScope === "full");
}

export async function createMandatoSupportSession(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: { key: Uint8Array; allowedPermissions: ReadonlySet<string>; iamProof?: IamPlatformProof },
) {
  if (!isCursorDocumentId(uid)) denied("AUTH_REQUIRED", "unauthenticated");
  if (!(options.key instanceof Uint8Array) || options.key.byteLength < 32) denied("POLICY_UNAVAILABLE");
  const q = parseCreate(input, options.allowedPermissions);
  const token = createHmac("sha256", options.key).update(JSON.stringify(["platform-support-session.v1", uid, q.operationId, q.tenantId])).digest("base64url");
  const tokenHash = digest(token);
  const sessionRef = db.doc(`${root}/sessions/${tokenHash}`);
  const operationRef = db.doc(`${root}/operators/${uid}/operations/${q.operationId}`);
  const actorRef = db.doc(`${root}/operators/${uid}`);
  const auditRef = db.doc(`${root}/audit/${randomUUID()}`);
  const requestHash = digest(JSON.stringify([q.tenantId, q.permissionIds, q.justification, q.expiresInMinutes]));
  const now = Date.now();
  const expiresAt = new Date(now + q.expiresInMinutes * 60_000);

  return db.runTransaction(async tx => {
    const [userSnapshot, tenantSnapshot, guardSnapshot, operationSnapshot, actorSnapshot] = await tx.getAll(
      db.doc(`users/${uid}`), db.doc(`tenants/${q.tenantId}`), db.doc(`mandatoGovernance/${q.tenantId}`), operationRef, actorRef,
    );
    if (options.iamProof) await assertIamPlatformGrant(db, tx, uid!, options.iamProof);
    else if (!platformAdmin(userSnapshot.data())) denied("ACTION_FORBIDDEN", "permission-denied");
    const prior = operationSnapshot.data();
    if (operationSnapshot.exists) {
      if (prior?.requestHash !== requestHash || prior?.sessionHash !== tokenHash) denied("IDEMPOTENCY_CONFLICT", "already-exists");
      const existing = await tx.get(sessionRef);
      const current = existing.data();
      const expiresAtMillis = current?.expiresAt?.toMillis?.();
      if (!existing.exists || current?.state !== "active" || (options.iamProof && current?.authority !== "iam-v1") || !Number.isSafeInteger(expiresAtMillis) || expiresAtMillis <= now)
        denied("SESSION_UNAVAILABLE");
      return { version: 1, operationId: q.operationId, status: "completed", sessionId: tokenHash, tenantId: q.tenantId, expiresAt: current?.expiresAt?.toDate?.().toISOString(), supportToken: token };
    }
    const tenant = tenantSnapshot.data();
    const guard = guardSnapshot.data();
    if (tenant?.status !== "active" || tenant.systemMode !== "mandate") denied("TENANT_UNAVAILABLE");
    if (!guard) return denied("POLICY_UNAVAILABLE");
    if (guard.policyVersion !== 2 || guard.catalogVersion !== 2 || guard.state !== "ready" ||
        guard.legacyConverged !== true || !Array.isArray(guard.delegablePermissionIds) ||
        q.permissionIds.some(id => !guard.delegablePermissionIds.includes(id))) denied("PERMISSION_UNAVAILABLE");
    const previousHash = actorSnapshot.data()?.activeSessionHash;
    let previousRef: FirebaseFirestore.DocumentReference | undefined;
    let previousSnapshot: FirebaseFirestore.DocumentSnapshot | undefined;
    if (typeof previousHash === "string" && previousHash !== tokenHash) {
      previousRef = db.doc(`${root}/sessions/${previousHash}`);
      previousSnapshot = await tx.get(previousRef);
    }
    if (previousRef && previousSnapshot?.exists && previousSnapshot.data()?.state === "active")
      tx.update(previousRef, { state: "revoked", revokedAt: FieldValue.serverTimestamp(), revokeReason: "replaced" });
    tx.create(sessionRef, {
      version: 1,
      actorUid: uid,
      ...(options.iamProof ? { authority: "iam-v1" } : {}),
      tenantId: q.tenantId,
      permissionIds: q.permissionIds,
      justification: q.justification,
      state: "active",
      createdAt: FieldValue.serverTimestamp(),
      expiresAt,
      operationId: q.operationId,
      accessCount: 0,
    });
    tx.set(actorRef, { activeSessionHash: tokenHash, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.create(operationRef, { requestHash, sessionHash: tokenHash, createdAt: FieldValue.serverTimestamp() });
    tx.create(auditRef, {
      actorUid: uid,
      tenantId: q.tenantId,
      sessionHash: tokenHash,
      event: "support-session-created",
      permissionIds: q.permissionIds,
      justification: q.justification,
      expiresAt,
      occurredAt: FieldValue.serverTimestamp(),
    });
    return { version: 1, operationId: q.operationId, status: "completed", sessionId: tokenHash, tenantId: q.tenantId, expiresAt: expiresAt.toISOString(), supportToken: token };
  });
}

export async function listMandatoSupportPermissions(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  catalog: ReadonlyArray<{ id: string; areaId: string; label: string }>,
  supportedPermissions: ReadonlySet<string>,
  iamProof?: IamPlatformProof,
) {
  if (!isCursorDocumentId(uid)) denied("AUTH_REQUIRED", "unauthenticated");
  if (!input || typeof input !== "object" || Array.isArray(input)) denied("INVALID_REQUEST", "invalid-argument");
  const q = input as Data;
  if (Object.keys(q).some(key => !["version", "action", "tenantId"].includes(key)) ||
      q.version !== 1 || q.action !== "listSupportPermissions" || !isCursorDocumentId(q.tenantId)) denied("INVALID_REQUEST", "invalid-argument");
  return db.runTransaction(async tx => {
    const [userSnapshot, tenantSnapshot, guardSnapshot] = await tx.getAll(
      db.doc(`users/${uid}`), db.doc(`tenants/${q.tenantId}`), db.doc(`mandatoGovernance/${q.tenantId}`),
    );
    if (iamProof) await assertIamPlatformGrant(db, tx, uid!, iamProof);
  else if (!platformAdmin(userSnapshot.data())) denied("ACTION_FORBIDDEN", "permission-denied");
    const tenant = tenantSnapshot.data(), guard = guardSnapshot.data();
    if (tenant?.status !== "active" || tenant.systemMode !== "mandate") denied("TENANT_UNAVAILABLE");
    if (!guard) return denied("POLICY_UNAVAILABLE");
    if (guard.policyVersion !== 2 || guard.catalogVersion !== 2 || guard.state !== "ready" ||
        guard.legacyConverged !== true || !Array.isArray(guard.delegablePermissionIds)) denied("POLICY_UNAVAILABLE");
    const delegable = new Set(guard.delegablePermissionIds);
    return { version: 1, tenantId: q.tenantId, items: catalog.filter(item => delegable.has(item.id) && supportedPermissions.has(item.id)) };
  });
}

export async function revokeMandatoSupportSession(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  iamProof?: IamPlatformProof,
) {
  if (!isCursorDocumentId(uid)) denied("AUTH_REQUIRED", "unauthenticated");
  if (!input || typeof input !== "object" || Array.isArray(input)) denied("INVALID_REQUEST", "invalid-argument");
  const q = input as Data;
  if (Object.keys(q).some(key => !["version", "action", "operationId", "supportToken"].includes(key)) ||
      q.version !== 1 || q.action !== "revokeSupportSession" || typeof q.operationId !== "string" || !uuid.test(q.operationId) ||
      typeof q.supportToken !== "string" || !tokenPattern.test(q.supportToken)) denied("INVALID_REQUEST", "invalid-argument");
  const tokenHash = digest(q.supportToken);
  const sessionRef = db.doc(`${root}/sessions/${tokenHash}`);
  const operationRef = db.doc(`${root}/operators/${uid}/operations/${q.operationId}`);
  const actorRef = db.doc(`${root}/operators/${uid}`);
  const auditRef = db.doc(`${root}/audit/${randomUUID()}`);
  return db.runTransaction(async tx => {
    const [userSnapshot, sessionSnapshot, operationSnapshot, actorSnapshot] = await tx.getAll(
      db.doc(`users/${uid}`), sessionRef, operationRef, actorRef,
    );
    if (iamProof) await assertIamPlatformGrant(db, tx, uid!, iamProof);
    else if (!platformAdmin(userSnapshot.data())) denied("ACTION_FORBIDDEN", "permission-denied");
    if (operationSnapshot.exists) {
      if (operationSnapshot.data()?.sessionHash !== tokenHash) denied("IDEMPOTENCY_CONFLICT", "already-exists");
      return { version: 1, operationId: q.operationId, status: "completed", sessionId: tokenHash, state: "revoked" };
    }
    const session = sessionSnapshot.data();
    if (!sessionSnapshot.exists || !session || session.actorUid !== uid) return denied("SESSION_UNAVAILABLE");
    if (session.state === "active") tx.update(sessionRef, { state: "revoked", revokedAt: FieldValue.serverTimestamp() });
    if (actorSnapshot.data()?.activeSessionHash === tokenHash) tx.update(actorRef, { activeSessionHash: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
    tx.create(operationRef, { sessionHash: tokenHash, createdAt: FieldValue.serverTimestamp() });
    tx.create(auditRef, {
      actorUid: uid,
      tenantId: session.tenantId,
      sessionHash: tokenHash,
      event: "support-session-revoked",
      permissionIds: session.permissionIds,
      justification: session.justification,
      occurredAt: FieldValue.serverTimestamp(),
    });
    return { version: 1, operationId: q.operationId, status: "completed", sessionId: tokenHash, state: "revoked" };
  });
}

export async function readMandatoSupportSession(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  supportToken: unknown,
  tenantId: string | undefined,
  operation: string,
  iamProof?: IamPlatformProof,
) {
  if (!isCursorDocumentId(uid)) denied("AUTH_REQUIRED", "unauthenticated");
  if (typeof supportToken !== "string" || !tokenPattern.test(supportToken)) return denied("SESSION_UNAVAILABLE", "permission-denied");
  const tokenHash = digest(supportToken);
  const sessionRef = db.doc(`${root}/sessions/${tokenHash}`);
  const actorRef = db.doc(`${root}/operators/${uid}`);
  const [userSnapshot, sessionSnapshot, actorSnapshot] = await tx.getAll(db.doc(`users/${uid}`), sessionRef, actorRef);
  if (iamProof) await assertIamPlatformGrant(db, tx, uid!, iamProof);
  else if (!platformAdmin(userSnapshot.data())) denied("ACTION_FORBIDDEN", "permission-denied");
  const session = sessionSnapshot.data();
  if (!sessionSnapshot.exists || !session || session.actorUid !== uid || (iamProof && session.authority !== "iam-v1")) return denied("SESSION_UNAVAILABLE", "permission-denied");
  const expiresAtMillis = session.expiresAt?.toMillis?.();
  if (!isCursorDocumentId(session.tenantId) || (tenantId !== undefined && session.tenantId !== tenantId) ||
      session.state !== "active" || !Number.isSafeInteger(expiresAtMillis) || expiresAtMillis <= Date.now() ||
      actorSnapshot.data()?.activeSessionHash !== tokenHash) denied("SESSION_UNAVAILABLE", "permission-denied");
  if (!Array.isArray(session.permissionIds)) denied("POLICY_UNAVAILABLE");
  // Keep this helper read-only: callers still have policy and resource reads to
  // perform in the same transaction. Structured logs capture each authorized
  // attempt without violating Firestore's all-reads-before-writes rule.
  logger.info("platform-support-operation-attempt", {
    actorUid: uid,
    tenantId: session.tenantId,
    sessionHash: tokenHash,
    operation: typeof operation === "string" ? operation.slice(0, 80) : "unknown",
    permissionIds: session.permissionIds,
  });
  return { tenantId: session.tenantId as string, permissionIds: session.permissionIds as string[], sessionHash: tokenHash };
}
