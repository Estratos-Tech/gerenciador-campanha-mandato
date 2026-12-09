import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compile = (source) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const moduleUrl = (source) => `data:text/javascript;base64,${Buffer.from(compile(source)).toString("base64")}`;
const libUrl = moduleUrl(await readFile(new URL("../lib/mandato-tracking-design.ts", import.meta.url), "utf8"));
const { validTrackingPage, validTrackingSummary, validNotesPage, validHistoryPage, trackingFailure } = await import(libUrl);
const fixtureSource = (await readFile(new URL("./fixtures/mandato-tracking-source.ts", import.meta.url), "utf8")).replace('"../../lib/mandato-tracking-design"', JSON.stringify(libUrl));
const { createTrackingFixture } = await import(moduleUrl(fixtureSource));
const year = new Date().getUTCFullYear(), code = `${year}90010001`;
test("C04 validates ordered pages, separate global totals and unknown official rows", async () => {
  const { source } = createTrackingFixture();
  const page = await source.trackedPage({ action: "trackedPage", year });
  const summary = await source.trackedSummary({ action: "trackedSummary", year });
  assert.equal(page.items.length, 20); assert.equal(summary.total, 23);
  assert.equal(page.items[2].row, null);
  assert.equal(validTrackingPage(page, year), true); assert.equal(validTrackingSummary(summary, year), true);
  for (const change of [(value) => value.items.reverse(), (value) => { value.items[0].revision = -1; }, (value) => { value.next = "wrong"; }, (value) => { value.year--; }, (value) => { value.items[0].row.programIdentities = "invalid"; }, (value) => { value.items[0].nextReviewDate = "2026-02-31"; }]) {
    const bad = structuredClone(page); change(bad); assert.equal(validTrackingPage(bad, year), false);
  }
  summary.stages.queue++; assert.equal(validTrackingSummary(summary, year), false);
});
test("C04 mutation receipts preserve revision and official evidence on exact retries", async () => {
  const { source } = createTrackingFixture();
  const before = await source.trackedPage({ action: "trackedPage", year });
  const input = { action: "moveTrackedAmendment", amendment: code, expectedRevision: 2, operationId: crypto.randomUUID(), stage: "reviewing" };
  const saved = await source.mutate(input);
  await source.mutate({ ...input, operationId: crypto.randomUUID(), expectedRevision: 3, stage: "waiting" });
  assert.deepEqual(await source.mutate(input), saved);
  assert.equal((await source.trackedPage({ action: "trackedPage", year })).items[0].stage, "waiting");
  assert.deepEqual((await source.trackedPage({ action: "trackedPage", year })).items[0].row, before.items[0].row);
  await assert.rejects(source.mutate({ ...input, stage: "reviewed" }), (error) => error.reason === "IDEMPOTENCY_CONFLICT");
  const receipt = await source.trackedOperation({ action: "trackedOperation", amendment: code, operationId: input.operationId });
  assert.equal(receipt.status, "completed"); assert.equal(receipt.revision, saved.revision);
});
test("C04 note creation is idempotent and does not change the planning revision", async () => {
  const { source } = createTrackingFixture();
  const input = { action: "addTrackedNote", amendment: code, noteId: crypto.randomUUID(), text: "Nota sintética imutável." };
  await source.addTrackedNote(input); await source.addTrackedNote(input);
  const notes = await source.trackedNotes({ action: "trackedNotes", amendment: code });
  assert.equal(notes.notes.filter((note) => note.id === input.noteId).length, 1);
  assert.equal(validNotesPage(notes), true);
  assert.equal((await source.trackedPage({ action: "trackedPage", year })).items[0].revision, 2);
  await assert.rejects(source.addTrackedNote({ ...input, text: "Outro conteúdo" }), (error) => error.reason === "IDEMPOTENCY_CONFLICT");
  assert.equal(validHistoryPage(await source.trackedHistory({ action: "trackedHistory", amendment: code })), true);
  assert.equal(trackingFailure(new Error("private-provider-error")).message.includes("private-provider-error"), false);
});

test("C04 note CRUD keeps exact receipts, conflicts and deletion independent from planning", async () => {
  const { source } = createTrackingFixture();
  const notes = await source.trackedNotes({ action: "trackedNotes", amendment: code });
  const note = notes.notes[0], change = { action: "updateTrackedNote", amendment: code, noteId: note.id, operationId: crypto.randomUUID(), expectedRevision: 0, text: "Nota atualizada." };
  assert.equal((await source.changeTrackedNote(change)).revision, 1);
  assert.equal((await source.changeTrackedNote(change)).revision, 1);
  await assert.rejects(source.changeTrackedNote({ ...change, operationId: crypto.randomUUID() }), (error) => error.reason === "REVISION_CONFLICT");
  const remove = { ...change, action: "deleteTrackedNote", expectedRevision: 1, operationId: crypto.randomUUID() };
  assert.equal((await source.changeTrackedNote(remove)).deleted, true);
  await source.changeTrackedNote(remove); await source.changeTrackedNote(change);
  const page = await source.trackedPage({ action: "trackedPage", year });
  assert.equal(page.items[0].noteCount, 0); assert.equal(page.items[0].latestNote, null); assert.equal(page.items[0].revision, 2);
  const result = await source.trackedNotes({ action: "trackedNotes", amendment: code });
  assert.equal(result.notes[0].deleted, true); assert.equal(validNotesPage(result), true);
});
