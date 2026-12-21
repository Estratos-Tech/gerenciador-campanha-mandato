const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: "demo-campanha-bb" });
const db = require("firebase-admin/firestore").getFirestore();
const { handleMandatoIntake } = require("../lib/mandato-intake");
after(() => db.terminate());
async function setup(role = "admin") {
  const tenant = randomUUID(),
    uid = randomUUID(),
    branch = randomUUID(),
    tokenKey = randomBytes(32),
    b = db.batch();
  b.set(db.doc(`tenants/${tenant}`), { status: "active" });
  b.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    role,
    leaderId: branch,
    active: true,
    policyVersion: 1,
    revision: 0,
    profileIds: ["articulacao_territorial"],
    platformRole: "platform_admin",
  });
  b.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  await b.commit();
  const call = (q) =>
      handleMandatoIntake(db, uid, { version: 1, ...q }, { enabled: true, tokenKey }),
    publicCall = (q) =>
      handleMandatoIntake(db, undefined, { version: 1, ...q }, { enabled: true, tokenKey }),
    command = {
      action: "createLink",
      operationId: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    },
    link = await call(command);
  return {
    tenant,
    uid,
    branch,
    tokenKey,
    call,
    publicCall,
    command,
    link,
    capture: (id) => db.doc(`mandatoPolitical/${tenant}/intakeOperators/${uid}/captures/${id}`),
  };
}
const submit = (token) => ({
  action: "submit",
  token,
  submissionId: randomUUID(),
  name: "Pessoa sintética",
  phone: "5500000000000",
  email: "fixture@example.test",
  category: "leadership",
  consentVersion: "intake_v1",
  consents: { service: true, whatsapp: false, email: false },
});
test('Aceite de liderança, atribuição e contagem por link e assessor', async () => {
  const f = await setup();
  const second = await f.call({...f.command, operationId: randomUUID()});
  const q = {...submit(f.link.token), consentVersion: 'intake_v2', details: {officeDeclared: 'community', partyDeclared: 'PSD', uf: 'RO', municipalityCodeDeclared: '1100205', municipalityNameDeclared: 'Porto Velho'}};
  const submitted = await f.publicCall(q);
  const voter = {...submit(second.token), category: 'voter', phone: '5500000000001', email: 'voter@example.test'};
  await f.publicCall(voter);
  const list = await f.call({action: 'listCaptures', linkId: f.link.linkId});
  assert.deepEqual(list.items.map(x => x.id), [q.submissionId]);
  assert.equal((await f.call({action: 'getCapture', captureId: q.submissionId})).details.uf, 'RO');
  const command = {action: 'acceptCapture', captureId: q.submissionId, operationId: randomUUID()};
  const [a,b] = await Promise.all([f.call(command), f.call(command)]);
  assert.deepEqual(a,b);
  const source = await db.doc(`sources/${a.leaderId}`).get();
  assert.equal(source.get('tenantId'), f.tenant);
  const profile = db.doc(`mandatoPolitical/${f.tenant}/leaderProfiles/${a.leaderId}`);
  assert.deepEqual((await profile.get()).get('intakeOrigin'), {captureId: q.submissionId, linkId: f.link.linkId, issuerUid: f.uid});
  assert.equal((await f.call({action:'listCaptures', category:'leadership', pendingOnly:true})).items.length, 0);
  await assert.rejects(f.call({action:'acceptCapture', captureId:voter.submissionId, operationId:randomUUID()}), {code:'failed-precondition'});
  const counts = (await f.call({action:'listLinks'})).items.find(x => x.linkId === f.link.linkId);
  assert.deepEqual([counts.received, counts.accepted, counts.withdrawn], [1,1,0]);
  const metrics = (await f.call({action:'listAdvisorMetrics'})).items.find(x => x.issuerUid === f.uid);
  assert.deepEqual([metrics.received, metrics.accepted, metrics.withdrawn], [2,1,0]);
  await f.publicCall({action:'withdraw', token:submitted.managementToken});
  assert.equal((await profile.get()).get('intakeReviewRequired'), true);
  assert.equal((await f.capture(q.submissionId).get()).get('details'), null);
  const withdrawn = await f.call({action:'getLink', linkId:f.link.linkId});
  assert.deepEqual([withdrawn.received, withdrawn.accepted, withdrawn.withdrawn], [1,1,1]);
  const other = await setup();
  await assert.rejects(other.call(command), {code:'not-found'});
  assert.equal((await other.call({action:'listAdvisorMetrics'})).items.some(x => x.issuerUid === f.uid), false);
});
test('Aceite completa dados de captura legada e paginação por link mantém o recorte', async () => {
  const f = await setup();
  const q = submit(f.link.token);
  await f.publicCall(q);
  const batch = db.batch();
  const {Timestamp} = require('firebase-admin/firestore');
  for (let i = 0; i < 20; i++) batch.create(f.capture(randomUUID()), {schemaVersion:1, tenantId:f.tenant, issuerUid:f.uid, rootLeaderId:null, linkId:f.link.linkId, name:'Captura sintética', category:'voter', state:'received', createdAt:Timestamp.now()});
  await batch.commit();
  const first = await f.call({action:'listCaptures', linkId:f.link.linkId});
  assert.equal(first.items.length,20);
  const second = await f.call({action:'listCaptures', linkId:f.link.linkId, afterId:first.nextAfterId});
  assert.equal(second.items.length,1);
  assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,21);
  const result = await f.call({action:'acceptCapture', captureId:q.submissionId, operationId:randomUUID(), details:{officeDeclared:'community',uf:'RO',municipalityNameDeclared:'Porto Velho',municipalityCodeDeclared:'1100205'}});
  assert.equal((await db.doc(`mandatoPolitical/${f.tenant}/leaderProfiles/${result.leaderId}`).get()).get('officeDeclared'),'community');
  assert.equal((await f.call({action:'getLink',linkId:f.link.linkId})).received,21);
});
test("C07 QR opaco resolve origem e concilia concorrência sem gravar token ou alterar cadastros legados", async () => {
  const f = await setup(),
    q = submit(f.link.token),
    before = (await db.doc(`users/${f.uid}`).get()).data();
  assert.deepEqual(await f.call(f.command), f.link);
  const form = await f.publicCall({ action: "getPublicForm", token: f.link.token });
  assert.deepEqual(
    Object.keys(form).sort(),
    ["version", "title", "consentPolicy", "identityStatus", "messaging"].sort(),
  );
  const [a, b] = await Promise.all([f.publicCall(q), f.publicCall(q)]);
  assert.deepEqual(a, b);
  const row = (await f.capture(q.submissionId).get()).data();
  assert.equal(row.tenantId, f.tenant);
  assert.equal(row.issuerUid, f.uid);
  assert.equal(row.rootLeaderId, null);
  assert.equal(row.consents.whatsapp, false);
  assert.equal(row.channelOwnership, "unverified");
  assert.ok(row.consentedAt);
  assert.equal(row.state, "received");
  assert.doesNotMatch(JSON.stringify(row), new RegExp(f.link.token + "|" + a.managementToken));
  const list = await f.call({ action: "listCaptures", limit: 1 });
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].phone, undefined);
  assert.equal(list.items[0].email, undefined);
  assert.equal(list.items[0].source, "ADVISOR_CAPABILITY");
  assert.equal(list.items[0].category, "leadership");
  const full = await f.call({ action: "getCapture", captureId: q.submissionId });
  assert.equal(full.phone, q.phone);
  const receipts = await db
    .collection(`mandatoPolitical/${f.tenant}/intakeOperators/${f.uid}/operations`)
    .get();
  assert.doesNotMatch(JSON.stringify(receipts.docs.map((d) => d.data())), new RegExp(f.link.token));
  assert.deepEqual((await db.doc(`users/${f.uid}`).get()).data(), before);
  assert.equal((await db.collection("people").where("tenantId", "==", f.tenant).get()).size, 0);
  assert.equal((await db.collection("sources").where("tenantId", "==", f.tenant).get()).size, 0);
});
test("C07 classifica captura existente de forma idempotente e mantém a fronteira sem criar liderança", async () => {
  const f = await setup(), q = submit(f.link.token), first = await f.publicCall(q);
  const operationId = randomUUID();
  const classified = await f.call({ action: "classifyCapture", captureId: q.submissionId, operationId, category: "voter" });
  assert.equal(classified.category, "voter");
  assert.deepEqual(await f.call({ action: "classifyCapture", captureId: q.submissionId, operationId, category: "voter" }), classified);
  assert.equal((await f.call({ action: "listCaptures" })).items[0].category, "voter");
  assert.equal((await f.call({ action: "getCapture", captureId: q.submissionId })).category, "voter");
  assert.equal((await db.collection("sources").where("tenantId", "==", f.tenant).get()).size, 0);
  assert.equal(typeof first.managementToken, "string");
});
test("C07 captação recusa origem, privilégios, dados não previstos e consentimento incompleto", async () => {
  const f = await setup(),
    q = submit(f.link.token);
  for (const extra of [
    { tenantId: "other" },
    { issuerUid: "other" },
    { leaderId: "other" },
    { role: "admin" },
    { body: "texto livre" },
    { cpf: "sintético" },
    { category: "other" },
    { consents: { service: true } },
    { consents: { service: true, whatsapp: false, email: false, photos: true } },
    { consents: { service: false, whatsapp: false, email: false } },
    { phone: null, email: null },
    { phone: "inválido" },
    { consents: { service: true, whatsapp: true, email: false }, phone: null },
  ])
    await assert.rejects(f.publicCall({ ...q, ...extra }), { code: "invalid-argument" });
  for (const extra of [{ uid: "other" }, { tenantId: "other" }, { rootLeaderId: "other" }])
    await assert.rejects(f.call({ ...f.command, ...extra }), { code: "invalid-argument" });
  await f.publicCall(q);
  await assert.rejects(f.publicCall({ ...q, name: "Outro nome sintético" }), { code: "aborted" });
  await assert.rejects(
    f.call({ ...f.command, expiresAt: new Date(Date.now() + 7200000).toISOString() }),
    { code: "aborted" },
  );
});
test("C07 retirada apaga contato corrente, não reativa no retry e funciona sem feature/chave/emissor ativo", async () => {
  const f = await setup(),
    q = submit(f.link.token),
    result = await f.publicCall(q);
  const withdraw = () =>
    handleMandatoIntake(db, undefined, {
      version: 1,
      action: "withdraw",
      token: result.managementToken,
    });
  await db.doc(`users/${f.uid}`).update({ active: false });
  assert.equal((await withdraw()).status, "withdrawn");
  assert.equal((await withdraw()).status, "withdrawn");
  const row = (await f.capture(q.submissionId).get()).data();
  assert.equal(row.name, null);
  assert.equal(row.phone, null);
  assert.equal(row.email, null);
  assert.equal(row.consents.service, false);
  assert.equal(row.consents.whatsapp, false);
  await db.doc(`users/${f.uid}`).update({ active: true });
  assert.equal((await f.publicCall(q)).status, "withdrawn");
  assert.equal((await f.capture(q.submissionId).get()).get("phone"), null);
  await assert.rejects(f.publicCall({ action: "getPublicForm", token: result.managementToken }), {
    code: "failed-precondition",
  });
  await assert.rejects(
    withdraw().then(() => f.publicCall({ action: "withdraw", token: f.link.token })),
    { code: "failed-precondition" },
  );
});
test("C07 revogação do link, troca de tenant/raiz e grant perdido bloqueiam novos usos e recibos", async () => {
  const f = await setup("leader"),
    q = submit(f.link.token);
  await f.publicCall(q);
  const other = await setup();
  await assert.rejects(other.call({ action: "getCapture", captureId: q.submissionId }), {
    code: "not-found",
  });
  await db.doc(`users/${f.uid}`).update({ leaderId: randomUUID() });
  await assert.rejects(f.publicCall({ action: "getPublicForm", token: f.link.token }), {
    code: "failed-precondition",
  });
  await assert.rejects(f.call({ action: "getCapture", captureId: q.submissionId }), {
    code: "not-found",
  });
  await assert.rejects(f.call({ action: "inspectOperation", operationId: f.command.operationId }), {
    code: "not-found",
  });
  await db.doc(`users/${f.uid}`).update({ leaderId: f.branch, profileIds: ["recepcao"] });
  await assert.rejects(f.publicCall(submit(f.link.token)), { code: "permission-denied" });
  await assert.rejects(f.call({ action: "listCaptures" }), { code: "permission-denied" });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["articulacao_territorial"] });
  const revoke = { action: "revokeLink", operationId: randomUUID(), linkId: f.link.linkId };
  assert.deepEqual(await f.call(revoke), await f.call(revoke));
  await assert.rejects(f.publicCall(submit(f.link.token)), { code: "failed-precondition" });
  await db.doc(`users/${f.uid}`).update({ tenantId: other.tenant });
  await assert.rejects(f.publicCall({ action: "getPublicForm", token: f.link.token }), {
    code: "failed-precondition",
  });
  assert.equal((await f.call({ action: "listCaptures" })).items.length, 0);
});
test("C07 limites cumulativos, paginação e rotação conservam conciliação e não duplicam captação", async () => {
  const f = await setup(),
    a = submit(f.link.token),
    b = { ...submit(f.link.token), phone: "5500000000001", email: "other@example.test" };
  await f.publicCall(a);
  await f.publicCall(b);
  const first = await f.call({ action: "listCaptures", limit: 1 }),
    second = await f.call({ action: "listCaptures", limit: 1, afterId: first.nextAfterId });
  assert.equal(new Set([first.items[0].id, second.items[0].id]).size, 2);
  assert.equal(second.nextAfterId, null);
  await db
    .doc(`mandatoPolitical/${f.tenant}/intakeOperators/${f.uid}/links/${f.link.linkId}`)
    .update({ captureCount: 1000 });
  assert.equal((await f.publicCall(a)).status, "received");
  const extra = submit(f.link.token);
  await assert.rejects(f.publicCall(extra), { code: "resource-exhausted" });
  assert.equal((await f.capture(extra.submissionId).get()).exists, false);
  await assert.rejects(
    handleMandatoIntake(
      db,
      undefined,
      { version: 1, ...a },
      { enabled: true, tokenKey: randomBytes(32) },
    ),
    { code: "failed-precondition" },
  );
  assert.equal(
    (await db.collection(`mandatoPolitical/${f.tenant}/intakeOperators/${f.uid}/captures`).get())
      .size,
    2,
  );
  await assert.rejects(
    handleMandatoIntake(
      db,
      f.uid,
      { version: 1, action: "inspectOperation", operationId: f.command.operationId },
      { enabled: true, tokenKey: randomBytes(32) },
    ),
    { code: "failed-precondition" },
  );
  await db
    .doc(`mandatoPolitical/${f.tenant}/intakeOperators/${f.uid}/limits/links`)
    .set({ day: new Date().toISOString().slice(0, 10), count: 50 });
  await assert.rejects(f.call({ ...f.command, operationId: randomUUID() }), {
    code: "resource-exhausted",
  });
  assert.deepEqual(await f.call(f.command), f.link);
});
test("C07 link vencido ou tenant inativo não recebe cadastro e feature fica fechada por padrão", async () => {
  const f = await setup(),
    { Timestamp } = require("firebase-admin/firestore");
  await db
    .doc(`mandatoPolitical/${f.tenant}/intakeOperators/${f.uid}/links/${f.link.linkId}`)
    .update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  await assert.rejects(f.publicCall(submit(f.link.token)), { code: "failed-precondition" });
  await assert.rejects(
    f.call({ ...f.command, operationId: randomUUID(), expiresAt: "2027-02-30T00:00:00.000Z" }),
    { code: "invalid-argument" },
  );
  await db.doc(`tenants/${f.tenant}`).update({ status: "inactive" });
  await assert.rejects(f.call({ action: "listCaptures" }), { code: "failed-precondition" });
  await assert.rejects(handleMandatoIntake(db, f.uid, { version: 1, action: "listCaptures" }), {
    code: "failed-precondition",
  });
});

test("C07 revoga canal isolado sem cancelar atendimento e o retry não restaura consentimento", async () => {
  const f = await setup(),
    q = { ...submit(f.link.token), consents: { service: true, whatsapp: true, email: true } },
    result = await f.publicCall(q);
  const command = {
    version: 1,
    action: "revokeConsent",
    token: result.managementToken,
    purposes: ["whatsapp"],
  };
  await handleMandatoIntake(db, undefined, command);
  await handleMandatoIntake(db, undefined, command);
  let row = (await f.capture(q.submissionId).get()).data();
  assert.equal(row.state, "received");
  assert.equal(row.consents.service, true);
  assert.equal(row.consents.email, true);
  assert.equal(row.consents.whatsapp, false);
  assert.ok(row.consentRevocations.whatsapp);
  await f.publicCall(q);
  row = (await f.capture(q.submissionId).get()).data();
  assert.equal(row.consents.whatsapp, false);
  for (const purposes of [[], ["service"], ["whatsapp", "whatsapp"], ["photos"]])
    await assert.rejects(handleMandatoIntake(db, undefined, { ...command, purposes }), {
      code: "invalid-argument",
    });
});

test("C07 bloqueia contatos repetidos entre links e categorias, inclusive concorrentes", async () => {
  const f = await setup(),
    otherLink = await f.call({ ...f.command, operationId: randomUUID() }),
    first = submit(f.link.token),
    second = { ...submit(otherLink.token), phone: `+${first.phone}`, email: null, category: "voter" };
  const results = await Promise.allSettled([f.publicCall(first), f.publicCall(second)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.find((r) => r.status === "rejected").reason.code, "already-exists");
  const winner = results[0].status === "fulfilled" ? first : second;
  const receipt = await f.publicCall(winner);
  assert.equal((await f.call({ action: "listCaptures" })).items.length, 1);
  await assert.rejects(f.publicCall({ ...submit(otherLink.token), phone: `+${first.phone}`, email: null }), { code: "already-exists" });
  await f.publicCall({ action: "withdraw", token: receipt.managementToken });
  const newCapture = submit(otherLink.token);
  const newReceipt = await f.publicCall(newCapture);
  await assert.rejects(f.publicCall({ ...submit(f.link.token), phone: null, email: newCapture.email.toUpperCase(), category: "voter" }), { code: "already-exists" });
  assert.equal((await f.publicCall(newCapture)).managementToken, newReceipt.managementToken);
  assert.equal((await f.call({ action: "listCaptures" })).items.filter((r) => r.state === "received").length, 1);
  const foreign = await setup();
  assert.equal((await foreign.publicCall(submit(foreign.link.token))).status, "received");
});
