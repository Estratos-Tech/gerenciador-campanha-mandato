"use client";

import { httpsCallable } from "firebase/functions";
import { getFirebaseServices } from "@/lib/firebase";

export class BackendCallableError extends Error {
  readonly code: string;
  readonly reason: string | null;
  readonly isUncertain: boolean;

  constructor(code: string, message: string, reason: string | null = null, isUncertain = false) {
    super(message);
    this.name = "BackendCallableError";
    this.code = code;
    this.reason = reason;
    this.isUncertain = isUncertain;
  }
}

export const BACKEND_CONTRACT_STATUS = {
  mandatoFinanceExported: false,
  executionAlertPageImplemented: false,
  c08FaceSearchSupported: false,
  camaraRapporteurSupported: false,
} as const;

export function generateOperationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function normalizeCallableError(err: unknown): BackendCallableError {
  if (err instanceof BackendCallableError) return err;
  const anyErr = err as { code?: unknown; message?: unknown; details?: unknown };
  const rawCode = typeof anyErr?.code === "string" ? anyErr.code : "unknown";
  const code = rawCode.replace(/^functions\//, "");
  const details = anyErr?.details as { reason?: unknown } | undefined;
  const reason = typeof details?.reason === "string" ? details.reason : null;
  const message =
    typeof anyErr?.message === "string" && anyErr.message.trim()
      ? anyErr.message
      : "Não foi possível comunicar com o serviço do mandato.";
  const isUncertain =
    code === "unavailable" ||
    code === "deadline-exceeded" ||
    code === "internal" ||
    code === "unknown" ||
    reason === "DEPENDENCY_UNAVAILABLE";
  return new BackendCallableError(code, message, reason, isUncertain);
}

export async function callCallable<TReq, TRes>(name: string, payload: TReq): Promise<TRes> {
  const { functions, auth } = getFirebaseServices();
  if (!functions) {
    throw new BackendCallableError("failed-precondition", "Configuração Firebase necessária.", "FIREBASE_NOT_CONFIGURED");
  }
  if (name === "mandatoPlatformIam") {
    if (!auth?.currentUser) {
      throw new BackendCallableError("unauthenticated", "Autenticação necessária.", "AUTH_REQUIRED");
    }
  }
  try {
    const timeout = name === "mandatoLegislativeResearch" || name === "manageAmendments" ? 540_000 : name === "mandatoMyResult" ? 180_000 : undefined;
    return (await httpsCallable<TReq, TRes>(functions, name, timeout ? { timeout } : undefined)(payload)).data;
  } catch (error) {
    const normalized = normalizeCallableError(error);
    if (name === "mandatoAccountEmail" && normalized.code === "unauthenticated" && !normalized.reason) {
      throw new BackendCallableError("unauthenticated", "Não foi possível autorizar a confirmação da conta. Revalide sua sessão.");
    }
    if (name === "mandatoPlatformIam" && normalized.code === "unauthenticated" && !normalized.reason) {
      throw new BackendCallableError("unauthenticated", "O Firebase recusou a autenticação do IAM. Revalide seu acesso.");
    }
    throw normalized;
  }
}

export function mapReasonToPtBr(reason: string | null | undefined, fallback?: string): string {
  switch (reason) {
    case "AUTH_REQUIRED":
      return "Autenticação obrigatória. Faça login para continuar.";
    case "RUNTIME_REAUTH_REQUIRED":
      return "A credencial Google das Functions locais expirou. Reautentique a conta CLI e reinicie o ambiente de desenvolvimento.";
    case "ACTION_FORBIDDEN":
      return "Seu usuário não possui permissão para esta operação.";
    case "PROFILE_UNAVAILABLE":
      return "Cadastro de usuário inativo ou indisponível no gabinete.";
    case "PROFILE_UNSUPPORTED":
      return "Perfil de acesso incompatível com este workspace.";
    case "TENANT_UNBOUND":
      return "Conta autenticada sem vínculo com gabinete. Use um convite de ativação válido ou entre no Console Superadmin.";
    case "TENANT_FORBIDDEN":
      return "Acesso bloqueado ao gabinete solicitado.";
    case "TENANT_UNAVAILABLE":
      return "Gabinete indisponível, suspenso, cancelado ou aguardando conclusão de onboarding.";
    case "POLICY_UNAVAILABLE":
      return "Política, secret ou feature flag indisponível no backend para esta operação.";
    case "OFFICIAL_IDENTITY_UNAVAILABLE":
      return "Não foi possível validar a identidade oficial na Câmara/Senado neste momento.";
    case "OFFICIAL_IDENTITY_ALREADY_BOUND":
      return "Já existe uma implantação não cancelada vinculada a esta identidade parlamentar.";
    case "IDENTITY_ALREADY_BOUND":
      return "Esta conta já está vinculada a outro gabinete ativo.";
    case "INVITED_ACCOUNT_EXISTS":
      return "O e-mail do administrador já possui uma conta. Informe um endereço ainda não cadastrado.";
    case "PLATFORM_IDENTITY_FORBIDDEN":
      return "Uma conta administradora da plataforma não pode assumir um gabinete.";
    case "INVITATION_IDENTITY_MISMATCH":
      return "O e-mail da conta conectada não corresponde ao destinatário do convite.";
    case "INVITATION_UNAVAILABLE":
      return "Convite inválido, expirado, revogado ou já aceito.";
    case "ONBOARDING_INCOMPLETE":
      return "A implantação ou o onboarding ainda possui pendências obrigatórias antes da ativação.";
    case "REVISION_CONFLICT":
      return "Conflito de revisão: outro operador alterou o registro. Recarregue antes de tentar novamente.";
    case "IDEMPOTENCY_CONFLICT":
      return "Identificador de operação já utilizado com parâmetros diferentes. Gere uma nova operação.";
    case "SCHEDULE_CONFLICT":
      return "Conflito de competência/cronograma para alteração de plano ou reajuste.";
    case "PAYMENT_EXCEEDS_BALANCE":
      return "O valor informado excede o saldo em aberto da fatura.";
    case "INVOICE_NOT_ELIGIBLE":
      return "Fatura inelegível para esta operação ou competência.";
    case "RATE_LIMITED":
      return "Aguarde alguns segundos antes de repetir o teste de conexão.";
    case "SELF_ESCALATION":
      return "Somente o administrador vinculado ao plano pode alterar os próprios perfis ou desativar o próprio acesso.";
    case "LAST_MANAGER":
      return "O gabinete deve manter ao menos um gestor ativo.";
    case "PROFILE_PROTECTED":
      return "Perfis de sistema ou arquivados não podem ser editados.";
    case "PROFILE_IN_USE":
      return "Este perfil ainda está atribuído a membros ou convites pendentes.";
    case "PROFILE_NAME_CONFLICT":
      return "Já existe um perfil com este nome no gabinete.";
    case "INVALID_REQUEST":
      return "Os parâmetros informados são inválidos ou estão incompletos para o contrato.";
    case "MEMBERSHIP_ALREADY_BOUND":
      return "Esta conta já está vinculada a um gabinete. Convites de equipe só vinculam contas ainda sem gabinete.";
    case "INVITATION_LIMIT":
      return "Limite de convites pendentes atingido neste gabinete. Revogue ou aguarde a expiração de convites antigos.";
    case "INVITATION_PROFILE_CHANGED":
      return "Um dos perfis incluídos neste convite foi alterado após a emissão. Reemita o convite antes do aceite.";
    case "PROFILE_LIMIT":
      return "Limite máximo de perfis customizados do gabinete atingido.";
    case "SCOPE_UNAVAILABLE":
      return "Autoria parlamentar indisponível para o exercício selecionado.";
    case "SOURCE_MODE_REQUIRED":
      return "Ative o complemento autenticado antes de alterar ou limpar esta credencial.";
    case "COLLECTION_IN_PROGRESS":
      return "Há uma coleta em andamento no momento. Aguarde alguns instantes antes de alterar a credencial.";
    case "UNKNOWN_PERMISSION":
      return "Uma ou mais permissões informadas não constam no catálogo do gabinete.";
    case "TENANT_STATUS_CONFLICT":
      return "A situação do gabinete foi alterada por outra operação. Recarregue a lista antes de tentar novamente.";
    case "TENANT_CANNOT_BE_CANCELLED":
      return "Transição de situação não permitida para o estado atual do gabinete.";
    case "DEPENDENCY_UNAVAILABLE":
      return "Serviço temporariamente indisponível. Verifique o recibo ou tente novamente em instantes.";
    case "RESOURCE_LIMIT":
      return "Limite máximo de registros por consulta/operação excedido. Refine os filtros.";
    case "PERMISSION_UNAVAILABLE":
      return "Uma ou mais permissões selecionadas não são delegáveis neste gabinete.";
    case "SESSION_UNAVAILABLE":
      return "Sessão de suporte inexistente, expirada ou já revogada.";
    case "APP_CHECK_REQUIRED":
      return "Esta versão do backend ainda exige App Check. É necessário publicar a versão atualizada das Functions.";
    case "FIREBASE_NOT_CONFIGURED":
      return fallback || "Firebase Web SDK não configurado neste ambiente.";
    default:
      return fallback || "Não foi possível concluir a operação.";
  }
}

export function mapFirebaseAuthErrorToPtBr(err: unknown): string {
  const code = (err as { code?: unknown })?.code;
  switch (code) {
    case "auth/email-already-in-use":
      return "Já existe uma conta cadastrada com este e-mail. Entre com sua senha ou use o login com Google.";
    case "auth/invalid-email":
      return "O endereço de e-mail informado é inválido.";
    case "auth/weak-password":
      return "A senha informada é muito fraca. Utilize pelo menos 6 caracteres.";
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/user-not-found":
      return "E-mail ou senha incorretos. Verifique os dados informados ou entre com Google.";
    case "auth/too-many-requests":
      return "Muitas tentativas consecutivas. Aguarde alguns instantes antes de tentar novamente.";
    case "auth/network-request-failed":
      return "Serviço de autenticação temporariamente indisponível. Verifique sua conexão e tente novamente.";
    case "auth/unauthorized-continue-uri":
    case "auth/invalid-continue-uri":
    case "auth/missing-continue-uri":
      return "O endereço de retorno da verificação não está autorizado no Firebase deste ambiente.";
    case "auth/quota-exceeded":
      return "O limite de envio de e-mails deste ambiente foi atingido. Tente novamente mais tarde.";
    case "auth/popup-closed-by-user":
      return "A janela de login com Google foi fechada antes da conclusão.";
    default:
      return err instanceof Error && err.message
        ? err.message
        : "Não foi possível concluir a autenticação.";
  }
}
