import { createHash, randomBytes } from "node:crypto";
import { FieldValue, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  exchangeMyResultInstagramCode,
  myResultInstagramAuthorization,
} from "./instagram-analytics";

export type MyResultInstagramOauth = {
  authorize?: typeof myResultInstagramAuthorization;
  exchange?: typeof exchangeMyResultInstagramCode;
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function validateMyResultReturnUrl(input: unknown) {
  if (
    typeof input !== "string" ||
    ![
      "https://campanha-ulissis-lima-hml.web.app/meu-resultado",
      "http://127.0.0.1:5173/meu-resultado",
      "http://localhost:5173/meu-resultado",
    ].includes(input)
  )
    throw new HttpsError("invalid-argument", "Endereço de retorno do Instagram não autorizado.");
  return input;
}
export async function handleMyResultInstagramConnection(
  db: Firestore,
  context: { uid: string; tenantId: string },
  q: Record<string, any>,
  options: MyResultInstagramOauth & { revalidate: (tx?: Transaction) => Promise<void> },
) {
  const redirectUri = validateMyResultReturnUrl(q.returnUrl);
  if (q.action === "beginInstagram") {
    const receiptRef = db.doc(
      `mandatoMyResultOperations/${context.tenantId}/operators/${context.uid}/receipts/${q.operationId}`,
    );
    const operation = await db.runTransaction(async (tx) => {
      await options.revalidate(tx);
      const receipt = (await tx.get(receiptRef)).data();
      if (receipt) {
        if (receipt.action !== q.action || receipt.returnUrl !== redirectUri)
          throw new HttpsError("aborted", "Operação reutilizada.");
        return receipt;
      }
      const state = randomBytes(24).toString("hex"),
        expiresAt = Timestamp.fromMillis(Date.now() + 600_000);
      const result = { version: 1, status: "completed", operationId: q.operationId };
      const record = { action: q.action, returnUrl: redirectUri, state, expiresAt, result };
      tx.create(db.doc(`instagramOauthStates/${state}`), {
        mode: "my_result_c02",
        tenantId: context.tenantId,
        userId: context.uid,
        returnUrl: redirectUri,
        expiresAt,
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(receiptRef, record);
      return record;
    });
    if (operation.expiresAt.toMillis() < Date.now())
      throw new HttpsError(
        "failed-precondition",
        "A autorização expirou. Inicie uma nova conexão.",
      );
    const url = await (options.authorize ?? myResultInstagramAuthorization)(
      operation.state,
      redirectUri,
    );
    await options.revalidate();
    return { version: 1, status: "completed", url };
  }
  if (
    !/^[a-f0-9]{48}$/.test(q.state) ||
    typeof q.code !== "string" ||
    !q.code ||
    q.code.length > 4096
  )
    throw new HttpsError("invalid-argument", "Autorização do Instagram inválida.");
  const ref = db.doc(`instagramOauthStates/${q.state}`);
  const previous = await db.runTransaction(async (tx) => {
    await options.revalidate(tx);
    const state = (await tx.get(ref)).data();
    if (
      !state ||
      state.mode !== "my_result_c02" ||
      state.tenantId !== context.tenantId ||
      state.userId !== context.uid ||
      state.returnUrl !== redirectUri ||
      !(state.expiresAt?.toMillis() > Date.now())
    )
      throw new HttpsError(
        "permission-denied",
        "Autorização expirada ou pertencente a outro acesso.",
      );
    if (state.status === "completed") return state.result;
    if (state.status !== "pending")
      throw new HttpsError(
        "failed-precondition",
        "O resultado da autorização é incerto. Inicie uma nova conexão pela Meta.",
      );
    tx.update(ref, { status: "processing" });
    return null;
  });
  if (previous) return previous;
  try {
    const connection = await (options.exchange ?? exchangeMyResultInstagramCode)(
      q.code,
      redirectUri,
    );
    if (!connection.instagramUserId || !connection.accessToken || !connection.username || !['BUSINESS', 'MEDIA_CREATOR', 'CREATOR'].includes(connection.accountType || ''))
      throw new HttpsError("unavailable", "A Meta não confirmou a conta profissional.");
    return await db.runTransaction(async (tx) => {
      await options.revalidate(tx);
      const claimRef = db.doc(`instagramAccountClaims/${hash(connection.instagramUserId)}`);
      const claim = (await tx.get(claimRef)).data();
      const others = await tx.get(
        db
          .collection("instagramConnections")
          .where("instagramUserId", "==", connection.instagramUserId)
          .limit(2),
      );
      if (
        (claim && claim.tenantId !== context.tenantId) ||
        others.docs.some(
          (doc) => doc.id !== context.tenantId || doc.get("tenantId") !== context.tenantId,
        )
      )
        throw new HttpsError(
          "failed-precondition",
          "Esta conta do Instagram já está vinculada a outro gabinete.",
        );
      const result = {
        version: 1,
        status: "completed",
        connected: true,
        username: connection.username,
      };
      tx.set(db.doc(`instagramConnections/${context.tenantId}`), {
        ...connection,
        tenantId: context.tenantId,
        connectedByUid: context.uid,
        connectedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(claimRef, { tenantId: context.tenantId, updatedAt: FieldValue.serverTimestamp() });
      tx.update(ref, { status: "completed", result, completedAt: FieldValue.serverTimestamp() });
      return result;
    });
  } catch (error) {
    await ref.update({ status: "uncertain" });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError(
      "unavailable",
      "Não foi possível concluir a conexão. Inicie uma nova autorização na Meta.",
    );
  }
}
