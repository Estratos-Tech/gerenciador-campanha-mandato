import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { legislativeContext } from "./mandato-legislative-context";
import { MandatoPolicyError } from "./mandato-policy";

export const legislativeWhatsAppJobId = (
  tenantId: string,
  monitorId: string,
  eventId: string,
  contactId: string,
) =>
  createHash("sha256")
    .update(JSON.stringify([tenantId, monitorId, eventId, contactId, "legislative-alert"]))
    .digest("hex");

/** Fan-out is separate from source publication, with one stable outbox job per event and recipient. */
export async function queueLegislativeWhatsApp(
  db: Firestore,
  tenantId: string,
  monitorId: string,
  eventId: string,
  enabled = false,
) {
  if (!enabled) return { queued: 0 };
  return db.runTransaction(async (tx) => {
    const root = db.doc("mandatoLegislative/" + tenantId);
    const monitorRef = root.collection("monitors").doc(monitorId);
    const monitor = (await tx.get(monitorRef)).data();
    const event = (await tx.get(monitorRef.collection("events").doc(eventId))).data();
    if (!event || !["new", "changed"].includes(event.kind)) return { queued: 0 };
    const recipients = Array.isArray(event.whatsappContactIds) ? event.whatsappContactIds : [];
    if (!recipients.length || recipients.length > 20) return { queued: 0 };
    let allowed = monitor?.enabled === true && monitor.revision === event.configRevision;
    if (allowed) {
      try {
        const actor = await legislativeContext(
          db,
          tx,
          event.operatorUid,
          "legislativo.monitores.manage",
        );
        allowed = actor.tenantId === tenantId;
      } catch (error) {
        if (error instanceof MandatoPolicyError) allowed = false;
        else throw error;
      }
    }
    const tenant = (await tx.get(db.doc("tenants/" + tenantId))).data();
    const jobs = [];
    for (const contactId of recipients) {
      if (typeof contactId !== "string" || !/^[-\w]{1,128}$/.test(contactId)) continue;
      const contact = (
        await tx.get(db.collection("whatsappAssistantContacts").doc(contactId))
      ).data();
      const ref = db
        .collection("whatsappAssistantJobs")
        .doc(legislativeWhatsAppJobId(tenantId, monitorId, eventId, contactId));
      if ((await tx.get(ref)).exists) continue;
      let eligible =
        allowed &&
        monitor?.whatsappContactIds?.includes(contactId) &&
        contact?.tenantId === tenantId &&
        contact.enabled === true &&
        contact.consent === true &&
        contact.modules?.includes("comunicacao") &&
        Boolean(contact.userId);
      if (eligible) {
        try {
          const recipient = await legislativeContext(
            db,
            tx,
            contact!.userId,
            "legislativo.proposicoes.read",
          );
          eligible = recipient.tenantId === tenantId;
        } catch (error) {
          if (error instanceof MandatoPolicyError) eligible = false;
          else throw error;
        }
      }
      jobs.push({
        ref,
        data: {
          tenantId,
          monitorId,
          monitorRevision: event.configRevision,
          operatorUid: event.operatorUid,
          eventId,
          contactId,
          contactVersion: contact?.version ?? "",
          userId: contact?.userId ?? "",
          kind: "legislative-alert",
          status: eligible ? "queued" : "cancelled",
          healthVersion: 1,
          recipientHint:
            contact?.tenantId === tenantId
              ? "••••" + String(contact.phone || "").slice(-4)
              : "Destinatário protegido",
          createdAt: Timestamp.now(),
          topic: String(event.topic).slice(0, 150),
          clientName: String(tenant?.clientName || tenant?.name || "Gabinete").slice(0, 200),
          title: event.record.title,
          source: event.record.source,
          url: event.record.url,
          date: String(event.observedAt).slice(0, 10),
        },
      });
    }
    for (const job of jobs) tx.create(job.ref, job.data);
    return { queued: jobs.filter((job) => job.data.status === "queued").length };
  });
}
