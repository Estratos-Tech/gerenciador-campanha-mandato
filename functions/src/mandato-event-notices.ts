import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash, randomUUID } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { MandatoPolicyError } from "./mandato-policy";
import { assertCredentialFirestoreProject } from "./integration-credentials";

type Data = Record<string, any>;
type Channel = "email" | "whatsapp";
export type EventNoticeTransport = {
  send(input: {
    channel: Channel;
    recipient: string;
    body: string;
    idempotencyKey: string;
  }): Promise<"accepted" | "failed" | "uncertain">;
};
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function contact(registration: Data, channel: Channel) {
  return channel === "email" ? registration.email : registration.phone;
}
export function eventNoticeEligibility(registration: Data | undefined, channel: Channel) {
  if (
    !registration ||
    registration.state !== "registered" ||
    registration.consents?.version !== "v1" ||
    registration.consents?.participation !== true ||
    registration.consents[channel] !== true
  )
    return "consent_unavailable";
  const to = contact(registration, channel);
  if (
    typeof to !== "string" ||
    (channel === "email" ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) : !/^\+?\d{10,15}$/.test(to))
  )
    return "contact_unavailable";
  const proof = registration.channelVerification?.[channel];
  // Public registration cannot manufacture ownership of a supplied phone/email.
  if (
    proof?.status !== "verified" ||
    proof.contactHash !== digest(to) ||
    typeof proof.verifiedAt?.toMillis !== "function"
  )
    return "ownership_unverified";
  return "eligible";
}
async function context(
  db: Firestore,
  tx: Transaction,
  uid: string | undefined,
  eventId: string,
  expectedTenant?: string,
  write = true,
) {
  const actor = await politicalContext(db, tx, uid);
  assertMandatoAction(actor.actor, "politica.segmentos.read", actor.tenantId);
  if (write) assertMandatoAction(actor.actor, "politica.comunicacao.send", actor.tenantId);
  if (expectedTenant && actor.tenantId !== expectedTenant)
    throw new HttpsError("permission-denied", "Escopo alterado.");
  const event = db.doc(`mandatoEvents/${actor.tenantId}/events/${eventId}`),
    data = (await tx.get(event)).data();
  if (data?.schemaVersion !== 1 || (actor.treeRoot && data.rootLeaderId !== actor.treeRoot))
    throw new HttpsError("not-found", "Evento não encontrado no escopo autorizado.");
  return { actor, event, data };
}

/** Only fixed operational event notices are supported; no audience profiling or free-text campaign. */
export async function handleMandatoEventNotices(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  enabled = false,
) {
  if (!enabled) throw new HttpsError("failed-precondition", "Comunicação de eventos indisponível.");
  assertCredentialFirestoreProject(db);
  try {
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new HttpsError("invalid-argument", "Pedido inválido.");
    const q = input as Data;
    const fields: Record<string, string[]> = {
      prepareNotice: ["eventId", "operationId", "registrationIds", "channel"],
      getNotice: ["eventId", "noticeId"],
      cancelNotice: ["eventId", "noticeId"],
    };
    if (
      q.version !== 1 ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k)) ||
      !uuid.test(q.eventId) ||
      (q.action === "prepareNotice" &&
        (!uuid.test(q.operationId) ||
          !["email", "whatsapp"].includes(q.channel) ||
          !Array.isArray(q.registrationIds) ||
          !q.registrationIds.length ||
          q.registrationIds.length > 20 ||
          q.registrationIds.some((id: unknown) => typeof id !== "string" || !uuid.test(id)) ||
          new Set(q.registrationIds).size !== q.registrationIds.length)) ||
      (q.action !== "prepareNotice" &&
        (typeof q.noticeId !== "string" || !/^[a-f0-9]{64}$/.test(q.noticeId)))
    )
      throw new HttpsError("invalid-argument", "Pedido inválido.");
    return await db.runTransaction(async (tx) => {
      const { actor, event, data } = await context(
        db,
        tx,
        uid,
        q.eventId,
        undefined,
        q.action !== "getNotice",
      );
      const notices = db.collection(
          `mandatoEvents/${actor.tenantId}/noticeOperators/${actor.uid}/notices`,
        ),
        noticeId = q.action === "prepareNotice" ? digest([actor.uid, q.operationId]) : q.noticeId;
      const ref = notices.doc(noticeId),
        saved = (await tx.get(ref)).data();
      if (saved && saved.eventId !== q.eventId)
        throw new HttpsError("not-found", "Aviso não encontrado.");
      const ids =
        q.action === "prepareNotice" ? [...q.registrationIds].sort() : saved?.registrationIds;
      if (!ids) throw new HttpsError("not-found", "Aviso não encontrado.");
      const registrations = await tx.getAll(
        ...ids.map((id: string) => event.collection("registrations").doc(id)),
      );
      const requestHash = q.action === "prepareNotice" ? digest([q.eventId, q.channel, ids]) : null;
      if (
        q.action === "prepareNotice" &&
        saved?.requestHash !== undefined &&
        saved.requestHash !== requestHash
      )
        throw new HttpsError("aborted", "Identificador já utilizado.");
      const jobs = await tx.get(ref.collection("recipients"));
      if (q.action === "prepareNotice" && !saved) {
        if (!data.active) throw new HttpsError("failed-precondition", "Evento inativo.");
        if (registrations.some((r) => !r.exists))
          throw new HttpsError("not-found", "Inscrição fora do evento.");
        tx.create(ref, {
          schemaVersion: 1,
          eventId: q.eventId,
          channel: q.channel,
          registrationIds: ids,
          eventRevision: data.revision,
          requestHash,
          state: "prepared",
          issuerUid: actor.uid,
          createdAt: Timestamp.now(),
        });
        for (const registration of registrations)
          tx.create(ref.collection("recipients").doc(registration.id), {
            state: "pending",
            registrationId: registration.id,
          });
      } else if (q.action === "cancelNotice")
        tx.update(ref, { state: "cancelled", cancelledAt: Timestamp.now() });
      const channel = (saved?.channel ?? q.channel) as Channel;
      const counts: Record<string, number> = {
        eligible: 0,
        consent_unavailable: 0,
        contact_unavailable: 0,
        ownership_unverified: 0,
      };
      for (const registration of registrations)
        counts[eventNoticeEligibility(registration.data() as Data | undefined, channel)]++;
      const delivery: Record<string, number> = {
        pending: 0,
        processing: 0,
        accepted: 0,
        failed: 0,
        uncertain: 0,
        blocked: 0,
      };
      if (jobs.empty) delivery.pending = ids.length;
      else
        for (const job of jobs.docs) {
          const state = job.get("state");
          if (Object.hasOwn(delivery, state)) delivery[state]++;
        }
      return {
        version: 1,
        noticeId,
        state: q.action === "cancelNotice" ? "cancelled" : (saved?.state ?? "prepared"),
        channel,
        counts,
        eligibilityScope: "REGISTRATION_ONLY",
        eventState: !data.active
          ? "inactive"
          : saved && saved.eventRevision !== data.revision
            ? "changed"
            : "active",
        delivery,
        transport: "not_configured",
        notice:
          "Preparação não é envio. Consentimento e titularidade do canal são revalidados antes do transporte; aceite não comprova entrega ou leitura.",
      };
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
        "Comunicação não autorizada.",
        { reason: error.reason },
      );
    throw new HttpsError("unavailable", "Aviso indisponível. Repita com o mesmo identificador.");
  }
}

/** Internal transport boundary. No cloud trigger is registered before provider/verification approval. */
export async function processEventNoticeRecipient(
  db: Firestore,
  tenantId: string,
  uid: string,
  noticeId: string,
  registrationId: string,
  enabled = false,
  transport?: EventNoticeTransport,
) {
  if (!enabled) return { status: "disabled" };
  assertCredentialFirestoreProject(db);
  if (
    !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId) ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
    !/^[a-f0-9]{64}$/.test(noticeId) ||
    !uuid.test(registrationId)
  )
    throw new HttpsError("invalid-argument", "Job inválido.");
  const notice = db.doc(`mandatoEvents/${tenantId}/noticeOperators/${uid}/notices/${noticeId}`),
    recipient = notice.collection("recipients").doc(registrationId),
    lease = randomUUID();
  const claim = await db.runTransaction(async (tx) => {
    const [n, r] = await tx.getAll(notice, recipient),
      job = r.data();
    if (!n.exists || !job) return { status: "not_found" };
    if (
      n.get("schemaVersion") !== 1 ||
      n.get("issuerUid") !== uid ||
      !n.get("registrationIds")?.includes(registrationId)
    )
      return { status: "invalid_job" };
    if (["accepted", "failed", "uncertain"].includes(job.state))
      return { status: job.state as string };
    if (job.state === "processing") {
      if (job.leaseUntil?.toMillis() > Date.now()) return { status: "processing" };
      tx.update(recipient, { state: "uncertain", reason: "lease_expired_after_claim" });
      return { status: "uncertain" };
    }
    let authorized: Awaited<ReturnType<typeof context>>;
    try {
      authorized = await context(db, tx, uid, n.get("eventId"), tenantId);
    } catch (error) {
      if (error instanceof MandatoPolicyError || error instanceof HttpsError) {
        tx.update(recipient, { state: "blocked", reason: "authorization_unavailable" });
        return { status: "blocked" };
      }
      throw error;
    }
    const { data, event } = authorized,
      registration = (await tx.get(event.collection("registrations").doc(registrationId))).data(),
      channel = n.get("channel") as Channel;
    const reason =
      n.get("state") !== "prepared"
        ? "notice_cancelled"
        : !data.active || data.revision !== n.get("eventRevision")
          ? "event_changed"
          : eventNoticeEligibility(registration, channel);
    if (reason !== "eligible") {
      tx.update(recipient, { state: "blocked", reason });
      return { status: "blocked" };
    }
    if (!transport) {
      tx.update(recipient, { state: "blocked", reason: "transport_not_configured" });
      return { status: "not_configured" };
    }
    tx.update(recipient, {
      state: "processing",
      lease,
      leaseUntil: Timestamp.fromMillis(Date.now() + 600000),
      claimedAt: Timestamp.now(),
    });
    return {
      send: {
        channel,
        recipient: contact(registration!, channel),
        body: `Informações do evento ${data.title}\nData: ${data.startsAt}\nLocal: ${data.location}\nAviso operacional referente à sua inscrição.`,
        idempotencyKey: digest([tenantId, uid, noticeId, registrationId]),
      },
    };
  });
  if (!("send" in claim) || !claim.send) return claim;
  let result: "accepted" | "failed" | "uncertain";
  try {
    result = await transport!.send(claim.send);
    if (!["accepted", "failed", "uncertain"].includes(result)) result = "uncertain";
  } catch {
    result = "uncertain";
  }
  await db.runTransaction(async (tx) => {
    const current = (await tx.get(recipient)).data();
    if (current?.state === "processing" && current.lease === lease)
      tx.update(recipient, { state: result, finishedAt: Timestamp.now() });
  });
  return { status: result };
}
