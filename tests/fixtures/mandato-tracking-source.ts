import { trackingStages, type TrackingSource, type TrackingItem, type TrackingMutation, type TrackingHistory, type TrackingNote, type NoteChange } from "../../lib/mandato-tracking-design";

export function createTrackingFixture(scenario = "") {
  const currentYear = new Date().getUTCFullYear();
  const rows = new Map<string, TrackingItem & { active: boolean }>();
  const notes = new Map<string, TrackingNote[]>(), history = new Map<string, TrackingHistory[]>();
  const operations = new Map<string, { input: string; amendment: string; revision: number; completedAt: string }>();
  const noteReceipts = new Map<string, { request: string; result: { id: string; revision: number; deleted: boolean } }>();
  const noteCreations = new Map<string, string>();
  const counts = { pages: 0, summaries: 0, mutations: 0, inspections: 0, noteWrites: 0 };
  const listeners = new Set<() => void>(), emit = () => listeners.forEach((listener) => listener());
  const wait = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
  function reject(reason: string): never { throw { reason }; }
  for (const year of [currentYear, currentYear - 1]) for (let index = 1; index <= (scenario === "empty" ? 0 : 23); index++) {
    const amendment = `${year}9001${String(index).padStart(4, "0")}`;
    rows.set(amendment, { amendment, year, active: true, revision: 2, stage: trackingStages[(index - 1) % 4], priority: index === 1 ? "critical" : index === 2 ? "high" : "normal",
      ownerLabel: index % 3 ? "Equipe de exemplo" : "", nextReviewDate: index % 2 ? `${year}-12-20` : null,
      noteCount: scenario === "notes-pagination" ? 21 : 1, latestNote: "Anotação interna de exemplo 1.", latestNoteAt: `${year}-06-18T14:00:00Z`, latestNoteBy: "Assessoria de exemplo", updatedAt: `${year}-06-18T14:00:00Z`,
      row: index === 3 ? null : { amendment, paymentStatus: index % 2 ? "Empenhado parcialmente" : "Repasse publicado · crédito em conta não confirmado", partial: index % 4 === 0, programIdentities: [{ name: ["Atenção básica em saúde", "Infraestrutura municipal", "Equipamentos para educação", "Apoio à assistência social"][(index - 1) % 4] }] },
    });
    notes.set(amendment, Array.from({ length: scenario === "notes-pagination" ? 21 : 1 }, (_, noteIndex) => ({ id: `00000000-0000-4000-8000-${String(noteIndex + 1).padStart(12, "0")}`, text: `Anotação interna de exemplo ${noteIndex + 1}.`, authorName: "Assessoria de exemplo", createdAt: `${year}-06-18T14:00:00Z` })));
    if (scenario === "history-pagination") rows.get(amendment)!.revision = 21;
    history.set(amendment, scenario === "history-pagination" ? Array.from({ length: 21 }, (_, entryIndex) => ({ revision: 21 - entryIndex, kind: "stage" as const, before: { stage: "queue" }, after: { stage: "reviewing" }, actorName: "Assessoria de exemplo", changedAt: `${year}-06-18T14:00:00Z` })) : [{ revision: 2, kind: "stage", before: { stage: "queue" }, after: { stage: trackingStages[(index - 1) % 4] }, actorName: "Assessoria de exemplo", changedAt: `${year}-06-18T14:00:00Z` }]);
  }
  const active = (year: number) => [...rows.values()].filter((row) => row.active && row.year === year).sort((a, b) => a.amendment.localeCompare(b.amendment));
  const publicItem = (row: TrackingItem & { active: boolean }): TrackingItem => {
    const { active: _active, ...item } = row; return structuredClone(item);
  };
  function patch(input: TrackingMutation) {
    const previousReceipt = operations.get(input.operationId);
    if (previousReceipt) {
      if (previousReceipt.input !== JSON.stringify(input)) reject("IDEMPOTENCY_CONFLICT");
      return { amendment: input.amendment, revision: previousReceipt.revision, ...(input.action === "moveTrackedAmendment" ? { stage: input.stage } : input.action === "trackAmendment" ? { active: false } : input.fields) };
    }
    const row = rows.get(input.amendment);
    if (!row || !row.active) reject("SCOPE_UNAVAILABLE");
    if (row.revision !== input.expectedRevision || scenario === "conflict") reject("REVISION_CONFLICT");
    const before = input.action === "moveTrackedAmendment" ? { stage: row.stage } : input.action === "trackAmendment" ? { active: row.active, stage: row.stage } : { priority: row.priority, ownerLabel: row.ownerLabel, nextReviewDate: row.nextReviewDate };
    if (input.action === "moveTrackedAmendment") row.stage = input.stage;
    else if (input.action === "trackAmendment") row.active = false;
    else Object.assign(row, input.fields);
    row.revision++;
    const completedAt = new Date().toISOString();
    const after = input.action === "moveTrackedAmendment" ? { stage: row.stage } : input.action === "trackAmendment" ? { active: false, stage: row.stage } : { ...input.fields };
    history.get(row.amendment)!.unshift({ revision: row.revision, kind: input.action === "moveTrackedAmendment" ? "stage" : input.action === "trackAmendment" ? "tracking" : "planning", before, after, actorName: "Assessoria de exemplo", changedAt: completedAt });
    operations.set(input.operationId, { input: JSON.stringify(input), amendment: row.amendment, revision: row.revision, completedAt });
    return { amendment: row.amendment, revision: row.revision, ...(input.action === "moveTrackedAmendment" ? { stage: row.stage } : input.action === "trackAmendment" ? { active: false } : input.fields) };
  }
  const source: TrackingSource = {
    async trackedPage(input) {
      counts.pages++; emit(); await wait(scenario === "slow" ? 500 : scenario === "year-race" && input.year === currentYear ? 800 : 80);
      if (["AUTH_REQUIRED", "ACTION_FORBIDDEN", "SCOPE_UNAVAILABLE"].includes(scenario)) reject(scenario);
      if (scenario === "read-error") reject("DEPENDENCY_UNAVAILABLE");
      if (input.after && (scenario === "cursor-invalid" || !rows.get(input.after)?.active)) reject("INVALID_CURSOR");
      const all = active(input.year).filter((row) => !input.after || row.amendment > input.after);
      const items = all.slice(0, 20).map(publicItem);
      const result = { version: 1 as const, year: input.year, items, next: all.length > 20 ? items[19].amendment : null };
      if (scenario === "malformed" && items[0]) items[0].revision = -1;
      return result;
    },
    async trackedSummary(input) {
      counts.summaries++; emit(); await wait();
      const all = active(input.year);
      return { version: 1, year: input.year, total: all.length, stages: Object.fromEntries(trackingStages.map((stage) => [stage, all.filter((row) => row.stage === stage).length])) as Record<typeof trackingStages[number], number> };
    },
    async mutate(input) {
      counts.mutations++; emit(); await wait(scenario === "save-slow" ? 600 : 160);
      if (scenario === "write-denied") reject("ACTION_FORBIDDEN");
      if (scenario === "uncertain-unknown") reject("UNKNOWN");
      const result = patch(input);
      if (scenario === "uncertain-completed") reject("UNKNOWN");
      return result;
    },
    async trackedOperation(input) {
      counts.inspections++; emit(); await wait();
      const receipt = operations.get(input.operationId);
      return { version: 1, amendment: input.amendment, operationId: input.operationId, status: receipt && receipt.amendment === input.amendment ? "completed" : "unknown", revision: receipt?.revision ?? null, completedAt: receipt?.completedAt ?? null };
    },
    async trackedNotes(input) {
      await wait(); const all = notes.get(input.amendment) || [];
      const position = input.after ? all.findIndex((note) => note.id === input.after) + 1 : 0;
      if (input.after && !position) reject("INVALID_CURSOR");
      const result = all.slice(position, position + 20);
      return { notes: structuredClone(result), next: all.length > position + 20 ? result[19].id : null };
    },
    async trackedHistory(input) {
      await wait(); const all = (history.get(input.amendment) || []).filter((entry) => input.after === undefined || entry.revision < input.after);
      const result = all.slice(0, 20);
      return { entries: structuredClone(result), next: all.length > 20 ? result[19].revision : null };
    },
    async changeTrackedNote(input: NoteChange) {
      counts.noteWrites++; emit(); await wait();
      if (scenario === "reader" || scenario === "note-write-denied") reject("ACTION_FORBIDDEN");
      const request = JSON.stringify(input), receipt = noteReceipts.get(input.operationId);
      if (receipt) { if (receipt.request !== request) reject("IDEMPOTENCY_CONFLICT"); return receipt.result; }
      const all = notes.get(input.amendment) || [], note = all.find((value) => value.id === input.noteId);
      if (!note || note.deleted) reject("NOTE_UNAVAILABLE");
      if ((note!.revision ?? 0) !== input.expectedRevision || scenario === "note-conflict") reject("REVISION_CONFLICT");
      if (input.action === "updateTrackedNote" && (!input.text?.trim() || input.text.trim().length > 2000)) reject("INVALID_ARGUMENT");
      const row = rows.get(input.amendment)!;
      noteCreations.set(input.noteId, noteCreations.get(input.noteId) ?? note!.text);
      note!.text = input.action === "deleteTrackedNote" ? "" : input.text!.trim();
      note!.deleted = input.action === "deleteTrackedNote"; note!.revision = input.expectedRevision + 1;
      note!.updatedAt = new Date().toISOString(); note!.updatedByName = "Assessoria de exemplo";
      const active = all.filter((value) => !value.deleted);
      row.noteCount = active.length; row.latestNote = active[0]?.text.slice(0, 180) ?? null; row.latestNoteAt = active[0]?.createdAt ?? null;
      const result = { id: input.noteId, revision: note!.revision, deleted: note!.deleted };
      noteReceipts.set(input.operationId, { request, result });
      if (scenario === "note-change-uncertain" && counts.noteWrites === 1) reject("UNKNOWN");
      return result;
    },
    async addTrackedNote(input) {
      counts.noteWrites++; emit(); await wait();
      const all = notes.get(input.amendment) || [];
      const existing = all.find((note) => note.id === input.noteId);
      if (existing && (noteCreations.get(input.noteId) ?? existing.text) !== input.text) reject("IDEMPOTENCY_CONFLICT");
      if (!existing) {
        const note = { id: input.noteId, text: input.text, authorName: "Assessoria de exemplo", createdAt: new Date().toISOString() };
        noteCreations.set(input.noteId, input.text);
        all.unshift(note); notes.set(input.amendment, all);
        const row = rows.get(input.amendment)!; row.noteCount++; row.latestNote = input.text.slice(0, 180); row.latestNoteAt = note.createdAt;
      }
      if (scenario === "note-uncertain" && counts.noteWrites === 1) reject("UNKNOWN");
      return { id: input.noteId };
    },
  };
  return { source, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, snapshot: () => Object.values(counts).join(":"), metrics: () => ({ ...counts }), currentYear };
}
