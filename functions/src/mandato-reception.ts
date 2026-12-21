import { createHash } from "node:crypto";
import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext, readPoliticalLeader } from "./mandato-political";
import { assertMandatoOperationalAction } from "./mandato-authorization";
import { isCursorDocumentId } from "./mandato-page-cursor";

type Data = Record<string, any>;
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const invalid = (): never => {
  throw new HttpsError("invalid-argument", "Operação de recepção inválida.", {
    reason: "INVALID_REQUEST",
  });
};
const states = ["waiting", "called", "completed", "withdrawn"] as const;
export const receptionActions = [
  "transitionAttendance",
  "listAttendanceHistory",
] as const;

/** Called by C07 inside its enabled/project/error boundary. Reasons never enter queue DTOs. */
export async function handleMandatoReception(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const q = input as Data,
    write = q.action === "transitionAttendance";
  const fields = write
    ? [
        "leaderId",
        "attendanceId",
        "operationId",
        "expectedRevision",
        "state",
        "reason",
      ]
    : ["leaderId", "afterId", "limit"];
  if (
    q.version !== 1 ||
    !receptionActions.includes(q.action) ||
    Object.keys(q).some((k) => !["version", "action", ...fields].includes(k)) ||
    !isCursorDocumentId(q.leaderId)
  )
    invalid();
  if (
    write &&
    (!isCursorDocumentId(q.attendanceId) ||
      typeof q.operationId !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        q.operationId,
      ) ||
      !Number.isSafeInteger(q.expectedRevision) ||
      q.expectedRevision < 1 ||
      q.expectedRevision >= Number.MAX_SAFE_INTEGER ||
      !states.includes(q.state))
  )
    invalid();
  if (
    write &&
    (q.state === "withdrawn"
      ? typeof q.reason !== "string" ||
        !q.reason.trim() ||
        q.reason.length > 2000
      : q.reason !== undefined)
  )
    invalid();
  const limit = q.limit ?? 20;
  if (
    !write &&
    (!Number.isInteger(limit) ||
      limit < 1 ||
      limit > 20 ||
      (q.afterId !== undefined && !isCursorDocumentId(q.afterId)))
  )
    invalid();
  return db.runTransaction(async (tx) => {
    const actor = await politicalContext(db, tx, uid);
    const permission = write
      ? "politica.recepcao.manage"
      : "politica.recepcao.history.read";
    assertMandatoOperationalAction(actor.actor, permission, actor.tenantId);
    const { source } = await readPoliticalLeader(db, tx, actor, q.leaderId);
    const history = actor.root
      .collection("leaderProfiles")
      .doc(q.leaderId)
      .collection("attendanceHistory");
    if (!write) {
      let query = history
        .orderBy("createdAt", "desc")
        .orderBy(FieldPath.documentId(), "desc");
      if (q.afterId) {
        const anchor = await tx.get(history.doc(q.afterId));
        if (
          !anchor.exists ||
          anchor.get("tenantId") !== actor.tenantId ||
          anchor.get("leaderId") !== q.leaderId ||
          anchor.get("sourceRootLeaderId") !== (source.rootLeaderId ?? null)
        )
          invalid();
        query = query.startAfter(anchor);
      }
      const page = await tx.get(query.limit(limit + 1)),
        docs = page.docs.slice(0, limit);
      if (
        docs.some(
          (doc) =>
            doc.get("tenantId") !== actor.tenantId ||
            doc.get("leaderId") !== q.leaderId ||
            doc.get("sourceRootLeaderId") !== (source.rootLeaderId ?? null),
        )
      )
        throw new HttpsError(
          "failed-precondition",
          "O histórico precisa de revisão do vínculo territorial.",
        );
      return {
        version: 1,
        leaderId: q.leaderId,
        items: docs.map((doc) => ({
          id: doc.id,
          attendanceId: doc.get("attendanceId"),
          fromState: doc.get("fromState"),
          toState: doc.get("toState"),
          reason: doc.get("reason") ?? null,
          revision: doc.get("revision"),
          createdAt: doc.get("createdAt").toDate().toISOString(),
        })),
        nextAfterId: page.size > limit ? docs.at(-1)!.id : null,
      };
    }
    const ref = actor.root.collection("attendances").doc(q.attendanceId);
    const operations = actor.root
      .collection("operators")
      .doc(actor.uid)
      .collection("operations");
    const operation = operations.doc(q.operationId);
    const [attendance, receipt] = await tx.getAll(ref, operation);
    const row = attendance.data(),
      requestHash = hash([
        q.action,
        q.leaderId,
        q.attendanceId,
        q.expectedRevision,
        q.state,
        q.reason?.trim() ?? null,
      ]);
    if (
      !row ||
      row.leaderId !== q.leaderId ||
      row.rootLeaderId !== (source.rootLeaderId ?? null)
    )
      throw new HttpsError(
        "not-found",
        "Atendimento não encontrado no escopo autorizado.",
      );
    if (receipt.exists) {
      if (receipt.get("requestHash") !== requestHash)
        throw new HttpsError("aborted", "Identificador reutilizado.", {
          reason: "IDEMPOTENCY_CONFLICT",
        });
      return receipt.get("result");
    }
    const currentRevision = row.revision ?? 1;
    if (currentRevision !== q.expectedRevision)
      throw new HttpsError(
        "aborted",
        "A fila foi alterada. Atualize antes de tentar novamente.",
        { reason: "REVISION_CONFLICT" },
      );
    const transitions: Record<string, readonly string[]> = {
      waiting: ["called", "withdrawn"],
      called: ["completed", "withdrawn"],
      withdrawn: ["waiting"],
      completed: [],
    };
    if (!transitions[row.state]?.includes(q.state)) invalid();
    if (source.active !== true && q.state !== "withdrawn")
      throw new HttpsError("failed-precondition", "Liderança inativa.");
    const now = Timestamp.now(),
      revision = currentRevision + 1,
      recordId = hash([actor.uid, q.operationId]);
    const result = {
      version: 1,
      status: "completed",
      operationId: q.operationId,
      resourceId: q.attendanceId,
      recordId,
      leaderId: q.leaderId,
      state: q.state,
      revision,
    };
    tx.update(ref, {
      state: q.state,
      revision,
      updatedAt: now,
      updatedBy: actor.uid,
    });
    tx.create(history.doc(recordId), {
      tenantId: actor.tenantId,
      leaderId: q.leaderId,
      sourceRootLeaderId: source.rootLeaderId ?? null,
      attendanceId: q.attendanceId,
      fromState: row.state,
      toState: q.state,
      reason: q.state === "withdrawn" ? q.reason.trim() : null,
      revision,
      createdAt: now,
      createdBy: actor.uid,
    });
    tx.create(operation, {
      requestHash,
      result,
      leaderId: q.leaderId,
      permission,
      createdAt: now,
    });
    tx.create(actor.root.collection("audit").doc(recordId), {
      action: q.action,
      leaderId: q.leaderId,
      attendanceId: q.attendanceId,
      state: q.state,
      revision,
      actorUid: actor.uid,
      createdAt: now,
    });
    return result;
  });
}
