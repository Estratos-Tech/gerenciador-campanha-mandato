import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { MandatoPolicyError } from "./mandato-policy";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { privateMandatoBucket as eventBucket } from "./mandato-private-storage";

type Data = Record<string, any>;
export type EventMediaStore = {
  put(path: string, bytes: Buffer, mime: string, hash: string): Promise<{ generation: string }>;
  sign(path: string, generation: string, expiresAt: number): Promise<string>;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const invalid = (): never => {
  throw new HttpsError("invalid-argument", "Pedido inválido.");
};
const storage: EventMediaStore = {
  async put(path, bytes, mime, hash) {
    const file = eventBucket().file(path);
    try {
      await file.save(bytes, {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: {
          contentType: mime,
          cacheControl: "private, no-store",
          metadata: { sha256: hash },
        },
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 412) throw error;
    }
    const [metadata] = await file.getMetadata();
    if (
      metadata.metadata?.sha256 !== hash ||
      String(metadata.size) !== String(bytes.length) ||
      metadata.contentType !== mime ||
      !metadata.generation
    )
      throw new HttpsError("failed-precondition", "Objeto não corresponde ao upload reservado.");
    return { generation: String(metadata.generation) };
  },
  async sign(path, generation, expiresAt) {
    const [url] = await eventBucket().file(path).getSignedUrl({
      version: "v4",
      action: "read",
      expires: expiresAt,
      responseDisposition: "attachment",
      responseType: "application/octet-stream",
      queryParams: { generation },
    });
    return url;
  },
};

/** Media is private, immutable and has no Firebase download token. */
export async function handleMandatoEventMedia(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  enabled = false,
  store: EventMediaStore = storage,
) {
  if (!enabled) throw new HttpsError("failed-precondition", "Acervo indisponível.");
  assertCredentialFirestoreProject(db);
  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
    const q = input as Data;
    const fields: Record<string, string[]> = {
      uploadPhoto: [
        "eventId",
        "operationId",
        "base64",
        "mime",
        "registrationIds",
        "subjectsDeclaration",
      ],
      getPhotoLink: ["eventId", "photoId"],
      listPhotos: ["eventId", "afterId", "limit"],
    };
    if (
      q.version !== 1 ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k)) ||
      !uuid.test(q.eventId)
    )
      invalid();
    if (
      (q.action === "uploadPhoto" && !uuid.test(q.operationId)) ||
      (q.photoId !== undefined && !/^[a-f0-9]{64}$/.test(q.photoId)) ||
      (q.afterId !== undefined && !/^[a-f0-9]{64}$/.test(q.afterId))
    )
      invalid();
    const limit = q.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) invalid();
    let bytes: Buffer = Buffer.alloc(0),
      requestHash = "";
    if (q.action === "uploadPhoto") {
      if (
        typeof q.base64 !== "string" ||
        q.base64.length > 2800000 ||
        !q.base64.length ||
        !["image/jpeg", "image/png"].includes(q.mime) ||
        !Array.isArray(q.registrationIds) ||
        q.registrationIds.length > 20 ||
        q.registrationIds.some((id: unknown) => typeof id !== "string" || !uuid.test(id)) ||
        new Set(q.registrationIds).size !== q.registrationIds.length ||
        !["listed_participants_only", "no_identifiable_people"].includes(q.subjectsDeclaration) ||
        (q.subjectsDeclaration === "listed_participants_only") !== q.registrationIds.length > 0
      )
        invalid();
      bytes = Buffer.from(q.base64, "base64");
      if (
        bytes.length > 2 * 1024 * 1024 ||
        bytes.toString("base64") !== q.base64 ||
        (q.mime === "image/png"
          ? !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : bytes.length < 4 ||
            !bytes.subarray(0, 2).equals(Buffer.from([255, 216])) ||
            !bytes.subarray(-2).equals(Buffer.from([255, 217])))
      )
        invalid();
      requestHash = sha([
        q.eventId,
        q.mime,
        createHash("sha256").update(bytes).digest("hex"),
        q.registrationIds,
        q.subjectsDeclaration,
      ]);
    }
    async function context(
      tx: Transaction,
      permission: "politica.eventos.read" | "politica.eventos.write",
      expectedTenant?: string,
    ) {
      const actor = await politicalContext(db, tx, uid);
      assertMandatoAction(actor.actor, permission, actor.tenantId);
      if (expectedTenant && actor.tenantId !== expectedTenant)
        throw new HttpsError("permission-denied", "Escopo alterado.");
      const event = db.doc(`mandatoEvents/${actor.tenantId}/events/${q.eventId}`),
        data = (await tx.get(event)).data();
      if (data?.schemaVersion !== 1 || (actor.treeRoot && data.rootLeaderId !== actor.treeRoot))
        throw new HttpsError("not-found", "Evento não encontrado.");
      return { actor, event, data };
    }
    async function consent(
      tx: Transaction,
      event: FirebaseFirestore.DocumentReference,
      ids: string[],
    ) {
      if (!ids.length) return;
      const registrations = await tx.getAll(
        ...ids.map((id) => event.collection("registrations").doc(id)),
      );
      if (
        registrations.some(
          (r) =>
            r.get("state") !== "registered" ||
            r.get("consents.photos") !== true ||
            r.get("consents.participation") !== true,
        )
      )
        throw new HttpsError("failed-precondition", "Consentimento atual de imagem indisponível.");
    }
    if (q.action === "listPhotos")
      return await db.runTransaction(async (tx) => {
        const { event } = await context(tx, "politica.eventos.read");
        let query = event.collection("photos").orderBy("__name__");
        if (q.afterId) query = query.startAfter(q.afterId);
        const result = await tx.get(query.limit(limit + 1)),
          docs = result.docs.slice(0, limit);
        // Metadata never grants access to bytes. getPhotoLink revalidates every subject.
        return {
          version: 1,
          items: docs.map((d) => ({
            id: d.id,
            mime: d.get("mime"),
            size: d.get("size"),
            createdAt: d.get("createdAt").toDate().toISOString(),
            subjectEvidence: "OPERATOR_DECLARATION",
          })),
          nextAfterId: result.size > limit ? docs[docs.length - 1].id : null,
          faceSearch: "not_supported",
        };
      });
    if (q.action === "getPhotoLink") {
      if (!q.photoId) invalid();
      const authorized = await db.runTransaction(async (tx) => {
        const { actor, event } = await context(tx, "politica.eventos.read"),
          photo = (await tx.get(event.collection("photos").doc(q.photoId))).data();
        if (!photo || photo.schemaVersion !== 1)
          throw new HttpsError("not-found", "Foto não encontrada.");
        await consent(tx, event, photo.registrationIds);
        const expected = `mandato-events/${actor.tenantId}/${q.eventId}/${q.photoId}`;
        if (
          photo.path !== expected ||
          typeof photo.generation !== "string" ||
          !/^\d+$/.test(photo.generation)
        )
          throw new HttpsError("failed-precondition", "Objeto indisponível.");
        return { tenantId: actor.tenantId, path: expected, generation: photo.generation };
      });
      const expiresAt = Date.now() + 60000,
        url = await store.sign(authorized.path, authorized.generation, expiresAt);
      await db.runTransaction(async (tx) => {
        const { event } = await context(tx, "politica.eventos.read", authorized.tenantId),
          photo = (await tx.get(event.collection("photos").doc(q.photoId))).data();
        if (!photo || photo.generation !== authorized.generation)
          throw new HttpsError("failed-precondition", "Objeto alterado.");
        await consent(tx, event, photo.registrationIds);
      });
      if (expiresAt <= Date.now())
        throw new HttpsError(
          "unavailable",
          "O link venceu durante a assinatura. Solicite outro download.",
        );
      return {
        version: 1,
        url,
        expiresAt: new Date(expiresAt).toISOString(),
        faceSearch: "not_supported",
      };
    }
    const reservation = await db.runTransaction(async (tx) => {
      const { actor, event, data } = await context(tx, "politica.eventos.write");
      if (!data.active) throw new HttpsError("failed-precondition", "Evento inativo.");
      await consent(tx, event, q.registrationIds);
      const operation = db.doc(
          `mandatoEvents/${actor.tenantId}/mediaOperators/${actor.uid}/operations/${q.operationId}`,
        ),
        receipt = (await tx.get(operation)).data();
      if (receipt && receipt.requestHash !== requestHash)
        throw new HttpsError("aborted", "Identificador já utilizado.");
      const photoId = sha([actor.uid, q.operationId]),
        path = `mandato-events/${actor.tenantId}/${q.eventId}/${photoId}`;
      if (!receipt)
        tx.create(operation, {
          requestHash,
          eventId: q.eventId,
          photoId,
          state: "pending",
          createdAt: Timestamp.now(),
        });
      return { tenantId: actor.tenantId, photoId, path, completed: receipt?.state === "completed" };
    });
    if (reservation.completed)
      return { version: 1, status: "completed", photoId: reservation.photoId };
    const hash = createHash("sha256").update(bytes).digest("hex"),
      stored = await store.put(reservation.path, bytes, q.mime, hash);
    return await db.runTransaction(async (tx) => {
      const { actor, event, data } = await context(
        tx,
        "politica.eventos.write",
        reservation.tenantId,
      );
      if (!data.active) throw new HttpsError("failed-precondition", "Evento inativo.");
      await consent(tx, event, q.registrationIds);
      const operation = db.doc(
          `mandatoEvents/${actor.tenantId}/mediaOperators/${actor.uid}/operations/${q.operationId}`,
        ),
        receipt = (await tx.get(operation)).data();
      if (receipt?.requestHash !== requestHash)
        throw new HttpsError("aborted", "Reserva alterada.");
      if (receipt.state !== "completed") {
        tx.create(event.collection("photos").doc(reservation.photoId), {
          schemaVersion: 1,
          path: reservation.path,
          generation: stored.generation,
          mime: q.mime,
          size: bytes.length,
          sha256: hash,
          registrationIds: q.registrationIds,
          subjectsDeclaration: q.subjectsDeclaration,
          actorUid: actor.uid,
          createdAt: Timestamp.now(),
        });
        tx.update(operation, { state: "completed", completedAt: Timestamp.now() });
      }
      return { version: 1, status: "completed", photoId: reservation.photoId };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error instanceof MandatoPolicyError)
      throw new HttpsError(
        error.reason === "AUTH_REQUIRED"
          ? "unauthenticated"
          : error.reason === "ACTION_FORBIDDEN"
            ? "permission-denied"
            : "failed-precondition",
        "Acervo não autorizado.",
        { reason: error.reason },
      );
    throw new HttpsError(
      "unavailable",
      "Acervo indisponível. Repita com o mesmo identificador de operação.",
    );
  }
}
