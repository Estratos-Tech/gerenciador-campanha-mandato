import { createHash, randomUUID } from "node:crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldPath, getFirestore, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, CallableRequest, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import {
  collectTenantSources,
  deliveryIdFor,
  expressionId,
  interestRevision,
  type EvaluatedMonitorEvent,
  type MonitorEvent,
  type MonitorSourceDocument,
  type MonitorSourceState,
  type MonitorStore,
  type SourceEvaluation,
} from "./legislative-monitor-core";
import {
  buildLegislativeSources,
  expectedLegislativeSourceIds,
  legislativeStateSourceId,
} from "./legislative-monitor-sources";
import {
  listBulletinDeliveryIssues,
  reconcileBulletinDelivery,
} from "./mandate-bulletin-reconciliation";
import { runtimeServiceAccount } from "./runtime-environment";
import { encodeSourceCheckpoint, decodeSourceCheckpoint } from "./legislative-monitor-recovery";

if (!getApps().length) initializeApp();
const db = getFirestore();
const functionOptions = {
  region: "southamerica-east1",
  serviceAccount: runtimeServiceAccount(),
  timeoutSeconds: 540,
  memory: "512MiB" as const,
};
const tenantIdPattern = /^[-\w]{1,100}$/;
const eventIdPattern = /^[a-f0-9]{64}$/;
const collectionFreshnessMs = 90 * 60 * 1000;
const hasControlCharacters = (value: string) =>
  Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) || 0;
    return codePoint < 0x20 || (codePoint >= 0x7f && codePoint <= 0x9f);
  });
const stateUfSet = new Set(
  "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" "),
);
const root = (tenantId: string) => db.collection("legislativeMonitors").doc(tenantId);
const configRef = (tenantId: string) => root(tenantId).collection("config").doc("current");
const sourceRef = (tenantId: string, sourceId: string) =>
  root(tenantId).collection("sources").doc(sourceId);
const observationRef = (tenantId: string, eventId: string) =>
  root(tenantId).collection("observations").doc(eventId);
const occurrenceRef = (tenantId: string, eventId: string) =>
  root(tenantId).collection("occurrences").doc(eventId);
const deliveryRef = (tenantId: string, recipientUid: string, eventId: string) =>
  root(tenantId).collection("deliveries").doc(deliveryIdFor(recipientUid, eventId));

type BlobProvenance = Pick<EvaluatedMonitorEvent, "sourceId" | "eventId"> & {
  sourceUrl: string;
  capturedAt: string;
};

function validateSourceDocument(document: MonitorSourceDocument) {
  if (
    !document ||
    typeof document !== "object" ||
    typeof document.id !== "string" ||
    !eventIdPattern.test(document.id)
  )
    throw new Error("Identificador de documento-fonte inválido.");
  if (
    document.kind !== "edition-catalog" &&
    document.kind !== "edition-page" &&
    document.kind !== "act-attachment"
  )
    throw new Error("Tipo de documento-fonte inválido.");
  if (
    typeof document.sourceUrl !== "string" ||
    document.sourceUrl !== document.sourceUrl.trim() ||
    document.sourceUrl.length > 4_000 ||
    hasControlCharacters(document.sourceUrl)
  )
    throw new Error("URL de documento-fonte inválida.");
  let sourceUrl: URL;
  try {
    sourceUrl = new URL(document.sourceUrl);
  } catch {
    throw new Error("URL de documento-fonte inválida.");
  }
  if (
    sourceUrl.protocol !== "https:" ||
    !sourceUrl.hostname ||
    sourceUrl.username ||
    sourceUrl.password
  )
    throw new Error("URL de documento-fonte deve usar HTTPS sem credenciais.");
  for (const key of sourceUrl.searchParams.keys()) {
    if (
      /(?:token|secret|password|credential|authorization|cookie|api[_-]?key|signature|^sig$)/i.test(
        key,
      )
    )
      throw new Error("URL de documento-fonte contém parâmetro de credencial.");
  }
  const captureDay =
    typeof document.capturedAt === "string" &&
    document.capturedAt.match(
      /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/,
    )?.[1];
  if (
    !captureDay ||
    !Number.isFinite(Date.parse(document.capturedAt)) ||
    new Date(captureDay).toISOString().slice(0, 10) !== captureDay
  )
    throw new Error("Data de captura do documento-fonte inválida.");
  document = { ...document, capturedAt: new Date(document.capturedAt).toISOString() };
  if (
    typeof document.contentType !== "string" ||
    !document.contentType.trim() ||
    document.contentType.length > 200 ||
    hasControlCharacters(document.contentType)
  )
    throw new Error("Tipo de conteúdo do documento-fonte inválido.");
  if (typeof document.contentSha256 !== "string" || !/^[a-f0-9]{64}$/.test(document.contentSha256))
    throw new Error("Hash de documento-fonte inválido.");
  if (
    typeof document.rawContentBase64 !== "string" ||
    document.rawContentBase64.length === 0 ||
    document.rawContentBase64.length > 20_000_000 ||
    document.rawContentBase64.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      document.rawContentBase64,
    )
  )
    throw new Error("Conteúdo Base64 do documento-fonte inválido.");
  const bytes = Buffer.from(document.rawContentBase64, "base64");
  if (bytes.byteLength > 15_000_000)
    throw new Error("Documento-fonte excede o limite de armazenamento da coleta.");
  if (
    bytes.toString("base64") !== document.rawContentBase64 ||
    createHash("sha256").update(bytes).digest("hex") !== document.contentSha256
  )
    throw new Error("Hash ou codificação do documento-fonte não confere.");
  if (
    !document.metadata ||
    typeof document.metadata !== "object" ||
    Array.isArray(document.metadata) ||
    Object.getPrototypeOf(document.metadata) !== Object.prototype
  )
    throw new Error("Metadados de documento-fonte inválidos.");
  const validateMetadata = (value: unknown, depth = 0): void => {
    if (depth > 8) throw new Error("Metadados de documento-fonte muito profundos.");
    if (value === null || typeof value === "boolean") return;
    if (typeof value === "string") {
      if (value.length > 8_000 || hasControlCharacters(value))
        throw new Error("Valor de metadados de documento-fonte inválido.");
      return;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value))
        throw new Error("Valor de metadados de documento-fonte inválido.");
      return;
    }
    if (Array.isArray(value)) {
      if (value.length > 500) throw new Error("Metadados de documento-fonte excedem o limite.");
      value.forEach((item) => validateMetadata(item, depth + 1));
      return;
    }
    if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype)
      throw new Error("Metadados de documento-fonte devem ser JSON simples.");
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (
        !/^[A-Za-z][A-Za-z0-9_.-]{0,99}$/.test(key) ||
        /(?:token|secret|password|credential|authorization|cookie|api[_-]?key)/i.test(key)
      )
        throw new Error("Chave de metadados de documento-fonte inválida.");
      validateMetadata(item, depth + 1);
    }
  };
  validateMetadata(document.metadata);
  if (Buffer.byteLength(JSON.stringify(document.metadata), "utf8") > 64_000)
    throw new Error("Metadados de documento-fonte excedem o limite.");
  return { document, bytes };
}

function cleanFirestoreValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (Array.isArray(value))
    return value.map(cleanFirestoreValue).filter((item) => item !== undefined);
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([key, item]) => [key, cleanFirestoreValue(item)])
        .filter(([, item]) => item !== undefined),
    );
  }
  return value;
}

async function saveBlob(
  tenantId: string,
  provenance: BlobProvenance,
  bytes: Buffer,
  contentType: string,
  suffix: string,
) {
  if (bytes.byteLength > 15_000_000)
    throw new Error("Evidência excede o limite de armazenamento da coleta.");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const path = `legislative-monitors/${tenantId}/${provenance.sourceId}/${provenance.eventId}/${digest}.${suffix}`;
  const file = getStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) {
    await file.save(bytes, {
      resumable: false,
      metadata: {
        contentType,
        cacheControl: "private,max-age=0,no-store",
        metadata: {
          tenantId,
          sourceId: provenance.sourceId,
          eventId: provenance.eventId,
          sourceUrl: provenance.sourceUrl,
          capturedAt: provenance.capturedAt,
          sha256: digest,
        },
      },
    });
  }
  return { path, digest };
}

async function storedEvent(
  tenantId: string,
  event: EvaluatedMonitorEvent,
): Promise<Record<string, unknown>> {
  const data = { ...event } as EvaluatedMonitorEvent & {
    evidence?: NonNullable<MonitorEvent["evidence"]>;
  };
  const evidence: NonNullable<MonitorEvent["evidence"]> = {
    sourceUrl: data.evidence?.sourceUrl || data.url,
    capturedAt: data.evidence?.capturedAt || data.observedAt,
    ...data.evidence,
  };
  const rawContentBase64 = evidence.rawContentBase64;
  delete evidence.rawContentBase64;
  if (rawContentBase64) {
    const raw = Buffer.from(rawContentBase64, "base64");
    const stored = await saveBlob(
      tenantId,
      {
        sourceId: event.sourceId,
        eventId: event.eventId,
        sourceUrl: evidence.sourceUrl || event.url,
        capturedAt: evidence.capturedAt || event.observedAt,
      },
      raw,
      evidence.contentType || "application/octet-stream",
      "source",
    );
    evidence.storagePath = stored.path;
    evidence.contentSha256 = stored.digest;
  }
  const bodyBytes = Buffer.byteLength(data.body || data.content || "", "utf8");
  if (bodyBytes > 250_000) {
    const stored = await saveBlob(
      tenantId,
      {
        sourceId: event.sourceId,
        eventId: event.eventId,
        sourceUrl: evidence.sourceUrl || event.url,
        capturedAt: evidence.capturedAt || event.observedAt,
      },
      Buffer.from(data.body || data.content || "", "utf8"),
      "text/plain; charset=utf-8",
      "text",
    );
    evidence.bodyTextPath = stored.path;
    delete data.body;
    delete data.content;
  }
  if (data.rawPayload !== undefined) {
    const payload = Buffer.from(JSON.stringify(data.rawPayload), "utf8");
    if (payload.byteLength > 100_000) {
      const stored = await saveBlob(
        tenantId,
        {
          sourceId: event.sourceId,
          eventId: event.eventId,
          sourceUrl: evidence.sourceUrl || event.url,
          capturedAt: evidence.capturedAt || event.observedAt,
        },
        payload,
        "application/json; charset=utf-8",
        "json",
      );
      evidence.payloadPath = stored.path;
      delete data.rawPayload;
    }
  }
  data.evidence = evidence;
  return cleanFirestoreValue(data) as Record<string, unknown>;
}

async function currentRecipientUids(tenantId: string) {
  const users = await db.collection("users").where("tenantId", "==", tenantId).get();
  return users.docs
    .filter(
      (doc) =>
        doc.data().active === true &&
        doc.data().role === "admin" &&
        doc.data().accessScope !== "territory_agenda",
    )
    .map((doc) => doc.id);
}

export const legislativeMonitorStore: MonitorStore = {
  async getSourceState(tenantId, sourceId) {
    const snapshot = await sourceRef(tenantId, sourceId).get();
    if (!snapshot.exists) return undefined;
    const state = snapshot.data() as MonitorSourceState;
    if (typeof state.sourceCheckpoint === "string")
      state.sourceCheckpoint = decodeSourceCheckpoint(state.sourceCheckpoint);
    return state;
  },
  async getKnownEventIds(tenantId, eventIds) {
    const known = new Set<string>();
    for (let index = 0; index < eventIds.length; index += 400) {
      const refs = eventIds
        .slice(index, index + 400)
        .map((eventId) => occurrenceRef(tenantId, eventId));
      const snapshots = await db.getAll(...refs);
      snapshots.forEach((snapshot, item) => {
        if (snapshot.exists) known.add(eventIds[index + item]);
      });
    }
    return known;
  },
  async commitSourceEvaluation(tenantId, sourceId, evaluation: SourceEvaluation) {
    const sourceDocuments = (evaluation.documents || []).map(validateSourceDocument);
    const documentIds = new Set<string>();
    for (const { document } of sourceDocuments) {
      if (documentIds.has(document.id)) throw new Error("Documento-fonte duplicado na avaliação.");
      documentIds.add(document.id);
    }
    const checkpoint =
      typeof evaluation.state.sourceCheckpoint === "string"
        ? encodeSourceCheckpoint(evaluation.state.sourceCheckpoint)
        : undefined;
    // Referenced source documents must be durable before any observation or alert can exist.
    for (const { document, bytes } of sourceDocuments) {
      const stored = await saveBlob(
        tenantId,
        {
          sourceId,
          eventId: document.id,
          sourceUrl: document.sourceUrl,
          capturedAt: document.capturedAt,
        },
        bytes,
        document.contentType,
        "source",
      );
      await sourceRef(tenantId, sourceId).collection("documentEvidence").doc(document.id).set(
        {
          tenantId,
          sourceId,
          documentId: document.id,
          kind: document.kind,
          sourceUrl: document.sourceUrl,
          capturedAt: document.capturedAt,
          contentType: document.contentType,
          contentSha256: stored.digest,
          byteLength: bytes.byteLength,
          storagePath: stored.path,
          metadata: document.metadata,
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      );
    }
    const occurrenceIds = new Set(evaluation.occurrences.map((event) => event.eventId));
    const recipients = occurrenceIds.size ? await currentRecipientUids(tenantId) : [];
    const byId = new Map(evaluation.occurrences.map((event) => [event.eventId, event]));
    const limit = 400;
    for (let index = 0; index < evaluation.observations.length; index += limit) {
      const page = evaluation.observations.slice(index, index + limit);
      const refs = page.map((event) => observationRef(tenantId, event.eventId));
      const existing = await db.getAll(...refs);
      let batch = db.batch();
      let batchBytes = 0;
      for (let item = 0; item < page.length; item += 1) {
        const event = page[item];
        const obsRef = refs[item];
        const old = existing[item].data();
        const saved = await storedEvent(tenantId, event);
        const observedAt = Timestamp.fromDate(new Date(event.observedAt));
        const observationData = {
          ...saved,
          tenantId,
          firstObservedAt: old?.firstObservedAt || observedAt,
          lastObservedAt: observedAt,
        };
        const observationBytes = Buffer.byteLength(JSON.stringify(observationData), "utf8");
        if (batchBytes && batchBytes + observationBytes > 8 * 1024 * 1024) {
          await batch.commit();
          batch = db.batch();
          batchBytes = 0;
        }
        batch.set(obsRef, observationData, { merge: true });
        batchBytes += observationBytes;
      }
      await batch.commit();
      for (const event of page) {
        const occurrence = byId.get(event.eventId);
        if (!occurrence) continue;
        const occurrenceData = await storedEvent(tenantId, occurrence);
        const createdAt = Timestamp.fromDate(new Date(occurrence.observedAt));
        const occurrenceDocument = occurrenceRef(tenantId, occurrence.eventId);
        const deliveries = recipients.map((recipientUid) => ({
          recipientUid,
          ref: deliveryRef(tenantId, recipientUid, occurrence.eventId),
        }));
        await db.runTransaction(async (transaction) => {
          const existingOccurrence = await transaction.get(occurrenceDocument);
          const existingDeliveries = await Promise.all(
            deliveries.map((delivery) => transaction.get(delivery.ref)),
          );
          if (!existingOccurrence.exists)
            transaction.create(occurrenceDocument, {
              ...occurrenceData,
              tenantId,
              status: "available",
              createdAt,
            });
          for (let recipientIndex = 0; recipientIndex < deliveries.length; recipientIndex += 1) {
            if (existingDeliveries[recipientIndex].exists) continue;
            const { recipientUid, ref } = deliveries[recipientIndex];
            transaction.create(ref, {
              tenantId,
              recipientUid,
              eventId: occurrence.eventId,
              status: "pending",
              createdAt,
            });
          }
        });
      }
    }
    const { warning, error, ...state } = evaluation.state;
    await sourceRef(tenantId, sourceId).set(
      {
        ...(cleanFirestoreValue(state) as Record<string, unknown>),
        ...(checkpoint !== undefined ? { sourceCheckpoint: checkpoint } : {}),
        tenantId,
        sourceId,
        warning: warning ?? null,
        error: error ?? null,
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
  },
};

function decodePageCursor(value: unknown): { createdAtMs: number; id: string } | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > 300)
    throw new HttpsError("invalid-argument", "Cursor de página inválido.");
  try {
    const cursor = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (
      !Number.isSafeInteger(cursor.createdAtMs) ||
      cursor.createdAtMs <= 0 ||
      !eventIdPattern.test(cursor.id)
    )
      throw new Error();
    return cursor;
  } catch {
    throw new HttpsError("invalid-argument", "Cursor de página inválido.");
  }
}

function encodePageCursor(createdAt: Timestamp, id: string) {
  return Buffer.from(JSON.stringify({ createdAtMs: createdAt.toMillis(), id }), "utf8").toString(
    "base64url",
  );
}

function parseEventIds(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100)
    throw new HttpsError("invalid-argument", "Informe de 1 a 100 ocorrências.");
  const ids = [...new Set(value.map((id) => String(id)))];
  if (ids.some((id) => !eventIdPattern.test(id)))
    throw new HttpsError("invalid-argument", "Identificador de ocorrência inválido.");
  return ids;
}

async function authorizeRecipient(tenantId: string, recipientUid: string) {
  if (!tenantIdPattern.test(tenantId) || !/^[\w-]{1,128}$/.test(recipientUid))
    throw new HttpsError("permission-denied", "Destinatário não autorizado.");
  const [userSnapshot, tenantSnapshot] = await Promise.all([
    db.collection("users").doc(recipientUid).get(),
    db.collection("tenants").doc(tenantId).get(),
  ]);
  const profile = userSnapshot.data();
  const tenant = tenantSnapshot.data();
  if (
    !profile ||
    profile.active !== true ||
    profile.role !== "admin" ||
    profile.accessScope === "territory_agenda" ||
    profile.tenantId !== tenantId ||
    tenant?.status !== "active" ||
    tenant.systemMode !== "mandate"
  ) {
    throw new HttpsError("permission-denied", "Destinatário não autorizado para este gabinete.");
  }
}

async function ensureRecipientDeliveries(tenantId: string, recipientUid: string) {
  const collection = root(tenantId).collection("occurrences");
  const cursorRef = root(tenantId).collection("deliveryCursors").doc(recipientUid);
  let cursorData = (await cursorRef.get()).data();
  let complete = false;
  for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
    let query = collection
      .orderBy("createdAt", "asc")
      .orderBy(FieldPath.documentId(), "asc")
      .limit(100);
    if (
      cursorData?.lastCreatedAt instanceof Timestamp &&
      typeof cursorData.lastEventId === "string"
    ) {
      query = query.startAfter(cursorData.lastCreatedAt, cursorData.lastEventId);
    }
    const page = await query.get();
    if (page.empty) {
      complete = true;
      break;
    }
    await Promise.all(
      page.docs.map(async (event) => {
        const ref = deliveryRef(tenantId, recipientUid, event.id);
        await db.runTransaction(async (transaction) => {
          const current = await transaction.get(ref);
          if (!current.exists)
            transaction.create(ref, {
              tenantId,
              recipientUid,
              eventId: event.id,
              status: "pending",
              createdAt: event.get("createdAt") || Timestamp.now(),
            });
        });
      }),
    );
    const last = page.docs[page.docs.length - 1];
    cursorData = { lastCreatedAt: last.get("createdAt"), lastEventId: last.id };
    await cursorRef.set(
      { tenantId, recipientUid, ...cursorData, updatedAt: Timestamp.now() },
      { merge: true },
    );
    if (page.size < 100) {
      complete = true;
      break;
    }
  }
  return complete;
}

export async function listPendingOccurrences(
  tenantId: string,
  recipientUid: string,
  input: { pageSize?: number; cursor?: string } = {},
) {
  await authorizeRecipient(tenantId, recipientUid);
  const pageSize = input.pageSize ?? 50;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)
    throw new HttpsError("invalid-argument", "A página deve conter de 1 a 100 ocorrências.");
  const scanComplete = await ensureRecipientDeliveries(tenantId, recipientUid);
  const cursor = decodePageCursor(input.cursor);
  let query = root(tenantId)
    .collection("deliveries")
    .where("recipientUid", "==", recipientUid)
    .where("status", "==", "pending")
    .orderBy("createdAt", "asc")
    .orderBy(FieldPath.documentId(), "asc")
    .limit(pageSize + 1);
  if (cursor) query = query.startAfter(Timestamp.fromMillis(cursor.createdAtMs), cursor.id);
  const deliveryPage = await query.get();
  const hasMore = deliveryPage.docs.length > pageSize;
  const selected = deliveryPage.docs.slice(0, pageSize);
  const eventRefs = selected.map((delivery) =>
    occurrenceRef(tenantId, String(delivery.get("eventId"))),
  );
  const eventSnapshots = eventRefs.length ? await db.getAll(...eventRefs) : [];
  const items = selected.flatMap((delivery, index) => {
    const event = eventSnapshots[index];
    if (!event.exists) return [];
    return [{ eventId: event.id, occurrence: event.data(), delivery: delivery.data() }];
  });
  const last = selected[selected.length - 1];
  const createdAt = last?.get("createdAt");
  const [sourceSnapshots, latestRun] = await Promise.all([
    root(tenantId).collection("sources").get(),
    root(tenantId).collection("runs").orderBy("completedAt", "desc").limit(1).get(),
  ]);
  const config = (await configRef(tenantId).get()).data();
  const stateUfs = Array.isArray(config?.stateUfs)
    ? config.stateUfs.filter((uf: unknown): uf is string => typeof uf === "string")
    : [];
  const expressions = Array.isArray(config?.expressions)
    ? config.expressions.filter((term: unknown): term is string => typeof term === "string")
    : [];
  const currentRevision = String(
    config?.interestRevision || interestRevision(expressions, stateUfs),
  );
  const expectedSourceIds = expectedLegislativeSourceIds(stateUfs);
  const bySourceId = new Map(sourceSnapshots.docs.map((source) => [source.id, source.data()]));
  const runSnapshot = latestRun.docs[0];
  const runSources = runSnapshot?.get("sources") || {};
  const unconfigured = new Set<string>([
    ...(runSnapshot?.get("unconfiguredSourceIds") || []),
    ...(runSnapshot?.get("unsupportedStateUfs") || []).map(legislativeStateSourceId),
  ]);
  const sources = [...new Set(expectedSourceIds)].map((sourceId) => {
    const data = bySourceId.get(sourceId);
    const lastRun = runSources[sourceId] || null;
    return {
      sourceId,
      status: lastRun?.status || (unconfigured.has(sourceId) ? "unsupported" : "not_run"),
      lastStateStatus: data?.status || "not_run",
      observations: Number(lastRun?.observations || 0),
      occurrences: Number(lastRun?.occurrences || 0),
      lastAttemptAt: data?.lastAttemptAt || null,
      lastSuccessAt: data?.lastSuccessAt || null,
      warning: data?.warning || null,
      error: data?.error || null,
      unconfigured: unconfigured.has(sourceId),
    };
  });
  const unavailableSources = sources
    .filter((source) => source.status !== "ok" || source.unconfigured)
    .map((source) => source.sourceId);
  const latestCollection = runSnapshot
    ? {
        status: runSnapshot.get("status") || "unknown",
        interestRevision: runSnapshot.get("interestRevision") || "",
        startedAt: runSnapshot.get("startedAt") || null,
        completedAt: runSnapshot.get("completedAt") || null,
        sources: runSources,
        unsupportedStateUfs: runSnapshot.get("unsupportedStateUfs") || [],
        unconfiguredSourceIds: runSnapshot.get("unconfiguredSourceIds") || [],
      }
    : null;
  const completedAt = latestCollection?.completedAt;
  const completedAtMs =
    completedAt instanceof Timestamp
      ? completedAt.toMillis()
      : Date.parse(String(completedAt || ""));
  const ageMs = Number.isFinite(completedAtMs) ? Date.now() - completedAtMs : null;
  const revisionCurrent = latestCollection?.interestRevision === currentRevision;
  const isFresh = ageMs !== null && ageMs >= 0 && ageMs <= collectionFreshnessMs;
  if (latestCollection) {
    Object.assign(latestCollection, { currentRevision: revisionCurrent, fresh: isFresh, ageMs });
  }
  const hasUsableResults = sources.some(
    (source) => source.status === "ok" || (source.status === "partial" && source.observations > 0),
  );
  const currentRunValid = !!latestCollection && revisionCurrent && isFresh && hasUsableResults;
  const coverageStatus: "complete" | "partial" | "unavailable" = !currentRunValid
    ? "unavailable"
    : latestCollection!.status === "ok" && unavailableSources.length === 0
      ? "complete"
      : "partial";
  const currentUnavailableSources = currentRunValid
    ? unavailableSources
    : [...new Set(expectedSourceIds)];
  const notes = [
    ...new Set([
      ...sources.flatMap((source) =>
        [source.warning, source.error].filter(
          (value): value is string => typeof value === "string",
        ),
      ),
      ...(latestCollection?.unconfiguredSourceIds || []).map(
        (sourceId: string) => `${sourceId}: adapter não configurado.`,
      ),
      ...(latestCollection?.unsupportedStateUfs || []).map(
        (uf: string) => `${uf}: casa estadual sem adapter aprovado.`,
      ),
      ...(!latestCollection ? ["Nenhuma coleta foi concluída para a configuração atual."] : []),
      ...(latestCollection && !revisionCurrent
        ? ["A coleta pertence a outra revisão de termos ou UFs."]
        : []),
      ...(latestCollection && !isFresh
        ? ["A última coleta ultrapassou a janela de frescor de 90 minutos."]
        : []),
    ]),
  ];
  const emptyReason = items.length
    ? null
    : coverageStatus === "unavailable"
      ? "coverage_unavailable"
      : coverageStatus === "partial"
        ? "coverage_incomplete"
        : !scanComplete
          ? "queue_incomplete"
          : "no_pending_occurrences";
  const occurrenceItems = items.map((item) => {
    const occurrence = (item.occurrence || {}) as Record<string, any>;
    return {
      ...item,
      occurrence: {
        ...occurrence,
        officialUrl: occurrence.url || null,
        source: occurrence.sourceId || null,
        publishedAt: occurrence.occurredAt || occurrence.occurredOn || null,
        matchedTerms: occurrence.matchedTerms || [],
        matchedTermIds: (occurrence.matchedTerms || []).map((term: string) => expressionId(term)),
      },
    };
  });
  return {
    items: occurrenceItems,
    occurrences: occurrenceItems,
    nextCursor:
      hasMore && createdAt instanceof Timestamp ? encodePageCursor(createdAt, last.id) : undefined,
    scanComplete,
    coverage: {
      status: coverageStatus,
      sources,
      unavailableSources: currentUnavailableSources,
      notes,
      latestCollection,
      emptyReason,
    },
    emptyReason,
  };
}

export async function recordOccurrenceDeliveryResult(
  tenantId: string,
  recipientUid: string,
  input: {
    eventIds: unknown;
    outcome: "sent" | "accepted" | "failed" | "retryable" | "uncertain";
    attemptedAt?: string;
    providerMessageId?: string;
  },
) {
  await authorizeRecipient(tenantId, recipientUid);
  if (!["sent", "accepted", "failed", "retryable", "uncertain"].includes(input.outcome))
    throw new HttpsError("invalid-argument", "Resultado de envio inválido.");
  const eventIds = parseEventIds(input.eventIds);
  const attemptedDate = input.attemptedAt ? new Date(input.attemptedAt) : new Date();
  if (Number.isNaN(attemptedDate.getTime()))
    throw new HttpsError("invalid-argument", "Data de tentativa inválida.");
  const attemptedAt = Timestamp.fromDate(attemptedDate);
  const providerMessageId =
    typeof input.providerMessageId === "string"
      ? input.providerMessageId.trim().slice(0, 200)
      : undefined;
  if (
    (input.outcome === "sent" || input.outcome === "accepted") &&
    input.providerMessageId !== undefined &&
    (!providerMessageId || hasControlCharacters(providerMessageId))
  ) {
    throw new HttpsError("invalid-argument", "Identificador do provedor inválido.");
  }
  let sent = 0;
  let failed = 0;
  let uncertain = 0;
  for (const eventId of eventIds) {
    const ref = deliveryRef(tenantId, recipientUid, eventId);
    const outcome = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const current = snapshot.data();
      if (!current || current.eventId !== eventId || current.recipientUid !== recipientUid)
        throw new HttpsError("not-found", "Ocorrência pendente não encontrada.");
      if (current.status === "sent") return "already-sent";
      if (input.outcome === "sent" || input.outcome === "accepted") {
        transaction.set(
          ref,
          {
            status: "sent",
            lastResult: input.outcome,
            attemptedAt,
            lastNotifiedAt: attemptedAt,
            ...(providerMessageId ? { providerMessageId } : {}),
          },
          { merge: true },
        );
        return "sent";
      }
      if (input.outcome === "uncertain") {
        transaction.set(
          ref,
          {
            status: "uncertain",
            lastResult: "uncertain",
            attemptedAt,
            failureCode: "acceptance_uncertain",
          },
          { merge: true },
        );
        return "uncertain";
      }
      transaction.set(
        ref,
        {
          status: "pending",
          lastResult: input.outcome,
          attemptedAt,
          failureCode: input.outcome === "retryable" ? "send_retryable" : "send_failed",
        },
        { merge: true },
      );
      return input.outcome;
    });
    if (outcome === "sent") sent += 1;
    if (outcome === "failed" || outcome === "retryable") failed += 1;
    if (outcome === "uncertain") uncertain += 1;
  }
  if (sent > 0) {
    const recipientState = root(tenantId).collection("recipientStates").doc(recipientUid);
    await db.runTransaction(async (transaction) => {
      const previous = (await transaction.get(recipientState)).data();
      const previousAt = previous?.lastSuccessfulSendAt as Timestamp | undefined;
      if (!previousAt || previousAt.toMillis() <= attemptedAt.toMillis()) {
        transaction.set(
          recipientState,
          {
            tenantId,
            recipientUid,
            lastSuccessfulSendAt: attemptedAt,
            lastSuccessfulProviderMessageId: providerMessageId || null,
          },
          { merge: true },
        );
      }
    });
  }
  return {
    eventIds: eventIds.length,
    sent,
    accepted: sent,
    failed,
    retryable: failed,
    uncertain,
    alreadySent: eventIds.length - sent - failed - uncertain,
  };
}

async function ownMandateTenant(request: CallableRequest) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Entre no sistema.");
  const profile = (await db.collection("users").doc(request.auth.uid).get()).data();
  if (
    !profile ||
    profile.active !== true ||
    profile.role !== "admin" ||
    profile.accessScope === "territory_agenda"
  ) {
    throw new HttpsError(
      "permission-denied",
      "Apenas administradores autorizados do gabinete podem gerenciar os interesses.",
    );
  }
  const tenantId = String(profile.tenantId || "");
  if (!tenantIdPattern.test(tenantId))
    throw new HttpsError("failed-precondition", "O usuário não está vinculado a um gabinete.");
  const tenant = (await db.collection("tenants").doc(tenantId).get()).data();
  if (tenant?.status !== "active" || tenant.systemMode !== "mandate")
    throw new HttpsError("permission-denied", "Acesso restrito ao próprio gabinete ativo.");
  return { tenantId };
}

function normalizeTerms(value: unknown) {
  if (!Array.isArray(value) || value.length > 50)
    throw new HttpsError("invalid-argument", "Informe até 50 palavras ou expressões.");
  const terms = new Map<string, string>();
  for (const item of value) {
    if (
      typeof item !== "string" ||
      item.trim().length < 1 ||
      item.trim().length > 100 ||
      hasControlCharacters(item)
    ) {
      throw new HttpsError("invalid-argument", "Cada expressão deve conter de 1 a 100 caracteres.");
    }
    const text = item.trim();
    const key = text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
    if (!terms.has(key)) terms.set(key, text);
  }
  return [...terms.values()];
}

function normalizeStateUfs(value: unknown) {
  if (!Array.isArray(value) || value.length > 27)
    throw new HttpsError("invalid-argument", "Selecione até 27 UFs.");
  const ufs = [...new Set(value.map((item) => String(item).trim().toUpperCase()))];
  if (ufs.some((uf) => !stateUfSet.has(uf)))
    throw new HttpsError("invalid-argument", "UF inválida.");
  return ufs.sort();
}

export async function handleLegislativeMonitor(request: CallableRequest) {
  const { tenantId } = await ownMandateTenant(request);
  const action = request.data?.action;
  if (action === "listBulletinDeliveryIssues")
    return listBulletinDeliveryIssues(tenantId, request.data?.cursor);
  if (action === "reconcileBulletinDelivery")
    return reconcileBulletinDelivery(tenantId, request.auth!.uid, request.data);
  const ref = configRef(tenantId);
  if (action === "getInterests") {
    const config = (await ref.get()).data();
    return {
      enabled: config?.enabled === true,
      expressions: Array.isArray(config?.expressions) ? config!.expressions : [],
      stateUfs: Array.isArray(config?.stateUfs) ? config!.stateUfs : [],
      matchMode: "any",
      interestRevision: config?.interestRevision || "",
    };
  }
  if (action !== "saveInterests") throw new HttpsError("invalid-argument", "Ação inválida.");
  const expressions = normalizeTerms(request.data?.expressions);
  const stateUfs = normalizeStateUfs(request.data?.stateUfs ?? []);
  const enabled = request.data?.enabled !== false && expressions.length > 0;
  const revision = interestRevision(expressions, stateUfs);
  const now = Timestamp.now();
  await db.runTransaction(async (transaction) => {
    transaction.set(
      ref,
      {
        tenantId,
        enabled,
        expressions,
        stateUfs,
        matchMode: "any",
        interestRevision: revision,
        updatedAt: now,
      },
      { merge: true },
    );
    transaction.set(root(tenantId), { tenantId, enabled, updatedAt: now }, { merge: true });
  });
  return { enabled, expressions, stateUfs, matchMode: "any", interestRevision: revision };
}

export const manageLegislativeMonitor = onCall(
  { ...functionOptions, cors: true },
  handleLegislativeMonitor,
);

export const pollLegislativeMonitor = onSchedule(
  {
    ...functionOptions,
    maxInstances: 1,
    concurrency: 1,
    schedule: "every 60 minutes",
    timeZone: "America/Sao_Paulo",
    retryCount: 0,
  },
  async () => {
    const monitors = await db.collection("legislativeMonitors").where("enabled", "==", true).get();
    for (const monitor of monitors.docs) {
      const tenantId = monitor.id;
      const operationId = randomUUID();
      const startedAt = new Date().toISOString();
      let runInterestRevision = "";
      try {
        const tenant = (await db.collection("tenants").doc(tenantId).get()).data();
        if (tenant?.status !== "active" || tenant.systemMode !== "mandate") continue;
        const config = (await configRef(tenantId).get()).data();
        const expressions = Array.isArray(config?.expressions)
          ? config!.expressions.filter((term: unknown): term is string => typeof term === "string")
          : [];
        if (config?.enabled !== true || !expressions.length) continue;
        const stateUfs = Array.isArray(config?.stateUfs)
          ? config!.stateUfs.filter((uf: unknown): uf is string => typeof uf === "string")
          : [];
        runInterestRevision = String(
          config.interestRevision || interestRevision(expressions, stateUfs),
        );
        const { sources, unsupportedStateUfs, unconfiguredSourceIds } =
          buildLegislativeSources(stateUfs);
        const report = await collectTenantSources({
          tenantId,
          expressions,
          interestRevision: runInterestRevision,
          sources,
          store: legislativeMonitorStore,
          now: startedAt,
        });
        for (const uf of unsupportedStateUfs) {
          await sourceRef(tenantId, legislativeStateSourceId(uf)).set(
            {
              tenantId,
              sourceId: legislativeStateSourceId(uf),
              status: "unsupported",
              warning: "Contrato de coleta repetível pendente para esta casa.",
              lastAttemptAt: startedAt,
              updatedAt: Timestamp.now(),
            },
            { merge: true },
          );
        }
        for (const sourceId of unconfiguredSourceIds) {
          await sourceRef(tenantId, sourceId).set(
            {
              tenantId,
              sourceId,
              status: "unsupported",
              warning: "Adaptador ainda não configurado para esta fonte aprovada.",
              lastAttemptAt: startedAt,
              updatedAt: Timestamp.now(),
            },
            { merge: true },
          );
        }
        const status =
          report.status === "ok" &&
          unsupportedStateUfs.length === 0 &&
          unconfiguredSourceIds.length === 0
            ? "ok"
            : "partial";
        const runId = operationId;
        await root(tenantId)
          .collection("runs")
          .doc(runId)
          .set({
            tenantId,
            operationId,
            status,
            interestRevision: runInterestRevision,
            startedAt: Timestamp.fromDate(new Date(startedAt)),
            completedAt: Timestamp.now(),
            sources: report.sources,
            unsupportedStateUfs,
            unconfiguredSourceIds,
            expiresAt: Timestamp.fromMillis(Date.now() + 90 * 24 * 60 * 60 * 1000),
          });
        logger.info("legislative-monitor.run", {
          operationId,
          tenantId,
          status,
          sourceCount: Object.keys(report.sources).length,
          unsupportedStateCount: unsupportedStateUfs.length,
        });
      } catch {
        await root(tenantId)
          .collection("runs")
          .doc(operationId)
          .set({
            tenantId,
            operationId,
            status: "error",
            interestRevision: runInterestRevision,
            startedAt: Timestamp.fromDate(new Date(startedAt)),
            completedAt: Timestamp.now(),
            errorCode: "monitor_run_failed",
            expiresAt: Timestamp.fromMillis(Date.now() + 90 * 24 * 60 * 60 * 1000),
          });
        logger.error("legislative-monitor.run", { operationId, tenantId, status: "error" });
      }
    }
  },
);
