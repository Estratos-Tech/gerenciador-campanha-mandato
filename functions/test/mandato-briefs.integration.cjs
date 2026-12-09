const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoBriefs } = require("../lib/mandato-briefs");
const {
  projectMandatoBudgetSummary,
  combineMandatoBudgetSummaries,
} = require("../lib/mandato-budget-summary");
const { amendmentIdentityFingerprint, amendmentScopeHash } = require("../lib/amendment-cache");
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
after(() => db.terminate());
async function setup(profiles = ["assessor_orcamento"]) {
  const tenant = randomUUID(),
    uid = randomUUID(),
    batch = db.batch(),
    owner = {
      source: "camara",
      id: "999999",
      name: "Parlamentar Sintético",
      budgetAuthorCode: "1234",
    };
  batch.set(db.doc(`tenants/${tenant}`), {
    status: "active",
    systemMode: "mandate",
    parliamentarian: owner,
  });
  batch.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    active: true,
    role: "admin",
    policyVersion: 1,
    revision: 0,
    profileIds: profiles,
    platformRole: "platform_admin",
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await batch.commit();
  const one = projectMandatoBudgetSummary({ year: 2025, authorCode: "1234" }, [], false);
  const two = projectMandatoBudgetSummary({ year: 2026, authorCode: "1234" }, [], false);
  const reader = async (_db, selectedTenant, query) => {
    assert.equal(selectedTenant, tenant);
    return {
      records: [],
      query,
      notice: "Retratos sintéticos parciais.",
      executiveSummary: combineMandatoBudgetSummaries([one, two], [2025, 2026]),
      exercises: [one, two].map((summary) => ({
        year: summary.year,
        summary,
        generatedAt: 1700000000000,
        evidence: {
          scopeId: `scope-${summary.year}`,
          contentHash: `hash-${summary.year}`,
          sources: [],
        },
      })),
      unavailableYears: [],
    };
  };
  const call = (q, budgetReader = reader) =>
    handleMandatoBriefs(db, uid, { version: 1, ...q }, { enabled: true, budgetReader });
  return { tenant, uid, owner, reader, call, config: { kind: "coach", years: [2025, 2026] } };
}
test("C09 cita exercícios e preserva indisponibilidade sem gerar entrega ou modificar fontes", async () => {
  const f = await setup(),
    brief = await f.call({ action: "getBrief", config: f.config });
  assert.equal(brief.generator, "DETERMINISTIC_V1");
  assert.equal(brief.actionsExecuted, false);
  assert.equal(brief.facts.budget.citations.length, 2);
  assert.equal(brief.facts.budget.metrics.find((m) => m.key === "paid").amount, null);
  assert.ok(brief.questions.length);
  assert.match(brief.body, /budget:2025/);
  assert.match(brief.body, /budget:2026/);
  assert.match(brief.body, /sem correção monetária/);
  const unavailable = await f.call(
    { action: "getBrief", config: f.config },
    async (_db, _tenant, query) => ({ records: [], query, notice: "Retrato indisponível." }),
  );
  assert.equal(unavailable.facts.budget.coverage, "unavailable");
  assert.equal(unavailable.facts.budget.metrics.length, 0);
  assert.match(unavailable.questions[0], /indisponível/);
  assert.equal(
    (await db.collection(`mandatoBriefs/${f.tenant}/operators/${f.uid}/reports`).get()).size,
    0,
  );
  for (const config of [
    { ...f.config, tenantId: "other" },
    { ...f.config, years: [2025, 2025] },
    { ...f.config, kind: "territorial" },
    { ...f.config, prompt: "Inventar entrega" },
    {
      ...f.config,
      legislative: [
        { year: 2026, relation: "author", page: 1 },
        { page: 1, relation: "author", year: 2026 },
      ],
    },
  ])
    await assert.rejects(f.call({ action: "getBrief", config }), { code: "invalid-argument" });
});
test("C09 relatório imutável idempotente e exportação revalidam grants e identidade", async () => {
  const f = await setup(),
    q = { action: "createReport", operationId: randomUUID(), config: f.config };
  const [a, b] = await Promise.all([f.call(q), f.call(q)]);
  assert.deepEqual(a, b);
  assert.equal(
    (await db.collection(`mandatoBriefs/${f.tenant}/operators/${f.uid}/reports`).get()).size,
    1,
  );
  const report = await f.call({ action: "getReport", reportId: a.reportId }),
    txt = await f.call({ action: "exportReport", reportId: a.reportId, format: "txt" });
  assert.equal(Buffer.from(txt.base64, "base64").toString("utf8"), report.body);
  assert.equal(
    createHash("sha256").update(Buffer.from(txt.base64, "base64")).digest("hex"),
    txt.sha256,
  );
  const json = await f.call({ action: "exportReport", reportId: a.reportId, format: "json" });
  assert.equal(JSON.parse(Buffer.from(json.base64, "base64")).reportId, a.reportId);
  const pdf = await f.call({ action: "exportReport", reportId: a.reportId, format: "pdf" }),
    bytes = Buffer.from(pdf.base64, "base64");
  assert.equal(pdf.mime, "application/pdf");
  assert.ok(pdf.pages > 0);
  assert.ok(bytes.subarray(0, 5).equals(Buffer.from("%PDF-")));
  assert.equal(pdf.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(pdf.sourceContentHash, txt.sourceContentHash);
  assert.deepEqual(await f.call({ action: "inspectOperation", operationId: q.operationId }), a);
  await assert.rejects(f.call({ ...q, config: { ...f.config, kind: "executive" } }), {
    code: "aborted",
  });
  const other = await setup();
  await assert.rejects(other.call({ action: "getReport", reportId: a.reportId }), {
    code: "not-found",
  });
  await db.doc(`tenants/${f.tenant}`).update({ "parliamentarian.id": "888888" });
  await assert.rejects(f.call({ action: "exportReport", reportId: a.reportId, format: "txt" }), {
    code: "failed-precondition",
  });
  await db.doc(`tenants/${f.tenant}`).update({ "parliamentarian.id": f.owner.id });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["gestor_gabinete"] });
  await assert.rejects(f.call({ action: "exportReport", reportId: a.reportId, format: "txt" }), {
    code: "permission-denied",
  });
});
test("C09 revogação durante renderização de PDF impede devolver bytes já gerados", async () => {
  const f = await setup(),
    saved = await f.call({ action: "createReport", operationId: randomUUID(), config: f.config });
  let rendered = 0;
  await assert.rejects(
    handleMandatoBriefs(
      db,
      f.uid,
      { version: 1, action: "exportReport", reportId: saved.reportId, format: "pdf" },
      {
        enabled: true,
        pdfRenderer: async (input) => {
          const result = await require("../lib/mandato-brief-pdf").renderMandatoBriefPdf(input);
          rendered++;
          await db.doc(`users/${f.uid}`).update({ active: false });
          return result;
        },
      },
    ),
    { code: "failed-precondition" },
  );
  assert.equal(rendered, 1);
});
test("C09 revogação durante a coleta impede retornar ou publicar relatório", async () => {
  const f = await setup();
  const reader = async (...args) => {
    const result = await f.reader(...args);
    await db.doc(`users/${f.uid}`).update({ active: false });
    return result;
  };
  await assert.rejects(
    f.call({ action: "createReport", operationId: randomUUID(), config: f.config }, reader),
    { code: "failed-precondition" },
  );
  assert.equal(
    (await db.collection(`mandatoBriefs/${f.tenant}/operators/${f.uid}/reports`).get()).size,
    0,
  );
});
test("C09 seleciona território sem atribuir totais globais e exige grants extras de evento/legislativo", async () => {
  const f = await setup(),
    brief = await f.call({
      action: "getBrief",
      config: {
        kind: "territorial",
        years: [2025, 2026],
        uf: "RO",
        municipality: "Cidade Sintética",
      },
    });
  assert.equal(brief.facts.budget.metrics.length, 0);
  assert.equal(brief.facts.budget.territories.length, 0);
  assert.match(brief.body, /não confirma ausência/);
  const eventId = randomUUID();
  await db.doc(`mandatoEvents/${f.tenant}/events/${eventId}`).set({
    schemaVersion: 1,
    title: "Evento sintético",
    startsAt: "2026-12-01T12:00:00Z",
    revision: 1,
    registrationCount: 5,
    checkInCount: 2,
    rootLeaderId: null,
  });
  await assert.rejects(
    f.call({ action: "getBrief", config: { ...f.config, eventIds: [eventId] } }),
    { code: "permission-denied" },
  );
  await db.doc(`users/${f.uid}`).update({
    profileIds: ["assessor_orcamento", "articulacao_territorial", "assessor_legislativo"],
  });
  const selection = { year: 2026, relation: "author", page: 1 },
    key = digest([{ source: "camara", id: f.owner.id }, 2026, "author", 1, null, null]);
  await db.doc(`mandatoLegislative/${f.tenant}/productionQueries/${key}`).set({
    generatedAt: Timestamp.now(),
    data: {
      rows: [{ id: "synthetic-1", title: "Proposição sintética", detailAvailable: true }],
      checkedAt: "2026-12-01T12:00:00Z",
      supported: true,
      hasMore: true,
      truncated: false,
      evidenceRunId: randomUUID(),
    },
  });
  const result = await f.call({
    action: "getBrief",
    config: { ...f.config, eventIds: [eventId], legislative: [selection] },
  });
  assert.equal(result.facts.events[0].checkIns, 2);
  assert.equal(result.facts.legislative[0].rows.length, 1);
  assert.equal(result.facts.legislative[0].total, null);
  assert.equal(result.facts.legislative[0].hasMore, true);
  assert.equal(result.facts.legislative[0].coverage, "confirmed_page");
});
test("C09 usa leitor real de retratos: autoria desconhecida não se transforma em zero", async () => {
  const f = await setup();
  const config = { kind: "executive", years: [2025, 2026] };
  const call = (q) => handleMandatoBriefs(db, f.uid, { version: 1, ...q }, { enabled: true });
  const missing = await call({ action: "getBrief", config });
  assert.equal(missing.facts.budget.coverage, "unavailable");
  await db.doc(`amendmentMonitors/${f.tenant}`).set({
    identityFingerprint: amendmentIdentityFingerprint(f.owner),
    activeScopes: [2025, 2026].map((year) => ({
      year,
      authorCode: "1234",
      scope: "a".repeat(64),
      verified: true,
    })),
  });
  const generatedAt = Timestamp.now(),
    scopeId = amendmentScopeHash(2025, "1234");
  await db.doc(`amendmentMonitors/${f.tenant}/scopes/${scopeId}`).set({
    year: 2025,
    authorCode: "1234",
    schemaVersion: 2,
    generatedAt,
    contentHash: "fixture-hash",
    sourceStatuses: {},
  });
  // The canonical reader owns its path and empty-scope semantics. No fixture bypass of authorization.
  const actual = await call({ action: "getBrief", config });
  assert.equal(actual.facts.budget.citations[0].evidence.scopeId, scopeId);
  assert.equal(actual.facts.budget.citations[0].generatedAt, generatedAt.toDate().toISOString());
  assert.equal(actual.facts.budget.citations[1].generatedAt, null);
  assert.deepEqual(actual.facts.budget.unavailableYears, [2026]);
  assert.equal(actual.facts.budget.metrics.find((m) => m.key === "paid").amount, null);
});
