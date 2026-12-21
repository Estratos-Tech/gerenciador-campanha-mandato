import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { MandatoPolicyError } from "./mandato-policy";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { privateMandatoBucket as eventBucket } from "./mandato-private-storage";
import { renderMandatoBriefPdf, type EventPdfAppendix } from "./mandato-brief-pdf";

type Data = Record<string, any>;
export type EventMediaStore = {
  put(path: string, bytes: Buffer, mime: string, hash: string): Promise<{ generation: string }>;
  sign(path: string, generation: string, expiresAt: number): Promise<string>;
  download?(path: string, generation: string): Promise<Buffer>;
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
  async download(path, generation) {
    const [bytes] = await eventBucket().file(path, { generation }).download();
    return bytes;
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
      exportEventReport: ["eventId"],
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
    if (q.action === "exportEventReport") {
      const snapshot = await db.runTransaction(async (tx) => {
        const { actor, event, data } = await context(tx, "politica.eventos.read");
        assertMandatoAction(actor.actor, "politica.eventos.ata.read", actor.tenantId);
        const [minutes, photos] = await Promise.all([
          tx.get(event.collection("minuteBlocks").orderBy("__name__").limit(201)),
          tx.get(event.collection("photos").orderBy("__name__").limit(101)),
        ]);
        if (minutes.size > 200)
          throw new HttpsError("resource-exhausted", "A ata excede o limite de 200 blocos do relatório.");
        if (
          typeof data.title !== "string" || typeof data.location !== "string" ||
          !Number.isFinite(Date.parse(data.startsAt)) ||
          !Number.isSafeInteger(data.registrationCount) || data.registrationCount < 0 ||
          !Number.isSafeInteger(data.checkInCount) || data.checkInCount < 0
        ) throw new HttpsError("failed-precondition", "Dados do evento indisponíveis para o relatório.");
        const blocks = minutes.docs.map((doc) => {
          const row = doc.data();
          if (!["text", "agenda", "follow_up"].includes(row.kind) ||
              typeof row.text !== "string" || typeof row.completed !== "boolean")
            throw new HttpsError("failed-precondition", "Bloco da ata incompatível com o relatório.");
          return {
            id: doc.id, kind: row.kind, text: row.text, completed: row.completed, revision: row.revision,
            createdAt: row.createdAt instanceof Timestamp ? row.createdAt.toMillis() : 0,
          };
        }).sort((first, second) => first.createdAt - second.createdAt || first.id.localeCompare(second.id));
        const eligible: { id: string; path: string; generation: string; mime: string; size: number }[] = [];
        let omitted = 0, totalBytes = 0;
        for (const doc of photos.docs.slice(0, 100)) {
          const photo = doc.data(), expected = `mandato-events/${actor.tenantId}/${q.eventId}/${doc.id}`;
          if (
            eligible.length >= 12 || photo.schemaVersion !== 1 || photo.path !== expected ||
            typeof photo.generation !== "string" || !/^\d+$/.test(photo.generation) ||
            !["image/jpeg", "image/png"].includes(photo.mime) ||
            !Number.isSafeInteger(photo.size) || photo.size <= 0 ||
            photo.size > 2 * 1024 * 1024 || totalBytes + photo.size > 3 * 1024 * 1024 ||
            !Array.isArray(photo.registrationIds) || photo.registrationIds.length > 20 ||
            photo.registrationIds.some((id: unknown) => typeof id !== "string" || !uuid.test(id))
          ) { omitted++; continue; }
          try {
            await consent(tx, event, photo.registrationIds);
          } catch (error) {
            if (!(error instanceof HttpsError) || error.code !== "failed-precondition") throw error;
            omitted++;
            continue;
          }
          totalBytes += photo.size;
          eligible.push({ id: doc.id, path: expected, generation: photo.generation, mime: photo.mime, size: photo.size });
        }
        return {
          tenantId: actor.tenantId, createdAt: new Date().toISOString(),
          event: {
            title: data.title, location: data.location, startsAt: data.startsAt,
            endsAt: data.endsAt ?? null, revision: data.revision,
            registrationCount: data.registrationCount, checkInCount: data.checkInCount,
            waitingCount: Number.isSafeInteger(data.withdrawalsBeforeEntry) && data.withdrawalsBeforeEntry >= 0 &&
              data.registrationCount >= data.checkInCount + data.withdrawalsBeforeEntry
              ? data.registrationCount - data.checkInCount - data.withdrawalsBeforeEntry : null,
          },
          blocks, eligible, omitted, photosPartial: photos.size > 100,
        };
      });
      const photos: EventPdfAppendix["photos"] = [];
      let unavailable = snapshot.omitted;
      for (const photo of snapshot.eligible) {
        try {
          const bytes = await store.download?.(photo.path, photo.generation);
          if (!bytes || bytes.length !== photo.size) { unavailable++; continue; }
          photos.push({ id: photo.id, mime: photo.mime, bytes });
        } catch {
          unavailable++;
        }
      }
      const event = snapshot.event;
      const groups = [
        ["agenda", "Pautas discutidas"],
        ["text", "Anotações"],
        ["follow_up", "Encaminhamentos"],
      ] as const;
      const body = [
        `Evento: ${event.title}\nLocal: ${event.location}\nInício: ${event.startsAt}\nFim: ${event.endsAt ?? "Não informado"}\nRevisão: ${event.revision}\nID: ${q.eventId}`,
        `Inscrições cumulativas: ${event.registrationCount}\nCheck-ins internos: ${event.checkInCount}\nAguardando entrada: ${event.waitingCount ?? "Não informado"}`,
        ...groups.map(([kind, label]) => [
          label + ":",
          ...snapshot.blocks.filter((block) => block.kind === kind).map((block) =>
            (kind === "follow_up" ? (block.completed ? "Concluído - " : "Pendente - ") : "") + block.text),
          ...(snapshot.blocks.some((block) => block.kind === kind) ? [] : ["Nenhum registro."]),
        ].join("\n")),
        `Acervo: ${photos.length} foto(s) selecionada(s) para o anexo; ${unavailable} foto(s) não incluída(s) por consentimento, limite ou indisponibilidade.` +
          (snapshot.photosPartial ? " Há registros adicionais além das primeiras 100 fotos consultadas." : ""),
      ].join("\n\n");
      const contentHash = sha([event, snapshot.blocks, photos.map((photo) => [photo.id, createHash("sha256").update(photo.bytes).digest("hex")]), unavailable, snapshot.photosPartial]);
      const rendered = await renderMandatoBriefPdf({
        reportId: sha([snapshot.tenantId, q.eventId, snapshot.createdAt, contentHash]),
        createdAt: snapshot.createdAt, years: [], scopeLabel: event.title, body,
        notice: "Uso interno do gabinete. As presenças são check-ins internos e as inscrições não verificam identidade. A ata contém registros da equipe. O acervo respeita o consentimento atual; fotos adicionais permanecem no acervo autorizado. Cada exportação representa a leitura do momento indicado. Caracteres indisponíveis na fonte são identificados pelo código Unicode entre colchetes.",
        contentHash,
      }, "inline", { photos });
      await db.runTransaction(async (tx) => {
        const { actor, event } = await context(tx, "politica.eventos.read", snapshot.tenantId);
        assertMandatoAction(actor.actor, "politica.eventos.ata.read", actor.tenantId);
        const selected = snapshot.eligible.filter((photo) => photos.some((image) => image.id === photo.id));
        for (const photo of selected) {
          const saved = (await tx.get(event.collection("photos").doc(photo.id))).data();
          if (saved?.generation !== photo.generation || saved?.path !== photo.path)
            throw new HttpsError("failed-precondition", "Acervo alterado durante a geração do relatório.");
          await consent(tx, event, saved.registrationIds);
        }
      });
      return {
        version: 1, eventId: q.eventId, mime: "application/pdf", pages: rendered.pages,
        base64: Buffer.from(rendered.bytes).toString("base64"),
      };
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
            subjectCount: d.get("registrationIds").length,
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
