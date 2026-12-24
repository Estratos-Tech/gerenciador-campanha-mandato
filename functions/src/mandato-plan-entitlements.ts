import type { Firestore, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { V2_PERMISSIONS, V2_STRATEGY_ACTIONS, V2_DELIVERY_ACTIONS } from "./mandato-permission-catalog";
const planPermissionIds = new Set([...V2_PERMISSIONS.map(p => p.id), "umbrella.manage"]);
export async function readCurrentPlanPermissions(db: Firestore, tx: Transaction, planId: unknown): Promise<Set<string>> {
  const unavailable = () => new HttpsError("failed-precondition", "Plano indisponível.", { reason: "POLICY_UNAVAILABLE" });
  if (typeof planId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(planId)) throw unavailable();
  const plan = (await tx.get(db.doc(`mandatoPlans/${planId}`))).data();
  if (!plan || !["active", "archived"].includes(plan.status) ||
      !Number.isSafeInteger(plan.revision) || plan.revision < 1 ||
      !Array.isArray(plan.permissionIds) ||
      plan.permissionIds.some((p: unknown) => typeof p !== "string" || !planPermissionIds.has(p))) throw unavailable();
  return new Set(plan.permissionIds);
}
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
/** The commercial term remains unchanged; a scheduled term may unlock its access ceiling earlier. */
export function effectiveAccessTerms(agreement: any, month = civilDate().slice(0, 7), at = Date.now()) {
  const terms = agreement?.terms;
  const current = Array.isArray(terms) ? effectiveTerms(terms, month) : null;
  const early = agreement?.earlyAccess;
  if (early === undefined || early === null) return current;
  const invalid = () => { throw new HttpsError("failed-precondition", "Plano indisponível.", { reason: "POLICY_UNAVAILABLE" }); };
  if (!early || typeof early !== "object" || Array.isArray(early) || !Array.isArray(terms) ||
      typeof early.planId !== "string" || !Number.isSafeInteger(early.planRevision) || early.planRevision < 1 ||
      typeof early.effectiveCompetence !== "string" || !/^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(early.effectiveCompetence) ||
      typeof early.activatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(early.activatedAt) ||
      !Number.isFinite(Date.parse(early.activatedAt)) ||
      Date.parse(early.activatedAt) > at) invalid();
  const referenced = terms.find((term: any) => term.effectiveCompetence === early.effectiveCompetence &&
    term.planId === early.planId && term.planRevision === early.planRevision);
  if (!referenced || !current) invalid();
  if (early.effectiveCompetence <= month) return current;
  const pending = terms.filter((term: any) => typeof term.effectiveCompetence === "string" && term.effectiveCompetence > month)
    .sort((a: any, b: any) => a.effectiveCompetence.localeCompare(b.effectiveCompetence))[0];
  if (!pending || pending.effectiveCompetence !== early.effectiveCompetence ||
      pending.planId !== early.planId || pending.planRevision !== early.planRevision) invalid();
  return pending;
}
export async function readMandatoPlanCeiling(
  db: Firestore,
  tx: Transaction,
  tenantId: string,
  tenant: Record<string, any>,
  at = Date.now(),
): Promise<Set<string> | null> {
  if (tenant.platformBillingVersion === undefined) return null;
  if (tenant.platformBillingVersion !== 1)
    throw new HttpsError("failed-precondition", "Plano indisponível.", {
      reason: "POLICY_UNAVAILABLE",
    });
  const agreement = (await tx.get(db.doc(`mandatoBillingAgreements/${tenantId}`))).data();
  const terms = effectiveAccessTerms(agreement, civilDate(at).slice(0, 7), at);
  if (
    !terms ||
    !Array.isArray(terms.permissionIds) ||
    terms.permissionIds.some((p: unknown) => typeof p !== "string") ||
    typeof terms.planId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(terms.planId)
  )
    throw new HttpsError("failed-precondition", "Plano indisponível.", {
      reason: "POLICY_UNAVAILABLE",
    });
  // ADR 068: the selected plan follows its current functional catalogue.
  // Commercial terms, historical revisions and invoices remain unchanged.
  const permissions = await readCurrentPlanPermissions(db, tx, terms.planId);
  return new Set([...permissions, ...V2_STRATEGY_ACTIONS, ...V2_DELIVERY_ACTIONS]);
}
