/** C03 design transport. No Firebase imports or production activation. */
export const sourceIds = ["transparencia", "transferegov", "parcerias", "siop_graphql", "siop_soap"] as const;
export type SourceId = typeof sourceIds[number];
export type CredentialState = "not_required" | "not_configured" | "configured" | "unavailable" | "unknown" | "not_supported";
export interface SourceHealth {
  source: SourceId;
  credential: CredentialState;
  lastAttempt: { status: "ok" | "partial" | "error" | "unavailable" | "not_linked"; checkedAt: string } | null;
  lastGoodSnapshot: { successAt: string; sourcePublishedAt: string | null } | null;
}
export interface IntegrationHealth { version: 1; year: number; graphqlRevision: string | null; sources: SourceHealth[] }
export type CredentialChange = { method: "login"; cpf: string; password: string } | { method: "token"; token: string } | { method: "clear" };
export interface IntegrationSource {
  getHealth(input: { version: 1; action: "getHealth"; year: number }): Promise<IntegrationHealth>;
  testConnection(input: { version: 1; action: "testConnection"; source: "siop_graphql"; year: number; revision: string }): Promise<{
    version: 1; source: "siop_graphql"; year: number; revision: string;
    status: "ok" | "provider_error" | "not_configured" | "credential_unavailable"; checkedAt: string;
  }>;
  saveCredentials(input: { version: 1; action: "saveCredentials"; source: "siop_graphql"; year: number; revision: string | null; activateEnriched: boolean; credential: CredentialChange }): Promise<{
    version: 1; source: "siop_graphql"; revision: string; credential: "configured" | "not_configured";
  }>;
}
export interface IntegrationScope { uid: string; tenantId: string; canRead: boolean; canManage: boolean }
export const sourceNames: Record<SourceId, string> = {
  transparencia: "Portal da Transparência", transferegov: "Transferegov · Especiais", parcerias: "Transferegov · Parcerias",
  siop_graphql: "SIOP · Orçamento Impositivo", siop_soap: "SIOP · Web Services SOAP",
};
export const credentialNames: Record<CredentialState, string> = {
  not_required: "Acesso público", not_configured: "Acesso não configurado", configured: "Credencial cadastrada",
  unavailable: "Credencial indisponível", unknown: "Configuração a verificar", not_supported: "Ainda não suportado",
};
export const attemptNames = { ok: "Consulta concluída", partial: "Consulta parcial", error: "Falha na consulta", unavailable: "Fonte indisponível", not_linked: "Autoria não vinculada" };
const stamp = (value: unknown): value is string => typeof value === "string" && /(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const publication = (value: unknown) => value === null || stamp(value) || (typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(value).toISOString().startsWith(value));
export function validIntegrationHealth(value: IntegrationHealth, year: number): boolean {
  try {
    return value?.version === 1 && value.year === year &&
      (value.graphqlRevision === null || typeof value.graphqlRevision === "string" && value.graphqlRevision.length > 0) &&
      Array.isArray(value.sources) && value.sources.length === sourceIds.length &&
      sourceIds.every((id) => value.sources.filter((row) => row.source === id).length === 1) &&
      value.sources.every((row) => Object.hasOwn(credentialNames, row.credential) &&
        (row.source === "siop_soap" ? row.credential === "not_supported" : row.source === "siop_graphql" ?
          ["not_configured", "configured", "unavailable", "unknown"].includes(row.credential) : row.credential === "not_required") &&
        (row.lastAttempt === null || Object.hasOwn(attemptNames, row.lastAttempt.status) && stamp(row.lastAttempt.checkedAt)) &&
        (row.lastGoodSnapshot === null || stamp(row.lastGoodSnapshot.successAt) && publication(row.lastGoodSnapshot.sourcePublishedAt)));
  } catch { return false; }
}
export function integrationErrorReason(error: unknown): string {
  if (!error || typeof error !== "object") return "UNKNOWN";
  const value = error as { reason?: unknown; details?: { reason?: unknown } };
  return typeof value.details?.reason === "string" ? value.details.reason : typeof value.reason === "string" ? value.reason : "UNKNOWN";
}
export function integrationMessage(reason: string): string {
  return ({ AUTH_REQUIRED: "Entre novamente para consultar as integrações.", ACTION_FORBIDDEN: "Seu acesso a esta operação não está disponível.",
    POLICY_UNAVAILABLE: "As integrações ainda não estão liberadas para este gabinete.", DEPENDENCY_UNAVAILABLE: "O serviço está indisponível. Tente consultar novamente.",
    REVISION_CONFLICT: "A configuração mudou. Consulte o estado atual antes de editar novamente.", SCOPE_UNAVAILABLE: "A autoria deste exercício precisa ser confirmada antes de continuar.",
    SOURCE_MODE_REQUIRED: "Confira o modo de acesso antes de alterar a credencial.", COLLECTION_IN_PROGRESS: "Há uma coleta em andamento. Aguarde antes de alterar a credencial.",
    RATE_LIMITED: "Aguarde um minuto entre testes de conexão.", INVALID_REQUEST: "Não foi possível validar a operação. Revise os campos." } as Record<string, string>)[reason] || "Não foi possível confirmar o resultado. Consulte o estado atual antes de tentar novamente.";
}
export function displaySourceDate(value: string | null): string {
  if (!value) return "Não informada pela fonte";
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return value.split("-").reverse().join("/");
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value));
}
