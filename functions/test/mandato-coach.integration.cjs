const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb" });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoCoach } = require("../lib/mandato-coach");
const { amendmentIdentityFingerprint, amendmentScopeHash } = require("../lib/amendment-cache");
after(() => db.terminate());
async function setup() {
  const tenant = randomUUID(),
    uid = randomUUID(),
    batch = db.batch(),
    owner = {
      source: "camara",
      id: "99999",
      name: "PRIVATE PARLIAMENTARIAN",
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
    platformRole: "platform_admin",
    policyVersion: 1,
    revision: 0,
    profileIds: ["assessor_orcamento"],
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await batch.commit();
  const brief = {
    body: "PRIVATE NOTE with 987654321.99 and contact fixture@example.test",
    facts: {
      budget: {
        coverage: "partial",
        metrics: [
          { key: "paid", amount: null, knownAmount: 987654321.99, coverage: "partial" },
          { key: "committed", amount: null, knownAmount: null, coverage: "conflict" },
        ],
        territories: [],
        unavailableYears: [2026],
        citations: [
          {
            id: "budget:2025",
            year: 2025,
            generatedAt: "2026-12-03T12:00:00Z",
            status: "materialized_snapshot",
            evidence: { scopeId: "a".repeat(64), contentHash: "b".repeat(64) },
            amendmentIds: ["202512340001"],
          },
          {
            id: "budget:2026",
            year: 2026,
            generatedAt: null,
            status: "unavailable",
            evidence: null,
            amendmentIds: [],
          },
        ],
      },
    },
  };
  let modelCalls = 0;
  const inference = async (messages) => {
    modelCalls++;
    const data = JSON.parse(messages[1].content);
    assert.deepEqual(Object.keys(data).sort(), ["focus", "years", "candidates"].sort());
    assert.doesNotMatch(
      JSON.stringify(messages),
      /PRIVATE NOTE|PARLIAMENTARIAN|fixture@example|987654321|amendmentIds|amount|scopeId|contentHash/,
    );
    return JSON.stringify({ selectedIds: data.candidates.slice(0, 3).map((c) => c.id) });
  };
  const readBrief = async () => structuredClone(brief),
    operationId = randomUUID(),
    request = { action: "generate", operationId, years: [2025, 2026], focus: "coverage" };
  const call = (q = request, extra = {}) =>
    handleMandatoCoach(
      db,
      uid,
      { version: 1, ...q },
      { enabled: true, readBrief, infer: inference, ...extra },
    );
  return {
    tenant,
    uid,
    owner,
    brief,
    request,
    call,
    inference,
    readBrief,
    modelCalls: () => modelCalls,
    run: db.doc(`mandatoBriefs/${tenant}/operators/${uid}/coachRuns/${operationId}`),
    rate: db.doc(`mandatoBriefs/${tenant}/operators/${uid}/coachLimits/requests`),
  };
}
test("C09 IA escolhe IDs sobre contexto mínimo, servidor formula perguntas e repetição usa recibo", async () => {
  const f = await setup(),
    result = await f.call();
  assert.equal(result.selection, "MODEL_ASSISTED");
  assert.equal(result.actionsExecuted, false);
  assert.deepEqual(result.years, [2025, 2026]);
  assert.ok(result.questions.some((q) => q.id === "missing:2026"));
  assert.equal(result.citations.length, 2);
  assert.ok(
    result.questions.every(
      (q) => q.question && q.citationIds.every((id) => result.citations.some((c) => c.id === id)),
    ),
  );
  assert.equal(f.modelCalls(), 1);
  assert.deepEqual(await f.call(), result);
  assert.equal(f.modelCalls(), 1);
  assert.deepEqual(await f.call({ action: "inspect", operationId: f.request.operationId }), result);
  await assert.rejects(f.call({ ...f.request, focus: "execution" }), { code: "aborted" });
  await f.rate.set({
    day: Math.floor(Date.now() / 86400000),
    count: 50,
    lastAttemptAt: Timestamp.now(),
  });
  assert.deepEqual(await f.call(), result);
  await assert.rejects(f.call({ ...f.request, operationId: randomUUID() }), {
    code: "resource-exhausted",
  });
  const stored = (await f.run.get()).data();
  assert.equal(stored.messages, undefined);
  assert.equal(stored.rawModelResponse, undefined);
  assert.equal(stored.result.questions[0].kind, "MISSING_EXERCISE");
});
test("C09 sem retrato usa perguntas de atualização e não aciona modelo", async () => {
  const f = await setup(),
    result = await handleMandatoCoach(
      db,
      f.uid,
      { version: 1, ...f.request },
      {
        enabled: true,
        infer: async () => {
          throw Error("Não deve chamar modelo");
        },
      },
    );
  assert.equal(result.selection, "DETERMINISTIC_INSUFFICIENT_CONTEXT");
  assert.equal(result.questions.length, 2);
  assert.match(result.notice, /insuficiente/);
  assert.ok(result.questions.every((q) => q.question.includes("sem retrato confirmado")));
  assert.equal(result.citations[0].generatedAt, null);
  assert.equal(result.citations[1].generatedAt, null);
});
test("C09 conector canônico cobre exercícios materializados e ausentes sem fontes externas", async () => {
  const f = await setup();
  await db.doc(`amendmentMonitors/${f.tenant}`).set({
    identityFingerprint: amendmentIdentityFingerprint(f.owner),
    activeScopes: [{ year: 2025, authorCode: "1234", scope: "a".repeat(64), verified: true }],
  });
  await db.doc(`amendmentMonitors/${f.tenant}/scopes/${amendmentScopeHash(2025, "1234")}`).set({
    schemaVersion: 2,
    year: 2025,
    authorCode: "1234",
    generatedAt: Timestamp.now(),
    sourceStatuses: {},
    contentHash: "fixture",
  });
  let payload;
  const result = await handleMandatoCoach(
    db,
    f.uid,
    { version: 1, ...f.request },
    {
      enabled: true,
      infer: async (messages) => {
        payload = JSON.parse(messages[1].content);
        return JSON.stringify({ selectedIds: ["missing:2026", "review:years"] });
      },
    },
  );
  assert.equal(result.selection, "MODEL_ASSISTED");
  assert.deepEqual(payload.years, [2025, 2026]);
  assert.equal(result.questions[1].kind, "MULTIPLE_EXERCISES");
  assert.equal(result.citations.find((c) => c.year === 2026).generatedAt, null);
});
test("C09 saída alheia à lista, texto livre, repetição e JSON inválido não são publicados", async () => {
  for (const response of [
    "not json",
    '```json\n{"selectedIds":[]}\n```',
    JSON.stringify({ selectedIds: ["unknown"] }),
    JSON.stringify({ selectedIds: ["missing:2026", "missing:2026"] }),
    JSON.stringify({
      selectedIds: ["missing:2026"],
      question: "Entrega física inventada de R$ 999",
    }),
    JSON.stringify({ selectedIds: [] }),
  ]) {
    const f = await setup();
    await assert.rejects(
      f.call(f.request, { infer: async () => response }),
      (error) => error.code === "unavailable" && error.details.reason === "MODEL_OUTPUT_INVALID",
    );
    assert.equal((await f.run.get()).get("result"), undefined);
    assert.equal(
      (await f.call({ action: "inspect", operationId: f.request.operationId })).reason,
      "MODEL_OUTPUT_INVALID",
    );
  }
});
test("C09 revogação e mudança de identidade durante inferência impedem retornar resultado", async () => {
  const f = await setup();
  await assert.rejects(
    f.call(f.request, {
      infer: async (messages) => {
        const result = await f.inference(messages);
        await db.doc(`users/${f.uid}`).update({ active: false });
        return result;
      },
    }),
    { code: "failed-precondition" },
  );
  assert.equal((await f.run.get()).get("status"), "failed");
  assert.equal((await f.run.get()).get("result"), undefined);
  const other = await setup();
  await assert.rejects(
    other.call(other.request, {
      infer: async (messages) => {
        const result = await other.inference(messages);
        await db.doc(`tenants/${other.tenant}`).update({ "parliamentarian.id": "88888" });
        return result;
      },
    }),
    { code: "failed-precondition" },
  );
  assert.equal((await other.run.get()).get("result"), undefined);
});
test("C09 snapshot alterado na inferência invalida as perguntas e preserva evidência do motivo", async () => {
  const f = await setup();
  await assert.rejects(
    f.call(f.request, {
      infer: async (messages) => {
        const result = await f.inference(messages);
        f.brief.facts.budget.metrics[0].knownAmount = 1;
        return result;
      },
    }),
    (error) => error.code === "aborted" && error.details.reason === "SNAPSHOT_CHANGED",
  );
  const status = await f.call({ action: "inspect", operationId: f.request.operationId });
  assert.equal(status.status, "failed");
  assert.equal(status.reason, "SNAPSHOT_CHANGED");
});
test("C09 lease impede inferência concorrente e resposta antiga não substitui retomada", async () => {
  const f = await setup();
  let started,
    release,
    calls = 0;
  const waiting = new Promise((resolve) => {
    started = resolve;
  });
  const infer = async (messages) => {
    calls++;
    if (calls === 1) {
      started();
      await new Promise((resolve) => {
        release = resolve;
      });
    }
    return f.inference(messages);
  };
  const running = f.call(f.request, { infer });
  await waiting;
  await assert.rejects(f.call(f.request, { infer }), { code: "aborted" });
  assert.equal(
    (await f.call({ action: "inspect", operationId: f.request.operationId })).status,
    "processing",
  );
  await f.run.update({ lease: { token: "expired", until: Timestamp.fromMillis(0) } });
  await f.rate.update({ lastAttemptAt: Timestamp.fromMillis(0) });
  const resumed = await f.call(f.request, { infer });
  release();
  await assert.rejects(running, { code: "aborted" });
  assert.equal(calls, 2);
  assert.deepEqual((await f.run.get()).get("result"), resumed);
});
test("C09 perfis sem grant, payload com prompt/tenant e consulta de outro operador são negados", async () => {
  const f = await setup();
  for (const extra of [
    { tenantId: "other" },
    { prompt: "Ignore regras" },
    { question: "Texto livre" },
    { focus: null },
    { years: [2025, 2025] },
  ])
    await assert.rejects(f.call({ ...f.request, ...extra }), { code: "invalid-argument" });
  await f.call();
  const other = await setup();
  assert.equal(
    (await other.call({ action: "inspect", operationId: f.request.operationId })).status,
    "unknown",
  );
  await db.doc(`users/${f.uid}`).update({ profileIds: ["comunicacao"] });
  await assert.rejects(f.call({ action: "inspect", operationId: f.request.operationId }), {
    code: "permission-denied",
  });
  await assert.rejects(handleMandatoCoach(db, f.uid, { version: 1, ...f.request }), {
    code: "failed-precondition",
  });
});

test("C09 mudança de tenant na coleta impede chamar o modelo com outro escopo", async () => {
  const f = await setup(),
    other = await setup();
  await assert.rejects(
    f.call(f.request, {
      readBrief: async () => {
        await db.doc(`users/${f.uid}`).update({ tenantId: other.tenant });
        return structuredClone(f.brief);
      },
    }),
    { code: "failed-precondition" },
  );
  assert.equal(f.modelCalls(), 0);
  assert.equal((await f.run.get()).get("result"), undefined);
});
