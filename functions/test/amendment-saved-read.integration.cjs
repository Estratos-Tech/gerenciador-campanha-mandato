const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const db = getFirestore();
const {
  materializeAmendments,
  readMaterializedAmendments,
  handleAmendments,
} = require("../lib/amendments");
const {
  readScope,
  readSavedDetail,
  readSavedDashboard,
  readPreviousSiopDashboard,
  readPreviousSiopReferences,
  searchSaved,
  searchFilters,
  savedOrders,
} = require("../lib/amendment-saved-read");
const {
  savedAnswer,
  savedQuestion,
} = require("../lib/whatsapp-saved-amendment");
const {enrichDashboard}=require("../lib/amendment-dashboard-indicators");
const {
  amendmentIdentityFingerprint,
  amendmentScopeHash,
} = require("../lib/amendment-cache");
after(() => db.terminate());

test("publicação, filtro global, compatibilidade e duas OBs sem atribuição à proposta", async () => {
  const tenant = randomUUID(),
    year = 2026,
    code = "202643600009",
    sourceScope = "a".repeat(64);
  const owner = {
    source: "camara",
    id: "99999",
    name: "Autoria de teste",
    budgetAuthorCode: "4360",
  };
  const config = { name: owner.name, authorCode: "4360", year };
  const metadata = {
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [
      { year, authorCode: "4360", verified: true, scope: sourceScope },
    ],
  };
  const monitor = db.doc("amendmentMonitors/" + tenant),
    ref = monitor.collection("scopes").doc(amendmentScopeHash(year, "4360"));
  await monitor.set(metadata);
  await db
    .doc("tenants/" + tenant)
    .set({ status: "active", parliamentarian: owner });
  const evidence = (amendment, id, extra = {}) => ({
    source: "transparencia",
    year,
    amendment,
    id,
    date: "2026-07-22",
    status: "Publicado",
    payment: false,
    amount: null,
    beneficiary: "",
    detail: "",
    ...extra,
  });
  const rows = Array.from({ length: 25 }, (_, i) =>
    evidence("20264360" + String(i + 1).padStart(4, "0"), "row-" + i, {
      beneficiary: "Entidade " + i,
    }),
  );
  const orders = ["2026OB002570", "2026OB004222"];
  for (const order of orders)
    rows.push(
      evidence(code, order, {
        documentCode: "25011000001" + order,
        documentAttribution: "membership_only",
        payment: true,
      }),
    );
  await monitor.collection("sources").doc("transparencia").set({
    source: "transparencia",
    scope: sourceScope,
    year,
    status: "ok",
    rows,
  });
  await materializeAmendments(tenant, config, sourceScope, "test");
  const run = (fn) =>
    db.runTransaction(
      async (tx) => fn(tx, await readScope(tx, monitor, owner, metadata, year)),
      { readOnly: true },
    );
  const first = await run((tx, s) => searchSaved(tx, [s], searchFilters(), 1));
  assert.equal(first.rows.length, 20);
  assert.equal(first.total, 25);
  assert.equal(first.rows[0].raw, undefined);
  const filtered = await run((tx, s) =>
    searchSaved(tx, [s], searchFilters({ query: "Entidade 24" }), 1),
  );
  assert.equal(filtered.matched, 1);
  assert.equal(filtered.rows[0].code, "202643600025");
  const revision = first.rows[0].revision;
  const {compactDashboard} = require("../lib/amendment-dashboard");
  const baseline = await readMaterializedAmendments(tenant, config, 1, false);
  let dashboardReads = 0;
  const dashboard = await run((tx, scope) => readSavedDashboard(new Proxy(tx, {get(target, key) {
    if (key === "get") return async ref => { const value = await target.get(ref); dashboardReads += value.docs ? value.docs.length : 1; return value; };
    if (key === "getAll") return async (...refs) => {dashboardReads += refs.length; return target.getAll(...refs);};
    const value = target[key]; return typeof value === "function" ? value.bind(target) : value;
  }}), scope));
  assert.equal(dashboard.readMode, "materialized");
  assert.equal(dashboard.revision, revision);
  assert.deepEqual(dashboard.rows, []);
  assert.deepEqual(dashboard.executiveSummary, enrichDashboard(compactDashboard(baseline.executiveSummary),dashboard.generatedAt,dashboard.revision,(await ref.get()).get("dashboardObservations")));
  assert.ok(dashboardReads <= 3, `Dashboard leu ${dashboardReads} documentos para 25 emendas`);
  console.log(JSON.stringify({dashboardDocuments: dashboardReads, portfolioDocuments: 25,
    dashboardBytes: Buffer.byteLength(JSON.stringify(dashboard)), previousBytes: Buffer.byteLength(JSON.stringify(baseline))}));

  const timings = {previous: [], materialized: []};
  for (let sample = 0; sample < 5; sample++) {
    let started = performance.now();
    await readMaterializedAmendments(tenant, config, 1, false);
    timings.previous.push(performance.now() - started);
    started = performance.now();
    await run((tx, scope) => readSavedDashboard(tx, scope));
    timings.materialized.push(performance.now() - started);
  }
  const median = values => Number([...values].sort((a, b) => a - b)[2].toFixed(2));
  console.log(JSON.stringify({emulatorReadMedianMs: {previous: median(timings.previous), materialized: median(timings.materialized)}, samples: 5}));
  const detail = await run((tx, s) => readSavedDetail(tx, s, code, revision));
  assert.deepEqual(
    savedOrders(detail.rows).map((o) => [o.number.slice(-12), o.proposals]),
    orders.map((n) => [n, []]),
  );
  const intent = savedQuestion(
    "Quais ordens bancárias aparecem na emenda " + code + "?",
    null,
  );
  const { parseAssistantIntent } = require("../lib/whatsapp-workflow");
  assert.deepEqual(
    parseAssistantIntent(JSON.stringify({ action: "consult", query: intent }), [
      "emendas",
    ]).query,
    intent,
  );
  const answer = await savedAnswer(db, tenant, intent);
  for (const order of orders) assert.equal(answer.split(order).length - 1, 1);
  assert.match(answer, /Proposta sem confirmação individual/);
  const { assistantData } = require("../lib/whatsapp-assistant");
  const auth = require("firebase-admin/auth").getAuth(),
    getUser = auth.getUser;
  const userId = randomUUID(),
    contact = {
      userId,
      tenantId: tenant,
      enabled: true,
      consent: true,
      modules: ["emendas"],
    };
  auth.getUser = async (uid) => ({ uid, disabled: false });
  try {
    const member = db.doc("users/" + userId);
    await member.set({ tenantId: tenant, role: "admin", active: true });
    const call = (action, fields) =>
      handleAmendments({
        auth: { uid: userId, token: {} },
        data: { tenantId: tenant, action, ...fields },
      });
    assert.deepEqual((await call("context", { savedOnly: true })).years, [
      year,
    ]);
    assert.deepEqual(
      (await call("trackedList", { savedOnly: true })).items,
      [],
    );
    const trackReceipt = await call("trackAmendment", {amendment: code, active: true});
    assert.equal(trackReceipt.active, true);
    assert.equal(trackReceipt.revision, 1);
    assert.deepEqual((await call("trackedList", {savedOnly: true})).items, [{amendment: code}]);
    await call("trackAmendment", {amendment: code, active: false});
    assert.deepEqual((await call("trackedList", {savedOnly: true})).items, []);
    // The saved proof must still be valid at the write, after resolving the author.
    const documentPrototype = Object.getPrototypeOf(member), originalGet = documentPrototype.get;
    let revokedProof = false;
    documentPrototype.get = async function (...args) {
      const value = await originalGet.apply(this, args);
      if (!revokedProof && this.path === member.path) {
        revokedProof = true;
        await monitor.update({activeScopes: []});
      }
      return value;
    };
    try {
      await assert.rejects(call("trackAmendment", {amendment: code, active: true}),
        error => error.code === "aborted" && error.details?.reason === "SCOPE_UNAVAILABLE");
    } finally {
      documentPrototype.get = originalGet;
      await monitor.update(metadata);
    }
    assert.equal((await monitor.collection("trackedAmendments").doc(code).get()).get("active"), false);
    const fromCallable = await call("savedDashboard", {filter: {year}});
    assert.equal(fromCallable.readMode, "materialized");
    assert.equal(fromCallable.executiveSummary.amendments, 25);
    await assert.rejects(call("savedDashboard", {tenantId: randomUUID(), filter: {year}}), {code: "permission-denied"});
    await assert.rejects(call("savedDashboard", {filter: {year: "2026"}}), {code: "invalid-argument"});
    const header = ref.collection("consultations").doc(revision).collection("dashboard").doc("summary");
    const savedHeader = (await header.get()).data();
    await header.delete();
    const oldDashboard = await call("savedDashboard", {filter: {year}});
    assert.equal(oldDashboard.readMode, "compatibility");
    assert.deepEqual(oldDashboard.executiveSummary, enrichDashboard(compactDashboard(baseline.executiveSummary),oldDashboard.generatedAt,oldDashboard.revision,(await ref.get()).get("dashboardObservations")));
    await header.set(savedHeader);
    const page = await call("searchSummaries", { years: [year] });
    assert.equal(page.rows.length, 20);
    assert.equal(
      (
        await call("savedDetail", {
          amendment: code,
          filter: { year },
          revision,
        })
      ).row.amendment,
      code,
    );
    await assert.rejects(
      call("searchSummaries", { tenantId: randomUUID(), years: [year] }),
      { code: "permission-denied" },
    );
    assert.equal(
      (await assistantData(contact, "emendas", intent)).savedText,
      answer,
    );
    await assert.rejects(
      assistantData({ ...contact, tenantId: randomUUID() }, "emendas", intent),
    );
    await member.update({ active: false });
    await assert.rejects(call("savedDashboard", {filter: {year}}), {code: "permission-denied"});
    await assert.rejects(
      call("savedDetail", { amendment: code, filter: { year }, revision }),
      { code: "permission-denied" },
    );
    await assert.rejects(assistantData(contact, "emendas", intent));
  } finally {
    auth.getUser = getUser;
  }
  const follow = savedQuestion(
    "Qual proposta recebeu a ordem 2026OB004222?",
    intent,
  );
  const selected = await savedAnswer(db, tenant, follow);
  assert.ok(selected.includes(orders[1]) && !selected.includes(orders[0]));
  await assert.rejects(
    run((tx, s) => readSavedDetail(tx, s, code, "outra-revisao")),
    { code: "failed-precondition" },
  );
  // A failed staged summary never replaces the published, usable revision.
  await monitor.collection("sources").doc("transparencia").update({rows: [...rows, evidence(code, "failed-summary-write")]});
  const referencePrototype = Object.getPrototypeOf(ref), originalSet = referencePrototype.set;
  referencePrototype.set = function (...args) {
    if (this.path.includes("/dashboardParts/")) return Promise.reject(Error("synthetic-summary-write-failed"));
    return originalSet.apply(this, args);
  };
  try {
    await assert.rejects(materializeAmendments(tenant, config, sourceScope, "test"), /synthetic-summary-write-failed/);
  } finally {
    referencePrototype.set = originalSet;
  }
  assert.equal((await ref.get()).get("consultationRevision"), revision);
  assert.deepEqual((await run((tx, scope) => readSavedDashboard(tx, scope))).executiveSummary, dashboard.executiveSummary);
  await monitor
    .collection("sources")
    .doc("transparencia")
    .update({
      status: "partial",
      rows: rows.filter((r) => r.amendment !== code),
    });
  await materializeAmendments(tenant, config, sourceScope, "test");
  const later = await run((tx, s) => readSavedDetail(tx, s, code));
  assert.notEqual(later.revision, revision);
  const partialDashboard = await run((tx, scope) => readSavedDashboard(tx, scope));
  assert.equal(partialDashboard.revision, later.revision);
  assert.equal(partialDashboard.executiveSummary.scopeComplete, false);
  assert.ok(partialDashboard.executiveSummary.metrics.every(metric => metric.amount === null));
  assert.equal(savedOrders(later.rows).length, 2);
  assert.equal(
    await run((tx) =>
      readScope(tx, monitor, { ...owner, id: "000" }, metadata, year),
    ),
    null,
  );
  await monitor
    .collection("sources")
    .doc("transparencia")
    .update({ status: "error", rows: [] });
  const portraitTime = (await ref.get()).get("generatedAt").toMillis();
  await materializeAmendments(tenant, config, sourceScope, "test", "failed-run");
  assert.equal((await ref.get()).get("consultationRevision"), later.revision);
  assert.equal((await ref.get()).get("generatedAt").toMillis(), portraitTime);
  assert.equal((await ref.get()).get("sourceStatuses.transparencia"), "error");
  assert.deepEqual((await run((tx, scope) => readSavedDashboard(tx, scope))).executiveSummary, partialDashboard.executiveSummary);
  await ref.update({
    consultationRevision: null,
    generatedAt: Timestamp.now(),
  });
  const oldMetadata = {
    activeScopes: [{ year, authorCode: "4360", scope: sourceScope }],
  };
  assert.ok(
    await run((tx) => readScope(tx, monitor, owner, oldMetadata, year)),
  );
  assert.equal(
    await run((tx) => readScope(tx, monitor, owner, oldMetadata, year, true)),
    null,
  );
  const legacy = await run((tx, s) => readSavedDetail(tx, s, code));
  assert.match(legacy.revision, /^legacy-/);
  assert.equal(savedOrders(legacy.rows).length, 2);
});

test("observação financeira é publicada com a revisão e preservada após falha de materialização", async () => {
  const year = Number(new Intl.DateTimeFormat("en-US", {year:"numeric",timeZone:"America/Sao_Paulo"}).format(new Date()));
  const tenant = randomUUID(), code = `${year}43600009`, sourceScope = "c".repeat(64);
  const owner = { source:"camara", id:"99998", name:"Autoria mensal de teste", budgetAuthorCode:"4360" };
  const config = { name:owner.name, year, authorCode:"4360" };
  const metadata = { identityFingerprint:amendmentIdentityFingerprint(owner), activeScopes:[{year,authorCode:"4360",verified:true,scope:sourceScope}] };
  const monitor = db.doc(`amendmentMonitors/${tenant}`), scope = monitor.collection("scopes").doc(amendmentScopeHash(year,"4360"));
  await monitor.set(metadata);
  const raw = {year,amendment:code,beneficiary:"Beneficiário sintético",beneficiaryDocument:"00000000000001",detail:"",date:"",status:"Publicada",amount:null,payment:false};
  await monitor.collection("sources").doc("siop").set({source:"siop",scope:sourceScope,year,status:"ok",successAt:Timestamp.now(),rows:[{...raw,source:"siop",id:"siop",budgetAmount:1000,beneficiaryAmount:1000,budgetProgrammingCode:"p",budgetClassificationCode:"c",budgetUnit:"36901",committed:0}]});
  const portal = monitor.collection("sources").doc("transparencia");
  const portalRow = {...raw,source:"transparencia",id:"portal",committed:500,paid:100,remainsPaid:0};
  await portal.set({source:"transparencia",scope:sourceScope,year,status:"ok",rows:[portalRow]});
  await materializeAmendments(tenant,config,sourceScope,"test");
  const before = (await scope.get()).data();
  assert.equal(before.dashboardObservations.length,1);
  assert.equal(before.dashboardObservations[0].ratePercent,10);
  assert.equal(before.dashboardObservations[0].revision,before.consultationRevision);
  const dashboard = await db.runTransaction(async tx => readSavedDashboard(tx,await readScope(tx,monitor,owner,metadata,year)),{readOnly:true});
  assert.equal(dashboard.executiveSummary.extensions.comparableExecution.retention.ratePercent,80);
  assert.equal(dashboard.executiveSummary.extensions.observedExecution.points.length,1);
  await portal.update({rows:[{...portalRow,paid:200}]});
  const prototype = Object.getPrototypeOf(scope), originalSet = prototype.set;
  prototype.set = async function(...args) {
    if(this.path.startsWith(scope.path+"/consultations/") && this.path.endsWith("/dashboard/summary"))throw Error("synthetic-observation-publication-failed");
    return originalSet.apply(this,args);
  };
  try { await assert.rejects(materializeAmendments(tenant,config,sourceScope,"test"),/synthetic-observation-publication-failed/); }
  finally { prototype.set = originalSet; }
  const after = (await scope.get()).data();
  assert.equal(after.consultationRevision,before.consultationRevision);
  assert.deepEqual(after.dashboardObservations,before.dashboardObservations);
  await monitor.collection("sources").doc("siop").set({source:"siop",scope:sourceScope,year,status:"not_configured",rows:[]});
  await materializeAmendments(tenant,config,sourceScope,"test");
  const recovered = await db.runTransaction(async tx => readPreviousSiopDashboard(tx,await readScope(tx,monitor,owner,metadata,year)),{readOnly:true});
  assert.equal(recovered.readMode,"historical");
  assert.equal(recovered.revision,before.consultationRevision);
  assert.equal(recovered.executiveSummary.metrics.find(metric=>metric.key==='budget').knownAmount,1000);
  assert.equal(recovered.stale,true);
  assert.match(recovered.message,/acesso não utilizado/);
  const references = await db.runTransaction(async tx => readPreviousSiopReferences(tx,await readScope(tx,monitor,owner,metadata,year)),{readOnly:true});
  assert.equal(references.revision,before.consultationRevision);
  assert.equal(references.rows.length,1);
  assert.equal(references.rows[0].source,'siop');
  assert.equal(references.rows[0].amendment,code);
  const {sectorMonitorTargets}=require('../lib/amendments-sector');
  assert.deepEqual(sectorMonitorTargets(references.rows,year)['investsus-fns'].map(target=>target.code),[code]);
  const staleScope = (await scope.get()).data();
  // An older connector may have persisted success without a connectorRunId. It still
  // needs to publish the new observations on a subsequent materialization attempt.
  await monitor.collection("sources").doc("siop").set({source:"siop",scope:sourceScope,year,status:"ok",successAt:Timestamp.now(),rows:references.rows});
  await materializeAmendments(tenant,config,sourceScope,"test","retry-run");
  const repaired = (await scope.get()).data();
  assert.ok(repaired.generatedAt.toMillis()>staleScope.generatedAt.toMillis());
  assert.equal(repaired.sourceStatuses.siop,"ok");
  assert.notEqual(repaired.consultationRevision,staleScope.consultationRevision);
});
