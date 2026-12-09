export interface ProfileSummaryV2 {
  id: string;
  name: string;
  kind: "system" | "custom";
  status: "active" | "archived";
  revision: number;
}
export interface ProfileV2 extends ProfileSummaryV2 {
  permissionIds: string[];
}
export interface PermissionV2 {
  id: string;
  areaId: "office" | "legislative" | "budget" | "political";
  resource: string;
  label: string;
  delegable: boolean;
}
export type V2Record = Record<string, unknown>;
export const v2Object = (v: unknown): v is V2Record =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const v2Revision = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const id = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 160;
export const validProfileName = (v: string) =>
  v.trim().length >= 1 &&
  v.trim().length <= 80 &&
  !Array.from(v).some(
    (c) => c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 127 && c.charCodeAt(0) <= 159),
  );
export function validProfile(v: unknown): v is ProfileV2 {
  return (
    validSummary(v) &&
    v2Object(v) &&
    Array.isArray(v.permissionIds) &&
    v.permissionIds.length <= 500 &&
    v.permissionIds.every(id) &&
    new Set(v.permissionIds).size === v.permissionIds.length
  );
}
export function validSummary(v: unknown): v is ProfileSummaryV2 {
  return (
    v2Object(v) &&
    id(v.id) &&
    typeof v.name === "string" &&
    validProfileName(v.name) &&
    ["system", "custom"].includes(String(v.kind)) &&
    ["active", "archived"].includes(String(v.status)) &&
    v2Revision(v.revision)
  );
}
export function validPermission(v: unknown): v is PermissionV2 {
  return (
    v2Object(v) &&
    id(v.id) &&
    ["office", "legislative", "budget", "political"].includes(String(v.areaId)) &&
    id(v.resource) &&
    typeof v.label === "string" &&
    v.label.length > 0 &&
    v.label.length <= 200 &&
    typeof v.delegable === "boolean"
  );
}
export function validV2List<T>(
  v: unknown,
  guard: (x: unknown) => x is T,
): v is { version: 2; policyRevision: number; items: T[]; nextCursor: string | null } {
  return (
    v2Object(v) &&
    v.version === 2 &&
    v2Revision(v.policyRevision) &&
    Array.isArray(v.items) &&
    v.items.length <= 50 &&
    v.items.every(guard) &&
    (v.nextCursor === null ||
      (typeof v.nextCursor === "string" && v.nextCursor.length > 0 && v.nextCursor.length <= 4096))
  );
}
export function profileFailure(e: unknown) {
  const reason = v2Object(e) && v2Object(e.details) ? e.details.reason : null;
  const code = v2Object(e) && typeof e.code === "string" ? e.code.replace("functions/", "") : "";
  return {
    denied:
      code === "unauthenticated" ||
      (code === "permission-denied" && reason !== "SELF_ESCALATION") ||
      (code === "failed-precondition" &&
        ["POLICY_UNAVAILABLE", "TENANT_UNAVAILABLE"].includes(String(reason))),
    conflict: code === "aborted",
    uncertain: ![
      "permission-denied",
      "unauthenticated",
      "aborted",
      "invalid-argument",
      "already-exists",
      "failed-precondition",
      "not-found",
      "resource-exhausted",
    ].includes(code),
    message:
      reason === "PROFILE_IN_USE"
        ? "Este perfil possui membros ativos ou convites pendentes válidos. Desaloque-os antes de arquivar."
        : reason === "PROFILE_PROTECTED"
          ? "Perfis de sistema são protegidos contra edição e arquivo."
          : reason === "PROFILE_NAME_CONFLICT"
            ? "Já existe um perfil ativo com esse nome no gabinete."
            : reason === "SELF_ESCALATION"
              ? "Você não pode alterar suas próprias atribuições nem um perfil atribuído a você."
              : reason === "LAST_MANAGER"
                ? "É necessário preservar pelo menos um gestor de sistema ativo."
                : reason === "UNKNOWN_PERMISSION"
                  ? "Uma ação não está registrada no catálogo. Recarregue antes de continuar."
                  : code === "aborted"
                    ? "A revisão mudou. Recarregue os dados e confira as diferenças antes de salvar novamente."
                    : ["permission-denied", "unauthenticated"].includes(code)
                      ? "Acesso não autorizado. O conteúdo foi fechado."
                      : code === "failed-precondition"
                        ? "A política ou o estado atual impedem esta alteração."
                        : code === "not-found"
                          ? "Perfil indisponível na visão autorizada."
                          : code === "invalid-argument"
                            ? "Confira o nome e as ações registradas."
                            : code === "resource-exhausted"
                              ? "Limite atingido. Aguarde ou reduza a seleção."
                              : code === "already-exists"
                                ? "Já existe um perfil ativo com esse nome."
                                : "Resultado não confirmado. Novas gravações estão bloqueadas até conciliação.",
  };
}
export interface TeamMemberV2 {
  uid: string;
  displayName: string;
  active: boolean;
  profileIds: string[];
  revision: number;
}
export function validMemberV2(v: unknown): v is TeamMemberV2 {
  return (
    v2Object(v) &&
    typeof v.uid === "string" &&
    v.uid.length > 0 &&
    v.uid.length <= 128 &&
    typeof v.displayName === "string" &&
    v.displayName.length > 0 &&
    v.displayName.length <= 160 &&
    typeof v.active === "boolean" &&
    v2Revision(v.revision) &&
    Array.isArray(v.profileIds) &&
    v.profileIds.every((p) => typeof p === "string" && p.length > 0 && p.length <= 160) &&
    new Set(v.profileIds).size === v.profileIds.length &&
    !["email", "phone", "role", "effectivePermissionIds", "tenantId"].some((k) => k in v)
  );
}
export function validReceiptV2(
  v: unknown,
  operationId: string,
): v is {
  version: 2;
  operationId: string;
  status: "completed";
  resourceId: string;
  revision: number;
  policyRevision: number;
} {
  return (
    v2Object(v) &&
    v.version === 2 &&
    v.operationId === operationId &&
    v.status === "completed" &&
    typeof v.resourceId === "string" &&
    v.resourceId.length > 0 &&
    v2Revision(v.revision) &&
    v2Revision(v.policyRevision)
  );
}
