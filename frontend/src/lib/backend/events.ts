import { BackendCallableError, callCallable } from "./callables";

export type EventFields = {
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string;
  active: boolean;
  publicRegistrationEnabled: boolean;
  requester?: string | null;
  officeResponsible?: string | null;
  officeResponsiblePersonIds?: string[];
  assessors?: string | null;
  assessorPersonIds?: string[];
  amendmentReferences?: string | null;
  budgetProposals?: { id: string; amendment: string }[];
};
export type PublicEvent = Pick<
  EventFields,
  "title" | "startsAt" | "endsAt" | "location"
> & {
  id: string;
  consentPolicy: {
    version: string;
    participation: string;
    whatsapp: string;
    email: string;
    photos: string;
  };
};
export type MandatoEvent = PublicEvent &
  EventFields & {
    budgetProposalDetails?: { id: string; amendment: string; current: { title: string; source: string; beneficiary: string; object: string } | null }[] | null;
    revision: number;
    registrationCount?: number;
    checkInCount?: number;
  };
export type EventPage<T> = { items: T[]; nextAfterId: string | null };
export type MinuteBlock = {
  id: string;
  kind: "text" | "agenda" | "follow_up";
  text: string;
  completed: boolean;
  revision: number;
  authorUid: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
};
export type EventCommand = {
  action: "saveEvent" | "createInvite" | "saveMinuteBlock";
  eventId: string;
  operationId: string;
  expectedRevision?: number;
  fields?: EventFields | Pick<MinuteBlock, "kind" | "text" | "completed">;
  blockId?: string;
  expiresAt?: string;
};
export type EventReceipt = {
  version: 1;
  status: "completed";
  operationId: string;
  resourceId: string;
  revision?: number;
  token?: string;
  expiresAt?: string;
};
export const eventIdValid = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  );
function incompatible(): never {
  throw new BackendCallableError(
    "internal",
    "Resposta de eventos incompatível.",
    null,
    true,
  );
}
export async function eventsCall<T>(
  action: string,
  fields: object = {},
): Promise<T> {
  return callCallable("mandatoEvents", { version: 1, action, ...fields });
}
const isoDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T/.test(value) &&
  Number.isFinite(Date.parse(value));
const positiveRevision = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const opaqueToken = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

export function parsePublicEvent(value: unknown): PublicEvent {
  const row = value as PublicEvent & { version?: unknown };
  const allowed = [
    "version",
    "id",
    "title",
    "startsAt",
    "endsAt",
    "location",
    "consentPolicy",
  ];
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    Object.keys(row).some((key) => !allowed.includes(key)) ||
    row.version !== 1 ||
    !eventIdValid(row.id) ||
    typeof row.title !== "string" ||
    !row.title.trim() ||
    typeof row.location !== "string" ||
    !isoDate(row.startsAt) ||
    !(row.endsAt === null || isoDate(row.endsAt)) ||
    !row.consentPolicy ||
    row.consentPolicy.version !== "v1" ||
    ["participation", "whatsapp", "email", "photos"].some(
      (key) =>
        typeof (row.consentPolicy as unknown as Record<string, unknown>)[
          key
        ] !== "string",
    )
  )
    incompatible();
  return row;
}
export async function readPublicEvent(token: string): Promise<PublicEvent> {
  return parsePublicEvent(await eventsCall("getPublicEvent", { token }));
}
export async function readEvent(eventId: string): Promise<MandatoEvent> {
  const row = await eventsCall<MandatoEvent & { version: number }>("getEvent", {
    eventId,
  });
  if (
    row?.version !== 1 ||
    row.id !== eventId ||
    typeof row.title !== "string" ||
    !positiveRevision(row.revision) ||
    !isoDate(row.startsAt) ||
    !(row.endsAt === null || isoDate(row.endsAt)) ||
    typeof row.location !== "string" ||
    typeof row.active !== "boolean" ||
    typeof row.publicRegistrationEnabled !== "boolean" ||
    !Number.isSafeInteger(row.registrationCount) ||
    row.registrationCount! < 0 ||
    !Number.isSafeInteger(row.checkInCount) ||
    row.checkInCount! < 0
  )
    incompatible();
  return row;
}
export function parseEventPage<T>(
  value: unknown,
  action: "listEvents" | "listMinuteBlocks",
  afterId: string | null,
): EventPage<T> {
  const row = value as EventPage<Record<string, unknown>> & {
    version?: unknown;
  };
  if (
    row?.version !== 1 ||
    !Array.isArray(row.items) ||
    row.items.length > 20 ||
    !(
      row.nextAfterId === null ||
      (eventIdValid(row.nextAfterId) && row.nextAfterId !== afterId)
    )
  )
    incompatible();
  const ids = new Set<string>();
  for (const item of row.items) {
    if (
      !item ||
      !eventIdValid(item.id) ||
      ids.has(item.id) ||
      !positiveRevision(item.revision)
    )
      incompatible();
    ids.add(item.id);
    if (action === "listMinuteBlocks") {
      if (
        !["text", "agenda", "follow_up"].includes(String(item.kind)) ||
        typeof item.text !== "string" ||
        !item.text.trim() ||
        item.text.length > 10000 ||
        typeof item.completed !== "boolean" ||
        typeof item.authorUid !== "string" ||
        typeof item.updatedByUid !== "string" ||
        !isoDate(item.createdAt) ||
        !isoDate(item.updatedAt)
      )
        incompatible();
    } else if (
      typeof item.title !== "string" ||
      !isoDate(item.startsAt) ||
      !(item.endsAt === null || isoDate(item.endsAt)) ||
      typeof item.location !== "string" ||
      typeof item.active !== "boolean" ||
      typeof item.publicRegistrationEnabled !== "boolean"
    )
      incompatible();
  }
  return row as unknown as EventPage<T>;
}
export async function eventPage<T>(
  action: "listEvents" | "listMinuteBlocks",
  afterId: string | null,
  eventId?: string,
): Promise<EventPage<T>> {
  return parseEventPage<T>(
    await eventsCall(action, {
      limit: 20,
      ...(afterId ? { afterId } : {}),
      ...(eventId ? { eventId } : {}),
    }),
    action,
    afterId,
  );
}
export function parseEventReceipt(
  value: unknown,
  operationId: string,
  command?: EventCommand,
): EventReceipt | null {
  if (value && typeof value === "object" && "error" in value) {
    const error = (value as { error?: { status?: unknown; message?: unknown } }).error;
    throw new BackendCallableError(
      typeof error?.status === "string" ? error.status.toLowerCase() : "unavailable",
      typeof error?.message === "string" && error.message.trim() ? error.message : "Não foi possível confirmar a operação.",
      null,
      true,
    );
  }
  const row = value as
    EventReceipt | { version: 1; status: "unknown"; operationId: string };
  if (row?.version !== 1 || row.operationId !== operationId) incompatible();
  if (row.status === "unknown") return null;
  if (row.status !== "completed" || typeof row.resourceId !== "string")
    incompatible();
  if (command?.action === "createInvite") {
    if (
      !/^[a-f0-9]{64}$/.test(row.resourceId) ||
      !opaqueToken(row.token) ||
      !isoDate(row.expiresAt) ||
      row.expiresAt !== command.expiresAt
    )
      incompatible();
  } else if (command) {
    if (
      row.resourceId !==
        (command.action === "saveEvent" ? command.eventId : command.blockId) ||
      row.revision !== command.expectedRevision! + 1
    )
      incompatible();
  }
  return row;
}
export async function executeEvent(
  command: EventCommand,
): Promise<EventReceipt> {
  const { action, ...fields } = command;
  const receipt = parseEventReceipt(
    await eventsCall(action, fields),
    command.operationId,
    command,
  );
  if (!receipt) return incompatible();
  return receipt;
}
export async function inspectEventOperation(
  operationId: string,
  command?: EventCommand,
): Promise<EventReceipt | null> {
  return parseEventReceipt(
    await eventsCall("inspectOperation", { operationId }),
    operationId,
    command,
  );
}
export type RegistrationResult = {
  version: 1;
  status: "registered" | "withdrawn";
  registrationId: string;
  managementToken: string;
  channelOwnership: "unverified";
  checkIn: false;
};
export function parseRegistrationResult(
  value: unknown,
  registrationId: unknown,
): RegistrationResult {
  const row = value as RegistrationResult;
  if (
    row?.version !== 1 ||
    !["registered", "withdrawn"].includes(row.status) ||
    !eventIdValid(row.registrationId) ||
    row.registrationId !== registrationId ||
    !opaqueToken(row.managementToken) ||
    row.channelOwnership !== "unverified" ||
    row.checkIn !== false
  )
    incompatible();
  return row;
}
export function validatePublicContact(
  phone: string,
  email: string,
  consents: { whatsapp: boolean; email: boolean },
): string | null {
  if (phone && !/^\+?\d{10,15}$/.test(phone))
    return "Informe um telefone com DDD, entre 10 e 15 dígitos, ou deixe o campo vazio.";
  if (
    email &&
    (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    return "Informe um e-mail válido ou deixe o campo vazio.";
  if ((consents.whatsapp && !phone) || (consents.email && !email))
    return "Informe o contato correspondente ao consentimento escolhido.";
  return null;
}
export function eventError(error: unknown): string {
  if (error instanceof BackendCallableError) {
    if (error.reason === "REVISION_CONFLICT")
      return "Outra pessoa alterou este registro. Recarregue os dados antes de salvar novamente.";
    if (["unauthenticated", "permission-denied"].includes(error.code))
      return "Seu acesso a estes dados está indisponível.";
    if (["not-found", "invalid-argument"].includes(error.code))
      return "Registro não encontrado no seu escopo ou endereço inválido.";
    if (error.isUncertain)
      return "Resultado ainda não confirmado. Preserve o rascunho e confira o recibo antes de repetir.";
    if (error.code === "failed-precondition")
      return "Operação indisponível. Confira a situação do evento ou a validade do convite.";
  }
  return "Não foi possível concluir. Tente novamente.";
}
