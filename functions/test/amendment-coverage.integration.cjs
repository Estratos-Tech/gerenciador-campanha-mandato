const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const db = getFirestore();
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const { amendmentScopeHash, amendmentIdentityFingerprint } = require("../lib/amendment-cache");
const { mergeAmendments } = require("../lib/amendments-unified");
const { projectAmendmentCoverage } = require("../lib/amendment-coverage");
const { stageSavedRevision } = require("../lib/amendment-saved-read");
const { handleAmendments } = require("../lib/amendments");
const renderer = require("../lib/mandato-brief-pdf");
after(() => db.terminate());

test("diagnóstico materializado, compatibilidade, PDF integral e revalidação de acesso/revisão", async () => {
  const f = await setupV2(db),
    year = 2026,
    authorCode = "4360",
    code = (n) => `${year}${authorCode}${String(n).padStart(4, "0")}`;
  const owner = {
    source: "camara",
    id: "99999",
    name: "Parlamentar Sintético de Validação",
    budgetAuthorCode: authorCode,
  };
  await db.doc(`tenants/${f.tenant}`).update({ parliamentarian: owner });
  const monitor = db.doc(`amendmentMonitors/${f.tenant}`),
    scope = monitor.collection("scopes").doc(amendmentScopeHash(year, authorCode));
  await monitor.set({
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [{ year, authorCode, scope: "a".repeat(64), verified: true }],
  });
  const now = Timestamp.now(),
    sources = [
      {
        source: "fnas",
        status: "partial",
        checkedAt: now.toDate().toISOString(),
        successAt: now.toDate().toISOString(),
      },
      { source: "transparencia", status: "ok" },
      { source: "parcerias", status: "error", message: "HTTP 500" },
    ];
  const records = Array.from({ length: 25 }, (_, i) => [
    {
      amendment: code(i + 1),
      year,
      source: "fnas",
      id: `program-${i}`,
      operationKind: "fund_programming",
      proposalNumber: `P-${i + 1}`,
      beneficiary: "Beneficiário Sintético",
      amount: 100,
      payment: false,
      detail: "Programação publicada",
      date: "",
      status: "Programada",
      coverageStatus: "partial",
    },
    {
      amendment: code(i + 1),
      year,
      source: "transparencia",
      id: `total-${i}`,
      beneficiary: "",
      amount: null,
      payment: false,
      detail: "Total publicado",
      date: "",
      status: "Publicado",
      committed: 100000,
      paid: i === 8 ? 38671 : 100,
      remainsPaid: 0,
    },
  ]).flat();
  const unified = mergeAmendments(records, year, authorCode, sources);
  const coverage = projectAmendmentCoverage({
    year,
    authorCode,
    generatedAt: now.toDate(),
    sources,
    records,
    rows: unified,
  });
  const revision = await stageSavedRevision(
    scope,
    unified,
    [],
    sources,
    now.toDate(),
    undefined,
    coverage,
  );
  await scope.set({
    year,
    authorCode,
    schemaVersion: 2,
    generatedAt: now,
    consultationRevision: revision,
    consultationSources: sources,
    sourceStatuses: { fnas: "partial", transparencia: "ok", parcerias: "error" },
  });
  const readerProfile = await f.custom("coverage-reader", ["orcamento.emendas.read"]),
    reader = await f.user([readerProfile]);
  const exporterProfile = await f.custom("coverage-exporter", [
      "orcamento.emendas.read",
      "orcamento.relatorios.export",
    ]),
    uid = await f.user([exporterProfile]);
  const call = (action, extra = {}, user = uid) =>
    handleAmendments({
      auth: { uid: user, token: {} },
      data: { tenantId: f.tenant, action, year, ...extra },
    });
  const page = await call("coveragePage", { filter: { type: "individual" } });
  assert.equal(page.readMode, "materialized");
  assert.equal(page.items.length, 20);
  assert.equal(page.total, 25);
  assert.equal(page.revision, revision);
  const last = await call("coveragePage", { filter: { type: "individual" }, page: 2, revision });
  assert.equal(last.items.length, 5);
  const found = await call("coveragePage", {
    filter: { query: code(25), kind: "document_missing" },
  });
  assert.equal(found.total, 1);
  await call("coveragePage", {}, reader);
  await assert.rejects(call("coveragePdf", { revision }, reader), { code: "permission-denied" });
  await assert.rejects(call("coveragePage", { tenantId: randomUUID() }), {
    code: "permission-denied",
  });
  const before = (await scope.get()).data();
  const pdf = await call("coveragePdf", { revision, filter: { type: "individual" } });
  assert.equal(pdf.mime, "application/pdf");
  const bytes = Buffer.from(pdf.base64, "base64");
  assert.ok(bytes.subarray(0, 8).toString().startsWith("%PDF-"));
  assert.equal(pdf.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.ok(pdf.pages > 1);
  require("node:fs").writeFileSync("/tmp/cobertura-emendas-aceite.pdf", bytes);
  assert.deepEqual((await scope.get()).data(), before);
  const ref = scope.collection("consultations").doc(revision).collection("coverage").doc("summary"),
    header = (await ref.get()).data();
  await ref.delete();
  const compatibility = await call("coveragePage");
  assert.equal(compatibility.readMode, "compatibility");
  assert.ok(compatibility.general.some((item) => item.kind === "legacy"));
  await ref.set(header);
  const original = renderer.renderMandatoBriefPdf;
  renderer.renderMandatoBriefPdf = async (...args) => {
    const result = await original(...args);
    await db.doc(`users/${uid}`).update({ active: false });
    return result;
  };
  try {
    await assert.rejects(call("coveragePdf", { revision }), { code: "permission-denied" });
  } finally {
    renderer.renderMandatoBriefPdf = original;
    await db.doc(`users/${uid}`).update({ active: true });
  }
  renderer.renderMandatoBriefPdf = async (...args) => {
    const result = await original(...args);
    await scope.update({ consultationRevision: "f".repeat(64) });
    return result;
  };
  try {
    await assert.rejects(
      call("coveragePdf", { revision }),
      (error) => error.details?.reason === "COVERAGE_REVISION_CHANGED",
    );
  } finally {
    renderer.renderMandatoBriefPdf = original;
    await scope.update({ consultationRevision: revision });
  }
  // Failed staging never advances the published pointer.
  const prototype = Object.getPrototypeOf(ref),
    originalSet = prototype.set;
  prototype.set = async function (...args) {
    if (this.path.includes("/coverage/") && this.path.endsWith("/summary"))
      throw Error("synthetic-coverage-write-failed");
    return originalSet.apply(this, args);
  };
  try {
    await assert.rejects(
      stageSavedRevision(scope, unified, [], sources, now.toDate(), undefined, {
        ...coverage,
        compatibility: true,
      }),
      /synthetic-coverage-write-failed/,
    );
  } finally {
    prototype.set = originalSet;
  }
  assert.equal((await scope.get()).get("consultationRevision"), revision);
  // A real materialization keeps institutional amendments outside the individual author prefix.
  for (const source of ["fnas", "transparencia"])
    await monitor
      .collection("sources")
      .doc(source)
      .set({
        source,
        year,
        scope: "a".repeat(64),
        status: source === "fnas" ? "partial" : "ok",
        rows: records.filter((row) => row.source === source),
        checkedAt: now,
        successAt: now,
      });
  await monitor
    .collection("sources")
    .doc("coletivas")
    .set({
      source: "coletivas",
      year,
      scope: "a".repeat(64),
      status: "partial",
      coverageSources: [
        {
          source: "Portal da Transparência",
          status: "pending",
          message: "Fonte respondeu HTTP 500.",
        },
      ],
      rows: [
        {
          amendment: "202671140001",
          year,
          source: "coletivas",
          id: "institutional-link",
          beneficiary: "Ente sintético",
          amount: null,
          payment: false,
          date: "",
          status: "Sem informação",
          detail: "Vínculo institucional",
          rp: "RP7",
          coverageProvider: "Portal da Transparência",
          coverageDetails: [{ source: "Portal da Transparência", status: "pending" }],
        },
      ],
    });
  await require("../lib/amendments").materializeAmendments(
    f.tenant,
    { year, authorCode, name: owner.name, enabled: true },
    "a".repeat(64),
    "coverage-test",
  );
  const originalFetch = global.fetch;
  let externalCalls = 0;
  global.fetch = async () => {
    externalCalls++;
    throw Error("External collection forbidden in coverage reads");
  };
  try {
    const institutional = await call("coveragePage", { filter: { type: "collective" } });
    assert.equal(institutional.readMode, "materialized");
    assert.equal(institutional.total, 1);
    assert.equal(institutional.items[0].amendment, "202671140001");
    assert.equal(institutional.items[0].type, "collective");
    const complete = await call("coveragePdf", { revision: institutional.revision });
    require("node:fs").writeFileSync(
      "/tmp/cobertura-emendas-aceite.pdf",
      Buffer.from(complete.base64, "base64"),
    );
  } finally {
    global.fetch = originalFetch;
  }
  assert.equal(externalCalls, 0);
});
