import {
  mandateDestinations,
  type TeamSourceV2,
  type NavigationContextV2,
} from "../../lib/mandato-navigation-v2";
import {
  validProfileName,
  type ProfileV2,
  type PermissionV2,
  type TeamMemberV2,
} from "../../lib/mandato-profiles-v2";
function fail(code: string, reason: string): never {
  throw Object.assign(new Error("Synthetic C02 v2 error"), { code, details: { reason } });
}
const clone = <T>(x: T): T => structuredClone(x);
export const v2ImplementedPaths = [
  "/gabinete/equipe",
  "/integracoes",
  "/propostas",
  "/propostas/minutas",
  "/propostas/monitores",
  "/emendas",
  "/emendas/consulta",
  "/emendas/acompanhamento",
  "/liderancas",
  "/recepcao",
  "/eventos",
  "/eventos/portaria",
  "/relatorios",
  "/coach",
];
export function createGovernanceV2Fixture(
  scenario = "",
  tenantId = "synthetic-v2-office",
  actorUid = "synthetic-v2-user",
) {
  const catalog: PermissionV2[] = [
    ["gabinete.equipe.read", "office", "Equipe", "Consultar equipe"],
    ["gabinete.perfil.self.update", "office", "Perfil pessoal", "Atualizar próprio perfil"],
    ["gabinete.perfis.read", "office", "Perfis", "Consultar perfis"],
    ["gabinete.perfis.create", "office", "Perfis", "Criar perfis"],
    ["gabinete.perfis.update", "office", "Perfis", "Editar perfis"],
    ["gabinete.perfis.archive", "office", "Perfis", "Arquivar perfis"],
    ["gabinete.perfis.assign", "office", "Equipe", "Atribuir perfis"],
    [
      "legislativo.proposicoes.read",
      "legislative",
      "Produção legislativa",
      "Consultar proposições",
    ],
    ["legislativo.minutas.write", "legislative", "Minutas", "Editar minutas"],
    ["orcamento.emendas.read", "budget", "Emendas", "Consultar emendas"],
    ["orcamento.relatorios.export", "budget", "Relatórios", "Exportar relatórios"],
    ["politica.eventos.write", "political", "Portaria", "Registrar check-in"],
    ["politica.eventos.read", "political", "Eventos", "Consultar eventos"],
  ].map(([id, areaId, resource, label]) => ({
    id,
    areaId: areaId as PermissionV2["areaId"],
    resource,
    label,
    delegable:
      id !== "gabinete.perfil.self.update" &&
      (scenario !== "limited" || id === "orcamento.emendas.read"),
  }));
  const profiles = new Map<string, ProfileV2>([
    [
      "system-manager",
      {
        id: "system-manager",
        name: "Gestor de sistema",
        kind: "system",
        status: "active",
        revision: 1,
        permissionIds: catalog
          .filter((p) => p.id !== "gabinete.perfil.self.update")
          .map((p) => p.id)
          .sort(),
      },
    ],
    [
      "custom-a",
      {
        id: "custom-a",
        name: "Analista do gabinete",
        kind: "custom",
        status: "active",
        revision: 1,
        permissionIds: ["orcamento.emendas.read", "politica.eventos.write"].sort(),
      },
    ],
    [
      "custom-b",
      {
        id: "custom-b",
        name: "Plantão parlamentar",
        kind: "custom",
        status: "active",
        revision: 1,
        permissionIds: ["orcamento.emendas.read", "politica.eventos.write"].sort(),
      },
    ],
    [
      "custom-used",
      {
        id: "custom-used",
        name: "Perfil em uso",
        kind: "custom",
        status: "active",
        revision: 1,
        permissionIds: ["orcamento.emendas.read"],
      },
    ],
    [
      "custom-self",
      {
        id: "custom-self",
        name: "Meu perfil atribuído",
        kind: "custom",
        status: "active",
        revision: 1,
        permissionIds: ["orcamento.emendas.read"],
      },
    ],
  ]);
  profiles.set("custom-fixed", {
    id: "custom-fixed",
    name: "Perfil atual restrito",
    kind: "custom",
    status: "active",
    revision: 1,
    permissionIds: ["gabinete.perfil.self.update"],
  });
  const own = profiles.get("custom-self")!;
  own.permissionIds = catalog.map((p) => p.id).sort();
  const members = new Map<string, TeamMemberV2>();
  for (let i = 1; i <= 23; i++)
    members.set(`member-${String(i).padStart(3, "0")}`, {
      uid: `member-${String(i).padStart(3, "0")}`,
      displayName:
        i === 1 ? "Assessora Aurora" : i === 2 ? "Assessor Boreal" : `Assessor de exemplo ${i}`,
      active: i !== 2,
      profileIds: i === 1 ? ["custom-a", "custom-fixed"] : ["custom-b"],
      revision: 1,
    });
  members.get("member-023")!.profileIds = ["system-manager"];
  members.get("member-003")!.profileIds = ["custom-used"];
  members.set(actorUid, {
    uid: actorUid,
    displayName: "Seu cadastro",
    active: true,
    profileIds: ["custom-self"],
    revision: 1,
  });
  const cursors = new Map<
    string,
    { action: string; filter: unknown; revision: number; offset: number }
  >();
  let mismatchUsed = false,
    inspections = 0;
  function paginate(rows: unknown[], q: Record<string, unknown>) {
    const size = Number(q.pageSize ?? 20);
    if (!Number.isInteger(size) || size < 1 || size > 50)
      fail("invalid-argument", "INVALID_REQUEST");
    let offset = 0;
    if (q.cursor !== undefined) {
      const cursor = cursors.get(String(q.cursor));
      if (!cursor || cursor.action !== q.action || cursor.filter !== q.active)
        fail("invalid-argument", "INVALID_REQUEST");
      if (cursor.revision !== policyRevision) fail("aborted", "REVISION_CONFLICT");
      offset = cursor.offset;
    }
    const items = clone(rows.slice(offset, offset + size));
    let nextCursor: string | null = null;
    if (offset + size < rows.length) {
      nextCursor = crypto.randomUUID();
      cursors.set(nextCursor, {
        action: String(q.action),
        filter: q.active,
        revision: policyRevision,
        offset: offset + size,
      });
    }
    return { version: 2, policyRevision, items, nextCursor };
  }
  let policyRevision = 1,
    mode = scenario,
    denied = false;
  const receipts = new Map<string, { hash: string; result: unknown }>(),
    calls: { [key: string]: unknown }[] = [];
  function projection(): NavigationContextV2 {
    let destinations = mandateDestinations.map((d) => String(d[0]));
    if (["dual", "name-a", "name-b"].includes(mode))
      destinations = ["budget.amendments", "political.eventCheckIn"];
    if (mode === "single") destinations = ["budget.amendments"];
    if (mode === "budget-dashboard-only") destinations = ["budget.dashboard"];
    if (["readonly", "team-readonly", "team-assign", "receipt-denied"].includes(mode))
      destinations = ["office.team"];
    if (mode === "none") destinations = [];
    if (mode === "unknown") destinations = ["future.unknown"];
    return {
      version: 2,
      tenantId,
      policyRevision,
      memberRevision: 1,
      destinationIds: destinations,
      effectivePermissionIds: ["dual", "name-a", "name-b"].includes(mode)
        ? profiles.get(mode === "name-b" ? "custom-b" : "custom-a")!.permissionIds
        : mode === "team-readonly"
          ? ["gabinete.equipe.read"]
          : mode === "team-assign"
            ? catalog
                .map((p) => p.id)
                .filter(
                  (id) =>
                    ![
                      "gabinete.perfis.read",
                      "gabinete.perfis.create",
                      "gabinete.perfis.update",
                      "gabinete.perfis.archive",
                    ].includes(id),
                )
            : mode === "receipt-denied"
              ? ["gabinete.perfis.read", "gabinete.equipe.read"]
              : mode === "single"
                ? ["orcamento.emendas.read"]
                : ["none", "unknown"].includes(mode)
                  ? []
                  : mode === "readonly"
                    ? ["gabinete.perfis.read"]
                    : catalog.map((p) => p.id),
    };
  }
  const source: TeamSourceV2 = {
    async request(input) {
      const q = { ...input } as typeof input;
      if (typeof q.operationId === "string") q.operationId = q.operationId.toLowerCase();
      if (typeof q.name === "string") q.name = q.name.trim().normalize("NFC");
      for (const key of ["permissionIds", "profileIds"])
        if (Array.isArray(q[key]) && (q[key] as unknown[]).every((v) => typeof v === "string"))
          q[key] = [...(q[key] as string[])].sort();
      calls.push(clone(q));
      if (q.version !== 2 || "tenantId" in q || "role" in q)
        fail("invalid-argument", "INVALID_REQUEST");
      const action = q.action;
      const fields: Record<string, string[]> = {
        getNavigationContext: [],
        listMembers: ["active", "cursor", "pageSize"],
        getMember: ["uid"],
        listAssignableProfiles: ["cursor", "pageSize"],
        assignProfiles: [
          "uid",
          "profileIds",
          "expectedRevision",
          "expectedPolicyRevision",
          "operationId",
        ],
        inspectOperation: ["operationId"],
        listPermissionCatalog: ["cursor", "pageSize"],
        listProfiles: ["status", "cursor", "pageSize"],
        getProfile: ["profileId"],
        createProfile: ["name", "permissionIds", "operationId", "expectedPolicyRevision"],
        updateProfile: [
          "profileId",
          "name",
          "permissionIds",
          "expectedRevision",
          "operationId",
          "expectedPolicyRevision",
        ],
        archiveProfile: ["profileId", "expectedRevision", "expectedPolicyRevision", "operationId"],
      };
      if (
        !fields[action] ||
        Object.keys(q).some((k) => !["version", "action", ...fields[action]].includes(k))
      )
        fail("invalid-argument", "INVALID_REQUEST");
      if (
        q.operationId !== undefined &&
        (typeof q.operationId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            q.operationId,
          ))
      )
        fail("invalid-argument", "INVALID_REQUEST");
      const snapshot = projection();
      await new Promise((r) => setTimeout(r, mode === "slow" ? 700 : 25));
      if (denied) fail("permission-denied", "ACTION_FORBIDDEN");
      if (mode === "policy-error") fail("failed-precondition", "POLICY_UNAVAILABLE");
      if (action === "getNavigationContext") return snapshot;
      if (action === "inspectOperation") {
        const entry = receipts.get(String(q.operationId));
        const grants = projection().effectivePermissionIds;
        if (
          ![
            "gabinete.perfis.create",
            "gabinete.perfis.update",
            "gabinete.perfis.archive",
            "gabinete.perfis.assign",
          ].some((g) => grants.includes(g))
        )
          fail("permission-denied", "ACTION_FORBIDDEN");
        if (mode === "receipt-error") fail("unavailable", "DEPENDENCY_UNAVAILABLE");
        if (!entry || (mode === "uncertain-unknown" && inspections++ === 0))
          return { version: 2, operationId: q.operationId, status: "unknown" };
        const action = JSON.parse(entry.hash).action,
          grant =
            action === "assignProfiles"
              ? "gabinete.perfis.assign"
              : action === "createProfile"
                ? "gabinete.perfis.create"
                : action === "updateProfile"
                  ? "gabinete.perfis.update"
                  : "gabinete.perfis.archive";
        if (!grants.includes(grant)) fail("permission-denied", "ACTION_FORBIDDEN");
        return clone(entry.result);
      }
      const required = ["listMembers", "getMember"].includes(action)
        ? "gabinete.equipe.read"
        : ["listAssignableProfiles", "assignProfiles"].includes(action)
          ? "gabinete.perfis.assign"
          : action === "listPermissionCatalog" ||
              action === "listProfiles" ||
              action === "getProfile"
            ? "gabinete.perfis.read"
            : action === "createProfile"
              ? "gabinete.perfis.create"
              : action === "updateProfile"
                ? "gabinete.perfis.update"
                : "gabinete.perfis.archive";
      if (!projection().effectivePermissionIds.includes(required))
        fail("permission-denied", "ACTION_FORBIDDEN");
      if (action === "listMembers")
        return paginate(
          [...members.values()]
            .filter((m) => q.active === undefined || m.active === q.active)
            .sort((a, b) => a.uid.localeCompare(b.uid)),
          q,
        );
      if (action === "getMember")
        return {
          version: 2,
          policyRevision,
          member: clone(
            members.get(String(q.uid)) ?? fail("permission-denied", "ACTION_FORBIDDEN"),
          ),
        };
      if (action === "listAssignableProfiles") {
        if (mode === "generation-mismatch" && !mismatchUsed) {
          policyRevision++;
          mismatchUsed = true;
        }
        return paginate(
          [...profiles.values()]
            .filter(
              (p) =>
                p.status === "active" &&
                p.permissionIds.every(
                  (id) =>
                    projection().effectivePermissionIds.includes(id) &&
                    catalog.some((c) => c.id === id && c.delegable),
                ),
            )
            .sort((a, b) => a.id.localeCompare(b.id))
            .map(({ permissionIds: _, ...p }) => p),
          q,
        );
      }
      if (action === "listPermissionCatalog")
        return { version: 2, policyRevision, items: clone(catalog), nextCursor: null };
      if (action === "listProfiles") {
        const rows = [...profiles.values()]
          .filter((p) => q.status === undefined || p.status === q.status)
          .sort((a, b) => a.id.localeCompare(b.id));
        return {
          version: 2,
          policyRevision,
          items: clone(rows.map(({ permissionIds: _, ...p }) => p)),
          nextCursor: null,
        };
      }
      if (action === "getProfile")
        return {
          version: 2,
          policyRevision,
          profile: clone(profiles.get(String(q.profileId)) ?? fail("not-found", "NOT_FOUND")),
        };
      if (
        typeof q.operationId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          q.operationId,
        )
      )
        fail("invalid-argument", "INVALID_REQUEST");
      const existing = receipts.get(q.operationId),
        hash = JSON.stringify(
          Object.fromEntries(Object.entries(q).sort(([a], [b]) => a.localeCompare(b))),
        );
      if (existing) {
        if (existing.hash !== hash) fail("aborted", "IDEMPOTENCY_CONFLICT");
        return clone(existing.result);
      }
      if (q.expectedPolicyRevision !== policyRevision || mode === "conflict")
        fail("aborted", "REVISION_CONFLICT");
      if (action === "assignProfiles") {
        const target = members.get(String(q.uid)) ?? fail("permission-denied", "ACTION_FORBIDDEN");
        if (q.uid === actorUid) fail("permission-denied", "SELF_ESCALATION");
        if (!target.active) fail("failed-precondition", "POLICY_UNAVAILABLE");
        if (target.revision !== q.expectedRevision) fail("aborted", "REVISION_CONFLICT");
        if (
          !Array.isArray(q.profileIds) ||
          q.profileIds.some((id) => typeof id !== "string") ||
          new Set(q.profileIds).size !== q.profileIds.length
        )
          fail("invalid-argument", "INVALID_REQUEST");
        const ids = q.profileIds as string[];
        if (
          target.profileIds.includes("system-manager") &&
          !ids.includes("system-manager") &&
          [...members.values()].filter((m) => m.active && m.profileIds.includes("system-manager"))
            .length <= 1
        )
          fail("failed-precondition", "LAST_MANAGER");
        const changes = [
          ...ids.filter((id) => !target.profileIds.includes(id)),
          ...target.profileIds.filter((id) => !ids.includes(id)),
        ];
        for (const id of changes) {
          const p = profiles.get(id);
          if (
            !p ||
            p.status !== "active" ||
            p.permissionIds.some((id) => !catalog.some((c) => c.id === id && c.delegable))
          )
            fail("permission-denied", "ACTION_FORBIDDEN");
        }
        target.profileIds = [...ids].sort();
        target.revision++;
        policyRevision++;
        const result = {
          version: 2,
          operationId: q.operationId,
          status: "completed",
          resourceId: target.uid,
          revision: target.revision,
          policyRevision,
        };
        receipts.set(q.operationId, { hash, result });
        if (mode.startsWith("uncertain")) fail("unavailable", "DEPENDENCY_UNAVAILABLE");
        return clone(result);
      }
      const old =
        action === "createProfile"
          ? null
          : (profiles.get(String(q.profileId)) ?? fail("not-found", "NOT_FOUND"));
      if (old?.kind === "system") fail("failed-precondition", "PROFILE_PROTECTED");
      if (old?.id === "custom-self") fail("permission-denied", "SELF_ESCALATION");
      if (old && q.expectedRevision !== old.revision) fail("aborted", "REVISION_CONFLICT");
      if (old && old.permissionIds.some((id) => !catalog.some((p) => p.id === id && p.delegable)))
        fail("permission-denied", "ACTION_FORBIDDEN");
      if (
        action === "archiveProfile" &&
        (old?.id === "custom-used" ||
          [...members.values()].some((m) => m.active && m.profileIds.includes(old!.id)))
      )
        fail("failed-precondition", "PROFILE_IN_USE");
      let profile: ProfileV2;
      if (action === "archiveProfile")
        profile = { ...old!, status: "archived", revision: old!.revision + 1 };
      else {
        if (
          typeof q.name !== "string" ||
          !validProfileName(q.name) ||
          !Array.isArray(q.permissionIds) ||
          q.permissionIds.some((id) => !catalog.some((p) => p.id === id)) ||
          new Set(q.permissionIds).size !== q.permissionIds.length
        )
          fail("invalid-argument", "UNKNOWN_PERMISSION");
        const name = String(q.name).trim().normalize("NFC");
        if (
          [...profiles.values()].some(
            (p) =>
              p.id !== old?.id &&
              p.status === "active" &&
              p.name.normalize("NFC").toLocaleLowerCase("pt-BR") ===
                name.toLocaleLowerCase("pt-BR"),
          )
        )
          fail("already-exists", "PROFILE_NAME_CONFLICT");
        if (
          (q.permissionIds as string[]).some(
            (id) => !catalog.some((p) => p.id === id && p.delegable),
          )
        )
          fail("permission-denied", "ACTION_FORBIDDEN");
        profile = {
          id: old?.id ?? crypto.randomUUID(),
          name,
          kind: "custom",
          status: "active",
          revision: (old?.revision ?? 0) + 1,
          permissionIds: [...(q.permissionIds as string[])].sort(),
        };
      }
      profiles.set(profile.id, profile);
      policyRevision++;
      const result = {
        version: 2,
        operationId: q.operationId,
        status: "completed",
        resourceId: profile.id,
        revision: profile.revision,
        policyRevision,
      };
      receipts.set(q.operationId, { hash, result });
      if (mode.startsWith("uncertain")) fail("unavailable", "DEPENDENCY_UNAVAILABLE");
      return clone(result);
    },
  };
  return {
    source,
    calls,
    setMode(value: string) {
      mode = value;
      policyRevision++;
    },
    revoke() {
      denied = true;
    },
    projection,
  };
}
