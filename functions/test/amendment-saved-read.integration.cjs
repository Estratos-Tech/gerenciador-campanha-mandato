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
  handleAmendments,
} = require("../lib/amendments");
const {
  readScope,
  readSavedDetail,
  searchSaved,
  searchFilters,
  savedOrders,
} = require("../lib/amendment-saved-read");
const {
  savedAnswer,
  savedQuestion,
} = require("../lib/whatsapp-saved-amendment");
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
        auth: { uid: userId },
        data: { tenantId: tenant, action, ...fields },
      });
    assert.deepEqual((await call("context", { savedOnly: true })).years, [
      year,
    ]);
    assert.deepEqual(
      (await call("trackedList", { savedOnly: true })).items,
      [],
    );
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
  await materializeAmendments(tenant, config, sourceScope, "test");
  assert.equal((await ref.get()).get("consultationRevision"), later.revision);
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
