import { BackendCallableError, callCallable } from "./callables";

export type ProfileTab = "notes" | "visits" | "demands" | "events" | "amendments" | "proposals" | "history" | "photos";
export type RecordTab = Exclude<ProfileTab, "history" | "photos">;
export type RelationKind = "event" | "amendment" | "proposal";
export type RecordKind = "visit" | "demand" | "relation";
export type LinkedProposal = { amendment: string; source: string; number: string; object: string | null; beneficiary: string | null };
export type ProfileEntry = {
  id: string;
  revision: number;
  createdAt?: string;
  updatedAt?: string;
  body?: string;
  hasPhoto?: boolean;
  amounts?: { registered: number | null; paid: number | null };
  fields?: {
    subject: string; body: string; status: string;
    date: string | null; dueOn: string | null; resolution: string | null;
  };
  kind?: RelationKind;
  active?: boolean;
  targetState?: "available" | "unavailable" | "unlinked";
  target?: { proposal?: LinkedProposal; title: string; startsAt: string | null } | null;
};
export type ProfileRequest = { callable: "mandatoPolitical" | "mandatoPoliticalRelations"; action: Record<string, unknown> };
export type ProfileOperation = ProfileRequest & {
  action: { action: string; leaderId: string; expectedRevision: number; operationId: string } & Record<string, unknown>;
};

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const integer = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const text = (value: unknown) => typeof value === "string" ? value : null;
const invalid = (): never => { throw new BackendCallableError("internal", "Resposta incompatível com o perfil.", null, true); };

function parseEntry(value: unknown, tab: RecordTab, recordId?: string): ProfileEntry {
  const row = asObject(value);
  const entryId = recordId ?? row.id;
  if (!id(entryId) || !integer(row.revision)) return invalid();
  const base = { id: entryId, revision: row.revision, createdAt: text(row.createdAt) ?? undefined, updatedAt: text(row.updatedAt) ?? undefined };
  if (tab === "notes") {
    if (typeof row.body !== "string") return invalid();
    return { ...base, body: row.body, hasPhoto: row.hasPhoto === true };
  }
  if (row.provenance !== "CABINET_DECLARATION") return invalid();
  if (tab === "visits" || tab === "demands") {
    const fields = asObject(row.fields);
    if (row.officialConfirmation !== null || typeof fields.subject !== "string" ||
        typeof fields.body !== "string" || typeof fields.status !== "string") return invalid();
    return { ...base, fields: {
      subject: fields.subject, body: fields.body, status: fields.status,
      date: text(fields.date), dueOn: text(fields.dueOn), resolution: text(fields.resolution),
    } };
  }
  const kind = tab === "proposals" ? "proposal" : tab === "events" ? "event" : "amendment";
  if (row.kind !== kind || typeof row.active !== "boolean") return invalid();
  if (recordId) return { ...base, kind, active: row.active };
  const state = row.targetState;
  if (row.officialConfirmation !== null || (row.active ? state !== "available" && state !== "unavailable" : state !== "unlinked"))
    return invalid();
  if (state !== "available" && !(kind === "proposal" && state === "unlinked" && row.target != null)) return { ...base, kind, active: row.active, targetState: row.active ? "unavailable" : "unlinked", target: null };
  const target = asObject(row.target);
  const amounts = asObject(target.amounts);
  const amount = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
  if (kind === "proposal" && target.kind === kind && typeof target.title === "string" && target.id === entryId &&
      typeof target.source === "string" && typeof target.amendment === "string" && /^\d{12}$/.test(target.amendment))
    return { ...base, kind, active: row.active, targetState: state, amounts: { registered: amount(amounts.registered), paid: amount(amounts.paid) }, target: {
      proposal: { amendment: target.amendment, source: target.source, number: target.title, object: text(target.object), beneficiary: text(target.beneficiary) },
      title: [target.title, target.object, target.beneficiary].filter(Boolean).join(" · "), startsAt: null } };
  if (kind === "amendment" && target.kind === kind && typeof target.amendment === "string" &&
      /^\d{12}$/.test(target.amendment) && target.financialDataIncluded === false)
    return { ...base, kind, active: row.active, targetState: state, target: { title: target.amendment, startsAt: null } };
  if (kind === "event" && target.kind === kind && typeof target.title === "string")
    return { ...base, kind, active: row.active, targetState: state, target: { title: target.title, startsAt: text(target.startsAt) } };
  return invalid();
}

const listRequests = {
  notes: { callable: "mandatoPolitical", action: "listLeaderNotes" },
  visits: { callable: "mandatoPoliticalRelations", action: "listVisits" },
  demands: { callable: "mandatoPoliticalRelations", action: "listDemands" },
  events: { callable: "mandatoPoliticalRelations", action: "listRelations", kind: "event" },
  proposals: { callable: "mandatoPoliticalRelations", action: "listRelations", kind: "proposal" },
  amendments: { callable: "mandatoPoliticalRelations", action: "listRelations", kind: "amendment" },
} as const;

export async function readProfileEntries(leaderId: string, tab: RecordTab, afterId: string | null, active: boolean) {
  const { callable, ...query } = listRequests[tab];
  const data = asObject(await callCallable(callable, {
    version: 1, ...query, leaderId, limit: 20, ...(afterId ? { afterId } : {}),
    ...("kind" in query ? { active } : {}),
  }));
  if (data.version !== 1 || !Array.isArray(data.items) || data.items.length > 20 ||
      !(data.nextAfterId === null || id(data.nextAfterId) && data.nextAfterId !== afterId)) return invalid();
  const items = data.items.map(row => parseEntry(row, tab));
  if ("kind" in query && items.some(item => item.active !== active)) return invalid();
  return { items, next: typeof data.nextAfterId === "string" ? data.nextAfterId : null };
}

export function leaderEntriesQuery(leaderId: string, tab: RecordTab, cursor: string | null, active: boolean) {
  return {
    queryKey: ["leader-profile", leaderId, "entries", tab, cursor, active],
    queryFn: () => readProfileEntries(leaderId, tab, cursor, active),
    staleTime: 15_000,
    ...(tab === "proposals" ? { refetchOnWindowFocus: "always" as const } : {}),
    gcTime: 60_000,
  };
}

export async function readProfileVersions(leaderId: string, tab: Exclude<RecordTab, "notes">, recordId: string, beforeRevision: number | null) {
  const kind = tab === "visits" ? "visit" : tab === "demands" ? "demand" : "relation";
  const data = asObject(await callCallable("mandatoPoliticalRelations", {
    version: 1, action: "listRecordVersions", leaderId, kind, recordId, limit: 20,
    ...(beforeRevision === null ? {} : { beforeRevision }),
  }));
  if (data.version !== 1 || !Array.isArray(data.items) || data.items.length > 20 ||
      !(data.nextBeforeRevision === null || integer(data.nextBeforeRevision) && data.nextBeforeRevision > 0 &&
        (beforeRevision === null || data.nextBeforeRevision < beforeRevision))) return invalid();
  return { items: data.items.map(row => parseEntry(row, tab, recordId)), next: typeof data.nextBeforeRevision === "number" ? data.nextBeforeRevision : null };
}

export async function readLeaderContacts(leaderId: string) {
  const data = asObject(await callCallable("mandatoPolitical", { version: 1, action: "getLeaderContacts", leaderId }));
  if (data.version !== 1 || data.leaderId !== leaderId || data.verification !== "DECLARED" ||
      !(data.phone === null || typeof data.phone === "string") || !(data.email === null || typeof data.email === "string")) return invalid();
  return { phone: text(data.phone), email: text(data.email) };
}

export async function submitProfileOperation(operation: ProfileOperation, inspect = false) {
  const { callable, action } = operation;
  const data = asObject(await callCallable(callable, inspect
    ? { version: 1, action: "inspectOperation", operationId: action.operationId }
    : { version: 1, ...action }));
  if (data.version !== 1 || data.operationId !== action.operationId) return invalid();
  if (inspect && data.status === "unknown") return false;
  const matchingLeader = callable === "mandatoPolitical" ? data.resourceId : data.leaderId;
  if (data.status !== "completed" || matchingLeader !== action.leaderId ||
      data.revision !== action.expectedRevision + 1 || !id(data.resourceId)) return invalid();
  return true;
}

export type ProposalOption = { id: string; amendment: string; title: string; source: string; beneficiary: string; object: string };
export async function proposalOptions(leaderId: string, year: number, afterCode?: string) {
  const data = asObject(await callCallable("mandatoPoliticalRelations", {
    version: 1, action: "listProposalOptions", leaderId, year, ...(afterCode ? { afterCode } : {}),
  }));
  if (data.version !== 1 || !Array.isArray(data.items) || !(data.next === null ||
    typeof data.next === "string" && /^\d{12}$/.test(data.next) && data.next !== afterCode)) return invalid();
  const items = data.items.map((item): ProposalOption => {
    const row = asObject(item);
    if (!id(row.id) || typeof row.amendment !== "string" || !/^\d{12}$/.test(row.amendment) ||
      typeof row.title !== "string" || typeof row.source !== "string" || typeof row.beneficiary !== "string" ||
      typeof row.object !== "string") return invalid();
    return { id: row.id, amendment: row.amendment, title: row.title, source: row.source, beneficiary: row.beneficiary, object: row.object };
  });
  return { items, next: data.next as string | null };
}

export function leaderPhotosQuery(leaderId: string, afterId: string | null) {
  return {
    queryKey: ["leader-profile", leaderId, "entries", "photos", afterId],
    staleTime: 15_000,
    queryFn: async () => {
      const page = asObject(await callCallable("mandatoPolitical", {
        version: 1, action: "listLeaderPhotos", leaderId, limit: 12, ...(afterId ? {afterId} : {}),
      }));
      if (!integer(page.total) || page.version !== 1 || !Array.isArray(page.items) || page.items.length > 12 ||
        !(page.nextAfterId === null || id(page.nextAfterId) && page.nextAfterId !== afterId)) return invalid();
      return {total:page.total, next:typeof page.nextAfterId === "string" ? page.nextAfterId : null, items:page.items.map(item => {
        const row = asObject(item);
        if (!id(row.id) || typeof row.createdAt !== "string") return invalid();
        return {id:row.id, createdAt:row.createdAt};
      })};
    },
  };
}

export async function readLeaderPhoto(leaderId: string, noteId: string) {
  const data = asObject(await callCallable("mandatoPolitical", {version:1, action:"getLeaderPhoto", leaderId, noteId}));
  if (data.version !== 1 || data.noteId !== noteId || typeof data.base64 !== "string" || data.base64.length > 2_800_000) return invalid();
  return "data:image/jpeg;base64," + data.base64;
}
