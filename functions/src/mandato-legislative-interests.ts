import { createHash } from "node:crypto";
import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { legislativeContext } from "./mandato-legislative-context";
import { MandatoPolicyError } from "./mandato-policy";

type Input = Record<string, any>;
const invalid = (): never => {
  throw new MandatoPolicyError("INVALID_REQUEST");
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function handleLegislativeInterests(db: Firestore, uid: string | undefined, q: Input) {
  const fields: Record<string, string[]> = {
    listInterests: ["afterId", "limit"],
    getInterest: ["house", "propositionId"],
    saveInterest: ["house", "propositionId", "interested", "expectedRevision", "operationId"],
  };
  if (
    q.version !== 1 ||
    !fields[q.action] ||
    Object.keys(q).some((key) => !["version", "action", ...fields[q.action]].includes(key))
  )
    invalid();
  const writing = q.action === "saveInterest";
  const limit = q.limit ?? 10;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) invalid();
  if (
    q.action !== "listInterests" &&
    (!["camara", "senado"].includes(q.house) ||
      typeof q.propositionId !== "string" ||
      !/^[1-9]\d{0,17}$/.test(q.propositionId))
  )
    invalid();
  if (
    writing &&
    (typeof q.interested !== "boolean" ||
      !Number.isSafeInteger(q.expectedRevision) ||
      q.expectedRevision < 0 ||
      q.expectedRevision >= Number.MAX_SAFE_INTEGER ||
      typeof q.operationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(q.operationId))
  )
    invalid();
  return db.runTransaction(async (tx) => {
    const actor = await legislativeContext(
      db,
      tx,
      uid,
      writing ? "legislativo.monitores.manage" : "legislativo.proposicoes.read",
    );
    const collection = actor.root.collection("interests");
    if (q.action === "listInterests") {
      if (
        q.afterId !== undefined &&
        (typeof q.afterId !== "string" || !/^(camara|senado)-[1-9]\d{0,17}$/.test(q.afterId))
      )
        invalid();
      if (q.afterId && !(await tx.get(collection.doc(q.afterId))).exists) invalid();
      let query = collection.where("interested", "==", true).orderBy(FieldPath.documentId());
      if (q.afterId) query = query.startAfter(q.afterId);
      const page = await tx.get(query.limit(limit + 1));
      const docs = page.docs.slice(0, limit);
      return {
        version: 1,
        items: docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
          updatedAt: doc.data().updatedAt?.toDate().toISOString(),
        })),
        nextAfterId: page.size > limit ? docs.at(-1)!.id : null,
      };
    }
    const id = q.house + "-" + q.propositionId;
    const ref = collection.doc(id);
    const saved = (await tx.get(ref)).data();
    if (!writing)
      return {
        version: 1,
        id,
        revision: saved?.revision ?? 0,
        interested: saved?.interested === true,
      };
    const operation = actor.root
      .collection("operators")
      .doc(actor.uid)
      .collection("operations")
      .doc(q.operationId);
    const digest = hash([q.action, id, q.interested, q.expectedRevision]);
    const receipt = (await tx.get(operation)).data();
    if (receipt) {
      if (receipt.requestHash !== digest) throw new MandatoPolicyError("IDEMPOTENCY_CONFLICT");
      return receipt.result;
    }
    if ((saved?.revision ?? 0) !== q.expectedRevision)
      throw new MandatoPolicyError("REVISION_CONFLICT");
    const updatedAt = Timestamp.now();
    const result = {
      version: 1,
      status: "completed",
      operationId: q.operationId,
      resourceId: id,
      revision: q.expectedRevision + 1,
    };
    tx.set(ref, {
      house: q.house,
      propositionId: q.propositionId,
      interested: q.interested,
      revision: result.revision,
      updatedAt,
      updatedBy: actor.uid,
    });
    tx.create(operation, { requestHash: digest, result, createdAt: updatedAt });
    tx.create(actor.root.collection("audit").doc(hash([actor.uid, q.operationId])), {
      action: q.action,
      actorUid: actor.uid,
      resourceId: id,
      revision: result.revision,
      createdAt: updatedAt,
    });
    return result;
  });
}
