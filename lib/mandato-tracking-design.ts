/** C04: transport for the existing amendments actions; no backend activation. */
export const trackingStages = ["queue", "reviewing", "waiting", "reviewed"] as const;
export type TrackingStage = typeof trackingStages[number];
export const stageNames: Record<TrackingStage, string> = { queue: "Para revisar", reviewing: "Em revisão", waiting: "Aguardando retorno", reviewed: "Revisada" };
export const priorityNames = { normal: "Rotina", high: "Prioridade alta", critical: "Atenção imediata" };
export interface PlanningFields { priority: keyof typeof priorityNames; ownerLabel: string; nextReviewDate: string | null }
export interface TrackingItem extends PlanningFields {
  amendment: string; year: number; stage: TrackingStage; revision: number;
  noteCount: number; latestNote: string | null; latestNoteAt: string | null; latestNoteBy: string | null; updatedAt: string | null;
  row: { amendment: string; paymentStatus?: string; partial?: boolean; programIdentities?: Array<{ name?: string }>; rows?: Array<{ budgetProgramName?: string }> } | null;
}
export interface TrackingPage { version: 1; year: number; items: TrackingItem[]; next: string | null }
export interface TrackingSummary { version: 1; year: number; total: number; stages: Record<TrackingStage, number> }
export interface TrackingNote { id: string; text: string; authorName: string; createdAt: string; revision?: number; deleted?: boolean; updatedAt?: string | null; updatedByName?: string | null }
export interface NotesPage { notes: TrackingNote[]; next: string | null }
export interface TrackingHistory { revision: number; kind: "planning" | "stage" | "tracking"; actorName: string; changedAt: string; before: unknown; after: unknown }
export interface HistoryPage { entries: TrackingHistory[]; next: number | null }
type MutationBase = { amendment: string; operationId: string; expectedRevision: number };
export type TrackingMutation = MutationBase & ({ action: "moveTrackedAmendment"; stage: TrackingStage } | { action: "updateTrackedAmendment"; fields: PlanningFields } | { action: "trackAmendment"; active: false });
export type NoteChange = { action: "updateTrackedNote" | "deleteTrackedNote"; amendment: string; noteId: string; expectedRevision: number; operationId: string; text?: string };
export interface TrackingSource {
  trackedPage(input: { action: "trackedPage"; year: number; after?: string }): Promise<TrackingPage>;
  trackedSummary(input: { action: "trackedSummary"; year: number }): Promise<TrackingSummary>;
  mutate(input: TrackingMutation): Promise<{ amendment: string; revision: number; stage?: TrackingStage; active?: boolean } & Partial<PlanningFields>>;
  trackedOperation(input: { action: "trackedOperation"; amendment: string; operationId: string }): Promise<{ version: 1; amendment: string; operationId: string; status: "completed" | "unknown"; revision: number | null; completedAt: string | null }>;
  trackedNotes(input: { action: "trackedNotes"; amendment: string; after?: string }): Promise<NotesPage>;
  trackedHistory(input: { action: "trackedHistory"; amendment: string; after?: number }): Promise<HistoryPage>;
  changeTrackedNote(input: NoteChange): Promise<{ id: string; revision: number; deleted: boolean }>;
  addTrackedNote(input: { action: "addTrackedNote"; amendment: string; text: string; noteId: string }): Promise<{ id: string }>;
}
export interface TrackingScope { uid: string; tenantId: string; identityKey: string; canRead: boolean; canManage: boolean; years: number[] }
export const revision = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const timestamp = (value: unknown): value is string => typeof value === "string" && /(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const day = (value: unknown) => value === null || typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const uuid = (value: unknown): value is string => typeof value === "string" && /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
function validPlanning(value: unknown): boolean {
  const data = value as PlanningFields | null;
  return !!data && Object.hasOwn(priorityNames, data.priority) && typeof data.ownerLabel === "string" && data.ownerLabel.length <= 100 && day(data.nextReviewDate);
}
export const codeInYear = (value: unknown, year: number): value is string => typeof value === "string" && /^\d{12}$/.test(value) && value.startsWith(String(year));
export function validTrackingPage(value: TrackingPage, year: number, after?: string): boolean {
  try {
    return value.version === 1 && value.year === year && Array.isArray(value.items) && value.items.length <= 20 &&
      value.items.every((item, index) => codeInYear(item.amendment, year) && (!after || item.amendment > after) &&
        (index === 0 || item.amendment > value.items[index - 1].amendment) && revision(item.revision) && revision(item.noteCount) &&
        Object.hasOwn(stageNames, item.stage) && validPlanning(item) &&
        [item.latestNoteAt, item.updatedAt].every((value) => value === null || timestamp(value)) &&
        (item.latestNote === null || typeof item.latestNote === "string") && (item.latestNoteBy === null || typeof item.latestNoteBy === "string") &&
        (item.row === null || item.row.amendment === item.amendment &&
          (item.row.paymentStatus === undefined || typeof item.row.paymentStatus === "string") &&
          (item.row.partial === undefined || typeof item.row.partial === "boolean") &&
          (item.row.programIdentities === undefined || Array.isArray(item.row.programIdentities) && item.row.programIdentities.every((program) => program && (program.name === undefined || typeof program.name === "string"))) &&
          (item.row.rows === undefined || Array.isArray(item.row.rows) && item.row.rows.every((row) => row && (row.budgetProgramName === undefined || typeof row.budgetProgramName === "string"))))) &&
      (value.next === null || value.items.length === 20 && value.next === value.items.at(-1)?.amendment);
  } catch { return false; }
}
export function validTrackingSummary(value: TrackingSummary, year: number): boolean {
  try { return value.version === 1 && value.year === year && revision(value.total) && trackingStages.every((stage) => revision(value.stages[stage])) && trackingStages.reduce((sum, stage) => sum + value.stages[stage], 0) === value.total; } catch { return false; }
}
export function validNotesPage(value: NotesPage): boolean {
  try { return Array.isArray(value.notes) && value.notes.length <= 20 && new Set(value.notes.map((note) => note.id)).size === value.notes.length &&
    value.notes.every((note) => uuid(note.id) && typeof note.text === "string" && note.text.length <= 2000 && typeof note.authorName === "string" && timestamp(note.createdAt) && (note.revision === undefined || revision(note.revision)) && (note.deleted === undefined || typeof note.deleted === "boolean") && (note.updatedAt === undefined || note.updatedAt === null || timestamp(note.updatedAt)) && (note.updatedByName === undefined || note.updatedByName === null || typeof note.updatedByName === "string")) &&
    (value.next === null || value.notes.length === 20 && value.next === value.notes.at(-1)?.id); } catch { return false; }
}
export function validHistoryPage(value: HistoryPage): boolean {
  try { return Array.isArray(value.entries) && value.entries.length <= 20 && value.entries.every((entry, index) => {
    if (!revision(entry.revision) || entry.revision === 0 || index > 0 && entry.revision >= value.entries[index - 1].revision || !timestamp(entry.changedAt) || typeof entry.actorName !== "string") return false;
    const before = entry.before as { stage?: string; active?: boolean } | null, after = entry.after as { stage?: string; active?: boolean } | null;
    if (entry.kind === "planning") return validPlanning(before) && validPlanning(after);
    if (entry.kind === "stage") return !!before?.stage && !!after?.stage && Object.hasOwn(stageNames, before.stage) && Object.hasOwn(stageNames, after.stage);
    return entry.kind === "tracking" && !!after?.stage && Object.hasOwn(stageNames, after.stage) && typeof after.active === "boolean" && (before === null || !!before?.stage && Object.hasOwn(stageNames, before.stage) && typeof before.active === "boolean");
  }) && (value.next === null || value.entries.length === 20 && value.next === value.entries.at(-1)?.revision); } catch { return false; }
}
export function trackingFailure(error: unknown): { reason: string; message: string; denied: boolean } {
  const value = error as { details?: { reason?: string }; reason?: string; code?: string } | null;
  const code = value?.code?.replace("functions/", "");
  const reason = value?.details?.reason || value?.reason || (code === "permission-denied" ? "ACTION_FORBIDDEN" : code === "unauthenticated" ? "AUTH_REQUIRED" : code === "invalid-argument" ? "INVALID_CURSOR" : "UNKNOWN");
  const message = ({ REVISION_CONFLICT: "O acompanhamento mudou. Atualize a página antes de editar novamente.", REVISION_UNAVAILABLE: "A revisão está indisponível. Aguarde a reconciliação do registro.",
    NOTE_UNAVAILABLE: "A anotação foi excluída ou não está mais disponível. Recarregue as anotações.", SCOPE_UNAVAILABLE: "A autoria do exercício precisa ser confirmada. Consulte novamente após a regularização.", INVALID_CURSOR: "A página mudou ou o cursor deixou de ser válido. Reinicie a listagem.",
    IDEMPOTENCY_CONFLICT: "O identificador já pertence a outra alteração. Consulte o estado antes de continuar.", AUTH_REQUIRED: "Entre novamente para acessar o acompanhamento.",
    ACTION_FORBIDDEN: "Seu acesso ao acompanhamento não está disponível.", DEPENDENCY_UNAVAILABLE: "Não foi possível consultar o acompanhamento. Tente atualizar." } as Record<string, string>)[reason] || "Resultado não confirmado. Consulte o recibo antes de iniciar outra alteração.";
  return { reason, message, denied: ["AUTH_REQUIRED", "ACTION_FORBIDDEN"].includes(reason) };
}
export function trackingTitle(item: TrackingItem): string {
  return item.row?.programIdentities?.find((program) => program.name)?.name || item.row?.rows?.find((row) => row.budgetProgramName)?.budgetProgramName || "Programa não identificado no retrato";
}
