import { Page } from "@playwright/test";
import { persona } from "./persona";
// Synthetic contract responses, no remote Firebase/official source/bank writes.
export async function platformPersona(
  page: Page,
  intercept?: (name: string, q: any) => any,
  options: { active?: boolean; scheduledUpgrade?: boolean; advanceSupported?: boolean } = {},
) {
  let tenantRevision = 1,
    agreementRevision = 1,
    invoiceRevision = 1,
    status = options.active ? "active" : "onboarding",
    paid = 0;
  let invitationRevision = 1;
  let earlyAccess: { planId: string; planRevision: number; effectiveCompetence: string; activatedAt: string } | null = null;
  const entries: any[] = [],
    receipts = new Map<string, any>();
  const plans: any[] = [
    {
      id: "basic",
      name: "Plano Inicial",
      description: "Plano de teste",
      revision: 1,
      status: "active",
      monthlyAmountCents: 10000,
      permissionIds: ["gabinete.equipe.read", "gabinete.perfis.read"],
    },
    {
      id: "advanced",
      name: "Plano Alternativo",
      description: "",
      revision: 1,
      status: "active",
      monthlyAmountCents: 20000,
      permissionIds: ["gabinete.equipe.read"],
    },
  ];
  const identity = {
    source: "camara",
    id: "12345",
    name: "Parlamentar de teste",
    uf: "sp",
    party: "TEST",
  };
  const permissions = [
    {
      id: "gabinete.equipe.read",
      areaId: "gabinete",
      resource: "equipe",
      label: "Consultar equipe",
    },
    {
      id: "gabinete.perfis.read",
      areaId: "gabinete",
      resource: "perfis",
      label: "Consultar perfis",
    },
  ];
  let baseYear = 2026,
    sourceMode = "public",
    dueDay = 10;
  const invoice = () => ({
    id: "charge-test",
    tenantId: "demo-office",
    competence: "2026-12",
    revision: invoiceRevision,
    dueOn: "2026-12-10",
    planId: "basic",
    planRevision: 1,
    planName: "Plano Inicial",
    monthlyAmountCents: 10000,
    dueCents: 10000,
    paidCents: paid,
    balanceCents: 10000 - paid,
    state: paid === 10000 ? "paid" : paid ? "partial" : "pending",
  });
  return persona(page, [], [], true, async (name, q) => {
    const override = intercept ? await intercept(name, q) : undefined;
    if (override !== undefined) return override;
    let result: any;
    if (name === "mandatoPlatform" && q.action === "listTenants")
      result = {
        items: [
          {
            id: "demo-office",
            displayName: identity.name,
            status,
            revision: tenantRevision,
          },
        ],
        nextCursor: null,
      };
    if (name === "mandatoPlatform" && q.action === "listIdentityCatalog")
      result = { version: 1, items: [identity] };
    if (name === "mandatoPlatformBilling" && q.action === "listPlans")
      result = { version: 1, items: plans };
    if (
      name === "mandatoPlatformBilling" &&
      q.action === "listPermissionCatalog"
    )
      result = { version: 1, items: permissions };
    if (name === "mandatoPlatformBilling" && q.action === "listDeployments")
      result = {
        version: 1,
        items: [
          {
            tenantId: "demo-office",
            revision: agreementRevision,
            identity,
            status,
            planId: "basic",
            planRevision: 1,
            planName: "Plano Inicial",
            monthlyAmountCents: 10000,
            dueDay,
            activatedAt: options.active ? "2026-11-10T12:00:00Z" : null,
            administratorLinked: false,
            invitation: {
              revision: invitationRevision,
              state: "pending",
              expiresAt: "2026-12-19T10:00:00Z",
            },
          },
        ],
      };
    if (name === "mandatoPlatformBilling" && q.action === "listDeploymentAccounts")
      result = {version:1,items:[],nextCursor:null,invitedAdministrator:{email:"persona+admin@example.invalid",authState:"not_registered",emailVerified:false,invitationState:"pending"}};
    if (name === "mandatoPlatformBilling" && q.action === "getDeployment")
      result = {
        version: 1,
        tenantId: q.tenantId,
        revision: agreementRevision,
        status,
        identity: { ...identity, cpf: null, email: "parlamentar@example.invalid" },
        baseYear,
        sourceMode,
        dueDay,
        activatedAt: options.active ? "2026-11-10T12:00:00Z" : null,
        administratorUid: null,
        terms: [
          {
            effectiveCompetence: "2026-12",
            planId: "basic",
            planRevision: 1,
            planName: "Plano Inicial",
            monthlyAmountCents: 10000,
            permissionIds: ["gabinete.equipe.read", "gabinete.perfis.read"],
          },
          ...(options.scheduledUpgrade ? [{ effectiveCompetence: "2027-01", planId: "premium", planRevision: 1,
            planName: "Premium", monthlyAmountCents: 20000,
            permissionIds: ["gabinete.equipe.read", "gabinete.perfis.read", "orcamento.emendas.read"] }] : []),
        ],
        earlyAccess,
        capabilities: options.advanceSupported === false ? [] : ["advancePlanAccess"],
        invitation: {
          revision: invitationRevision,
          state: "pending",
          recipient: "persona+admin@example.invalid",
          expiresAt: "2026-12-19T10:00:00Z",
        },
        requirements: [
          "official_identity",
          "configuration",
          "plan",
          "initial_administrator_invitation",
        ].map((code) => ({ code, status: "ready" })),
      };
    if (name === "mandatoPlatformBilling" && q.action === "previewPlanChange")
      result = {
        version: 1,
        effectiveCompetence: q.effectiveCompetence,
        removedPermissionIds: ["gabinete.perfis.read"],
        affectedProfiles: [
          { id: "custom", removedPermissionIds: ["gabinete.perfis.read"] },
        ],
        affectedUsers: [
          { uid: "member", removedPermissionIds: ["gabinete.perfis.read"] },
        ],
      };
    if (q.action === "listInvoices")
      result = {
        version: 1,
        items: [invoice()],
        totals: {
          dueCents: 10000,
          paidCents: paid,
          balanceCents: 10000 - paid,
        },
      };
    if (q.action === "getInvoice")
      result = { version: 1, invoice: invoice(), entries };
    if (q.action === "inspectOperation")
      result = receipts.get(q.operationId) || {
        version: 1,
        operationId: q.operationId,
        status: "unknown",
      };
    if (q.action === "listSupportPermissions")
      result = { version: 1, tenantId: q.tenantId, items: permissions };
    if (name === "mandatoTeam" && q.action === "listProfiles")
      result = {
        version: 2,
        items: [{ id: "profile", name: "Perfil de suporte", status: "active" }],
        nextCursor: null,
      };
    const writes = [
      "savePlan",
      "createDeployment",
      "configureDeployment",
      "activateDeployment",
      "reissueAdministratorInvitation",
      "cancelDeployment",
      "changePlan",
      "advancePlanAccess",
      "repriceCabinets",
      "generateInvoice",
      "recordPayment",
      "reversePayment",
      "setTenantStatus",
      "createSupportSession",
      "revokeSupportSession",
    ];
    if (writes.includes(q.action)) {
      if (receipts.has(q.operationId))
        return { result: receipts.get(q.operationId) };
      let resourceId = "demo-office",
        revision = agreementRevision;
      if (q.action === "savePlan") {
        const index = plans.findIndex((p) => p.id === q.planId),
          plan = {
            id: q.planId,
            ...q.plan,
            status: q.status,
            revision: index < 0 ? 1 : plans[index].revision + 1,
          };
        if (index < 0) plans.push(plan);
        else plans[index] = plan;
        resourceId = q.planId;
        revision = plan.revision;
      } else if (q.action === "setTenantStatus") {
        status = q.status;
        revision = ++tenantRevision;
      } else if (q.action === "recordPayment") {
        paid += q.amountCents;
        invoiceRevision++;
        entries.push({
          id: `payment-${entries.length + 1}`,
          kind: "payment",
          amountCents: q.amountCents,
          paidOn: q.paidOn,
          authorUid: "persona",
          observation: q.observation,
        });
        resourceId = "charge-test";
        revision = invoiceRevision;
      } else if (q.action === "reversePayment") {
        const old = entries.find((e) => e.id === q.paymentId);
        paid -= old.amountCents;
        invoiceRevision++;
        entries.push({
          id: "reversal",
          kind: "reversal",
          amountCents: -old.amountCents,
          paidOn: old.paidOn,
          authorUid: "persona",
          observation: q.reason,
          reversesPaymentId: old.id,
        });
        resourceId = "charge-test";
        revision = invoiceRevision;
      } else if (q.action === "generateInvoice") {
        resourceId = "charge-test";
        revision = invoiceRevision;
      } else if (
        !["createSupportSession", "revokeSupportSession"].includes(q.action)
      ) {
        revision = ++agreementRevision;
        if (q.action === "configureDeployment") {
          tenantRevision++;
          baseYear = q.baseYear;
          sourceMode = q.sourceMode;
          dueDay = q.dueDay;
        }
        if (q.action === "activateDeployment") {
          status = "active";
          tenantRevision++;
        }
        if (q.action === "cancelDeployment") {
          status = "cancelled";
          tenantRevision++;
        }
        if (q.action === "reissueAdministratorInvitation") invitationRevision++;
        if (q.action === "advancePlanAccess") earlyAccess = { planId: q.planId,
          planRevision: q.planRevision, effectiveCompetence: q.effectiveCompetence,
          activatedAt: "2026-12-15T12:00:00.000Z" };
      }
      result = {
        version: 1,
        operationId: q.operationId,
        status: "completed",
        resourceId,
        revision,
        ...(["createDeployment", "reissueAdministratorInvitation"].includes(
          q.action,
        )
          ? {
              token: "B".repeat(43),
              invitationRevision,
              expiresAt: "2026-12-19T10:00:00Z",
            }
          : {}),
        ...(q.action === "repriceCabinets"
          ? {
              items: q.tenantIds.map((tenantId: string) => ({
                tenantId,
                revision,
                effectiveCompetence: "2027-02",
              })),
            }
          : {}),
        ...(q.action === "createSupportSession"
          ? {
              supportToken: "C".repeat(43),
              tenantId: q.tenantId,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            }
          : {}),
        ...(q.action === "revokeSupportSession" ? { state: "revoked" } : {}),
      };
      receipts.set(q.operationId, { ...result, token: undefined });
    }
    return result === undefined ? undefined : { result };
  });
}
