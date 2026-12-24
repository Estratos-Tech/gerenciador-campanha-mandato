import "server-only";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import type { MandatoAccessContextDto, NavigationContextDto } from "@/components/MandatoProvider";
import type { SummaryPage } from "@/components/screens/AmendmentsConnectedViews";
import type { AmendmentContext, AmendmentSearch, HousePosition as OfficialHousePosition } from "./backend/amendments";
import { firstBudgetYear, initialSummaryFilters, type BudgetFirstRead } from "./budget-first-read";

export async function serverBudgetRead(dashboard: boolean): Promise<BudgetFirstRead | null> {
  const request = await headers();
  const token = request.get("authorization");
  if (!token?.startsWith("Bearer ") || request.has("rsc") || request.has("next-router-prefetch") ||
      request.get("purpose") === "prefetch" || request.get("sec-purpose")?.includes("prefetch")) return null;
  const demo = process.env.NEXT_PUBLIC_USE_EMULATORS === "true" || process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (demo ? "demo-mandato-prime" : "");
  if (!project) return null;
  const region = process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION || "southamerica-east1";
  const local = demo || process.env.NEXT_PUBLIC_USE_FUNCTIONS_EMULATOR === "true";
  const emulator = process.env.NEXT_PUBLIC_FUNCTIONS_EMULATOR_HOST || "127.0.0.1";
  const endpoint = process.env.BUDGET_SSR_FUNCTIONS_HOST || `${emulator.split(":")[0]}:${process.env.NEXT_PUBLIC_FUNCTIONS_EMULATOR_PORT || emulator.split(":")[1] || 5001}`;
  const base = local ? `http://${endpoint}/${project}/${region}`
    : `https://${region}-${project}.cloudfunctions.net`;
  const signal = AbortSignal.timeout(8000);
  async function call<T>(name: string, data: object): Promise<T> {
    const res = await fetch(`${base}/${name}`, { method: "POST", cache: "no-store", redirect: "error", signal,
      headers: { Authorization: token!, "Content-Type": "application/json" }, body: JSON.stringify({ data }) });
    if (!res.ok) throw new Error("Leitura indisponível");
    const envelope = await res.json();
    if (!envelope.result || envelope.error) throw new Error("Resposta indisponível");
    return envelope.result;
  }
  try {
    const [access, nav] = await Promise.all([
      call<MandatoAccessContextDto>("getMandatoAccess", {}),
      call<NavigationContextDto>("mandatoTeam", { version: 2, action: "getNavigationContext" }),
    ]);
    const tenant = access.workspace?.tenantId;
    if (typeof access.uid !== "string" || !access.uid || typeof tenant !== "string" || !tenant ||
        !Array.isArray(access.capabilities) || !Array.isArray(nav.destinationIds) || !Array.isArray(nav.effectivePermissionIds) ||
        !Number.isSafeInteger(nav.policyRevision) || !Number.isSafeInteger(nav.memberRevision) ||
        access.version !== 1 || nav.version !== 2 || access.workspace?.authorizationMode !== "c02-v2" ||
        !access.capabilities.includes("workspace.enter") || nav.tenantId !== tenant ||
        !nav.destinationIds.includes(dashboard ? "budget.dashboard" : "budget.amendments") ||
        !nav.effectivePermissionIds.includes("orcamento.emendas.read")) return null;
    const read = <T>(action: string, args: object) => call<T>("manageAmendments", {
      action, tenantId: tenant, clientRequestId: randomUUID(), ...args,
    });
    const context = await read<AmendmentContext>("context", { savedOnly: true });
    const year = Number(firstBudgetYear);
    if (!context.years.includes(year)) return null;
    const scope = { uid: access.uid, tenant, policy: nav.policyRevision, member: nav.memberRevision, context, checkedAt: Date.now() };
    if (!dashboard) {
      return { ...scope, mode: "consultation", data: await read<SummaryPage>("searchSummaries", { years: [year], page: 1, filter: initialSummaryFilters }) };
    }
    const [dashboardResult, positionResult] = await Promise.all([
      read<AmendmentSearch>("savedDashboard", { filter: { year } }),
      read<OfficialHousePosition>("housePosition", { year }).catch(() => undefined),
    ]);
    return { ...scope, mode: "dashboard", data: dashboardResult, housePosition: positionResult };
  } catch { return null; }
}
