import {readMandatoAuthorization,assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  MandatoPolicyError,
} from "./mandato-policy";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { assertCredentialFirestoreProject } from "./integration-credentials";

type Data = Record<string, any>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const defaults = { theme: "system", density: "comfortable", reduceMotion: false };
const isRevision = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const invalid = (): never => {
  throw new HttpsError("invalid-argument", "Pedido inválido.");
};
function preferences(p: unknown) {
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).some((k) => !["theme", "density", "reduceMotion"].includes(k))
  )
    invalid();
  const value = p as Data;
  if (
    !["light", "dark", "system"].includes(value.theme) ||
    !["comfortable", "compact"].includes(value.density) ||
    typeof value.reduceMotion !== "boolean"
  )
    invalid();
  return {
    theme: value.theme as string,
    density: value.density as string,
    reduceMotion: value.reduceMotion as boolean,
  };
}

/** Display preferences never rewrite legacy names/roles used by authorization. */
export async function handleMandatoSelf(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  enabled = false,
) {
  if (!enabled) throw new HttpsError("failed-precondition", "Perfil próprio indisponível.");
  assertCredentialFirestoreProject(db);
  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
    const q = input as Data;
    const fields: Record<string, string[]> = {
      get: [],
      update: ["operationId", "expectedRevision", "displayName", "preferences"],
      inspectOperation: ["operationId"],
    };
    if (
      q.version !== 1 ||
      typeof q.action !== "string" ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k))
    )
      invalid();
    if (q.action !== "get" && (typeof q.operationId !== "string" || !uuid.test(q.operationId)))
      invalid();
    let payload: Data = {};
    if (q.action === "update") {
      if (
        !isRevision(q.expectedRevision) ||
        q.expectedRevision >= Number.MAX_SAFE_INTEGER ||
        typeof q.displayName !== "string" ||
        !q.displayName.trim() ||
        q.displayName.length > 200
      )
        invalid();
      payload = { displayName: q.displayName.trim(), preferences: preferences(q.preferences) };
    }
    if (!isCursorDocumentId(uid)) throw new MandatoPolicyError("AUTH_REQUIRED");
    return await db.runTransaction(async (tx) => {
      const {actor,member:profile,tenantId}=await readMandatoAuthorization(db,tx,uid);
      assertMandatoAction(
        actor,
        q.action === "get" ? "gabinete.perfil.self.read" : "gabinete.perfil.self.update",
        tenantId,
      );
      const root = db.doc(`mandatoSelf/${tenantId}`),
        ref = root.collection("members").doc(uid),
        saved = (await tx.get(ref)).data();
      if (
        saved &&
        (saved.version !== 1 ||
          saved.uid !== uid ||
          saved.tenantId !== tenantId ||
          !isRevision(saved.revision) ||
          saved.revision < 1 ||
          typeof saved.displayName !== "string" ||
          !saved.displayName.trim() ||
          saved.displayName.length > 200 ||
          !(saved.updatedAt instanceof Timestamp))
      )
        throw new HttpsError(
          "failed-precondition",
          "Vínculo do perfil de exibição precisa de revisão.",
        );
      let savedPreferences = defaults;
      if (saved)
        try {
          savedPreferences = preferences(saved.preferences);
        } catch {
          throw new HttpsError("failed-precondition", "Preferências salvas precisam de revisão.");
        }
      if (q.action === "get")
        return {
          version: 1,
          uid,
          revision: saved?.revision ?? 0,
          displayName:
            saved?.displayName ??
            (typeof profile?.name === "string" ? profile.name.trim().slice(0, 200) : ""),
          preferences: savedPreferences,
          updatedAt: saved?.updatedAt?.toDate?.().toISOString() ?? null,
          provenance: saved ? "SELF_DECLARED_DISPLAY" : "PROFILE_RECORD",
        };
      const operation = ref.collection("operations").doc(q.operationId),
        receipt = (await tx.get(operation)).data();
      if (q.action === "inspectOperation")
        return receipt?.result ?? { version: 1, status: "unknown", operationId: q.operationId };
      const requestHash = hash([q.expectedRevision, payload]);
      if (receipt) {
        if (receipt.requestHash !== requestHash)
          throw new HttpsError("aborted", "Identificador já utilizado.");
        return receipt.result;
      }
      if ((saved?.revision ?? 0) !== q.expectedRevision)
        throw new HttpsError("aborted", "O perfil foi atualizado. Recarregue antes de gravar.");
      const now = Timestamp.now(),
        result = {
          version: 1,
          status: "completed",
          operationId: q.operationId,
          resourceId: uid,
          revision: q.expectedRevision + 1,
        };
      tx.set(ref, {
        ...payload,
        version: 1,
        tenantId,
        uid,
        revision: result.revision,
        updatedAt: now,
      });
      tx.create(operation, { requestHash, result, createdAt: now });
      tx.create(root.collection("audit").doc(hash([uid, q.operationId])), {
        actorUid: uid,
        action: "updateSelfDisplay",
        revision: result.revision,
        createdAt: now,
      });
      return result;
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
        "Perfil próprio não autorizado.",
        { reason: error.reason },
      );
    throw new HttpsError(
      "unavailable",
      "Perfil próprio indisponível. Confira o recibo antes de repetir a atualização.",
    );
  }
}
