import { callCallable } from "./backend/callables";

export type SelfProfile = {
  version: 1;
  uid: string;
  revision: number;
  displayName: string;
  preferences: { theme: "light" | "dark" | "system"; density: "comfortable" | "compact"; reduceMotion: boolean };
  updatedAt: string | null;
  provenance: string;
};

export function selfProfileOptions() {
  return {
    queryKey: ["mandato-self", "profile"],
    queryFn: () => callCallable<{ version: 1; action: "get" }, SelfProfile>("mandatoSelf", { version: 1, action: "get" }),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}

export interface IntegrationHealthItemDto {
  source: "transparencia" | "transferegov" | "parcerias" | "siop_graphql" | "siop_soap";
  credential: string;
  lastAttempt: { status: string; checkedAt: string } | null;
  lastGoodSnapshot: { successAt: string; sourcePublishedAt: string | null } | null;
}

export type IntegrationHealth = {
  version: 1;
  year: number;
  sources: IntegrationHealthItemDto[];
  graphqlRevision: string | null;
  portalApi?: { credential: string; revision: string | null };
};

export function integrationHealthOptions(year: number) {
  return {
    queryKey: ["integration-health", year],
    queryFn: () => callCallable<{ version: 1; action: "getHealth"; year: number }, IntegrationHealth>(
      "mandatoIntegrations", { version: 1, action: "getHealth", year }),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}
