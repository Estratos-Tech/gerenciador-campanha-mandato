import { FieldPath, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { legislativeContext } from "./mandato-legislative-context";
import { MandatoPolicyError } from "./mandato-policy";

export async function listLegislativeRecipients(
  db: Firestore,
  uid: string | undefined,
  q: Record<string, any>,
) {
  if (
    q.version !== 1 ||
    Object.keys(q).some((key) => !["version", "action", "afterId", "limit"].includes(key)) ||
    (q.afterId !== undefined &&
      (typeof q.afterId !== "string" || !/^[-\w]{1,128}$/.test(q.afterId))) ||
    (q.limit !== undefined && (!Number.isInteger(q.limit) || q.limit < 1 || q.limit > 20))
  )
    throw new HttpsError("invalid-argument", "Página de destinatários inválida.");
  return db.runTransaction(async (tx) => {
    const actor = await legislativeContext(db, tx, uid, "legislativo.monitores.manage");
    let query = db
      .collection("whatsappAssistantContacts")
      .where("tenantId", "==", actor.tenantId)
      .orderBy(FieldPath.documentId());
    if (q.afterId) {
      const anchor = (
        await tx.get(db.collection("whatsappAssistantContacts").doc(q.afterId))
      ).data();
      if (anchor?.tenantId !== actor.tenantId)
        throw new HttpsError("invalid-argument", "Página indisponível.");
      query = query.startAfter(q.afterId);
    }
    const size = q.limit ?? 10;
    const result = await tx.get(query.limit(size + 1));
    const docs = result.docs.slice(0, size);
    const items = [];
    for (const doc of docs) {
      const contact = doc.data();
      if (
        contact.enabled !== true ||
        contact.consent !== true ||
        !contact.userId ||
        !contact.modules?.includes("comunicacao")
      )
        continue;
      try {
        const recipient = await legislativeContext(
          db,
          tx,
          contact.userId,
          "legislativo.proposicoes.read",
        );
        if (recipient.tenantId !== actor.tenantId) continue;
      } catch (error) {
        if (error instanceof MandatoPolicyError) continue;
        throw error;
      }
      items.push({
        id: doc.id,
        name: String(contact.name || "Contato"),
        phoneHint: "••••" + String(contact.phone || "").slice(-4),
      });
    }
    return { version: 1, items, nextAfterId: result.size > size ? docs.at(-1)!.id : null };
  });
}
