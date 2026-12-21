import { assertMandatoOperationalAction as assertMandatoAction } from "./mandato-authorization";
import { createHash, createHmac } from "node:crypto";
import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { MandatoPolicyError } from "./mandato-policy";
import { politicalContext } from "./mandato-political";
import { eventProposalOptions, eventProposalDetails, validateEventProposals } from "./mandato-political-relations";
import { assertCredentialFirestoreProject } from "./integration-credentials";

type Data = Record<string, any>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const invalid = (): never => {
  throw new MandatoPolicyError("INVALID_REQUEST");
};
const revision = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER;
const text = (v: unknown, max: number) => {
  if (typeof v !== "string" || !v.trim() || v.length > max) invalid();
  return (v as string).trim();
};
const personIds = (v: unknown) => {
  if (!Array.isArray(v) || v.length > 50) invalid();
  const raw = v as unknown[];
  if (raw.some(id => typeof id !== "string" || !id.trim() || id.length > 128)) invalid();
  const ids = raw.map(id => (id as string).trim());
  if (new Set(ids).size !== ids.length) invalid();
  return ids;
};
function date(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 40 ||
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    invalid();
  const [y, m, d] = (value as string).slice(0, 10).split("-").map(Number),
    calendar = new Date(Date.UTC(y, m - 1, d));
  if (
    calendar.getUTCFullYear() !== y ||
    calendar.getUTCMonth() !== m - 1 ||
    calendar.getUTCDate() !== d
  )
    invalid();
  return new Date(value as string).toISOString();
}
function key(input: Uint8Array | undefined) {
  if (!input || input.byteLength < 32)
    throw new HttpsError("failed-precondition", "Credencial de inscrição pública indisponível.");
  return input;
}
const credential = (secret: Uint8Array, claims: unknown) =>
  createHmac("sha256", secret).update(JSON.stringify(claims)).digest("base64url");
const policy = {
  version: "v1",
  participation: "Usar os dados informados para inscrição e organização deste evento.",
  whatsapp: "Receber comunicações do gabinete por WhatsApp.",
  email: "Receber comunicações do gabinete por e-mail.",
  photos: "Autorizar o uso de imagem no acervo interno deste evento.",
};
async function receiptResult(receipt: Data, load: () => Promise<Uint8Array>) {
  if (!receipt.inviteClaims) return receipt.result;
  const secret = await load();
  if (receipt.signingKeyHash !== createHash("sha256").update(secret).digest("hex"))
    throw new HttpsError(
      "failed-precondition",
      "A chave do convite mudou. Emita um novo convite com outro identificador.",
    );
  return { ...receipt.result, token: credential(secret, receipt.inviteClaims) };
}
const publicEvent = (id: string, event: Data) => ({
  version: 1,
  id,
  title: event.title,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  location: event.location,
  consentPolicy: policy,
});

export async function handleMandatoEvents(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: {
    enabled?: boolean;
    tokenKey?: Uint8Array;
    loadTokenKey?: () => Promise<Uint8Array>;
  } = {},
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new HttpsError("invalid-argument", "Pedido inválido.");
  const q = input as Data;
  let keyPromise: Promise<Uint8Array> | undefined;
  const signingKey = () =>
    (keyPromise ??= Promise.resolve(options.tokenKey ?? options.loadTokenKey?.()).then((value) =>
      key(value),
    ));
  // Previously issued opt-out capabilities keep working when new registration is disabled.
  if (!options.enabled && !["withdrawRegistration", "revokeConsent"].includes(q.action))
    throw new HttpsError("failed-precondition", "Eventos indisponíveis.");
  assertCredentialFirestoreProject(db);
  try {
    const fields: Record<string, string[]> = {
      saveEvent: ["eventId", "operationId", "expectedRevision", "fields"],
      getEvent: ["eventId"],
      listEvents: ["afterId", "limit"],
      listEventProposalOptions: ["year", "afterCode"],
      createInvite: ["eventId", "operationId", "expiresAt"],
      getPublicEvent: ["token"],
      registerPublic: [
        "token",
        "registrationId",
        "name",
        "phone",
        "email",
        "consents",
        "consentVersion",
        "municipality",
        "topic",
        "organization",
      ],
      withdrawRegistration: ["token"],
      revokeConsent: ["token", "purposes"],
      listRegistrations: ["eventId", "afterId", "limit"],
      listMinuteBlocks: ["eventId", "afterId", "limit"],
      saveMinuteBlock: ["eventId", "blockId", "operationId", "expectedRevision", "fields"],
      checkIn: ["eventId", "registrationId", "operationId"],
      inspectOperation: ["operationId"],
    };
    if (
      q.version !== 1 ||
      typeof q.action !== "string" ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k))
    )
      invalid();
    for (const id of ["eventId", "operationId", "registrationId", "blockId"])
      if (q[id] !== undefined && (typeof q[id] !== "string" || !uuid.test(q[id]))) invalid();
    const limit = q.limit ?? 20;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 20 ||
      (q.afterId !== undefined && (typeof q.afterId !== "string" || !uuid.test(q.afterId)))
    )
      invalid();
    if (
      q.action === "revokeConsent" &&
      (!Array.isArray(q.purposes) ||
        !q.purposes.length ||
        q.purposes.length > 3 ||
        new Set(q.purposes).size !== q.purposes.length ||
        q.purposes.some((p: unknown) => !["whatsapp", "email", "photos"].includes(p as string)))
    )
      invalid();
    const publicAction = [
      "getPublicEvent",
      "registerPublic",
      "withdrawRegistration",
      "revokeConsent",
    ].includes(q.action);
    if (publicAction) {
      if (typeof q.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(q.token)) invalid();
      return await db.runTransaction(async (tx) => {
        if (q.action === "withdrawRegistration" || q.action === "revokeConsent") {
          const cap = (
            await tx.get(db.doc(`mandatoRegistrationCapabilities/${sha(q.token)}`))
          ).data();
          if (!cap) throw new HttpsError("not-found", "Credencial indisponível.");
          const ref = db.doc(
              `mandatoEvents/${cap.tenantId}/events/${cap.eventId}/registrations/${cap.registrationId}`,
            ),
            registration = (await tx.get(ref)).data();
          if (!registration) throw new HttpsError("not-found", "Inscrição indisponível.");
          if (q.action === "revokeConsent") {
            const update: Data = {};
            for (const purpose of q.purposes)
              if (registration.consents?.[purpose] === true) {
                update[`consents.${purpose}`] = false;
                update[`consentRevocations.${purpose}`] = Timestamp.now();
              }
            if (Object.keys(update).length) tx.update(ref, update);
            return { version: 1, status: "revoked", purposes: q.purposes };
          }
          if (registration.state !== "withdrawn") {
            const eventRef = ref.parent.parent!;
            const event = (await tx.get(eventRef)).data();
            const checkIn = await tx.get(eventRef.collection("checkins").doc(ref.id));
            // Historical events without this counter cannot distinguish prior withdrawals.
            if (!checkIn.exists && event && revision(event.withdrawalsBeforeEntry)) {
              tx.update(eventRef, { withdrawalsBeforeEntry: event.withdrawalsBeforeEntry + 1 });
            }
            tx.update(ref, {
              state: "withdrawn",
              consents: {
                participation: false,
                whatsapp: false,
                email: false,
                photos: false,
                version: policy.version,
              },
              withdrawnAt: Timestamp.now(),
            });
          }
          return { version: 1, status: "withdrawn" };
        }
        const invitation = (await tx.get(db.doc(`mandatoEventInvites/${sha(q.token)}`))).data();
        if (
          !invitation ||
          typeof invitation.expiresAt?.toMillis !== "function" ||
          invitation.expiresAt.toMillis() <= Date.now()
        )
          throw new HttpsError("failed-precondition", "Inscrição indisponível.");
        const issuer = await politicalContext(db, tx, invitation.issuerUid);
        assertMandatoAction(issuer.actor, "politica.eventos.write", issuer.tenantId);
        if (issuer.tenantId !== invitation.tenantId)
          throw new HttpsError("failed-precondition", "Inscrição indisponível.");
        const ref = db.doc(`mandatoEvents/${issuer.tenantId}/events/${invitation.eventId}`),
          event = (await tx.get(ref)).data();
        if (
          !event?.active ||
          !event.publicRegistrationEnabled ||
          event.revision !== invitation.eventRevision ||
          (issuer.treeRoot && event.rootLeaderId !== issuer.treeRoot)
        )
          throw new HttpsError("failed-precondition", "Inscrição indisponível.");
        if (q.action === "getPublicEvent") return publicEvent(ref.id, event);
        if (
          !q.registrationId ||
          q.consentVersion !== policy.version ||
          !q.consents ||
          typeof q.consents !== "object" ||
          Array.isArray(q.consents) ||
          Object.keys(q.consents).some(
            (k) => !["participation", "whatsapp", "email", "photos"].includes(k),
          ) ||
          q.consents.participation !== true ||
          ["participation", "whatsapp", "email", "photos"].some(
            (k) => typeof q.consents[k] !== "boolean",
          )
        )
          invalid();
        const name = text(q.name, 200),
          phone = q.phone === undefined ? null : q.phone,
          email = q.email === undefined ? null : q.email;
        if (
          (phone !== null && (typeof phone !== "string" || !/^\+?\d{10,15}$/.test(phone))) ||
          (email !== null &&
            (typeof email !== "string" ||
              email.length > 254 ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
          (q.consents.whatsapp && !phone) ||
          (q.consents.email && !email)
        )
          invalid();
        const municipality = q.municipality === undefined ? null : text(q.municipality, 150);
        const topic = q.topic === undefined ? null : text(q.topic, 150);
        const organization = q.organization === undefined ? null : text(q.organization, 200);
        const consents = {
          participation: true,
          whatsapp: q.consents.whatsapp === true,
          email: q.consents.email === true,
          photos: q.consents.photos === true,
          version: policy.version,
        };
        const requestHash =
          municipality === null && topic === null && organization === null
            ? sha([sha(q.token), name, phone, email, consents])
            : sha([sha(q.token), name, phone, email, consents, municipality, topic, organization]);
        const registrationRef = ref.collection("registrations").doc(q.registrationId),
          existing = (await tx.get(registrationRef)).data();
        if (existing && existing.requestHash !== requestHash)
          throw new HttpsError("aborted", "O identificador de inscrição já foi utilizado.");
        const manage = credential(await signingKey(), [
          "manage",
          issuer.tenantId,
          ref.id,
          q.registrationId,
          requestHash,
        ]);
        const capability = db.doc(`mandatoRegistrationCapabilities/${sha(manage)}`),
          capabilityExists = (await tx.get(capability)).exists;
        if (!existing) {
          if (
            !Number.isSafeInteger(event.registrationCount) ||
            event.registrationCount < 0 ||
            event.registrationCount >= Number.MAX_SAFE_INTEGER
          )
            throw new HttpsError("failed-precondition", "Contagem de inscrições indisponível.");
          if (event.registrationCount >= 5000)
            throw new HttpsError(
              "resource-exhausted",
              "Limite de inscrições deste evento atingido.",
            );
          tx.create(registrationRef, {
            name,
            phone,
            email,
            municipality,
            topic,
            organization,
            consents,
            requestHash,
            state: "registered",
            identityStatus: "SELF_DECLARED",
            channelOwnership: "unverified",
            createdAt: Timestamp.now(),
            inviteId: invitation.inviteId,
            issuerUid: invitation.issuerUid,
            rootLeaderId: event.rootLeaderId,
            consentedAt: Timestamp.now(),
          });
          tx.update(ref, { registrationCount: event.registrationCount + 1 });
        }
        if (!capabilityExists)
          tx.create(capability, {
            tenantId: issuer.tenantId,
            eventId: ref.id,
            registrationId: q.registrationId,
          });
        return {
          version: 1,
          status: existing?.state ?? "registered",
          registrationId: q.registrationId,
          managementToken: manage,
          channelOwnership: "unverified",
          checkIn: false,
        };
      });
    }
    const writes = ["saveEvent", "createInvite", "checkIn", "saveMinuteBlock"].includes(q.action);
    if (
      (writes && !q.operationId) ||
      (!["listEvents", "listEventProposalOptions", "inspectOperation"].includes(q.action) && !q.eventId) ||
      (q.action === "inspectOperation" && !q.operationId)
    )
      invalid();
    let payload: Data = {};
    if (q.action === "saveEvent") {
      const f = q.fields;
      if (
        !revision(q.expectedRevision) ||
        !f ||
        typeof f !== "object" ||
        Array.isArray(f) ||
        Object.keys(f).some(
          (k) =>
            ![
              "title",
              "startsAt",
              "endsAt",
              "location",
              "active",
              "publicRegistrationEnabled",
              "requester",
              "officeResponsible",
              "officeResponsiblePersonIds",
              "assessors",
              "assessorPersonIds",
              "amendmentReferences",
              "budgetProposals",
            ].includes(k),
        ) ||
        typeof f.active !== "boolean" ||
        typeof f.publicRegistrationEnabled !== "boolean"
      )
        invalid();
      payload = {
        title: text(f.title, 200),
        startsAt: date(f.startsAt),
        endsAt: f.endsAt === null ? null : date(f.endsAt),
        location: text(f.location, 300),
        active: f.active,
        publicRegistrationEnabled: f.publicRegistrationEnabled,
        ...(f.requester !== undefined
          ? { requester: f.requester === null ? null : text(f.requester, 300) }
          : {}),
        ...(f.officeResponsible !== undefined
          ? {
              officeResponsible:
                f.officeResponsible === null ? null : text(f.officeResponsible, 200),
            }
          : {}),
        ...(f.officeResponsiblePersonIds !== undefined
          ? { officeResponsiblePersonIds: personIds(f.officeResponsiblePersonIds) }
          : {}),
        ...(f.assessors !== undefined
          ? { assessors: f.assessors === null ? null : text(f.assessors, 500) }
          : {}),
        ...(f.assessorPersonIds !== undefined
          ? { assessorPersonIds: personIds(f.assessorPersonIds) }
          : {}),
        ...(f.amendmentReferences !== undefined
          ? {
              amendmentReferences:
                f.amendmentReferences === null ? null : text(f.amendmentReferences, 500),
            }
          : {}),
        ...(f.budgetProposals !== undefined ? { budgetProposals: f.budgetProposals } : {}),
      };
      if (payload.endsAt && Date.parse(payload.endsAt) < Date.parse(payload.startsAt)) invalid();
    }
    if (q.action === "saveMinuteBlock") {
      const f = q.fields;
      if (
        !q.blockId ||
        !revision(q.expectedRevision) ||
        !f ||
        typeof f !== "object" ||
        Array.isArray(f) ||
        Object.keys(f).some((k) => !["kind", "text", "completed"].includes(k)) ||
        !["text", "agenda", "follow_up"].includes(f.kind) ||
        typeof f.completed !== "boolean"
      )
        invalid();
      payload = { kind: f.kind, text: text(f.text, 10000), completed: f.completed };
    }
    if (q.action === "createInvite") {
      payload = { expiresAt: date(q.expiresAt) };
    }
    if (q.action === "checkIn" && !q.registrationId) invalid();
    return await db.runTransaction(async (tx) => {
      const actor = await politicalContext(db, tx, uid),
        root = db.doc(`mandatoEvents/${actor.tenantId}`),
        events = root.collection("events");
      const permission =
        q.action === "listMinuteBlocks"
          ? "politica.eventos.ata.read"
          : q.action === "saveMinuteBlock"
            ? "politica.eventos.ata.write"
            : q.action === "listEventProposalOptions" || writes
              ? "politica.eventos.write"
              : "politica.eventos.read";
      if (q.action !== "inspectOperation")
        assertMandatoAction(actor.actor, permission, actor.tenantId);
      if (q.action === "listEventProposalOptions")
        return eventProposalOptions(db, tx, actor, q.year, q.afterCode);
      const operations = root.collection("operators").doc(actor.uid).collection("operations");
      const scope = (data: Data | undefined) => {
        if (
          !data ||
          data.schemaVersion !== 1 ||
          (actor.treeRoot && data.rootLeaderId !== actor.treeRoot)
        )
          throw new HttpsError("not-found", "Evento não encontrado no escopo autorizado.");
        return data;
      };
      if (q.action === "listEvents") {
        let query = events.orderBy(FieldPath.documentId());
        if (actor.treeRoot) query = query.where("rootLeaderId", "==", actor.treeRoot);
        if (q.afterId) {
          const anchor = await tx.get(events.doc(q.afterId));
          scope(anchor.data());
          query = query.startAfter(anchor);
        }
        const result = await tx.get(query.limit(limit + 1)),
          docs = result.docs.slice(0, limit);
        return {
          version: 1,
          items: docs.map((doc) => ({
            ...publicEvent(doc.id, scope(doc.data())),
            revision: doc.get("revision"),
            active: doc.get("active"),
            publicRegistrationEnabled: doc.get("publicRegistrationEnabled"),
          })),
          nextAfterId: result.size > limit ? docs[docs.length - 1].id : null,
        };
      }
      if (q.action === "inspectOperation") {
        const receipt = (await tx.get(operations.doc(q.operationId))).data();
        if (!receipt) {
          try {
            assertMandatoAction(actor.actor, "politica.eventos.ata.write", actor.tenantId);
          } catch {
            assertMandatoAction(actor.actor, "politica.eventos.write", actor.tenantId);
          }
          return { version: 1, status: "unknown", operationId: q.operationId };
        }
        assertMandatoAction(
          actor.actor,
          receipt.permission ?? "politica.eventos.write",
          actor.tenantId,
        );
        scope((await tx.get(events.doc(receipt.eventId))).data());
        return receiptResult(receipt, signingKey);
      }
      const ref = events.doc(q.eventId),
        saved = (await tx.get(ref)).data();
      if (saved) {
        scope(saved);
        if (
          !revision(saved.revision) ||
          !revision(saved.registrationCount) ||
          !revision(saved.checkInCount)
        )
          throw new HttpsError("failed-precondition", "Estado do evento precisa de revisão.");
      } else if (q.action !== "saveEvent") scope(undefined);
      if (q.action === "getEvent") {
        const budgetProposals = saved!.budgetProposals ?? [];
        const budgetProposalDetails = actor.actor.permissions.includes("orcamento.emendas.read")
          ? await eventProposalDetails(db, tx, actor, budgetProposals) : null;
        return {
          ...publicEvent(ref.id, saved!),
          revision: saved!.revision,
          active: saved!.active,
          publicRegistrationEnabled: saved!.publicRegistrationEnabled,
          requester: saved!.requester ?? null,
          officeResponsible: saved!.officeResponsible ?? null,
          officeResponsiblePersonIds: saved!.officeResponsiblePersonIds ?? [],
          assessors: saved!.assessors ?? null,
          assessorPersonIds: saved!.assessorPersonIds ?? [],
          amendmentReferences: saved!.amendmentReferences ?? null,
          budgetProposals,
          budgetProposalDetails,
          registrationCount: saved!.registrationCount,
          checkInCount: saved!.checkInCount,
          waitingCount: revision(saved!.withdrawalsBeforeEntry) &&
            saved!.registrationCount >= saved!.checkInCount + saved!.withdrawalsBeforeEntry
            ? saved!.registrationCount - saved!.checkInCount - saved!.withdrawalsBeforeEntry
            : null,
          capabilities: { faceSearch: "not_supported", messaging: "not_configured" },
        };
      }
      if (q.action === "listMinuteBlocks") {
        let query = ref.collection("minuteBlocks").orderBy(FieldPath.documentId());
        if (q.afterId) {
          const anchor = await tx.get(ref.collection("minuteBlocks").doc(q.afterId));
          if (!anchor.exists) invalid();
          query = query.startAfter(anchor);
        }
        const page = await tx.get(query.limit(limit + 1)),
          docs = page.docs.slice(0, limit);
        return {
          version: 1,
          items: docs.map((doc) => ({
            id: doc.id,
            kind: doc.get("kind"),
            text: doc.get("text"),
            completed: doc.get("completed"),
            revision: doc.get("revision"),
            authorUid: doc.get("authorUid"),
            updatedByUid: doc.get("updatedByUid"),
            createdAt: doc.get("createdAt").toDate().toISOString(),
            updatedAt: doc.get("updatedAt").toDate().toISOString(),
          })),
          nextAfterId: page.size > limit ? docs[docs.length - 1].id : null,
        };
      }
      if (q.action === "listRegistrations") {
        let query = ref.collection("registrations").orderBy(FieldPath.documentId());
        if (q.afterId) {
          const anchor = await tx.get(ref.collection("registrations").doc(q.afterId));
          if (!anchor.exists) invalid();
          query = query.startAfter(anchor);
        }
        const result = await tx.get(query.limit(limit + 1)),
          docs = result.docs.slice(0, limit);
        const checkins = docs.length
          ? await tx.getAll(...docs.map((doc) => ref.collection("checkins").doc(doc.id)))
          : [];
        return {
          version: 1,
          items: docs.map((doc, index) => ({
            id: doc.id,
            checkedAt: checkins[index]?.get("checkedAt")?.toDate().toISOString() ?? null,
            name: doc.get("name"),
            state: doc.get("state"),
            identityStatus: doc.get("identityStatus"),
            channelOwnership: doc.get("channelOwnership"),
          })),
          nextAfterId: result.size > limit ? docs[docs.length - 1].id : null,
        };
      }
      const operation = operations.doc(q.operationId),
        receipt = (await tx.get(operation)).data(),
        requestHash = sha([
          q.action,
          q.eventId,
          q.registrationId ?? null,
          q.expectedRevision ?? null,
          payload,
          ...(q.blockId ? [q.blockId] : []),
        ]);
      if (receipt) {
        if (receipt.requestHash !== requestHash)
          throw new MandatoPolicyError("IDEMPOTENCY_CONFLICT");
        return receiptResult(receipt, signingKey);
      }
      const now = Timestamp.now();
      let result: Data,
        inviteClaims: unknown[] | null = null,
        signingKeyHash: string | null = null;
      if (q.action === "saveMinuteBlock") {
        const blockRef = ref.collection("minuteBlocks").doc(q.blockId),
          block = (await tx.get(blockRef)).data();
        if ((block?.revision ?? 0) !== q.expectedRevision)
          throw new MandatoPolicyError("REVISION_CONFLICT");
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          resourceId: blockRef.id,
          eventId: ref.id,
          revision: q.expectedRevision + 1,
        };
        tx.set(blockRef, {
          ...payload,
          revision: result.revision,
          authorUid: block?.authorUid ?? actor.uid,
          updatedByUid: actor.uid,
          createdAt: block?.createdAt ?? now,
          updatedAt: now,
        });
      } else if (q.action === "saveEvent") {
        if ((saved?.revision ?? 0) !== q.expectedRevision)
          throw new MandatoPolicyError("REVISION_CONFLICT");
        if (payload.budgetProposals !== undefined) {
          if (!Array.isArray(payload.budgetProposals) || payload.budgetProposals.length > 20 ||
            payload.budgetProposals.some((item: Data) => !item || typeof item.id !== "string" || !/^[a-f0-9]{64}$/.test(item.id) || typeof item.amendment !== "string" || !/^\d{12}$/.test(item.amendment)) ||
            new Set(payload.budgetProposals.map((item: Data) => item.id)).size !== payload.budgetProposals.length) invalid();
          await validateEventProposals(db, tx, actor, payload.budgetProposals);
        }
        const selectedPersonIds = [
          ...(payload.officeResponsiblePersonIds ?? []),
          ...(payload.assessorPersonIds ?? []),
        ];
        if (selectedPersonIds.length) {
          const members = await tx.getAll(...selectedPersonIds.map((id: string) => db.doc(`users/${id}`)));
          if (members.some(member => !member.exists || member.get("tenantId") !== actor.tenantId || member.get("active") !== true))
            invalid();
        }
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          resourceId: ref.id,
          revision: q.expectedRevision + 1,
        };
        tx.set(ref, {
          requester: saved?.requester ?? null,
          officeResponsible: saved?.officeResponsible ?? null,
          officeResponsiblePersonIds: saved?.officeResponsiblePersonIds ?? [],
          assessors: saved?.assessors ?? null,
          assessorPersonIds: saved?.assessorPersonIds ?? [],
          amendmentReferences: saved?.amendmentReferences ?? null,
          budgetProposals: saved?.budgetProposals ?? [],
          ...payload,
          schemaVersion: 1,
          revision: result.revision,
          rootLeaderId: saved?.rootLeaderId ?? actor.treeRoot,
          registrationCount: saved?.registrationCount ?? 0,
          checkInCount: saved?.checkInCount ?? 0,
          withdrawalsBeforeEntry: saved ? saved.withdrawalsBeforeEntry ?? null : 0,
          updatedAt: now,
        });
      } else if (q.action === "createInvite") {
        if (!saved?.active || !saved.publicRegistrationEnabled)
          throw new HttpsError("failed-precondition", "Inscrição pública desativada.");
        const expiresAt = Date.parse(payload.expiresAt);
        const eventStartsAt = Date.parse(saved.startsAt);
        if (
          !Number.isFinite(eventStartsAt) ||
          expiresAt <= now.toMillis() ||
          expiresAt > eventStartsAt ||
          (expiresAt !== eventStartsAt && expiresAt > now.toMillis() + 7 * 86400000)
        )
          invalid();
        const inviteId = sha([actor.uid, q.operationId]),
          claims = ["invite", actor.tenantId, ref.id, inviteId, saved.revision, payload.expiresAt];
        inviteClaims = claims;
        const secret = await signingKey();
        signingKeyHash = createHash("sha256").update(secret).digest("hex");
        const token = credential(secret, claims);
        tx.create(db.doc(`mandatoEventInvites/${sha(token)}`), {
          tenantId: actor.tenantId,
          eventId: ref.id,
          eventRevision: saved.revision,
          issuerUid: actor.uid,
          inviteId,
          expiresAt: Timestamp.fromDate(new Date(payload.expiresAt)),
        });
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          resourceId: inviteId,
          expiresAt: payload.expiresAt,
          token,
        };
      } else {
        if (!saved?.active) throw new HttpsError("failed-precondition", "Evento inativo.");
        const registration = (
          await tx.get(ref.collection("registrations").doc(q.registrationId))
        ).data();
        if (
          !registration ||
          registration.state === "withdrawn" ||
          registration.consents?.participation !== true
        )
          throw new HttpsError("failed-precondition", "Inscrição ativa indisponível.");
        const checkInRef = ref.collection("checkins").doc(q.registrationId),
          checkIn = (await tx.get(checkInRef)).data();
        if (!checkIn) {
          if (
            !Number.isSafeInteger(saved.checkInCount) ||
            saved.checkInCount < 0 ||
            saved.checkInCount >= Number.MAX_SAFE_INTEGER
          )
            throw new HttpsError("failed-precondition", "Contagem de presença indisponível.");
          tx.create(checkInRef, {
            registrationId: q.registrationId,
            checkedAt: now,
            actorUid: actor.uid,
          });
          tx.update(ref, { checkInCount: saved.checkInCount + 1 });
        }
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          resourceId: q.registrationId,
          checkedAt: (checkIn?.checkedAt ?? now).toDate().toISOString(),
        };
      }
      const storedResult = { ...result };
      delete storedResult.token;
      tx.create(operation, {
        requestHash,
        result: storedResult,
        eventId: ref.id,
        permission,
        createdAt: now,
        ...(inviteClaims ? { inviteClaims, signingKeyHash } : {}),
      });
      tx.create(root.collection("audit").doc(sha([actor.uid, q.operationId])), {
        actorUid: actor.uid,
        action: q.action,
        eventId: ref.id,
        ...(q.blockId ? { blockId: q.blockId } : {}),
        createdAt: now,
      });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error instanceof MandatoPolicyError) {
      const r = error.reason;
      throw new HttpsError(
        r === "AUTH_REQUIRED"
          ? "unauthenticated"
          : r === "INVALID_REQUEST"
            ? "invalid-argument"
            : ["REVISION_CONFLICT", "IDEMPOTENCY_CONFLICT"].includes(r)
              ? "aborted"
              : r === "ACTION_FORBIDDEN"
                ? "permission-denied"
                : "failed-precondition",
        error.message,
        { reason: r },
      );
    }
    throw new HttpsError(
      "unavailable",
      "Evento indisponível. Confira o recibo antes de repetir uma gravação.",
    );
  }
}
