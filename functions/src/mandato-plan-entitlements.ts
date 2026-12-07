import type { Firestore, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
export const billingZone = "America/Sao_Paulo";
export function civilDate(at = Date.now()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: billingZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  return ["year", "month", "day"].map((k) => parts.find((p) => p.type === k)!.value).join("-");
}
export function addMonths(month: string, amount: number): string {
  const [y, m] = month.split("-").map(Number),
    d = new Date(Date.UTC(y, m - 1 + amount, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function dueOn(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, "0")}`;
}
export function effectiveTerms(terms: any[], month = civilDate().slice(0, 7)) {
  return terms
    .filter((t) => typeof t.effectiveCompetence === "string" && t.effectiveCompetence <= month)
    .sort((a, b) => b.effectiveCompetence.localeCompare(a.effectiveCompetence))[0];
}
export async function readMandatoPlanCeiling(
  db: Firestore,
  tx: Transaction,
  tenantId: string,
  tenant: Record<string, any>,
): Promise<Set<string> | null> {
  if (tenant.platformBillingVersion === undefined) return null;
  if (tenant.platformBillingVersion !== 1)
    throw new HttpsError("failed-precondition", "Plano indisponível.", {
      reason: "POLICY_UNAVAILABLE",
    });
  const agreement = (await tx.get(db.doc(`mandatoBillingAgreements/${tenantId}`))).data();
  const terms =
    agreement && Array.isArray(agreement.terms) ? effectiveTerms(agreement.terms) : null;
  if (
    !terms ||
    !Array.isArray(terms.permissionIds) ||
    terms.permissionIds.some((p: unknown) => typeof p !== "string")
  )
    throw new HttpsError("failed-precondition", "Plano indisponível.", {
      reason: "POLICY_UNAVAILABLE",
    });
  return new Set(terms.permissionIds);
}
