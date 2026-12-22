import { callCallable } from "./callables";
export type AgendaFields = {
  title: string;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  address: string;
  calendarType: "ulissis" | "team_coverage";
  status: "scheduled" | "completed" | "canceled";
  churchCommunityId: string | null;
  churchType: string | null;
  churchName: string | null;
  churchAddress: string | null;
  churchRegion: string | null;
  notes: string | null;
  needsFilmmaker: boolean;
  needsCoverageTeam: boolean;
};
export type AgendaItem = AgendaFields & { id: string; revision: string };
export type PublicAgendaRow = {
  id: string | null;
  title: string | null;
  start: string;
  place: string | null;
  source: string | null;
  url: string | null;
  status: string | null;
};
export type PublicSource = "camara" | "senado" | "stf";
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const invalid = (): never => {
  throw Error("Resposta de agenda incompatível.");
};
function parseItem(v: unknown): AgendaItem {
  const r = object(v);
  if (
    typeof r.id !== "string" ||
    typeof r.revision !== "string" ||
    typeof r.title !== "string" ||
    typeof r.startsAt !== "string" ||
    !Number.isFinite(Date.parse(r.startsAt)) ||
    !(
      r.endsAt === null ||
      (typeof r.endsAt === "string" && Number.isFinite(Date.parse(r.endsAt)))
    ) ||
    typeof r.address !== "string" ||
    !["ulissis", "team_coverage"].includes(String(r.calendarType)) ||
    !["scheduled", "completed", "canceled"].includes(String(r.status))
  )
    return invalid();
  return {
    ...r,
    notes: r.notes ?? null,
    churchAddress: r.churchAddress ?? null,
    churchRegion: r.churchRegion ?? null,
  } as AgendaItem;
}
export async function listOfficialAgenda(
  start: string,
  end: string,
  cursor: string | null,
) {
  const r = object(
    await callCallable("mandatoOfficialAgenda", {
      version: 1,
      action: "listCommitments",
      start,
      end,
      limit: 50,
      ...(cursor ? { cursor } : {}),
    }),
  );
  if (
    !Array.isArray(r.items) ||
    r.items.length > 50 ||
    !["partial", "complete"].includes(String(r.coverage)) ||
    !(
      r.nextCursor === null ||
      (typeof r.nextCursor === "string" && r.nextCursor !== cursor)
    )
  )
    return invalid();
  return {
    items: r.items.map(parseItem),
    nextCursor: r.nextCursor as string | null,
    coverage: r.coverage as "partial" | "complete",
  };
}
export async function getOfficialCommitment(id: string) {
  const r = object(
    await callCallable("mandatoOfficialAgenda", {
      version: 1,
      action: "getCommitment",
      id,
    }),
  );
  const item = parseItem(r.item);
  if (item.id !== id) return invalid();
  return item;
}
export async function getPublicAgenda(
  source: PublicSource,
  date: string,
  days: 1 | 7,
) {
  const r = object(
    await callCallable("mandatoOfficialAgenda", {
      version: 1,
      action: "publicAgenda",
      source,
      date,
      days,
    }),
  );
  if (
    r.source !== source ||
    r.date !== date ||
    r.days !== days ||
    !Array.isArray(r.rows) ||
    !["partial", "complete"].includes(String(r.coverage)) ||
    !Array.isArray(r.warnings) ||
    typeof r.checkedAt !== "string"
  )
    return invalid();
  return {
    rows: r.rows.map((v): PublicAgendaRow => {
      const d = object(v);
      if (
        typeof d.start !== "string" ||
        !Number.isFinite(Date.parse(d.start)) ||
        !(d.title === null || typeof d.title === "string") ||
        !(
          d.url === null ||
          (typeof d.url === "string" && d.url.startsWith("https://"))
        )
      )
        return invalid();
      return d as PublicAgendaRow;
    }),
    coverage: r.coverage as "complete" | "partial",
    warnings: r.warnings.filter((v): v is string => typeof v === "string"),
    checkedAt: r.checkedAt,
  };
}
export type AgendaOperation = {
  operationId: string;
  id?: string;
  expectedRevision: string | null;
  fields: AgendaFields;
};
export async function saveOfficialCommitment(q: AgendaOperation) {
  const r = object(
    await callCallable("mandatoOfficialAgenda", {
      version: 1,
      action: "saveCommitment",
      ...q,
    }),
  );
  if (
    r.status !== "confirmed" ||
    r.operationId !== q.operationId ||
    typeof r.id !== "string"
  )
    return invalid();
  return r.id;
}
