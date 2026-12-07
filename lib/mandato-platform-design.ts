/** C02 Console Superadmin v1 transport contracts. */
export type OfficeStatus = "active" | "onboarding" | "paused" | "cancelled";
export type InvitationState = "pending" | "expired" | "accepted" | "revoked";
export interface PlatformOffice {
  id: string;
  displayName: string;
  status: OfficeStatus;
  revision: number | null;
}
export interface PlatformPage {
  items: PlatformOffice[];
  nextCursor: string | null;
}
export interface ActivationDetail {
  tenantId: string;
  invitation: { id: string; state: InvitationState; expiresAt: string; revision: number } | null;
}
export interface OfficialIdentityOption {
  source: "camara" | "senado";
  id: string;
  name: string;
  uf: string;
  party: string;
}
export interface MutationReceipt {
  version: 1;
  operationId: string;
  status: "completed";
  resourceId: string;
  revision: number;
  invitationId?: string;
  expiresAt?: string;
  token?: string;
}
export type InspectionReceipt =
  | (Omit<MutationReceipt, "token"> & { invitationState?: InvitationState })
  | { version: 1; operationId: string; status: "unknown" };
export type ActivationMutation =
  | {
      version: 1;
      action: "setTenantStatus";
      operationId: string;
      tenantId: string;
      status: "active" | "paused" | "cancelled";
      expectedRevision: number | null;
    }
  | {
      version: 1;
      action: "createActivation";
      operationId: string;
      identity: { source: "camara" | "senado"; id: string };
      recipient: string;
      expiresInHours: number;
    }
  | {
      version: 1;
      action: "reissueActivation";
      operationId: string;
      invitationId: string;
      expectedRevision: number;
      expiresInHours: number;
    }
  | {
      version: 1;
      action: "revokeInvitation";
      operationId: string;
      invitationId: string;
      expectedRevision: number;
    };
export interface PlatformConsoleSource {
  listTenants(request: {
    version: 1;
    action: "listTenants";
    status?: OfficeStatus;
    pageSize: number;
    cursor?: string;
  }): Promise<PlatformPage>;
  getTenantActivation(request: {
    version: 1;
    action: "getTenantActivation";
    tenantId: string;
  }): Promise<ActivationDetail>;
  /** Resolves current official identities through the authenticated platform backend. */
  loadIdentityCatalog(source: "camara" | "senado"): Promise<OfficialIdentityOption[]>;
  mutate(request: ActivationMutation): Promise<MutationReceipt>;
  inspectOperation(request: {
    version: 1;
    action: "inspectOperation";
    operationId: string;
  }): Promise<InspectionReceipt>;
}
export const officeLabels: Record<OfficeStatus, string> = {
  active: "Ativo",
  onboarding: "Em implantação",
  paused: "Pausado",
  cancelled: "Cancelado",
};
export const invitationLabels: Record<InvitationState, string> = {
  pending: "Pendente de aceite",
  expired: "Expirado",
  accepted: "Aceito",
  revoked: "Revogado",
};
export const operationIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function platformError(error: unknown) {
  const reason = (error as { details?: { reason?: string } })?.details?.reason;
  const messages: Record<string, string> = {
    AUTH_REQUIRED: "Sua sessão precisa ser renovada. Entre novamente na plataforma.",
    ACTION_FORBIDDEN: "Esta ação exige acesso de administrador da plataforma.",
    OFFICIAL_IDENTITY_UNAVAILABLE:
      "A identidade parlamentar não pôde ser confirmada. Confira a fonte e tente novamente.",
    OFFICIAL_IDENTITY_ALREADY_BOUND:
      "Essa identidade parlamentar já possui um gabinete cadastrado.",
    IDENTITY_ALREADY_BOUND: "Essa identidade já está vinculada a um gabinete.",
    TENANT_UNAVAILABLE: "Não foi possível acessar este gabinete. Atualize a listagem.",
    INVITATION_UNAVAILABLE:
      "Esse convite não está mais disponível para esta ação. Recarregue os detalhes.",
    REVISION_CONFLICT:
      "O convite mudou desde a última consulta. Recarregue os detalhes antes de continuar.",
    TENANT_STATUS_CONFLICT:
      "A situação do gabinete mudou. Atualize os detalhes antes de tentar novamente.",
    TENANT_CANNOT_BE_CANCELLED:
      "Não foi possível cancelar este gabinete neste estado.",
    TENANT_ID_UNAVAILABLE:
      "Não foi possível gerar um identificador único para este gabinete. Tente novamente.",
    IDEMPOTENCY_CONFLICT:
      "A referência desta operação já foi usada com outros dados. Revise a solicitação antes de continuar.",
    INVALID_REQUEST:
      "A consulta não é mais válida. Recomece a listagem para obter dados atualizados.",
    POLICY_UNAVAILABLE:
      "A administração está temporariamente indisponível. Tente novamente mais tarde.",
  };
  return {
    reason,
    message:
      (reason && messages[reason]) ||
      "Não foi possível confirmar a resposta. Tente consultar novamente em instantes.",
    accessDenied: reason === "AUTH_REQUIRED" || reason === "ACTION_FORBIDDEN",
  };
}

/** Guards transport structure; it is not a substitute for backend authorization. */
export function validatePlatformPage(value: PlatformPage): boolean {
  return (
    !!value &&
    Array.isArray(value.items) &&
    value.items.length <= 50 &&
    (value.nextCursor === null ||
      (typeof value.nextCursor === "string" && value.nextCursor.length > 0)) &&
    value.items.every(
      (item) =>
        item &&
        typeof item.id === "string" &&
        /^[A-Za-z0-9_-]{1,128}$/.test(item.id) &&
        typeof item.displayName === "string" &&
        item.displayName.length > 0 &&
        Object.hasOwn(officeLabels, item.status) &&
        (item.revision === null || (Number.isSafeInteger(item.revision) && item.revision >= 0)),
    )
  );
}

export function validMutationReceipt(receipt: MutationReceipt, operationId: string): boolean {
  return (
    !!receipt &&
    receipt.version === 1 &&
    receipt.operationId === operationId &&
    receipt.status === "completed" &&
    typeof receipt.resourceId === "string" &&
    /^[A-Za-z0-9_-]{1,128}$/.test(receipt.resourceId) &&
    Number.isSafeInteger(receipt.revision) &&
    receipt.revision >= 0 &&
    (receipt.invitationId === undefined ||
      (typeof receipt.invitationId === "string" &&
        /^[A-Za-z0-9_-]{1,128}$/.test(receipt.invitationId))) &&
    (receipt.expiresAt === undefined || Number.isFinite(Date.parse(receipt.expiresAt))) &&
    (receipt.token === undefined ||
      (typeof receipt.token === "string" && /^[A-Za-z0-9_-]{43}$/.test(receipt.token)))
  );
}
