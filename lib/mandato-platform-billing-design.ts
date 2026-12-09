export type PlanStatus = "active" | "archived";
export type InvoiceState = "pending" | "partial" | "paid" | "overdue";
export interface PlanInput {
  name: string;
  description: string;
  monthlyAmountCents: number;
  permissionIds: string[];
}
export interface PlatformPlan extends PlanInput { id: string; revision: number; status: PlanStatus }
export interface PlatformInvoice {
  id: string; tenantId: string; competence: string; revision: number; dueOn: string;
  planId: string; planRevision: number; planName: string; monthlyAmountCents: number;
  dueCents: number; paidCents: number; balanceCents: number; state: InvoiceState;
}
export interface PaymentEntry {
  id: string; kind: "payment" | "reversal"; amountCents: number; paidOn: string;
  authorUid: string; observation: string; createdAt: string; reversesPaymentId?: string;
}
export interface DeploymentDetail {
  version: 1; tenantId: string; revision: number; status: string;
  identity: { source: "camara" | "senado"; id: string; name: string; uf: string; party?: string; cpf: string | null };
  baseYear: number; sourceMode: "public" | "authenticated"; dueDay: number;
  terms: Array<{ effectiveCompetence: string; planId: string; planRevision: number; planName: string; monthlyAmountCents: number; permissionIds: string[] }>;
  activatedAt: string | null; administratorUid: string | null;
  invitation: { revision: number; state: string; expiresAt: string; recipient: string | null };
  requirements: Array<{ code: string; status: "ready" | "pending" }>;
}
export interface BillingReceipt {
  version: 1; operationId: string; status: "completed"; resourceId: string; revision: number;
  invitationRevision?: number; expiresAt?: string; token?: string;
  items?: Array<{ tenantId: string; revision: number; effectiveCompetence: string }>;
}
export interface InvoiceList {
  version: 1; items: PlatformInvoice[];
  totals: { dueCents: number; paidCents: number; balanceCents: number };
}
export interface InvoiceDetail { version: 1; invoice: PlatformInvoice; entries: PaymentEntry[] }
export interface PlanImpact {
  version: 1; effectiveCompetence: string; removedPermissionIds: string[];
  affectedProfiles: Array<{ id: string; removedPermissionIds: string[] }>;
  affectedUsers: Array<{ uid: string; removedPermissionIds: string[] }>;
}

export type BillingRequest = Record<string, unknown> & { version: 1; action: string };
export interface PlatformBillingSource {
  call<T>(request: BillingRequest): Promise<T>;
  listPlans(): Promise<PlatformPlan[]>;
}

export function billingError(value: unknown, fallback = "Não foi possível confirmar a operação. Consulte o recibo antes de tentar novamente."): string {
  const reason = (value as { details?: { reason?: string } })?.details?.reason;
  const messages: Record<string, string> = {
    AUTH_REQUIRED: "Sua sessão expirou. Entre novamente na plataforma.",
    ACTION_FORBIDDEN: "Seu perfil não pode executar esta ação.",
    INVALID_REQUEST: "Confira os campos e limites desta operação.",
    TENANT_UNAVAILABLE: "O gabinete não está mais disponível para esta operação.",
    UNKNOWN_PERMISSION: "O plano contém uma permissão que não está mais disponível. Atualize o catálogo.",
    OFFICIAL_IDENTITY_UNAVAILABLE: "A fonte oficial não confirmou esta identidade. Tente novamente.",
    OFFICIAL_IDENTITY_ALREADY_BOUND: "Esta identidade parlamentar já está vinculada a outro gabinete.",
    REVISION_CONFLICT: "O registro foi atualizado por outra operação. Recarregue os dados.",
    IDEMPOTENCY_CONFLICT: "Esta referência de operação já foi usada com outros dados.",
    ONBOARDING_INCOMPLETE: "A implantação ainda tem itens obrigatórios pendentes.",
    INVITATION_UNAVAILABLE: "O convite não está disponível. Reemita-o para continuar.",
    IDENTITY_ALREADY_BOUND: "A conta já possui um vínculo e não pode ser adotada.",
    PAYMENT_EXCEEDS_BALANCE: "O pagamento ultrapassa o saldo atual da cobrança.",
    INVOICE_NOT_ELIGIBLE: "Esta competência ainda não pode ser emitida.",
    SCHEDULE_CONFLICT: "Já existe uma mudança futura conflitante para este gabinete.",
    RESOURCE_LIMIT: "A consulta excedeu o limite permitido. Reduza o período ou filtre por gabinete.",
    PAYMENT_NOT_FOUND: "O lançamento não está disponível para estorno.",
    PLAN_UNAVAILABLE: "O plano foi arquivado ou atualizado. Recarregue o catálogo.",
    INVITATION_IDENTITY_MISMATCH: "A sessão não corresponde ao destinatário do convite.",
    DEPENDENCY_UNAVAILABLE: "O serviço está temporariamente indisponível. Tente novamente.",
    POLICY_UNAVAILABLE: "A autorização não pôde ser confirmada. Tente novamente mais tarde.",
  };
  const code = (value as { code?: string })?.code?.replace(/^functions\//, "");
  if (code === "not-found") return "O serviço de planos e faturamento não está disponível neste ambiente. Atualize as Functions e tente novamente.";
  return (reason && messages[reason]) || fallback;
}

export const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
export const newOperationId = () => crypto.randomUUID().toLowerCase();

export function platformAreaForPath(pathname: string): "Gabinetes" | "Planos" | "Faturamento" | "Suporte" | null {
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  if (path === "/administracao-plataforma" || path === "/administracao-plataforma/gabinetes") return "Gabinetes";
  if (path === "/administracao-plataforma/planos") return "Planos";
  if (path === "/administracao-plataforma/faturamento") return "Faturamento";
  if (path === "/administracao-plataforma/suporte") return "Suporte";
  return null;
}

