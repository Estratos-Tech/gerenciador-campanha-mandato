import { callCallable } from "./backend/callables";

export interface TeamMemberDto {
  uid: string;
  displayName?: string;
  /** Optional when the backing member projection exposes a contact address. */
  email?: string;
  name?: string;
  active: boolean;
  revision: number;
  profileIds: string[];
  role?: string;
}

export interface TeamProfileDto {
  id: string;
  name: string;
  kind: "system" | "custom";
  status: "active" | "archived";
  revision: number;
  permissionIds?: string[];
  permissionCount?: number;
}

export interface PermissionCatalogItemDto {
  id: string;
  areaId: string;
  label: string;
  delegable: boolean;
}

type TeamPage<T> = {
  policyRevision: number;
  items: T[];
  nextCursor: string | null;
  canManageSelf?: boolean;
};

function readTeamPage<T>(action: string, params: Record<string, unknown>) {
  return callCallable<Record<string, unknown>, TeamPage<T>>("mandatoTeam", { version: 2, action, ...params });
}

async function readTeamOptions<T>(action: string, support: Record<string, unknown>) {
  const items: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 10; page++) {
    const result: TeamPage<T> = await readTeamPage(action, { ...support, pageSize: 50, ...(cursor && { cursor }) });
    items.push(...result.items);
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return items;
}

type Support = Record<string, unknown>;

export function teamMembersOptions(filter: "all" | "active" | "inactive", support: Support = {}) {
  return {
    queryKey: ["mandatoTeam", support.umbrellaToken ?? "own", "members", filter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }: { pageParam: string | null }) => readTeamPage<TeamMemberDto>("listMembers", {
      ...support, pageSize: 20, ...(pageParam && { cursor: pageParam }),
      ...(filter !== "all" && { active: filter === "active" }),
    }),
    getNextPageParam: (last: TeamPage<TeamMemberDto>) => last.nextCursor,
  };
}

export function teamProfilesOptions(filter: "all" | "active" | "archived", support: Support = {}) {
  return {
    queryKey: ["mandatoTeam", support.umbrellaToken ?? "own", "profiles", filter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }: { pageParam: string | null }) => readTeamPage<TeamProfileDto>("listProfiles", {
      ...support, pageSize: 20, ...(pageParam && { cursor: pageParam }),
      ...(filter !== "all" && { status: filter }),
    }),
    getNextPageParam: (last: TeamPage<TeamProfileDto>) => last.nextCursor,
  };
}

export function teamAssignableOptions(support: Support = {}) {
  return {
    queryKey: ["mandatoTeam", support.umbrellaToken ?? "own", "assignable"],
    queryFn: () => readTeamOptions<TeamProfileDto>("listAssignableProfiles", support),
    staleTime: 15_000,
  };
}

export function teamCatalogOptions(support: Support = {}) {
  return {
    queryKey: ["mandatoTeam", support.umbrellaToken ?? "own", "catalog"],
    queryFn: () => readTeamOptions<PermissionCatalogItemDto>("listPermissionCatalog", support),
    staleTime: 15_000,
  };
}

export function teamProfileOptions(id: string, support: Support = {}) {
  return {
    queryKey: ["mandatoTeam", support.umbrellaToken ?? "own", "profile", id],
    queryFn: async () => {
      const response = await callCallable<Record<string, unknown>, { profile: TeamProfileDto }>("mandatoTeam", { version: 2, action: "getProfile", profileId: id, ...support });
      if (response?.profile?.id !== id || !Number.isSafeInteger(response.profile.revision))
        throw Error("Resposta de perfil incompatível.");
      return response.profile;
    },
    staleTime: 10_000,
    gcTime: 60_000,
  };
}
