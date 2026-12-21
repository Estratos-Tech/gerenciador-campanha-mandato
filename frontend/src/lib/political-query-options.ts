import { BackendCallableError, callCallable } from "./backend/callables";
import { loadTerritoryHistory, type TerritoryResult } from "./territory-data";
import type { Overview, Territory } from "@/components/integration/MyResultPanel";
import type { GeoFeature } from "@/components/integration/TerritoryGeography";

export const myResultOverviewKey = ["my-result", "overview"] as const;
export const myResultTerritoryKey = ["my-result", "territory"] as const;

export function myResultOverviewOptions(year: number | undefined, turn: number) {
  return {
    queryKey: [...myResultOverviewKey, year ?? "latest", turn],
    queryFn: () => callCallable<Record<string, unknown>, Overview>("mandatoMyResult", {
      version: 1, action: "get", turn, ...(year === undefined ? {} : { year }),
    }),
  };
}
export function myResultTerritoryOptions(binding: Overview["binding"], revision: number | undefined, turn: number) {
  return {
    queryKey: [...myResultTerritoryKey, binding, revision, turn],
    queryFn: async () => {
      const response = await callCallable<Record<string, unknown>, { territory: Territory }>("mandatoMyResult", {
        version: 1, action: "territory", turn, year: binding?.year,
      });
      if (!response.territory) throw new Error("Distribuição territorial indisponível.");
      return response.territory;
    },
  };
}

export function territoryResultOptions(uid: string | undefined, tenant: string | undefined, revision: number | undefined,
  uf: string, city: string, period: string) {
  return {
    queryKey: ["territory", uid, tenant, revision, uf, city, period],
    queryFn: async (): Promise<TerritoryResult> => {
      const year = Number(period);
      if (period === "current" || year === 2026) {
        if (city && year === 2026) return { rows: [], warnings: ["Eleição geral: volte ao estado para consultar os eleitos ou selecione uma eleição municipal."], note: "Eleição de 2026 · TSE" };
        return callCallable<Record<string, unknown>, TerritoryResult>("mandatePublicData", {
          action: "politicians", uf: uf || "br", ...(city ? { municipality: city } : {}), period,
        });
      }
      return loadTerritoryHistory(year, uf || "br", city || undefined);
    },
  };
}

export async function fetchTerritoryJson(url: string, signal: AbortSignal): Promise<any> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error("Mapa ou catálogo territorial indisponível.");
  return response.json();
}
export async function loadTerritoryMesh(url: string, signal: AbortSignal): Promise<GeoFeature[]> {
  const data = await fetchTerritoryJson(url, signal);
  if (!Array.isArray(data.features)) throw Error("Malha territorial inválida.");
  return data.features;
}
export function nationalMeshOptions() {
  return {
    queryKey: ["territory-mesh", "br"],
    staleTime: Infinity,
    queryFn: ({ signal }: { signal: AbortSignal }) => loadTerritoryMesh("/data/brazil-states.geojson", signal),
  };
}

export function politicalAccessDenied(error: unknown) {
  return error instanceof BackendCallableError && (
    ["permission-denied", "unauthenticated"].includes(error.code) ||
    ["ACTION_FORBIDDEN", "AUTH_REQUIRED", "TENANT_UNAVAILABLE", "POLICY_UNAVAILABLE"].includes(error.reason ?? "")
  );
}
