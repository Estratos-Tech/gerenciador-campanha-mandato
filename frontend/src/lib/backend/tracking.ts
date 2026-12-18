import { type AmendmentRow, AmendmentCallError } from "./amendments";

export const trackingColumns = [
  { id: "queue", title: "Para revisar", tone: "neutral" },
  { id: "reviewing", title: "Em revisão", tone: "tertiary" },
  { id: "waiting", title: "Aguardando retorno", tone: "primary" },
  { id: "reviewed", title: "Revisada", tone: "secondary" },
] as const;
export const priorities = { normal: "Normal", high: "Alta", critical: "Crítica" } as const;
export type Stage = (typeof trackingColumns)[number]["id"];
export type Priority = keyof typeof priorities;
export type Tracked = {
  amendment: string;
  year: number;
  stage: Stage;
  priority: Priority;
  ownerLabel: string;
  nextReviewDate: string | null;
  revision: number;
  noteCount: number;
  latestNote: string | null;
  row: AmendmentRow | null;
};
export type TrackingPage = { version: 1; year: number; items: Tracked[]; next: string | null };
export type Note = {
  id: string;
  text: string;
  authorName: string;
  createdAt: string;
  revision: number;
  deleted: boolean;
  updatedAt: string | null;
};
export type NotesPage = { notes: Note[]; next: string | null };
export const denied = (error: unknown) =>
  ["permission-denied", "unauthenticated"].includes((error as { code?: string })?.code ?? "");
export const uncertain = (error: unknown) =>
  !(error instanceof AmendmentCallError) ||
  ["internal", "unknown", "unavailable", "deadline-exceeded"].includes(error.code) ||
  error.reason === "DEPENDENCY_UNAVAILABLE";
const integer = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
export function parseTrackingPage(value: TrackingPage, year: number): TrackingPage {
  if (
    value?.version !== 1 ||
    value.year !== year ||
    !Array.isArray(value.items) ||
    !(value.next === null || typeof value.next === "string") ||
    value.items.some(
      (item) =>
        !/^\d{12}$/.test(item.amendment) ||
        item.year !== year ||
        !integer(item.revision) ||
        !trackingColumns.some((column) => column.id === item.stage) ||
        !(item.priority in priorities) ||
        typeof item.ownerLabel !== "string" ||
        !integer(item.noteCount) ||
        !(
          item.row === null ||
          (item.row?.amendment === item.amendment && Array.isArray(item.row.rows))
        ),
    )
  )
    throw new Error("Resposta de acompanhamento inválida. Atualize a lista.");
  return value;
}
export function parseNotes(value: NotesPage): NotesPage {
  if (
    !Array.isArray(value?.notes) ||
    !(value.next === null || typeof value.next === "string") ||
    value.notes.some(
      (note) =>
        typeof note.id !== "string" ||
        typeof note.text !== "string" ||
        typeof note.authorName !== "string" ||
        !Number.isFinite(Date.parse(note.createdAt)) ||
        !integer(note.revision) ||
        typeof note.deleted !== "boolean",
    )
  )
    throw new Error("Resposta de anotações inválida. Atualize as anotações.");
  return value;
}
