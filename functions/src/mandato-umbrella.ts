import { createHash, randomBytes } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { civilDate, effectiveTerms, readMandatoPlanCeiling } from "./mandato-plan-entitlements";
import { effectiveUmbrellaPayer, scheduleUmbrellaPayer } from "./mandato-umbrella-billing";
import { readMandatoV2Context, V2_PERMISSIONS } from "./mandato-policy-v2";
import * as logger from "firebase-functions/logger";

export const UMBRELLA_FEATURE = "umbrella.manage";
export const UMBRELLA_PLAN_FEATURE = Object.freeze({
  id: UMBRELLA_FEATURE,
  areaId: "Guarda-Chuva",
  resource: "umbrella",
  label: "Administrar guarda-chuva parlamentar",
});

type Actor = { uid: string; emailVerified: boolean };
type Data = Record<string, unknown>;
type Payer = "head" | "member";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const days = 86400000;

function fail(
  reason: string,
  code: ConstructorParameters<typeof HttpsError>[0] = "failed-precondition",
): never {
  throw new HttpsError(code, "Não foi possível concluir a operação do guarda-chuva.", { reason });
}
function invalid(): never {
  return fail("INVALID_REQUEST", "invalid-argument");
}
function id(value: unknown): string {
  return isCursorDocumentId(value) ? value : invalid();
}
function record(value: unknown): Data {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Data;
}
function payer(value: unknown): Payer {
  return value === "head" || value === "member" ? value : invalid();
}
function authenticated(actor: Actor | undefined): asserts actor is Actor {
  if (!actor || !isCursorDocumentId(actor.uid))
    fail("AUTH_REQUIRED", "unauthenticated");
}
function token(value: unknown): string {
  return typeof value === "string" && tokenPattern.test(value) ? value : invalid();
}
function operation(value: unknown): string {
  return typeof value === "string" && uuid.test(value) ? value.toLowerCase() : invalid();
}
function revision(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 ? value : invalid();
}
function reason(value: unknown): string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 500
    ? value.trim()
    : invalid();
}

const membership = (db: Firestore, member: string) =>
  db.doc(`mandatoUmbrellaMemberships/${member}`);
const network = (db: Firestore, head: string) => db.doc(`mandatoUmbrellaHeads/${head}`);
const invitation = (db: Firestore, digest: string) =>
  db.doc(`mandatoUmbrellaInvitations/${digest}`);
const contextRef = (db: Firestore, digest: string) => db.doc(`mandatoUmbrellaContexts/${digest}`);
const operationRef = (db: Firestore, uid: string, operationId: string) =>
  db.doc(`mandatoUmbrellaOperations/${uid}/operations/${operationId}`);
const isReserved = (state: unknown) =>
  state === "pending" || state === "active" || state === "suspended";
function lossAfter(terms: unknown, since: number, now: number): "suspend" | "detach" | null {
  if (!Array.isArray(terms) || !Number.isSafeInteger(since)) fail("POLICY_UNAVAILABLE");
  const start = civilDate(since).slice(0, 7),
    end = civilDate(now).slice(0, 7);
  const losses = terms.filter(
    (term) =>
      term.effectiveCompetence > start &&
      term.effectiveCompetence <= end &&
      ["suspend", "detach"].includes(term.umbrellaLossPolicy),
  );
  return losses.some((term) => term.umbrellaLossPolicy === "detach")
    ? "detach"
    : losses.length
      ? "suspend"
      : null;
}

async function administrator(db: Firestore, tx: Transaction, uid: string) {
  const c = await readMandatoV2Context(db, tx, uid);
  if (!c.member.profileIds.includes("gestor_gabinete"))
    fail("PERMISSION_DENIED", "permission-denied");
  const tenant = (await tx.get(db.doc(`tenants/${c.tenantId}`))).data();
  if (!tenant || tenant.platformBillingVersion !== 1)
    fail("PERMISSION_DENIED", "permission-denied");
  return { ...c, tenant };
}
export async function authorizeUmbrellaHead(db: Firestore, tx: Transaction, uid: string) {
  const c = await administrator(db, tx, uid);
  const [ceiling, ownMembership] = await Promise.all([
    readMandatoPlanCeiling(db, tx, c.tenantId, c.tenant),
    tx.get(membership(db, c.tenantId)),
  ]);
  if (!ceiling?.has(UMBRELLA_FEATURE) || isReserved(ownMembership.get("status")))
    fail("PERMISSION_DENIED", "permission-denied");
  return c;
}

/** C10 writes this reservation in the same transaction as the new deployment. */
export async function prepareNewUmbrellaDeployment(
  db: Firestore,
  tx: Transaction,
  uid: string,
  memberId: string,
  name: string,
  responsibility: Payer,
  tokenHash: string,
  expiresAt: number,
  now: number,
) {
  const c = await authorizeUmbrellaHead(db, tx, uid);
  const ref = membership(db, memberId),
    root = network(db, c.tenantId);
  const [existing, rootDoc, memberRoot] = await tx.getAll(ref, root, network(db, memberId));
  const count = rootDoc.get("memberCount") ?? 0;
  if (
    existing.exists ||
    memberRoot.exists ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count >= 100 ||
    (rootDoc.exists && rootDoc.get("headTenantId") !== c.tenantId)
  )
    fail("CONFLICT", "aborted");
  return () => {
    tx.create(ref, {
      headTenantId: c.tenantId,
      memberTenantId: memberId,
      memberName: name,
      issuerUid: uid,
      status: "pending",
      payer: responsibility,
      revision: 1,
      invitationHash: tokenHash,
      invitationExpiresAt: expiresAt,
      newDeployment: true,
      updatedAt: now,
    });
    tx.set(root, { headTenantId: c.tenantId, memberCount: count + 1, updatedAt: now });
    tx.create(ref.collection("audit").doc(tokenHash), {
      action: "inviteNew",
      actorUid: uid,
      headTenantId: c.tenantId,
      memberTenantId: memberId,
      at: now,
    });
  };
}

export async function prepareUmbrellaReissue(
  db: Firestore,
  tx: Transaction,
  uid: string,
  memberId: string,
  previousTokenHash: string,
  expectedRevision: number | undefined,
  nextTokenHash: string,
  expiresAt: number,
  now: number,
) {
  const ref = membership(db, memberId),
    row = (await tx.get(ref)).data();
  if (
    !row ||
    row.newDeployment !== true ||
    row.status !== "pending" ||
    row.invitationHash !== previousTokenHash
  )
    fail("INVITATION_UNAVAILABLE", "permission-denied");
  if (expectedRevision !== undefined) {
    const c = await authorizeUmbrellaHead(db, tx, uid);
    if (c.tenantId !== row.headTenantId || row.revision !== expectedRevision)
      fail("CONFLICT", "aborted");
  }
  return () => {
    tx.update(ref, {
      invitationHash: nextTokenHash,
      invitationExpiresAt: expiresAt,
      revision: row.revision + 1,
      updatedAt: now,
      ...(expectedRevision !== undefined ? { issuerUid: uid } : {}),
    });
    tx.create(ref.collection("audit").doc(nextTokenHash), {
      action: "reissueInvitation",
      actorUid: uid,
      headTenantId: row.headTenantId,
      memberTenantId: memberId,
      at: now,
    });
  };
}

/** A C10 invitation for a new cabinet must also establish the explicitly accepted network link. */
export async function readNewUmbrellaInvitation(
  db: Firestore,
  tx: Transaction,
  memberId: string,
  tokenHash: string,
  now: number,
) {
  const ref = membership(db, memberId),
    doc = await tx.get(ref),
    row = doc.data();
  if (
    !row ||
    row.newDeployment !== true ||
    row.status !== "pending" ||
    row.invitationHash !== tokenHash ||
    row.invitationExpiresAt <= now
  )
    fail("INVITATION_UNAVAILABLE", "permission-denied");
  const c = await authorizeUmbrellaHead(db, tx, id(row.issuerUid));
  if (
    c.tenantId !== row.headTenantId ||
    lossAfter(
      (await tx.get(db.doc(`mandatoBillingAgreements/${c.tenantId}`))).get("terms"),
      row.updatedAt,
      now,
    )
  )
    fail("INVITATION_UNAVAILABLE", "permission-denied");
  return { ref, row, headName: c.tenant.clientName };
}

async function delegatedTarget(db: Firestore, tx: Transaction, headId: string, memberId: string) {
  const [rowDoc, memberDoc, guardDoc, headAgreement] = await tx.getAll(
    membership(db, memberId),
    db.doc(`tenants/${memberId}`),
    db.doc(`mandatoGovernance/${memberId}`),
    db.doc(`mandatoBillingAgreements/${headId}`),
  );
  const row = rowDoc.data(),
    tenant = memberDoc.data(),
    guard = guardDoc.data();
  if (
    !row ||
    row.headTenantId !== headId ||
    row.status !== "active" ||
    tenant?.status !== "active" ||
    tenant.platformBillingVersion !== 1 ||
    !guard ||
    guard.policyVersion !== 2 ||
    guard.state !== "ready" ||
    guard.legacyConverged !== true ||
    guard.managerCount < 1 ||
    !Array.isArray(guard.delegablePermissionIds)
  )
    fail("ACTION_FORBIDDEN", "permission-denied");
  if (lossAfter(headAgreement.get("terms"), row.resumedAt ?? row.acceptedAt, Date.now()))
    fail("ACTION_FORBIDDEN", "permission-denied");
  const ceiling = await readMandatoPlanCeiling(db, tx, memberId, tenant);
  if (!ceiling) fail("POLICY_UNAVAILABLE");
  const permissionIds = V2_PERMISSIONS.map((item) => item.id).filter(
    (permission) => ceiling.has(permission) && guard.delegablePermissionIds.includes(permission),
  );
  return { row, permissionIds };
}

/** Called only by explicitly adapted operational Callables. Revalidates the grant in the same transaction. */
export async function readUmbrellaContext(
  db: Firestore,
  tx: Transaction,
  uid: string,
  value: unknown,
  action: string,
) {
  const digest = hash(token(value));
  const session = (await tx.get(contextRef(db, digest))).data();
  if (
    !session ||
    session.actorUid !== uid ||
    session.state !== "active" ||
    !Number.isSafeInteger(session.expiresAt) ||
    session.expiresAt <= Date.now()
  )
    fail("ACTION_FORBIDDEN", "permission-denied");
  const c = await authorizeUmbrellaHead(db, tx, uid);
  if (session.headTenantId !== c.tenantId) fail("ACTION_FORBIDDEN", "permission-denied");
  const memberId = id(session.memberTenantId);
  const target = await delegatedTarget(db, tx, c.tenantId, memberId);
  if (
    target.row.invitationHash !== session.bindingHash ||
    target.row.acceptedBy !== session.acceptedBy ||
    (target.row.contextGeneration ?? null) !== session.contextGeneration
  )
    fail("ACTION_FORBIDDEN", "permission-denied");
  logger.info("umbrella-operation-attempt", {
    actorUid: uid,
    headTenantId: c.tenantId,
    memberTenantId: memberId,
    action,
  });
  return {
    tenantId: memberId,
    permissionIds: target.permissionIds,
    sessionHash: digest,
    umbrellaBinding: {
      memberTenantId: memberId,
      bindingHash: session.bindingHash as string,
      contextGeneration: session.contextGeneration as string | null,
    },
  };
}

export type UmbrellaBinding = {
  memberTenantId: string;
  bindingHash: string;
  contextGeneration: string | null;
};
export async function readUmbrellaBindingGrant(
  db: Firestore,
  tx: Transaction,
  uid: string,
  binding: UmbrellaBinding,
  action: string,
) {
  const c = await authorizeUmbrellaHead(db, tx, uid),
    memberId = id(binding.memberTenantId);
  const target = await delegatedTarget(db, tx, c.tenantId, memberId);
  if (
    target.row.invitationHash !== binding.bindingHash ||
    (target.row.contextGeneration ?? null) !== binding.contextGeneration
  )
    fail("ACTION_FORBIDDEN", "permission-denied");
  logger.info("umbrella-delegated-invitation-operation", {
    actorUid: uid,
    headTenantId: c.tenantId,
    memberTenantId: memberId,
    action,
  });
  return {
    tenantId: memberId,
    permissionIds: target.permissionIds,
    sessionHash: binding.bindingHash,
    umbrellaBinding: binding,
  };
}

const fields: Record<string, string[]> = {
  listMembers: [],
  resumeMember: ["memberTenantId", "expectedRevision", "operationId"],
  listPlans: [],
  listCandidates: ["source", "query"],
  listBilling: ["memberTenantId", "competence"],
  changePayer: ["memberTenantId", "expectedRevision", "payer", "operationId"],
  enterMember: ["memberTenantId"],
  exitMember: ["contextToken"],
  inviteExisting: ["memberTenantId", "payer", "operationId"],
  inspectInvitation: ["token"],
  acceptInvitation: ["token", "operationId"],
  reissueInvitation: ["memberTenantId", "expectedRevision", "operationId"],
  revokeInvitation: ["memberTenantId", "expectedRevision", "operationId"],
  detachMember: ["memberTenantId", "expectedRevision", "reason", "operationId"],
};

/** First C12 slice: existing C10 cabinets. All reservations and acceptance writes are atomic. */
export async function handleMandatoUmbrella(
  db: Firestore,
  actor: Actor | undefined,
  input: unknown,
  options: { enabled?: boolean; now?: () => number } = {},
) {
  if (!options.enabled) fail("UNAVAILABLE", "unavailable");
  const q = record(input);
  if (
    q.version !== 1 ||
    typeof q.action !== "string" ||
    !Object.hasOwn(fields, q.action) ||
    Object.keys(q).some(
      (key) => !["version", "action", ...fields[q.action as string]].includes(key),
    )
  )
    invalid();
  const action = q.action;
  const now = (options.now ?? Date.now)();
  const inviteAction = action === "inspectInvitation" || action === "acceptInvitation";
  const read = [
    "listMembers",
    "listPlans",
    "listCandidates",
    "listBilling",
    "inspectInvitation",
    "enterMember",
    "exitMember",
  ].includes(action);
  if (action !== "inspectInvitation") authenticated(actor);
  const operationId = read ? undefined : operation(q.operationId);
  const requestHash = hash(
    JSON.stringify(
      Object.keys(q)
        .sort()
        .map((key) => [key, q[key]]),
    ),
  );
  return db.runTransaction(async (tx) => {
    const receiptRef = operationId && actor ? operationRef(db, actor.uid, operationId) : undefined;
    if (inviteAction) {
      const digest = hash(token(q.token));
      const inviteRef = invitation(db, digest);
      const invite = (await tx.get(inviteRef)).data();
      const unavailable = () =>
        action === "inspectInvitation"
          ? { version: 1, state: "unavailable" }
          : fail("INVITATION_UNAVAILABLE", "permission-denied");
      if (receiptRef) {
        const old = (await tx.get(receiptRef)).data();
        if (old) {
          if (old.requestHash !== requestHash) fail("CONFLICT", "aborted");
          return old.result;
        }
      }
      if (!invite || invite.state !== "pending" || invite.expiresAt <= now) return unavailable();
      const memberId = id(invite.memberTenantId),
        headId = id(invite.headTenantId);
      const rowRef = membership(db, memberId);
      const [rowDoc, headDoc, memberDoc, networkDoc, agreementDoc] = await tx.getAll(
        rowRef,
        db.doc(`tenants/${headId}`),
        db.doc(`tenants/${memberId}`),
        network(db, headId),
        db.doc(`mandatoBillingAgreements/${memberId}`),
      );
      const row = rowDoc.data(),
        head = headDoc.data(),
        member = memberDoc.data(),
        root = networkDoc.data(),
        agreement = agreementDoc.data();
      if (
        !row ||
        !agreement ||
        row.status !== "pending" ||
        row.headTenantId !== headId ||
        row.invitationHash !== digest ||
        head?.status !== "active" ||
        member?.status !== "active" ||
        !root ||
        root.memberCount < 1 ||
        agreement?.administratorUid !== invite.recipientUid
      )
        return unavailable();
      // A link issued by a departed administrator or a head without the feature cannot authorize access.
      try {
        const c = await authorizeUmbrellaHead(db, tx, id(invite.issuerUid));
        if (
          c.tenantId !== headId ||
          lossAfter(
            (await tx.get(db.doc(`mandatoBillingAgreements/${headId}`))).get("terms"),
            row.updatedAt,
            now,
          )
        )
          return unavailable();
      } catch (error) {
        if (
          error instanceof HttpsError &&
          ["permission-denied", "failed-precondition"].includes(error.code)
        )
          return unavailable();
        throw error;
      }
      if (action === "inspectInvitation") {
        const term = effectiveTerms(agreement.terms ?? [], civilDate(now).slice(0, 7));
        return {
          version: 1,
          state: "available",
          headName: head.clientName,
          memberName: member.clientName,
          payer: row.payer,
          expiresAt: new Date(invite.expiresAt).toISOString(),
          planName: term?.planName ?? null,
          monthlyAmountCents: term?.monthlyAmountCents ?? null,
        };
      }
      if (actor!.uid !== invite.recipientUid) return unavailable();
      const c = await administrator(db, tx, actor!.uid);
      if (c.tenantId !== memberId) return unavailable();
      const scheduled = scheduleUmbrellaPayer(
        agreement.umbrellaPayerTerms,
        row.payer === "head" ? headId : memberId,
        now,
      );
      if (!Number.isSafeInteger(agreement.revision)) fail("POLICY_UNAVAILABLE");
      const result = {
        version: 1,
        operationId,
        tenantId: memberId,
        status: "active",
        revision: row.revision + 1,
      };
      tx.update(agreementDoc.ref, {
        umbrellaPayerTerms: scheduled.terms,
        revision: agreement.revision + 1,
      });
      tx.update(rowRef, {
        status: "active",
        revision: result.revision,
        acceptedAt: now,
        acceptedBy: actor!.uid,
      });
      tx.update(inviteRef, { state: "accepted", acceptedAt: now });
      tx.create(receiptRef!, { requestHash, result });
      tx.create(rowRef.collection("audit").doc(operationId!), {
        action,
        actorUid: actor!.uid,
        headTenantId: headId,
        memberTenantId: memberId,
        at: now,
      });
      return result;
    }
    if (action === "exitMember") {
      const ref = contextRef(db, hash(token(q.contextToken)));
      const session = (await tx.get(ref)).data();
      if (!session || session.actorUid !== actor!.uid)
        fail("ACTION_FORBIDDEN", "permission-denied");
      if (session.state === "active") tx.update(ref, { state: "revoked", revokedAt: now });
      return { version: 1, status: "revoked" };
    }
    const c = await authorizeUmbrellaHead(db, tx, actor!.uid);
    const headId = c.tenantId;
    if (action === "enterMember") {
      const memberId = id(q.memberTenantId);
      const target = await delegatedTarget(db, tx, headId, memberId);
      const value = randomBytes(32).toString("base64url"),
        digest = hash(value),
        expiresAt = now + 60 * 60 * 1000;
      tx.create(contextRef(db, digest), {
        actorUid: actor!.uid,
        headTenantId: headId,
        memberTenantId: memberId,
        state: "active",
        expiresAt,
        bindingHash: target.row.invitationHash,
        acceptedBy: target.row.acceptedBy,
        contextGeneration: target.row.contextGeneration ?? null,
      });
      return {
        version: 1,
        tenantId: memberId,
        contextToken: value,
        expiresAt: new Date(expiresAt).toISOString(),
        permissionIds: target.permissionIds,
      };
    }
    if (action === "listPlans") {
      const plans = await tx.get(
        db.collection("mandatoPlans").where("status", "==", "active").limit(201),
      );
      if (plans.size > 200) fail("RESOURCE_LIMIT", "resource-exhausted");
      return {
        version: 1,
        items: plans.docs.map((doc) => ({
          id: doc.id,
          revision: doc.get("revision"),
          name: doc.get("name"),
          monthlyAmountCents: doc.get("monthlyAmountCents"),
        })),
        nextCursor: null,
      };
    }
    if (action === "listCandidates") {
      if (
        !["camara", "senado"].includes(String(q.source)) ||
        typeof q.query !== "string" ||
        q.query.trim().length < 2 ||
        q.query.length > 100
      )
        invalid();
      const query = q.query.trim().toLocaleLowerCase("pt-BR");
      const tenants = await tx.get(
        db.collection("tenants").where("platformBillingVersion", "==", 1).limit(201),
      );
      if (tenants.size > 200) fail("RESOURCE_LIMIT", "resource-exhausted");
      const candidates = tenants.docs.filter(
        (doc) =>
          doc.id !== headId &&
          doc.get("status") === "active" &&
          doc.get("parliamentarian.source") === q.source &&
          String(doc.get("clientName") ?? "")
            .toLocaleLowerCase("pt-BR")
            .includes(query),
      );
      const items = await Promise.all(
        candidates.map(async (doc) => {
          const [relation, ownNetwork, agreement] = await tx.getAll(
            membership(db, doc.id),
            network(db, doc.id),
            db.doc(`mandatoBillingAgreements/${doc.id}`),
          );
          if (
            isReserved(relation.get("status")) ||
            (ownNetwork.exists && ownNetwork.get("memberCount") !== 0) ||
            !isCursorDocumentId(agreement.get("administratorUid"))
          )
            return null;
          return {
            tenantId: doc.id,
            name: doc.get("clientName"),
            source: q.source,
            officialId: doc.get("parliamentarian.id"),
            uf: doc.get("parliamentarian.uf"),
          };
        }),
      );
      return { version: 1, items: items.filter(Boolean), nextCursor: null };
    }
    if (action === "listBilling") {
      const competence = q.competence === undefined ? civilDate(now).slice(0, 7) : q.competence;
      if (typeof competence !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) invalid();
      const memberFilter = q.memberTenantId === undefined ? null : id(q.memberTenantId);
      const members = await tx.get(
        db
          .collection("mandatoUmbrellaMemberships")
          .where("headTenantId", "==", headId)
          .where("status", "in", ["pending", "active", "suspended"])
          .limit(101),
      );
      if (members.size > 100) fail("RESOURCE_LIMIT", "resource-exhausted");
      const visible = members.docs.filter(
        (doc) => doc.get("status") === "active" && (!memberFilter || doc.id === memberFilter),
      );
      const ownedInvoices = await tx.get(
        db.collection("mandatoBillingCharges").where("payerTenantId", "==", headId).limit(1001),
      );
      if (ownedInvoices.size > 1000) fail("RESOURCE_LIMIT", "resource-exhausted");
      const memberInvoices = visible.length
        ? await tx.getAll(
            ...visible.map((doc) =>
              db.doc(`mandatoBillingCharges/${hash(JSON.stringify([doc.id, competence]))}`),
            ),
          )
        : [];
      const invoices = new Map(
        [...ownedInvoices.docs, ...memberInvoices]
          .filter(
            (doc) =>
              doc.exists &&
              doc.get("competence") === competence &&
              (!memberFilter || doc.get("tenantId") === memberFilter) &&
              doc.get("tenantId") !== headId,
          )
          .map((doc) => [doc.id, doc]),
      );
      const items = [...invoices.values()].map((doc) => {
        const invoice = doc.data()!;
        const balanceCents = invoice.dueCents - invoice.paidCents;
        return {
          id: doc.id,
          tenantId: invoice.tenantId,
          competence,
          dueOn: invoice.dueOn,
          dueCents: invoice.dueCents,
          paidCents: invoice.paidCents,
          balanceCents,
          payerTenantId: invoice.payerTenantId ?? invoice.tenantId,
          state:
            balanceCents === 0
              ? "paid"
              : civilDate(now) > invoice.dueOn
                ? "overdue"
                : invoice.paidCents > 0
                  ? "partial"
                  : "pending",
        };
      });
      const totals = items
        .filter((item) => item.payerTenantId === headId)
        .reduce(
          (sum, item) => ({
            dueCents: sum.dueCents + item.dueCents,
            paidCents: sum.paidCents + item.paidCents,
            balanceCents: sum.balanceCents + item.balanceCents,
          }),
          { dueCents: 0, paidCents: 0, balanceCents: 0 },
        );
      return { version: 1, items, totals, nextCursor: null };
    }
    if (action === "listMembers") {
      const rows = await tx.get(
        db
          .collection("mandatoUmbrellaMemberships")
          .where("headTenantId", "==", headId)
          .where("status", "in", ["pending", "active", "suspended"])
          .limit(101),
      );
      if (rows.size > 100) fail("RESOURCE_LIMIT", "resource-exhausted");
      const linked = rows.docs.filter((doc) => doc.get("status") !== "detached");
      const items = await Promise.all(
        linked.map(async (doc) => {
          const row = doc.data();
          const [tenant, agreement] = await tx.getAll(
            db.doc(`tenants/${doc.id}`),
            db.doc(`mandatoBillingAgreements/${doc.id}`),
          );
          const term = effectiveTerms(agreement.get("terms") ?? [], civilDate(now).slice(0, 7));
          if (!tenant.exists || !term) fail("POLICY_UNAVAILABLE");
          const status =
            row.status === "active" && tenant.get("status") !== "active" ? "suspended" : row.status;
          const payer =
            status === "pending"
              ? row.payer
              : effectiveUmbrellaPayer(
                    agreement.get("umbrellaPayerTerms"),
                    doc.id,
                    civilDate(now).slice(0, 7),
                  ) === headId
                ? "head"
                : "member";
          return {
            tenantId: doc.id,
            name: row.memberName,
            source: tenant.get("parliamentarian.source") ?? null,
            officialId: tenant.get("parliamentarian.id") ?? null,
            uf: tenant.get("parliamentarian.uf") ?? null,
            status,
            revision: row.revision,
            payer,
            nextPayer: row.payer,
            newDeployment: row.newDeployment === true,
            agreementRevision: agreement.get("revision") ?? null,
            planName: term.planName ?? null,
            monthlyAmountCents: term.monthlyAmountCents ?? null,
            invitationExpiresAt: row.invitationExpiresAt
              ? new Date(row.invitationExpiresAt).toISOString()
              : null,
          };
        }),
      );
      return { version: 1, headTenantId: headId, eligible: true, items, nextCursor: null };
    }
    const saved = (await tx.get(receiptRef!)).data();
    if (saved) {
      if (saved.requestHash !== requestHash) fail("CONFLICT", "aborted");
      return saved.result;
    }
    const memberId = id(q.memberTenantId);
    if (memberId === headId) fail("CONFLICT", "already-exists");
    const rowRef = membership(db, memberId),
      rootRef = network(db, headId);
    const [rowDoc, rootDoc, memberNetwork, memberDoc, agreementDoc] = await tx.getAll(
      rowRef,
      rootRef,
      network(db, memberId),
      db.doc(`tenants/${memberId}`),
      db.doc(`mandatoBillingAgreements/${memberId}`),
    );
    const row = rowDoc.data(),
      root = rootDoc.data(),
      member = memberDoc.data(),
      agreement = agreementDoc.data();
    const memberCount = root?.memberCount ?? 0;
    if (
      !Number.isSafeInteger(memberCount) ||
      memberCount < 0 ||
      (root && root.headTenantId !== headId)
    )
      fail("POLICY_UNAVAILABLE");
    const create = action === "inviteExisting";
    if (create || action === "reissueInvitation") {
      if (
        member?.platformBillingVersion !== 1 ||
        member.status !== "active" ||
        !isCursorDocumentId(agreement?.administratorUid) ||
        (memberNetwork.exists && memberNetwork.get("memberCount") !== 0)
      )
        fail("CONFLICT", "failed-precondition");
      if (create && memberCount >= 100) fail("RESOURCE_LIMIT", "resource-exhausted");
      if (
        create
          ? isReserved(row?.status)
          : !row ||
            row.headTenantId !== headId ||
            row.status !== "pending" ||
            row.revision !== revision(q.expectedRevision)
      )
        fail("CONFLICT", "aborted");
      // Validate the current administrator before reserving this target.
      const target = await administrator(db, tx, agreement!.administratorUid);
      if (target.tenantId !== memberId) fail("CONFLICT", "failed-precondition");
      const value = randomBytes(32).toString("base64url"),
        digest = hash(value),
        expiresAt = now + 7 * days;
      const nextRevision = (row?.revision ?? 0) + 1;
      const next = {
        headTenantId: headId,
        memberTenantId: memberId,
        memberName: member.clientName,
        recipientUid: target.uid,
        status: "pending",
        payer: create ? payer(q.payer) : row!.payer,
        revision: nextRevision,
        invitationHash: digest,
        invitationExpiresAt: expiresAt,
        updatedAt: now,
      };
      const result = {
        version: 1,
        operationId,
        tenantId: memberId,
        revision: nextRevision,
        status: "pending",
        expiresAt: new Date(expiresAt).toISOString(),
      };
      if (row && create) tx.create(rowRef.collection("history").doc(String(row.revision)), row);
      if (!create)
        tx.update(invitation(db, row!.invitationHash), { state: "revoked", revokedAt: now });
      tx.set(rowRef, next);
      tx.set(rootRef, {
        headTenantId: headId,
        memberCount: memberCount + (create ? 1 : 0),
        updatedAt: now,
      });
      tx.create(invitation(db, digest), {
        headTenantId: headId,
        memberTenantId: memberId,
        recipientUid: target.uid,
        issuerUid: actor!.uid,
        expiresAt,
        state: "pending",
      });
      tx.create(receiptRef!, { requestHash, result });
      tx.create(rowRef.collection("audit").doc(operationId!), {
        action,
        actorUid: actor!.uid,
        headTenantId: headId,
        memberTenantId: memberId,
        at: now,
      });
      return { ...result, invitationToken: value };
    }
    if (
      !row ||
      row.headTenantId !== headId ||
      !isReserved(row.status) ||
      row.revision !== revision(q.expectedRevision) ||
      memberCount < 1
    )
      fail("CONFLICT", "aborted");
    if (action === "revokeInvitation" && row.status !== "pending") fail("CONFLICT", "aborted");
    if (action === "resumeMember") {
      if (row.status !== "suspended" || member?.status !== "active") fail("CONFLICT", "aborted");
      const headAgreement = (await tx.get(db.doc(`mandatoBillingAgreements/${headId}`))).data();
      if (lossAfter(headAgreement?.terms, row.resumedAt ?? row.acceptedAt, now) === "detach")
        fail("CONFLICT", "aborted");
      const result = {
        version: 1,
        operationId,
        tenantId: memberId,
        revision: row.revision + 1,
        status: "active",
      };
      tx.update(rowRef, {
        status: "active",
        revision: result.revision,
        resumedAt: now,
        contextGeneration: randomBytes(16).toString("hex"),
      });
      tx.create(receiptRef!, { requestHash, result });
      tx.create(rowRef.collection("audit").doc(operationId!), {
        action,
        actorUid: actor!.uid,
        headTenantId: headId,
        memberTenantId: memberId,
        at: now,
      });
      return result;
    }
    if (action === "changePayer") {
      if (row.status !== "active" || !agreement || !Number.isSafeInteger(agreement.revision))
        fail("CONFLICT", "aborted");
      const nextPayer = payer(q.payer);
      const scheduled = scheduleUmbrellaPayer(
        agreement.umbrellaPayerTerms,
        nextPayer === "head" ? headId : memberId,
        now,
      );
      const result = {
        version: 1,
        operationId,
        tenantId: memberId,
        revision: row.revision + 1,
        effectiveCompetence: scheduled.effectiveCompetence,
      };
      tx.update(agreementDoc.ref, {
        umbrellaPayerTerms: scheduled.terms,
        revision: agreement.revision + 1,
      });
      tx.update(rowRef, { payer: nextPayer, revision: result.revision, updatedAt: now });
      tx.create(receiptRef!, { requestHash, result });
      tx.create(rowRef.collection("audit").doc(operationId!), {
        action,
        actorUid: actor!.uid,
        headTenantId: headId,
        memberTenantId: memberId,
        payer: nextPayer,
        effectiveCompetence: scheduled.effectiveCompetence,
        at: now,
      });
      return result;
    }
    const justification = action === "detachMember" ? reason(q.reason) : null;
    if (row.status !== "pending") {
      if (!agreement || !Number.isSafeInteger(agreement.revision)) fail("POLICY_UNAVAILABLE");
      const scheduled = scheduleUmbrellaPayer(agreement.umbrellaPayerTerms, memberId, now);
      tx.update(agreementDoc.ref, {
        umbrellaPayerTerms: scheduled.terms,
        revision: agreement.revision + 1,
      });
    }
    const result = {
      version: 1,
      operationId,
      tenantId: memberId,
      revision: row.revision + 1,
      status: "detached",
    };
    tx.update(rowRef, {
      status: "detached",
      revision: result.revision,
      detachedAt: now,
      detachedBy: actor!.uid,
      justification,
    });
    tx.update(rootRef, { memberCount: memberCount - 1, updatedAt: now });
    if (row.status === "pending" && row.newDeployment === true) {
      if (
        !agreement ||
        !member ||
        !["onboarding", "active"].includes(member.status) ||
        agreement.administratorUid ||
        agreement.invitation?.tokenHash !== row.invitationHash ||
        !Number.isSafeInteger(agreement.revision) ||
        !Number.isSafeInteger(member.revision)
      )
        fail("CONFLICT", "aborted");
      const stamp = Timestamp.fromMillis(now);
      tx.update(agreementDoc.ref, {
        revision: agreement.revision + 1,
        cancellationReason: justification ?? "Convite Guarda-Chuva revogado",
        invitation: { ...agreement.invitation, state: "revoked" },
      });
      tx.update(memberDoc.ref, {
        status: "cancelled",
        revision: member.revision + 1,
        cancelledAt: stamp,
        cancelledByUid: actor!.uid,
        updatedAt: stamp,
      });
    } else if (row.status === "pending")
      tx.update(invitation(db, row.invitationHash), { state: "revoked", revokedAt: now });
    tx.create(receiptRef!, { requestHash, result });
    tx.create(rowRef.collection("audit").doc(operationId!), {
      action,
      actorUid: actor!.uid,
      headTenantId: headId,
      memberTenantId: memberId,
      at: now,
    });
    return result;
  });
}

/** Materializes scheduled loss and terminal cabinet status. Operational grants independently revalidate plans. */
export async function reconcileUmbrellaHead(db: Firestore, headId: string, now = Date.now()) {
  return db.runTransaction(async (tx) => {
    const rootRef = network(db, headId);
    const [rootDoc, headDoc, agreementDoc] = await tx.getAll(
      rootRef,
      db.doc(`tenants/${headId}`),
      db.doc(`mandatoBillingAgreements/${headId}`),
    );
    if (!rootDoc.exists || rootDoc.get("memberCount") === 0) return 0;
    const count = rootDoc.get("memberCount");
    if (
      !Number.isSafeInteger(count) ||
      count < 1 ||
      count > 100 ||
      !headDoc.exists ||
      !agreementDoc.exists
    )
      fail("POLICY_UNAVAILABLE");
    const head = headDoc.data()!,
      agreement = agreementDoc.data()!;
    const ceiling = await readMandatoPlanCeiling(db, tx, headId, head, now);
    const rows = await tx.get(
      db
        .collection("mandatoUmbrellaMemberships")
        .where("headTenantId", "==", headId)
        .where("status", "in", ["pending", "active", "suspended"])
        .limit(101),
    );
    if (rows.size > 100) fail("RESOURCE_LIMIT", "resource-exhausted");
    const reserved = rows.docs.filter((doc) => isReserved(doc.get("status")));
    if (reserved.length !== count) fail("POLICY_UNAVAILABLE");
    const targets = await Promise.all(
      reserved.map(async (doc) => {
        const [tenant, memberAgreement] = await tx.getAll(
          db.doc(`tenants/${doc.id}`),
          db.doc(`mandatoBillingAgreements/${doc.id}`),
        );
        if (!tenant.exists || !memberAgreement.exists) fail("POLICY_UNAVAILABLE");
        return { doc, tenant, memberAgreement };
      }),
    );
    let detached = 0,
      changed = 0;
    for (const target of targets) {
      const row = target.doc.data(),
        tenant = target.tenant.data()!,
        memberAgreement = target.memberAgreement.data()!;
      const loss = lossAfter(
        agreement.terms,
        row.resumedAt ?? row.acceptedAt ?? row.updatedAt,
        now,
      );
      const terminal =
        head.status === "cancelled" || tenant.status === "cancelled" || loss === "detach";
      const suspend = !ceiling?.has(UMBRELLA_FEATURE) || loss === "suspend" || head.status === "paused" || tenant.status === "paused";
      if (!terminal && (!suspend || row.status === "suspended")) continue;
      if (terminal || row.status === "pending") {
        // Pending invitations are invalidated when their authority disappears. Pending new cabinets are cancelled.
        tx.update(target.doc.ref, {
          status: "detached",
          revision: row.revision + 1,
          detachedAt: now,
          justification: "Ciclo de vida do guarda-chuva",
        });
        if (row.status === "pending") {
          if (
            row.newDeployment === true &&
            ["onboarding", "active"].includes(tenant.status) &&
            !memberAgreement.administratorUid
          ) {
            const stamp = Timestamp.fromMillis(now);
            tx.update(target.tenant.ref, {
              status: "cancelled",
              revision: tenant.revision + 1,
              cancelledAt: stamp,
              updatedAt: stamp,
            });
            tx.update(target.memberAgreement.ref, {
              revision: memberAgreement.revision + 1,
              invitation: { ...memberAgreement.invitation, state: "revoked" },
              cancellationReason: "Ciclo de vida do guarda-chuva",
            });
          } else if (row.newDeployment !== true)
            tx.update(invitation(db, row.invitationHash), { state: "revoked", revokedAt: now });
        } else {
          const scheduled = scheduleUmbrellaPayer(
            memberAgreement.umbrellaPayerTerms,
            target.doc.id,
            now,
          );
          tx.update(target.memberAgreement.ref, {
            revision: memberAgreement.revision + 1,
            umbrellaPayerTerms: scheduled.terms,
          });
        }
        detached++;
      } else {
        tx.update(target.doc.ref, {
          status: "suspended",
          revision: row.revision + 1,
          suspendedAt: now,
          contextGeneration: randomBytes(16).toString("hex"),
        });
      }
      tx.create(target.doc.ref.collection("audit").doc(randomBytes(16).toString("hex")), {
        action: terminal || row.status === "pending" ? "automaticDetach" : "automaticSuspend",
        headTenantId: headId,
        memberTenantId: target.doc.id,
        at: now,
      });
      changed++;
    }
    if (detached) tx.update(rootRef, { memberCount: count - detached, updatedAt: now });
    return changed;
  });
}

/** Only called inside the C10 transaction after platform authorization. */
export async function detachUmbrellaMemberAsPlatform(
  db: Firestore,
  tx: Transaction,
  memberId: string,
  uid: string,
  expectedRevision: unknown,
  justification: unknown,
  now: number,
) {
  const ref = membership(db, memberId),
    row = (await tx.get(ref)).data();
  if (!row || !isReserved(row.status) || row.revision !== revision(expectedRevision))
    fail("CONFLICT", "aborted");
  const headId = id(row.headTenantId),
    rootRef = network(db, headId);
  const [root, tenant, agreement] = await tx.getAll(
    rootRef,
    db.doc(`tenants/${memberId}`),
    db.doc(`mandatoBillingAgreements/${memberId}`),
  );
  const count = root.get("memberCount");
  if (!Number.isSafeInteger(count) || count < 1 || !tenant.exists || !agreement.exists)
    fail("POLICY_UNAVAILABLE");
  const t = tenant.data()!,
    a = agreement.data()!,
    detail = reason(justification),
    next = row.revision + 1;
  if (row.status === "pending") {
    if (
      row.newDeployment === true &&
      !a.administratorUid &&
      ["onboarding", "active"].includes(t.status)
    ) {
      const stamp = Timestamp.fromMillis(now);
      tx.update(tenant.ref, {
        status: "cancelled",
        revision: t.revision + 1,
        cancelledAt: stamp,
        cancelledByUid: uid,
        updatedAt: stamp,
      });
      tx.update(agreement.ref, {
        revision: a.revision + 1,
        cancellationReason: detail,
        invitation: { ...a.invitation, state: "revoked" },
      });
    } else if (row.newDeployment !== true)
      tx.update(invitation(db, row.invitationHash), { state: "revoked", revokedAt: now });
  } else {
    const scheduled = scheduleUmbrellaPayer(a.umbrellaPayerTerms, memberId, now);
    tx.update(agreement.ref, { revision: a.revision + 1, umbrellaPayerTerms: scheduled.terms });
  }
  tx.update(ref, {
    status: "detached",
    revision: next,
    detachedAt: now,
    detachedBy: uid,
    justification: detail,
  });
  tx.update(rootRef, { memberCount: count - 1, updatedAt: now });
  tx.create(ref.collection("audit").doc(randomBytes(16).toString("hex")), {
    action: "platformDetach",
    actorUid: uid,
    headTenantId: headId,
    memberTenantId: memberId,
    at: now,
  });
  return next;
}
