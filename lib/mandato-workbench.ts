/** Shared boundary for the additive C06–C09 Callables. Tenant/actor never enter requests. */
export type Service =
  | "legislative"
  | "political"
  | "relations"
  | "events"
  | "media"
  | "notices"
  | "surveys"
  | "briefs"
  | "exports"
  | "coach"
  | "feedback";
export interface ContractSource {
  request(
    service: Service,
    input: { version: 1; action: string; [key: string]: unknown },
  ): Promise<unknown>;
}
export interface WorkbenchScope {
  uid: string;
  tenantId: string;
  identityKey: string;
  permissions: readonly string[];
  years: readonly number[];
}
export type Wire = Record<string, unknown>;
export const object = (v: unknown): v is Wire => !!v && typeof v === "object" && !Array.isArray(v);
export const uuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export const integer = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
export const text = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max;
export const nullableText = (v: unknown, max = 1000) => v === null || text(v, max);
export const date = (v: unknown) =>
  v === null ||
  (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v)));
export function page<T>(
  v: unknown,
  valid: (r: unknown) => r is T,
): v is { version: 1; items: T[]; nextAfterId: string | null } & Wire {
  return (
    object(v) &&
    v.version === 1 &&
    Array.isArray(v.items) &&
    v.items.length <= 20 &&
    v.items.every(valid) &&
    new Set(v.items.map((r) => (r as Wire).id)).size === v.items.length &&
    nullableText(v.nextAfterId, 200)
  );
}
export const scopeKey = (scope: WorkbenchScope) =>
  [
    scope.uid,
    scope.tenantId,
    scope.identityKey,
    ...scope.permissions.slice().sort(),
    ...scope.years,
  ].join(":");
export const hasGrant = (scope: WorkbenchScope, grant: string) =>
  !!scope.uid && !!scope.tenantId && !!scope.identityKey && scope.permissions.includes(grant);
export function failure(value: unknown) {
  const code =
    object(value) && typeof value.code === "string" ? value.code.replace("functions/", "") : "";
  return {
    denied: ["permission-denied", "unauthenticated"].includes(code),
    conflict: code === "aborted",
    ambiguous: ![
      "permission-denied",
      "unauthenticated",
      "aborted",
      "invalid-argument",
      "failed-precondition",
      "resource-exhausted",
      "not-found",
    ].includes(code),
    message:
      code === "unauthenticated"
        ? "Sua sessão expirou. Entre novamente."
        : code === "permission-denied"
          ? "Acesso revogado. O conteúdo foi removido."
          : code === "aborted"
            ? "Outra alteração ou operação está em disputa. Recarregue a versão atual antes de editar."
            : code === "resource-exhausted"
              ? "Limite atingido. Aguarde antes de tentar novamente ou reduza o recorte."
              : code === "failed-precondition"
                ? "A configuração, o consentimento ou o estado atual não permitem esta ação."
                : code === "invalid-argument"
                  ? "Confira os campos e a paginação antes de continuar."
                  : code === "not-found"
                    ? "Registro não disponível neste contexto."
                    : "Não foi possível confirmar o resultado. Consulte o recibo antes de repetir a gravação.",
  };
}
export const draftStatuses = {
  draft: "Rascunho",
  review: "Em revisão",
  ready: "Pronta internamente",
  archived: "Arquivada",
} as const;
export interface Draft {
  version: 1;
  kind: "INTERNAL_DRAFT";
  id: string;
  revision: number;
  title: string;
  body?: string;
  status: keyof typeof draftStatuses;
  researchId: string | null;
  evidenceIds: string[];
  updatedAt: string | null;
  officialProtocol: null;
  notice: string;
}
export function validDraft(v: unknown): v is Draft {
  return (
    object(v) &&
    v.version === 1 &&
    v.kind === "INTERNAL_DRAFT" &&
    uuid(v.id) &&
    integer(v.revision) &&
    v.revision > 0 &&
    text(v.title, 200) &&
    (v.body === undefined || text(v.body, 50000)) &&
    typeof v.status === "string" &&
    Object.hasOwn(draftStatuses, v.status) &&
    nullableText(v.researchId, 200) &&
    Array.isArray(v.evidenceIds) &&
    v.evidenceIds.length <= 30 &&
    v.evidenceIds.every((x) => text(x, 100)) &&
    date(v.updatedAt) &&
    v.officialProtocol === null &&
    text(v.notice, 1000)
  );
}
export interface Monitor {
  version: 1;
  id: string;
  kind: "TOPIC_MONITOR";
  topic: string;
  enabled: boolean;
  revision: number;
  baseline: Wire;
  lastRunAt: string | null;
  lastSources: { source: string; status: string; observed: number; retained: number }[];
  notice: string;
  schedule?: {
    state: string;
    nextRunAt: string | null;
    lastStatus: string | null;
    jobStatus: string | null;
  };
}
export function validMonitor(v: unknown): v is Monitor {
  return (
    object(v) &&
    v.version === 1 &&
    v.kind === "TOPIC_MONITOR" &&
    uuid(v.id) &&
    text(v.topic, 150) &&
    typeof v.enabled === "boolean" &&
    integer(v.revision) &&
    v.revision > 0 &&
    object(v.baseline) &&
    date(v.lastRunAt) &&
    Array.isArray(v.lastSources) &&
    v.lastSources.every(
      (s) =>
        object(s) &&
        ["camara", "senado"].includes(String(s.source)) &&
        ["ok", "error", "partial"].includes(String(s.status)) &&
        integer(s.observed) &&
        integer(s.retained),
    ) &&
    text(v.notice, 1000) &&
    (v.schedule === undefined ||
      (object(v.schedule) &&
        ["scheduled", "disabled", "unconfigured"].includes(String(v.schedule.state)) &&
        date(v.schedule.nextRunAt) &&
        nullableText(v.schedule.lastStatus) &&
        nullableText(v.schedule.jobStatus)))
  );
}
export const displayDate = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
    : "Não informado";
export const offices = {
  mayor: "Prefeito(a)",
  vice_mayor: "Vice-prefeito(a)",
  councillor: "Vereador(a)",
  deputy: "Parlamentar",
  community: "Liderança comunitária",
  other: "Outro",
} as const;
export interface Leader {
  id: string;
  name: string;
  active: boolean;
  revision: number;
  officeDeclared: keyof typeof offices | null;
  partyDeclared: string | null;
  uf: string | null;
  municipalityCodeDeclared: string | null;
  municipalityNameDeclared: string | null;
  provenance: "CABINET_DECLARATION";
  updatedAt: string | null;
}
export function validLeader(v: unknown): v is Leader {
  return (
    object(v) &&
    text(v.id, 200) &&
    text(v.name, 200) &&
    typeof v.active === "boolean" &&
    integer(v.revision) &&
    (v.officeDeclared === null ||
      (typeof v.officeDeclared === "string" && Object.hasOwn(offices, v.officeDeclared))) &&
    nullableText(v.partyDeclared, 20) &&
    nullableText(v.uf, 2) &&
    nullableText(v.municipalityCodeDeclared, 7) &&
    nullableText(v.municipalityNameDeclared, 120) &&
    v.provenance === "CABINET_DECLARATION" &&
    date(v.updatedAt) &&
    !["phone", "email", "contacts", "cpf", "address"].some((k) => k in v)
  );
}
export interface Reception {
  id: string;
  name: string;
  officeDeclared: keyof typeof offices | null;
  uf: string | null;
  municipalityNameDeclared: string | null;
  scheduledAt: string | null;
  attendanceState: null;
}
export function validReception(v: unknown): v is Reception {
  return (
    object(v) &&
    text(v.id, 200) &&
    text(v.name, 200) &&
    (v.officeDeclared === null ||
      (typeof v.officeDeclared === "string" && Object.hasOwn(offices, v.officeDeclared))) &&
    nullableText(v.uf, 2) &&
    nullableText(v.municipalityNameDeclared, 120) &&
    date(v.scheduledAt) &&
    v.attendanceState === null &&
    !["phone", "email", "partyDeclared", "body", "contacts"].some((k) => k in v)
  );
}
export interface CabinetEvent {
  version: 1;
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string;
  revision: number;
  active: boolean;
  publicRegistrationEnabled: boolean;
  requester?:string|null;
  officeResponsible?:string|null;
  assessors?:string|null;
  amendmentReferences?:string|null;
  registrationCount?: number;
  checkInCount?: number;
  consentPolicy: Record<string, string>;
}
export function validEvent(v: unknown): v is CabinetEvent {
  return (
    object(v) &&
    v.version === 1 &&
    uuid(v.id) &&
    text(v.title, 200) &&
    typeof v.startsAt === "string" &&
    date(v.startsAt) &&
    date(v.endsAt) &&
    typeof v.location === "string" &&
    v.location.length <= 300 &&
    integer(v.revision) &&
    v.revision > 0 &&
    typeof v.active === "boolean" &&
    typeof v.publicRegistrationEnabled === "boolean" &&
    object(v.consentPolicy) &&
    v.consentPolicy.version === "v1" &&
    ["participation", "whatsapp", "email", "photos"].every((k) =>
      text((v.consentPolicy as Wire)[k], 1000),
    )
  );
}
export interface Registration {
  id: string;
  name: string;
  state: string;
  identityStatus: string;
  channelOwnership: string;
}
export function validRegistration(v: unknown): v is Registration {
  return (
    object(v) &&
    uuid(v.id) &&
    text(v.name, 200) &&
    ["registered", "withdrawn"].includes(String(v.state)) &&
    text(v.identityStatus, 100) &&
    v.channelOwnership === "unverified" &&
    !["phone", "email", "consents"].some((k) => k in v)
  );
}
export function safeDownloadUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      (u.hostname === "storage.googleapis.com" || u.hostname.endsWith(".storage.googleapis.com"))
      ? u.href
      : null;
  } catch {
    return null;
  }
}

export function confirmedOperation(v: unknown, service: Service, operationId: string): v is Wire {
  if (!object(v) || v.version !== 1 || v.operationId !== operationId) return false;
  if (service === "exports")
    return (
      typeof v.jobId === "string" &&
      /^[a-f0-9]{64}$/.test(v.jobId) &&
      ["queued", "processing", "completed", "failed", "cancelled", "expired"].includes(
        String(v.state),
      )
    );
  if (v.status === "failed") return true;
  if (!["completed", "partial"].includes(String(v.status))) return false;
  if (service === "coach")
    return (
      ["MODEL_ASSISTED", "DETERMINISTIC_INSUFFICIENT_CONTEXT"].includes(String(v.selection)) &&
      Array.isArray(v.questions) &&
      v.actionsExecuted === false
    );
  if (service === "briefs")
    return typeof v.reportId === "string" && /^[a-f0-9]{64}$/.test(v.reportId);
  return (
    text(v.resourceId, 200) &&
    (integer(v.revision) ||
      (typeof v.checkedAt === "string" && date(v.checkedAt)) ||
      (service === "events" &&
        text(v.token, 200) &&
        typeof v.expiresAt === "string" &&
        date(v.expiresAt)))
  );
}
