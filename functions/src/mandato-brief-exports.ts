import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash, randomUUID } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { MandatoPolicyError } from "./mandato-policy";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { readMandatoStoredReport, renderMandatoStoredReport } from "./mandato-briefs";
import { renderMandatoBriefPdf } from "./mandato-brief-pdf";
import {
  briefExportStorage,
  type BriefExportStore,
  type ExportArtifact,
} from "./mandato-brief-export-storage";
import { isCursorDocumentId } from "./mandato-page-cursor";

type Data = Record<string, any>;
type Format = "txt" | "json" | "pdf";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hex = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const queue = "mandatoBriefExportJobs",
  leaseMs = 10 * 60000,
  lifetime = 24 * 60 * 60000,
  maxBytes = 15 * 1024 * 1024;
const formats: Record<Format, string> = {
  txt: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8",
  pdf: "application/pdf",
};
const terminal = ["completed", "failed", "cancelled", "expired"];
const idFor = (tenantId: string, uid: string, operationId: string) =>
  digest([tenantId, uid, operationId]);
const pathFor = (jobId: string, job: Data) =>
  `mandato-brief-exports/${job.tenantId}/${job.uid}/${jobId}.${job.format}`;
function validateJob(id: string, j: Data | undefined) {
  if (
    !j ||
    j.version !== 1 ||
    !isCursorDocumentId(j.tenantId) ||
    !isCursorDocumentId(j.uid) ||
    typeof j.operationId !== "string" ||
    !uuid.test(j.operationId) ||
    id !== idFor(j.tenantId, j.uid, j.operationId) ||
    !hex(j.reportId) ||
    !hex(j.sourceContentHash) ||
    typeof j.format !== "string" ||
    !Object.hasOwn(formats, j.format) ||
    !["queued", "processing", ...terminal].includes(j.state) ||
    !Number.isSafeInteger(j.attempts) ||
    j.attempts < 0 ||
    j.attempts > 3 ||
    !(j.nextAttemptAt instanceof Timestamp) ||
    j.requestHash !== digest([j.reportId, j.format]) ||
    !(j.createdAt instanceof Timestamp) ||
    !(j.expiresAt instanceof Timestamp) ||
    j.expiresAt.toMillis() <= j.createdAt.toMillis()
  )
    throw new HttpsError("failed-precondition", "Job de exportação inválido.");
  return j;
}
function artifactFor(jobId: string, job: Data, a: ExportArtifact | null) {
  if (
    !a ||
    typeof a.generation !== "string" ||
    !/^[0-9]+$/.test(a.generation) ||
    !hex(a.sha256) ||
    a.jobId !== jobId ||
    a.sourceContentHash !== job.sourceContentHash ||
    a.mime !== formats[job.format as Format] ||
    !Number.isSafeInteger(a.size) ||
    a.size < 1 ||
    a.size > maxBytes ||
    (job.format === "pdf" && (!Number.isInteger(a.pages) || a.pages! < 1 || a.pages! > 240))
  )
    throw new HttpsError("failed-precondition", "Arquivo não corresponde à exportação autorizada.");
  return a;
}
const effectiveState = (j: Data) =>
  !["failed", "cancelled"].includes(j.state) && j.expiresAt.toMillis() <= Date.now()
    ? "expired"
    : j.state;
function projection(jobId: string, job: Data) {
  return {
    version: 1,
    jobId,
    operationId: job.operationId,
    reportId: job.reportId,
    format: job.format,
    state: effectiveState(job),
    attempts: job.attempts,
    createdAt: job.createdAt.toDate().toISOString(),
    expiresAt: job.expiresAt.toDate().toISOString(),
    reason: job.reason ?? null,
    file:
      job.state === "completed" && job.artifact
        ? {
            filename: `relatorio-${job.reportId}.${job.format}`,
            mime: job.artifact.mime,
            size: job.artifact.size,
            sha256: job.artifact.sha256,
            sourceContentHash: job.sourceContentHash,
            ...(job.artifact.pages !== undefined ? { pages: job.artifact.pages } : {}),
          }
        : null,
  };
}
async function reportFor(db: Firestore, tx: Transaction, j: Data) {
  return readMandatoStoredReport(db, tx, j.uid, j.reportId, {
    tenantId: j.tenantId,
    contentHash: j.sourceContentHash,
  });
}
function publicError(error: unknown): never {
  if (error instanceof HttpsError) throw error;
  if (error instanceof MandatoPolicyError)
    throw new HttpsError(
      error.reason === "AUTH_REQUIRED"
        ? "unauthenticated"
        : error.reason === "ACTION_FORBIDDEN"
          ? "permission-denied"
          : "failed-precondition",
      "Exportação não autorizada.",
      { reason: error.reason },
    );
  throw new HttpsError(
    "unavailable",
    "Exportação indisponível. Confira o job antes de repetir a operação.",
  );
}

export async function handleMandatoBriefExports(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  enabled = false,
  store: BriefExportStore = briefExportStorage,
) {
  if (!enabled) throw new HttpsError("failed-precondition", "Exportações indisponíveis.");
  assertCredentialFirestoreProject(db);
  try {
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new HttpsError("invalid-argument", "Pedido inválido.");
    const q = input as Data;
    const fields: Record<string, string[]> = {
      createExport: ["reportId", "operationId", "format"],
      inspectExportOperation: ["operationId"],
      getExport: ["jobId"],
      cancelExport: ["jobId"],
      getExportDownload: ["jobId"],
    };
    if (
      q.version !== 1 ||
      typeof q.action !== "string" ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k)) ||
      (["createExport", "inspectExportOperation"].includes(q.action) &&
        (typeof q.operationId !== "string" || !uuid.test(q.operationId))) ||
      (q.action === "createExport" &&
        (!hex(q.reportId) || typeof q.format !== "string" || !Object.hasOwn(formats, q.format))) ||
      (!["createExport", "inspectExportOperation"].includes(q.action) && !hex(q.jobId))
    )
      throw new HttpsError("invalid-argument", "Pedido inválido.");
    const authorized = await db.runTransaction(async (tx) => {
      const actor = await politicalContext(db, tx, uid);
      assertMandatoAction(actor.actor, "orcamento.emendas.read", actor.tenantId);
      assertMandatoAction(actor.actor, "orcamento.relatorios.export", actor.tenantId);
      const jobId = q.jobId ?? idFor(actor.tenantId, actor.uid, q.operationId),
        ref = db.collection(queue).doc(jobId),
        saved = (await tx.get(ref)).data();
      if (saved && (saved.uid !== actor.uid || saved.tenantId !== actor.tenantId))
        throw new HttpsError("not-found", "Exportação não encontrada.");
      if (!saved && q.action === "inspectExportOperation")
        return { output: { version: 1, state: "unknown", operationId: q.operationId } };
      if (!saved && q.action !== "createExport")
        throw new HttpsError("not-found", "Exportação não encontrada.");
      if (saved) validateJob(jobId, saved);
      if (q.action === "createExport") {
        const requestHash = digest([q.reportId, q.format]);
        if (saved && saved.requestHash !== requestHash)
          throw new HttpsError("aborted", "Identificador já utilizado.");
        const source = await readMandatoStoredReport(db, tx, actor.uid, q.reportId, {
          tenantId: actor.tenantId,
        });
        if (saved) {
          if (saved.sourceContentHash !== source.report.contentHash)
            throw new HttpsError("failed-precondition", "Conteúdo do relatório alterado.");
          return { output: projection(jobId, saved) };
        }
        const now = Timestamp.now(),
          job = {
            version: 1,
            tenantId: actor.tenantId,
            uid: actor.uid,
            operationId: q.operationId,
            reportId: q.reportId,
            format: q.format,
            requestHash,
            sourceContentHash: source.report.contentHash,
            state: "queued",
            attempts: 0,
            createdAt: now,
            expiresAt: Timestamp.fromMillis(now.toMillis() + lifetime),
            nextAttemptAt: now,
          };
        tx.create(ref, job);
        return { output: projection(jobId, job) };
      }
      const job = saved!;
      await reportFor(db, tx, job);
      if (q.action === "cancelExport") {
        if (job.state !== "cancelled")
          tx.update(ref, {
            state: "cancelled",
            reason: "CANCELLED_BY_OWNER",
            lease: null,
            cancelledAt: Timestamp.now(),
          });
        return {
          output: projection(jobId, { ...job, state: "cancelled", reason: "CANCELLED_BY_OWNER" }),
        };
      }
      if (q.action !== "getExportDownload") return { output: projection(jobId, job) };
      if (effectiveState(job) !== "completed")
        throw new HttpsError(
          "failed-precondition",
          "Arquivo concluído disponível somente durante a validade da exportação.",
        );
      const artifact = artifactFor(jobId, job, job.artifact);
      return { download: { jobId, job, artifact, path: pathFor(jobId, job) } };
    });
    if ("output" in authorized) return authorized.output;
    const d = authorized.download!,
      expiresAt = Math.min(Date.now() + 60000, d.job.expiresAt.toMillis()),
      filename = `relatorio-${d.job.reportId}.${d.job.format}`;
    const url = await store.sign(
      d.path,
      d.artifact.generation,
      expiresAt,
      filename,
      d.artifact.mime,
    );
    await db.runTransaction(async (tx) => {
      const job = validateJob(d.jobId, (await tx.get(db.collection(queue).doc(d.jobId))).data());
      if (
        job.uid !== uid ||
        job.reportId !== d.job.reportId ||
        job.sourceContentHash !== d.job.sourceContentHash ||
        job.format !== d.job.format ||
        job.tenantId !== d.job.tenantId ||
        effectiveState(job) !== "completed" ||
        job.artifact?.generation !== d.artifact.generation ||
        job.artifact?.sha256 !== d.artifact.sha256
      )
        throw new HttpsError("failed-precondition", "Exportação alterada ou indisponível.");
      await reportFor(db, tx, job);
    });
    if (expiresAt <= Date.now())
      throw new HttpsError(
        "unavailable",
        "O link venceu durante a assinatura. Solicite outro download.",
      );
    return {
      version: 1,
      jobId: d.jobId,
      url,
      expiresAt: new Date(expiresAt).toISOString(),
      filename,
      mime: d.artifact.mime,
      sha256: d.artifact.sha256,
      size: d.artifact.size,
      sourceContentHash: d.job.sourceContentHash,
      ...(d.artifact.pages !== undefined ? { pages: d.artifact.pages } : {}),
    };
  } catch (error) {
    return publicError(error);
  }
}

export async function processMandatoBriefExport(
  db: Firestore,
  jobId: string,
  enabled = false,
  options: { store?: BriefExportStore; render?: typeof renderMandatoStoredReport } = {},
) {
  if (!enabled) return { state: "disabled" };
  if (!hex(jobId)) throw new HttpsError("invalid-argument", "Job inválido.");
  assertCredentialFirestoreProject(db);
  const ref = db.collection(queue).doc(jobId),
    token = randomUUID(),
    store = options.store ?? briefExportStorage;
  const claim = await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return { output: "missing" };
    let job: Data;
    try {
      job = validateJob(jobId, snapshot.data());
    } catch {
      tx.update(ref, { state: "failed", reason: "INVALID_JOB" });
      return { output: "failed" };
    }
    if (terminal.includes(job.state)) return { output: job.state as string };
    if (job.expiresAt.toMillis() <= Date.now()) {
      tx.update(ref, { state: "expired", lease: null, reason: "EXPORT_EXPIRED" });
      return { output: "expired" };
    }
    if (job.lease?.until?.toMillis() > Date.now() || job.nextAttemptAt?.toMillis() > Date.now())
      throw new HttpsError("aborted", "Exportação em andamento ou aguardando nova tentativa.");
    try {
      await reportFor(db, tx, job);
    } catch (error) {
      if (!(error instanceof MandatoPolicyError) && !(error instanceof HttpsError)) throw error;
      tx.update(ref, { state: "cancelled", lease: null, reason: "AUTH_OR_SCOPE_CHANGED" });
      return { output: "cancelled" };
    }
    if (job.attempts >= 3) {
      tx.update(ref, { state: "failed", lease: null, reason: "RETRY_LIMIT" });
      return { output: "failed" };
    }
    const until = Timestamp.fromMillis(Date.now() + leaseMs);
    tx.update(ref, {
      state: "processing",
      attempts: job.attempts + 1,
      lease: { token, until },
      nextAttemptAt: until,
    });
    return { job: { ...job, state: "processing", attempts: job.attempts + 1 } };
  });
  if ("output" in claim) return { state: claim.output };
  const job: Data = claim.job!,
    path = pathFor(jobId, job);
  try {
    let artifact = await store.inspect(path);
    if (!artifact) {
      const source = await db.runTransaction((tx) => reportFor(db, tx, job));
      const rendered = await (options.render ?? renderMandatoStoredReport)(
        job.reportId,
        source.report,
        job.format as Format,
        (input) => renderMandatoBriefPdf(input, "background"),
      );
      if (rendered.bytes.length > maxBytes)
        throw new HttpsError("resource-exhausted", "Arquivo de exportação acima do limite.");
      artifact = await store.put(path, rendered.bytes, {
        mime: rendered.mime,
        jobId,
        sourceContentHash: job.sourceContentHash,
        ...(rendered.pages !== undefined ? { pages: rendered.pages } : {}),
      });
    }
    artifactFor(jobId, job, artifact);
    const outcome = await db.runTransaction(async (tx) => {
      const current = validateJob(jobId, (await tx.get(ref)).data());
      if (current.state !== "processing" || current.lease?.token !== token) return current.state;
      if (current.lease.until.toMillis() <= Date.now())
        throw new HttpsError("aborted", "Posse da exportação vencida.");
      if (current.expiresAt.toMillis() <= Date.now()) {
        tx.update(ref, { state: "expired", lease: null, reason: "EXPORT_EXPIRED" });
        return "expired";
      }
      await reportFor(db, tx, current);
      tx.update(ref, {
        state: "completed",
        lease: null,
        artifact,
        completedAt: Timestamp.now(),
        reason: null,
      });
      return "completed";
    });
    return { state: outcome };
  } catch (error) {
    const code =
      error instanceof HttpsError
        ? error.code
        : error instanceof MandatoPolicyError
          ? "permission-denied"
          : "unavailable";
    const permanent = [
      "permission-denied",
      "unauthenticated",
      "failed-precondition",
      "not-found",
      "invalid-argument",
      "resource-exhausted",
    ].includes(code);
    const outcome = await db.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data();
      if (current?.state !== "processing" || current.lease?.token !== token)
        return current?.state ?? "superseded";
      const state = permanent
        ? code === "resource-exhausted"
          ? "failed"
          : "cancelled"
        : job.attempts >= 3
          ? "failed"
          : "queued";
      tx.update(ref, {
        state,
        lease: null,
        nextAttemptAt: Timestamp.fromMillis(Date.now() + Math.min(job.attempts * 60000, 180000)),
        reason: permanent
          ? code === "resource-exhausted"
            ? "EXPORT_LIMIT"
            : "AUTH_SCOPE_OR_ARTIFACT_CHANGED"
          : state === "failed"
            ? "RETRY_LIMIT"
            : "EXPORT_DEPENDENCY_UNAVAILABLE",
      });
      return state;
    });
    if (outcome === "queued")
      throw new HttpsError("unavailable", "Exportação aguardando nova tentativa.");
    return { state: outcome };
  }
}

/** Recovers jobs whose delivery was interrupted, including expired leases. */
export async function recoverMandatoBriefExports(
  db: Firestore,
  enabled = false,
  options: { store?: BriefExportStore; render?: typeof renderMandatoStoredReport } = {},
) {
  if (!enabled) return { scanned: 0, completed: 0 };
  assertCredentialFirestoreProject(db);
  const jobs = await db
    .collection(queue)
    .where("state", "in", ["queued", "processing"])
    .where("nextAttemptAt", "<=", Timestamp.now())
    .orderBy("nextAttemptAt")
    .limit(10)
    .get();
  let completed = 0;
  for (let i = 0; i < jobs.size; i += 2) {
    const outcomes = await Promise.allSettled(
      jobs.docs.slice(i, i + 2).map((job) => processMandatoBriefExport(db, job.id, true, options)),
    );
    completed += outcomes.filter(
      (result) => result.status === "fulfilled" && result.value.state === "completed",
    ).length;
  }
  return { scanned: jobs.size, completed };
}
