const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const { initializeApp } = require("firebase-admin/app");
initializeApp({ projectId: "demo-campanha-bb", storageBucket: "other-project.appspot.com" });
const { getFirestore, Timestamp, FieldValue } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoBriefs } = require("../lib/mandato-briefs");
const {
  handleMandatoBriefExports,
  processMandatoBriefExport,
  recoverMandatoBriefExports,
} = require("../lib/mandato-brief-exports");
after(() => db.terminate());
const fixtureJobs = new Set();
async function setup() {
  const tenant = randomUUID(),
    uid = randomUUID(),
    batch = db.batch();
  batch.set(db.doc(`tenants/${tenant}`), {
    status: "active",
    systemMode: "mandate",
    parliamentarian: { source: "camara", id: "99999", name: "Parlamentar Sintético" },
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
  const saved = await handleMandatoBriefs(
    db,
    uid,
    {
      version: 1,
      action: "createReport",
      operationId: randomUUID(),
      config: { kind: "executive", years: [2025, 2026] },
    },
    {
      enabled: true,
      budgetReader: async (_db, _tenant, query) => ({
        records: [],
        query,
        notice: "Retratos sintéticos indisponíveis; ausência não confirma zero.",
      }),
    },
  );
  const objects = new Map();
  let writes = 0,
    signs = 0;
  const store = {
    inspect: async (path) => objects.get(path)?.artifact ?? null,
    put: async (path, bytes, meta) => {
      writes++;
      assert.ok(path.startsWith(`mandato-brief-exports/${tenant}/${uid}/`));
      if (!objects.has(path))
        objects.set(path, {
          bytes,
          artifact: {
            ...meta,
            generation: "12345",
            sha256: createHash("sha256").update(bytes).digest("hex"),
            size: bytes.length,
          },
        });
      return objects.get(path).artifact;
    },
    sign: async (path, generation, expiresAt, filename, mime) => {
      signs++;
      assert.equal(generation, "12345");
      assert.ok(expiresAt - Date.now() <= 60000);
      assert.ok(filename.endsWith(path.slice(path.lastIndexOf("."))));
      assert.ok(mime);
      return `https://storage.example.test/${path}?fixture=temporary`;
    },
  };
  const call = async (q) => {
    const result = await handleMandatoBriefExports(db, uid, { version: 1, ...q }, true, store);
    if (q.action === "createExport") fixtureJobs.add(result.jobId);
    return result;
  };
  const create = {
    action: "createExport",
    operationId: randomUUID(),
    reportId: saved.reportId,
    format: "txt",
  };
  const run = (jobId, extra = {}) =>
    processMandatoBriefExport(db, jobId, true, { store, ...extra });
  return {
    tenant,
    uid,
    reportId: saved.reportId,
    store,
    objects,
    call,
    create,
    run,
    counts: () => ({ writes, signs }),
    job: (id) => db.doc(`mandatoBriefExportJobs/${id}`),
    source: db.doc(`mandatoBriefs/${tenant}/operators/${uid}/reports/${saved.reportId}`),
  };
}
test("C09 exportação assíncrona concilia criação e somente o próprio operador consulta", async () => {
  const f = await setup(),
    [a, b] = await Promise.all([f.call(f.create), f.call(f.create)]);
  assert.deepEqual(a, b);
  assert.equal(a.state, "queued");
  assert.equal(f.counts().writes, 0);
  assert.deepEqual(
    await f.call({ action: "inspectExportOperation", operationId: f.create.operationId }),
    a,
  );
  assert.equal(
    (await f.call({ action: "inspectExportOperation", operationId: randomUUID() })).state,
    "unknown",
  );
  await assert.rejects(f.call({ ...f.create, format: "json" }), { code: "aborted" });
  for (const extra of [
    { tenantId: "other" },
    { uid: "other" },
    { path: "arbitrary" },
    { format: "html" },
  ])
    await assert.rejects(f.call({ ...f.create, ...extra }), { code: "invalid-argument" });
  const other = await setup();
  await assert.rejects(other.call({ action: "getExport", jobId: a.jobId }), { code: "not-found" });
  await assert.rejects(other.call({ ...f.create, operationId: randomUUID() }), {
    code: "not-found",
  });
  await assert.rejects(handleMandatoBriefExports(db, f.uid, { version: 1, ...f.create }), {
    code: "failed-precondition",
  });
});
test("C09 arquivo privado imutável, estado conciliado e link temporário sem URL persistida", async () => {
  const f = await setup(),
    j = await f.call(f.create);
  assert.equal((await f.run(j.jobId)).state, "completed");
  assert.equal((await f.run(j.jobId)).state, "completed");
  assert.equal(f.counts().writes, 1);
  const status = await f.call({ action: "getExport", jobId: j.jobId });
  assert.equal(status.state, "completed");
  assert.equal(status.file.sourceContentHash, (await f.source.get()).get("contentHash"));
  const download = await f.call({ action: "getExportDownload", jobId: j.jobId });
  assert.equal(download.sha256, status.file.sha256);
  assert.ok(download.url.startsWith("https://storage.example.test/"));
  const saved = (await f.job(j.jobId).get()).data();
  assert.equal(saved.url, undefined);
  assert.equal(saved.artifact.url, undefined);
  assert.equal(saved.artifact.path, undefined);
  assert.match([...f.objects.values()][0].bytes.toString("utf8"), /ausência não confirma zero/);
  await db.doc(`users/${f.uid}`).update({ profileIds: ["gestor_gabinete"] });
  await assert.rejects(f.call({ action: "getExportDownload", jobId: j.jobId }), {
    code: "permission-denied",
  });
  assert.equal(f.counts().signs, 1);
});
test("C09 fonte/geração reais do PDF podem ser processadas fora da chamada interativa", async () => {
  const f = await setup(),
    j = await f.call({ ...f.create, format: "pdf" });
  assert.equal((await f.run(j.jobId)).state, "completed");
  const status = await f.call({ action: "getExport", jobId: j.jobId }),
    object = [...f.objects.values()][0];
  assert.equal(status.file.mime, "application/pdf");
  assert.ok(status.file.pages > 0);
  assert.ok(object.bytes.subarray(0, 5).equals(Buffer.from("%PDF-")));
  assert.equal(status.file.sha256, createHash("sha256").update(object.bytes).digest("hex"));
});
test("C09 lease e retomada após upload evitam publicação duplicada e rerenderização", async () => {
  const f = await setup(),
    j = await f.call(f.create),
    put = f.store.put;
  let started, release;
  const waiting = new Promise((resolve) => {
    started = resolve;
  });
  f.store.put = async (...args) => {
    started();
    await new Promise((resolve) => {
      release = resolve;
    });
    return put(...args);
  };
  const running = f.run(j.jobId);
  await waiting;
  await assert.rejects(f.run(j.jobId), { code: "aborted" });
  release();
  assert.equal((await running).state, "completed");
  await f.job(j.jobId).update({
    state: "processing",
    attempts: 1,
    lease: { token: "interrupted", until: Timestamp.fromMillis(0) },
    nextAttemptAt: Timestamp.fromMillis(0),
    artifact: FieldValue.delete(),
  });
  assert.equal(
    (
      await f.run(j.jobId, {
        render: async () => {
          throw Error("Não deve renderizar novamente");
        },
      })
    ).state,
    "completed",
  );
  assert.equal(f.counts().writes, 1);
});
test("C09 cancelamento durante upload impede publicar arquivo e assinatura tardia é retida", async () => {
  const f = await setup(),
    j = await f.call(f.create),
    put = f.store.put;
  let started, release;
  const waiting = new Promise((resolve) => {
    started = resolve;
  });
  f.store.put = async (...args) => {
    started();
    await new Promise((resolve) => {
      release = resolve;
    });
    return put(...args);
  };
  const running = f.run(j.jobId);
  await waiting;
  assert.equal((await f.call({ action: "cancelExport", jobId: j.jobId })).state, "cancelled");
  release();
  assert.equal((await running).state, "cancelled");
  assert.equal((await f.job(j.jobId).get()).get("artifact"), undefined);
  const second = await f.call({ ...f.create, operationId: randomUUID() });
  f.store.put = put;
  await f.run(second.jobId);
  f.store.sign = async () => {
    await f.call({ action: "cancelExport", jobId: second.jobId });
    return "https://storage.example.test/withheld";
  };
  await assert.rejects(f.call({ action: "getExportDownload", jobId: second.jobId }), {
    code: "failed-precondition",
  });
});
test("C09 revogação no upload ou assinatura e mudança de tenant não publicam dados", async () => {
  const f = await setup(),
    j = await f.call(f.create),
    put = f.store.put;
  f.store.put = async (...args) => {
    const result = await put(...args);
    await db.doc(`users/${f.uid}`).update({ active: false });
    return result;
  };
  assert.equal((await f.run(j.jobId)).state, "cancelled");
  assert.equal((await f.job(j.jobId).get()).get("artifact"), undefined);
  await db.doc(`users/${f.uid}`).update({ active: true });
  f.store.put = put;
  const next = await f.call({ ...f.create, operationId: randomUUID() });
  await f.run(next.jobId);
  f.store.sign = async () => {
    await db.doc(`users/${f.uid}`).update({ active: false });
    return "https://storage.example.test/withheld";
  };
  await assert.rejects(f.call({ action: "getExportDownload", jobId: next.jobId }), {
    code: "failed-precondition",
  });
  const moved = await setup(),
    other = await setup(),
    pending = await moved.call(moved.create);
  await db.doc(`users/${moved.uid}`).update({ tenantId: other.tenant });
  // Even a same-ID report copied by the fixture to the destination cannot redirect an old job.
  const old = (await moved.source.get()).data();
  await db
    .doc(`mandatoBriefs/${other.tenant}/operators/${moved.uid}/reports/${moved.reportId}`)
    .set({ ...old, tenantId: other.tenant });
  assert.equal((await moved.run(pending.jobId)).state, "cancelled");
  assert.equal(moved.counts().writes, 0);
});
test("C09 conteúdo alterado, arquivo alheio e validade expirada não viram download válido", async () => {
  const f = await setup(),
    j = await f.call(f.create);
  await f.source.update({ contentHash: "e".repeat(64) });
  assert.equal((await f.run(j.jobId)).state, "cancelled");
  assert.equal(f.counts().writes, 0);
  const bad = await setup(),
    b = await bad.call(bad.create),
    put = bad.store.put;
  bad.store.put = async (...args) => ({
    ...(await put(...args)),
    sourceContentHash: "e".repeat(64),
  });
  assert.equal((await bad.run(b.jobId)).state, "cancelled");
  assert.equal((await bad.job(b.jobId).get()).get("artifact"), undefined);
  const expired = await setup(),
    e = await expired.call(expired.create);
  await expired.run(e.jobId);
  await expired
    .job(e.jobId)
    .update({ createdAt: Timestamp.fromMillis(1), expiresAt: Timestamp.fromMillis(2) });
  assert.equal((await expired.call({ action: "getExport", jobId: e.jobId })).state, "expired");
  await assert.rejects(expired.call({ action: "getExportDownload", jobId: e.jobId }), {
    code: "failed-precondition",
  });
  assert.equal(expired.counts().signs, 0);
});
test("C09 falha transitória tem backoff e três tentativas, sem copiar erro sensível", async () => {
  const f = await setup(),
    j = await f.call(f.create);
  f.store.inspect = async () => {
    throw Error("PRIVATE PROVIDER DETAIL");
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    await f.job(j.jobId).update({ nextAttemptAt: Timestamp.fromMillis(0) });
    if (attempt < 3) await assert.rejects(f.run(j.jobId), { code: "unavailable" });
    else assert.equal((await f.run(j.jobId)).state, "failed");
    const saved = (await f.job(j.jobId).get()).data();
    assert.equal(saved.attempts, attempt);
    assert.doesNotMatch(JSON.stringify(saved), /PRIVATE PROVIDER DETAIL/);
  }
  assert.equal((await f.run(j.jobId)).state, "failed");
});
test("C09 recuperação periódica retoma fila e lease vencido sem tocar jobs futuros", async () => {
  const f = await setup(),
    a = await f.call(f.create),
    b = await f.call({ ...f.create, operationId: randomUUID(), format: "json" }),
    future = await f.call({ ...f.create, operationId: randomUUID() });
  await f.job(a.jobId).update({ nextAttemptAt: Timestamp.fromMillis(0) });
  await f.job(b.jobId).update({
    state: "processing",
    attempts: 1,
    lease: { token: "expired", until: Timestamp.fromMillis(0) },
    nextAttemptAt: Timestamp.fromMillis(0),
  });
  await f.job(future.jobId).update({ nextAttemptAt: Timestamp.fromMillis(Date.now() + 3600000) });
  // Only this file's own fixtures are moved out of the recovery window.
  for (const id of fixtureJobs)
    if (![a.jobId, b.jobId, future.jobId].includes(id))
      await db
        .doc(`mandatoBriefExportJobs/${id}`)
        .update({ nextAttemptAt: Timestamp.fromMillis(Date.now() + 3600000) });
  const result = await recoverMandatoBriefExports(db, true, { store: f.store });
  assert.equal(result.completed, 2);
  assert.equal((await f.job(a.jobId).get()).get("state"), "completed");
  assert.equal((await f.job(b.jobId).get()).get("state"), "completed");
  assert.equal((await f.job(future.jobId).get()).get("state"), "queued");
});
test("C09 adaptador real recusa bucket de outro ambiente antes de acessar objetos", async () => {
  const f = await setup(),
    j = await f.call(f.create);
  assert.equal((await processMandatoBriefExport(db, j.jobId, true)).state, "cancelled");
  assert.equal((await f.job(j.jobId).get()).get("artifact"), undefined);
});
