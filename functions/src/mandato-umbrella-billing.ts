import { HttpsError } from "firebase-functions/v2/https";
import { addMonths, civilDate, effectiveTerms } from "./mandato-plan-entitlements";
import { isCursorDocumentId } from "./mandato-page-cursor";

type PayerTerm = { effectiveCompetence: string; payerTenantId: string };
const validMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
function readTerms(value: unknown): PayerTerm[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.length > 120 ||
    value.some(
      (term) =>
        !term || !validMonth(term.effectiveCompetence) || !isCursorDocumentId(term.payerTenantId),
    ) ||
    new Set(value.map((term) => term.effectiveCompetence)).size !== value.length
  )
    throw new HttpsError("failed-precondition", "Responsabilidade financeira indisponível.", {
      reason: "POLICY_UNAVAILABLE",
    });
  return [...value].sort((a, b) => a.effectiveCompetence.localeCompare(b.effectiveCompetence));
}
export function effectiveUmbrellaPayer(
  value: unknown,
  memberTenantId: string,
  competence: string,
): string {
  return effectiveTerms(readTerms(value), competence)?.payerTenantId ?? memberTenantId;
}
export function scheduleUmbrellaPayer(value: unknown, payerTenantId: string, at: number) {
  const terms = readTerms(value);
  const effectiveCompetence = addMonths(civilDate(at).slice(0, 7), 1);
  const next = terms.filter((term) => term.effectiveCompetence < effectiveCompetence);
  if (next.length >= 120)
    throw new HttpsError(
      "resource-exhausted",
      "Limite de revisões da responsabilidade financeira.",
      { reason: "RESOURCE_LIMIT" },
    );
  return { effectiveCompetence, terms: [...next, { effectiveCompetence, payerTenantId }] };
}

/** Resolve a delayed reconciliation before issuing a new invoice; issued invoices retain their snapshot. */
export async function resolveUmbrellaInvoicePayer(
  db: import("firebase-admin/firestore").Firestore,
  tx: import("firebase-admin/firestore").Transaction,
  value: unknown,
  memberTenantId: string,
  competence: string,
) {
  const payer = effectiveUmbrellaPayer(value, memberTenantId, competence);
  if (payer === memberTenantId) return payer;
  const link = (await tx.get(db.doc(`mandatoUmbrellaMemberships/${memberTenantId}`))).data();
  // Historical obligations may refer to a former head and remain valid.
  if (!link || link.headTenantId !== payer || link.status === "detached") return payer;
  const [head, agreement] = await tx.getAll(
    db.doc(`tenants/${payer}`),
    db.doc(`mandatoBillingAgreements/${payer}`),
  );
  if (
    !head.exists ||
    !agreement.exists ||
    !Array.isArray(agreement.get("terms")) ||
    !Number.isSafeInteger(link.acceptedAt)
  )
    throw new HttpsError("failed-precondition", "Responsabilidade financeira indisponível.", {
      reason: "POLICY_UNAVAILABLE",
    });
  const cancelledAt = head.get("cancelledAt")?.toMillis?.();
  if (
    head.get("status") === "cancelled" &&
    Number.isSafeInteger(cancelledAt) &&
    civilDate(cancelledAt).slice(0, 7) < competence
  )
    return memberTenantId;
  const linkedCompetence = civilDate(link.acceptedAt).slice(0, 7);
  const lost = agreement
    .get("terms")
    .some(
      (term: {
        effectiveCompetence: string;
        umbrellaLossPolicy?: string;
        permissionIds?: string[];
      }) =>
        term.effectiveCompetence > linkedCompetence &&
        term.effectiveCompetence < competence &&
        term.umbrellaLossPolicy === "detach" &&
        !term.permissionIds?.includes("umbrella.manage"),
    );
  return lost ? memberTenantId : payer;
}
