import { createHash, createHmac } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import { MandatoPolicyError } from "./mandato-policy";

export const publicUuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const publicHash = /^[a-f0-9]{64}$/;
export const publicToken = /^[A-Za-z0-9_-]{43}$/;
export const capabilityDigest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const capabilityInvalid = (): never => {
  throw new HttpsError("invalid-argument", "Pedido inválido.");
};
export const capabilityUnavailable = (): never => {
  throw new HttpsError("failed-precondition", "Credencial indisponível.");
};
export function publicFields(input: unknown, actions: Record<string, string[]>) {
  if (!input || typeof input !== "object" || Array.isArray(input)) capabilityInvalid();
  const q = input as Record<string, any>;
  if (
    q.version !== 1 ||
    typeof q.action !== "string" ||
    !Object.hasOwn(actions, q.action) ||
    Object.keys(q).some((k) => !["version", "action", ...actions[q.action]].includes(k))
  )
    capabilityInvalid();
  return q;
}
export function capabilityKey(options: {
  tokenKey?: Uint8Array;
  loadTokenKey?: () => Promise<Uint8Array>;
}) {
  let pending: Promise<Uint8Array> | undefined;
  return () =>
    (pending ??= Promise.resolve().then(async () => {
      const key = options.tokenKey ?? (await options.loadTokenKey?.());
      if (!(key instanceof Uint8Array) || key.byteLength !== 32) capabilityUnavailable();
      return key as Uint8Array;
    }));
}
export const signCapability = (key: Uint8Array, claims: unknown) =>
  createHmac("sha256", key).update(JSON.stringify(claims)).digest("base64url");
export const capabilityKeyHash = (key: Uint8Array) =>
  createHash("sha256").update(key).digest("hex");
export function capabilityExpiry(value: unknown, future = true) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value ||
    (future && (Date.parse(value) <= Date.now() || Date.parse(value) > Date.now() + 7 * 86400000))
  )
    capabilityInvalid();
  return value as string;
}
export async function replayCapability(
  receipt: Record<string, any>,
  load: () => Promise<Uint8Array>,
) {
  if (!receipt.claims) return receipt.result;
  const key = await load();
  if (receipt.signingKeyHash !== capabilityKeyHash(key)) capabilityUnavailable();
  return { ...receipt.result, token: signCapability(key, receipt.claims) };
}
export function publicCapabilityError(error: unknown): never {
  if (error instanceof HttpsError) throw error;
  if (error instanceof MandatoPolicyError)
    throw new HttpsError(
      error.reason === "AUTH_REQUIRED"
        ? "unauthenticated"
        : error.reason === "ACTION_FORBIDDEN"
          ? "permission-denied"
          : error.reason === "INVALID_REQUEST"
            ? "invalid-argument"
            : "failed-precondition",
      "Operação não autorizada.",
      { reason: error.reason },
    );
  throw new HttpsError(
    "unavailable",
    "Operação indisponível. Preserve o identificador para conciliação.",
  );
}
