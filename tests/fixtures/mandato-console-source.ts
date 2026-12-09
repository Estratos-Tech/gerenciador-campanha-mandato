/** Synthetic fixture for C02 design v1. No Firebase import, recipient persistence or real invitation. */
import type {
  ActivationDetail,
  ActivationMutation,
  InvitationState,
  MutationReceipt,
  OfficialIdentityOption,
  PlatformConsoleSource,
  PlatformOffice,
} from "../../lib/mandato-platform-design";
export function createConsoleFixture(scenario = "", mutationScenario = "") {
  const offices: PlatformOffice[] = [
    { id: "gabinete-aurora", displayName: "Gabinete Aurora", status: "onboarding", revision: 3 },
    {
      id: "gabinete-bons-ventos",
      displayName: "Gabinete Bons Ventos",
      status: "active",
      revision: 7,
    },
    {
      id: "gabinete-caminhos",
      displayName: "Gabinete Caminhos",
      status: "onboarding",
      revision: 2,
    },
    { id: "gabinete-horizonte", displayName: "Gabinete Horizonte", status: "paused", revision: 4 },
    {
      id: "gabinete-origens",
      displayName: "Gabinete Origens",
      status: "onboarding",
      revision: null,
    },
    { id: "gabinete-ponte", displayName: "Gabinete Ponte", status: "active", revision: 1 },
    { id: "gabinete-semente", displayName: "Gabinete Semente", status: "onboarding", revision: 1 },
    { id: "gabinete-veredas", displayName: "Gabinete Veredas", status: "active", revision: 5 },
  ];
  const now = Date.UTC(2026, 11, 3, 12);
  const invitations = new Map<string, NonNullable<ActivationDetail["invitation"]>>();
  const pointers = new Map<string, string>();
  const receiptMap = new Map<
    string,
    { fingerprint: string; receipt: MutationReceipt; invitationId: string }
  >();
  const bound = new Set<string>();
  let listCalls = 0,
    detailCalls = 0,
    mutationCalls = 0,
    inspectionCalls = 0,
    catalogCalls = 0,
    created = 0,
    sequence = 0;
  let revision = 0;
  const listeners = new Set<() => void>();
  const notify = () => {
    ++revision;
    listeners.forEach((fn) => fn());
  };
  const wait = () => new Promise((resolve) => setTimeout(resolve, 220));
  function fail(reason: string): never {
    throw {
      code: `functions/${reason === "AUTH_REQUIRED" ? "unauthenticated" : reason === "ACTION_FORBIDDEN" ? "permission-denied" : reason === "DEPENDENCY_UNAVAILABLE" ? "unavailable" : reason === "REVISION_CONFLICT" || reason === "IDEMPOTENCY_CONFLICT" ? "aborted" : reason === "INVALID_REQUEST" ? "invalid-argument" : reason === "OFFICIAL_IDENTITY_ALREADY_BOUND" ? "already-exists" : "failed-precondition"}`,
      details: { reason },
    };
  }
  function addInvite(tenantId: string, state: InvitationState, expires = now + 48 * 3600000) {
    const id = `synthetic-invite-${++sequence}`;
    invitations.set(id, { id, state, revision: 0, expiresAt: new Date(expires).toISOString() });
    pointers.set(tenantId, id);
    return id;
  }
  addInvite("gabinete-aurora", "pending");
  addInvite("gabinete-bons-ventos", "accepted");
  addInvite("gabinete-caminhos", "expired", now - 48 * 3600000);
  addInvite("gabinete-horizonte", "revoked");
  addInvite("gabinete-semente", "revoked");
  addInvite("gabinete-veredas", "accepted");
  const identities: OfficialIdentityOption[] = [
    {
      source: "camara",
      id: "900101",
      name: "Parlamentar Exemplo da Câmara",
      uf: "sp",
      party: "EX",
    },
    {
      source: "camara",
      id: "900102",
      name: "Parlamentar Exemplo do Litoral",
      uf: "ba",
      party: "EX",
    },
    {
      source: "senado",
      id: "900201",
      name: "Parlamentar Exemplo do Senado",
      uf: "pe",
      party: "EX",
    },
  ];
  async function fingerprint(input: ActivationMutation) {
    const canonical = JSON.stringify(input);
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
    return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  const source: PlatformConsoleSource = {
    async listTenants(request) {
      ++listCalls;
      notify();
      await wait();
      if (scenario === "loading") return new Promise(() => {});
      if (scenario === "AUTH_REQUIRED" || scenario === "ACTION_FORBIDDEN") fail(scenario);
      if (scenario === "list-error" && listCalls === 1) fail("DEPENDENCY_UNAVAILABLE");
      if (scenario === "cursor-invalid" && request.cursor) fail("INVALID_REQUEST");
      const filtered =
        scenario === "empty"
          ? []
          : offices
              .filter((item) => !request.status || item.status === request.status)
              .sort((a, b) => a.id.localeCompare(b.id));
      let offset = 0;
      if (request.cursor) {
        const index = filtered.findIndex(
          (item) => `synthetic-cursor-${request.status || "all"}-${item.id}` === request.cursor,
        );
        if (index < 0) fail("INVALID_REQUEST");
        offset = index + 1;
      }
      const items = filtered.slice(offset, offset + request.pageSize).map((item) => ({ ...item }));
      return {
        items,
        nextCursor:
          offset + items.length < filtered.length
            ? `synthetic-cursor-${request.status || "all"}-${items[items.length - 1].id}`
            : null,
      };
    },
    async getTenantActivation(request) {
      ++detailCalls;
      notify();
      await wait();
      if (scenario === "detail-loading") return new Promise(() => {});
      if (scenario === "detail-error") fail("DEPENDENCY_UNAVAILABLE");
      if (!offices.some((item) => item.id === request.tenantId)) fail("TENANT_UNAVAILABLE");
      const invitation = invitations.get(pointers.get(request.tenantId) || "");
      return { tenantId: request.tenantId, invitation: invitation ? { ...invitation } : null };
    },
    async loadIdentityCatalog(identitySource) {
      ++catalogCalls;
      notify();
      await wait();
      if (scenario === "catalog-error" && catalogCalls === 1) fail("OFFICIAL_IDENTITY_UNAVAILABLE");
      return identities
        .filter((item) => item.source === identitySource)
        .map((item) => ({ ...item }));
    },
    async mutate(request) {
      ++mutationCalls;
      notify();
      await wait();
      if (mutationScenario === "busy") return new Promise(() => {});
      if (mutationScenario && !mutationScenario.startsWith("uncertain")) {
        if (mutationScenario === "REVISION_CONFLICT" && request.action !== "createActivation") {
          const item = invitations.get(request.invitationId);
          if (item) ++item.revision;
        }
        fail(mutationScenario);
      }
      if (mutationScenario === "uncertain-unknown") fail("DEPENDENCY_UNAVAILABLE");
      const hash = await fingerprint(request);
      const previous = receiptMap.get(request.operationId);
      if (previous) {
        if (previous.fingerprint !== hash) fail("IDEMPOTENCY_CONFLICT");
        return { ...previous.receipt };
      }
      let receipt: MutationReceipt, invitationId: string;
      if (request.action === "createActivation") {
        const identity = identities.find(
          (item) => item.source === request.identity.source && item.id === request.identity.id,
        );
        if (!identity) fail("OFFICIAL_IDENTITY_UNAVAILABLE");
        const key = `${identity.source}-${identity.id}`;
        if (bound.has(key)) fail("OFFICIAL_IDENTITY_ALREADY_BOUND");
        bound.add(key);
        const office = {
          id: `gabinete-ativacao-${++created}`,
          displayName: `Gabinete · ${identity.name}`,
          status: "onboarding" as const,
          revision: 0,
        };
        offices.push(office);
        invitationId = addInvite(office.id, "pending", now + request.expiresInHours * 3600000);
        receipt = {
          version: 1,
          operationId: request.operationId,
          status: "completed",
          resourceId: office.id,
          revision: 0,
          invitationId,
          expiresAt: invitations.get(invitationId)!.expiresAt,
        };
      } else {
        const invite = invitations.get(request.invitationId);
        if (!invite || invite.state === "accepted") fail("INVITATION_UNAVAILABLE");
        if (invite.revision !== request.expectedRevision) fail("REVISION_CONFLICT");
        if (request.action === "revokeInvitation" && invite.state !== "pending")
          fail("INVITATION_UNAVAILABLE");
        const tenantId = [...pointers].find(([, id]) => id === request.invitationId)?.[0];
        if (!tenantId) fail("INVITATION_UNAVAILABLE");
        invite.state = "revoked";
        ++invite.revision;
        if (request.action === "reissueActivation") {
          if (offices.find((item) => item.id === tenantId)?.status !== "onboarding")
            fail("INVITATION_UNAVAILABLE");
          invitationId = addInvite(tenantId, "pending", now + request.expiresInHours * 3600000);
          receipt = {
            version: 1,
            operationId: request.operationId,
            status: "completed",
            resourceId: tenantId,
            revision: 0,
            invitationId,
            expiresAt: invitations.get(invitationId)!.expiresAt,
          };
        } else {
          invitationId = invite.id;
          receipt = {
            version: 1,
            operationId: request.operationId,
            status: "completed",
            resourceId: invite.id,
            revision: invite.revision,
          };
        }
      }
      receiptMap.set(request.operationId, {
        fingerprint: hash,
        receipt: { ...receipt },
        invitationId,
      });
      if (mutationScenario === "uncertain-completed") fail("DEPENDENCY_UNAVAILABLE");
      return request.action === "revokeInvitation"
        ? receipt
        : { ...receipt, token: `fixtureOnly${crypto.randomUUID().replaceAll("-", "")}` };
    },
    async inspectOperation(request) {
      ++inspectionCalls;
      notify();
      await wait();
      const item = receiptMap.get(request.operationId);
      if (!item) return { version: 1, operationId: request.operationId, status: "unknown" };
      return { ...item.receipt, invitationState: invitations.get(item.invitationId)!.state };
    },
  };
  return {
    source,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    snapshot: () => revision,
    metrics: () => ({ listCalls, detailCalls, mutationCalls, inspectionCalls, catalogCalls }),
  };
}
