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
const { handleMandatoPoliticalRelations } = require("../lib/mandato-political-relations");
const { handleMandatoPolitical } = require("../lib/mandato-political");
const { amendmentIdentityFingerprint, amendmentScopeHash } = require("../lib/amendment-cache");
after(() => db.terminate());
async function setup(profiles = ["articulacao_territorial", "assessor_orcamento"], role = "admin") {
  const tenant = randomUUID(),
    uid = randomUUID(),
    leaderId = randomUUID(),
    branch = randomUUID(),
    eventId = randomUUID();
  const owner = {
      source: "camara",
      id: "99999",
      name: "Parlamentar Sintético",
      budgetAuthorCode: "1234",
    },
    amendment = "202612340001",
    batch = db.batch();
  batch.set(db.doc(`tenants/${tenant}`), {
    status: "active",
    systemMode: "mandate",
    parliamentarian: owner,
  });
  batch.set(db.doc(`users/${uid}`), {
    tenantId: tenant,
    active: true,
    role,
    leaderId: branch,
    platformRole: "platform_admin",
    policyVersion: 1,
    revision: 0,
    profileIds: profiles,
  });
  batch.set(db.doc(`mandatoGovernance/${tenant}`), {
    policyVersion: 1,
    state: "ready",
    managerCount: 1,
    revision: 0,
  });
  batch.set(db.doc(`sources/${leaderId}`), {
    tenantId: tenant,
    rootLeaderId: branch,
    type: "leader",
    name: "Liderança Sintética",
    active: true,
    phone: "5500000000000",
    cpf: "PRIVATE-FIXTURE",
  });
  batch.set(db.doc(`mandatoEvents/${tenant}/events/${eventId}`), {
    schemaVersion: 1,
    rootLeaderId: branch,
    title: "Evento sintético",
    startsAt: "2026-12-03T12:00:00Z",
    revision: 1,
    registrationCount: 0,
    checkInCount: 0,
  });
  batch.set(db.doc(`amendmentMonitors/${tenant}`), {
    identityFingerprint: amendmentIdentityFingerprint(owner),
    activeScopes: [{ year: 2026, authorCode: "1234", verified: true, scope: "a".repeat(64) }],
  });
  const scope = db.doc(`amendmentMonitors/${tenant}/scopes/${amendmentScopeHash(2026, "1234")}`);
  batch.set(scope, {
    schemaVersion: 2,
    year: 2026,
    authorCode: "1234",
    generatedAt: Timestamp.now(),
  });
  batch.set(scope.collection("amendments").doc(amendment), {
    active: true,
    amendment,
    row: { amendment, paid: 999999 },
  });
  await batch.commit();
  const call = (q) => handleMandatoPoliticalRelations(db, uid, { version: 1, ...q }, true);
  const visit = {
    action: "saveVisit",
    leaderId,
    visitId: randomUUID(),
    operationId: randomUUID(),
    expectedRevision: 0,
    fields: {
      subject: "Visita sintética",
      body: "Registro interno sintético.",
      date: "2026-12-03",
      status: "recorded",
    },
  };
  const demand = {
    action: "saveDemand",
    leaderId,
    demandId: randomUUID(),
    operationId: randomUUID(),
    expectedRevision: 0,
    fields: {
      subject: "Demanda sintética",
      body: "Registro reservado sintético.",
      dueOn: null,
      status: "open",
    },
  };
  return {
    tenant,
    uid,
    leaderId,
    branch,
    eventId,
    owner,
    amendment,
    scope,
    call,
    visit,
    demand,
    profile: db.doc(`mandatoPolitical/${tenant}/leaderProfiles/${leaderId}`),
  };
}
test("C07 visitas/demandas têm revisão compartilhada, versões e recibos sem duplicação", async () => {
  const f = await setup(),
    [a, b] = await Promise.all([f.call(f.visit), f.call(f.visit)]);
  assert.deepEqual(a, b);
  assert.equal(a.revision, 1);
  const get = await f.call({ action: "getVisit", leaderId: f.leaderId, visitId: f.visit.visitId });
  assert.equal(get.provenance, "CABINET_DECLARATION");
  assert.equal(get.officialConfirmation, null);
  assert.equal(get.phone, undefined);
  await f.call({ ...f.demand, expectedRevision: 1 });
  const close = await f.call({
    ...f.demand,
    expectedRevision: 2,
    operationId: randomUUID(),
    fields: {
      ...f.demand.fields,
      status: "closed",
      resolution: "Encerramento administrativo sintético.",
    },
  });
  assert.equal(close.revision, 3);
  const versions = await f.call({
    action: "listRecordVersions",
    leaderId: f.leaderId,
    kind: "demand",
    recordId: f.demand.demandId,
    limit: 1,
  });
  assert.equal(versions.items[0].fields.status, "closed");
  assert.equal(versions.nextBeforeRevision, 3);
  const old = await f.call({
    action: "listRecordVersions",
    leaderId: f.leaderId,
    kind: "demand",
    recordId: f.demand.demandId,
    beforeRevision: 3,
  });
  assert.equal(old.items[0].fields.status, "open");
  assert.equal(old.nextBeforeRevision, null);
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: f.visit.operationId }),
    a,
  );
  await assert.rejects(f.call({ ...f.visit, operationId: randomUUID() }), { code: "aborted" });
  await assert.rejects(
    f.call({ ...f.visit, fields: { ...f.visit.fields, body: "Outro conteúdo" } }),
    { code: "aborted" },
  );
  const raw = (await db.collection(`mandatoPolitical/${f.tenant}/audit`).get()).docs.map((d) =>
    d.data(),
  );
  assert.doesNotMatch(
    JSON.stringify(raw),
    /Registro reservado|Registro interno|Encerramento administrativo/,
  );
});
test("C07 vínculos de evento e emenda são manuais e não alteram os módulos de origem", async () => {
  const f = await setup(),
    event = await f.call({
      action: "linkEvent",
      leaderId: f.leaderId,
      eventId: f.eventId,
      operationId: randomUUID(),
      expectedRevision: 0,
    });
  const amendment = await f.call({
    action: "linkAmendment",
    leaderId: f.leaderId,
    year: 2026,
    amendment: f.amendment,
    operationId: randomUUID(),
    expectedRevision: 1,
  });
  const e = await f.call({
    action: "getRelation",
    leaderId: f.leaderId,
    relationId: event.resourceId,
  });
  assert.equal(e.target.id, f.eventId);
  assert.equal(e.officialConfirmation, null);
  const a = await f.call({
    action: "getRelation",
    leaderId: f.leaderId,
    relationId: amendment.resourceId,
  });
  assert.equal(a.target.amendment, f.amendment);
  assert.equal(a.target.financialDataIncluded, false);
  assert.equal(a.target.paid, undefined);
  assert.equal(
    (await db.doc(`mandatoEvents/${f.tenant}/events/${f.eventId}`).get()).get("checkInCount"),
    0,
  );
  assert.equal(
    (await f.scope.collection("amendments").doc(f.amendment).get()).get("row.paid"),
    999999,
  );
  const unlinkAmendment = {
    action: "unlinkRelation", leaderId: f.leaderId, relationId: amendment.resourceId,
    operationId: randomUUID(), expectedRevision: 2,
  };
  await db.doc(`users/${f.uid}`).update({ profileIds: ["articulacao_territorial"] });
  await assert.rejects(f.call(unlinkAmendment), { code: "permission-denied" });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["articulacao_territorial", "assessor_orcamento"] });
  assert.equal((await f.call({ action: "getRelation", leaderId: f.leaderId, relationId: amendment.resourceId })).active, true);
  await f.call({
    action: "unlinkRelation",
    leaderId: f.leaderId,
    relationId: event.resourceId,
    operationId: randomUUID(),
    expectedRevision: 2,
  });
  const inactive = await f.call({
    action: "getRelation",
    leaderId: f.leaderId,
    relationId: event.resourceId,
  });
  assert.equal(inactive.active, false);
  assert.equal(inactive.targetState, "unlinked");
  assert.equal(
    (await f.call({ action: "listRelations", leaderId: f.leaderId, kind: "event" })).items.length,
    0,
  );
  assert.equal(
    (await f.call({ action: "listRelations", leaderId: f.leaderId, kind: "event", active: false }))
      .items.length,
    1,
  );
});
test("C07 desvínculo permanece no histórico após vincular novamente", async () => {
  const f = await setup();
  const link = { action: "linkEvent", leaderId: f.leaderId, eventId: f.eventId };
  const first = await f.call({ ...link, operationId: randomUUID(), expectedRevision: 0 });
  await f.call({ action: "unlinkRelation", leaderId: f.leaderId, relationId: first.resourceId, operationId: randomUUID(), expectedRevision: 1 });
  const again = await f.call({ ...link, operationId: randomUUID(), expectedRevision: 2 });
  assert.equal(again.resourceId, first.resourceId);
  const version = await f.call({ action: "listRecordVersions", leaderId: f.leaderId, kind: "relation", recordId: first.resourceId });
  assert.deepEqual(version.items.map(item => item.active), [true, false, true]);
});
test("C07 associação não amplia escopo: alvo movido fica indisponível e dados não vazam", async () => {
  const f = await setup(undefined, "leader"),
    event = await f.call({
      action: "linkEvent",
      leaderId: f.leaderId,
      eventId: f.eventId,
      operationId: randomUUID(),
      expectedRevision: 0,
    });
  await db
    .doc(`mandatoEvents/${f.tenant}/events/${f.eventId}`)
    .update({ rootLeaderId: "other-branch", title: "PRIVATE OTHER BRANCH" });
  const view = await f.call({
    action: "getRelation",
    leaderId: f.leaderId,
    relationId: event.resourceId,
  });
  assert.equal(view.targetState, "unavailable");
  assert.equal(view.target, null);
  assert.doesNotMatch(JSON.stringify(view), /PRIVATE OTHER BRANCH/);
  const list = await f.call({ action: "listRelations", leaderId: f.leaderId, kind: "event" });
  assert.equal(list.items[0].target, null);
  await assert.rejects(
    f.call({
      action: "linkEvent",
      leaderId: f.leaderId,
      eventId: f.eventId,
      operationId: randomUUID(),
      expectedRevision: 1,
    }),
    { code: "not-found" },
  );
  await db.doc(`sources/${f.leaderId}`).update({ rootLeaderId: "other-branch" });
  await assert.rejects(
    f.call({ action: "getRelation", leaderId: f.leaderId, relationId: event.resourceId }),
    { code: "not-found" },
  );
});
test("C07 identidade/autoria/grant atuais governam referência e recibo de emenda", async () => {
  const f = await setup(),
    q = {
      action: "linkAmendment",
      leaderId: f.leaderId,
      year: 2026,
      amendment: f.amendment,
      operationId: randomUUID(),
      expectedRevision: 0,
    },
    saved = await f.call(q);
  await db.doc(`tenants/${f.tenant}`).update({ "parliamentarian.id": "88888" });
  assert.equal(
    (await f.call({ action: "getRelation", leaderId: f.leaderId, relationId: saved.resourceId }))
      .targetState,
    "unavailable",
  );
  await assert.rejects(f.call({ ...q, operationId: randomUUID(), expectedRevision: 1 }), {
    code: "not-found",
  });
  await db.doc(`tenants/${f.tenant}`).update({ "parliamentarian.id": f.owner.id });
  await db.doc(`users/${f.uid}`).update({ profileIds: ["articulacao_territorial"] });
  for (const command of [
    { action: "getRelation", leaderId: f.leaderId, relationId: saved.resourceId },
    { action: "listRelations", leaderId: f.leaderId, kind: "amendment" },
    { action: "inspectOperation", operationId: q.operationId },
    q,
  ])
    await assert.rejects(f.call(command), { code: "permission-denied" });
});
test("C07 nega referências alheias, CPF/estado oficial, fechamento sem resolução e recepção", async () => {
  const f = await setup(),
    other = await setup();
  await assert.rejects(f.call({ ...f.visit, leaderId: other.leaderId }), { code: "not-found" });
  await assert.rejects(
    f.call({
      action: "linkEvent",
      leaderId: f.leaderId,
      eventId: other.eventId,
      operationId: randomUUID(),
      expectedRevision: 0,
    }),
    { code: "not-found" },
  );
  for (const extra of [
    { tenantId: "other" },
    { createdBy: "other" },
    { officialProtocol: "synthetic" },
    { cpf: "fixture" },
  ])
    await assert.rejects(f.call({ ...f.visit, ...extra }), { code: "invalid-argument" });
  await assert.rejects(f.call({ ...f.visit, fields: { ...f.visit.fields, date: "2026-02-30" } }), {
    code: "invalid-argument",
  });
  await assert.rejects(f.call({ ...f.demand, fields: { ...f.demand.fields, status: "closed" } }), {
    code: "invalid-argument",
  });
  await assert.rejects(f.call({ ...f.demand, fields: { ...f.demand.fields, paid: 100 } }), {
    code: "invalid-argument",
  });
  const reception = await setup(["recepcao"]);
  for (const command of [
    reception.visit,
    { action: "listVisits", leaderId: reception.leaderId },
    { action: "listDemands", leaderId: reception.leaderId },
  ])
    await assert.rejects(reception.call(command), { code: "permission-denied" });
  const minimum = await handleMandatoPolitical(
    db,
    reception.uid,
    { version: 1, action: "getReceptionLeader", leaderId: reception.leaderId },
    true,
  );
  assert.equal(minimum.body, undefined);
  assert.equal(minimum.demands, undefined);
});
test("C07 pagina status e históricos sem perder registros nem expor outro perfil", async () => {
  const f = await setup();
  const a = await f.call(f.visit);
  await f.call({
    ...f.visit,
    visitId: randomUUID(),
    operationId: randomUUID(),
    expectedRevision: a.revision,
  });
  const first = await f.call({
    action: "listVisits",
    leaderId: f.leaderId,
    status: "recorded",
    limit: 1,
  });
  assert.equal(first.items.length, 1);
  assert.ok(first.nextAfterId);
  const last = await f.call({
    action: "listVisits",
    leaderId: f.leaderId,
    status: "recorded",
    limit: 1,
    afterId: first.nextAfterId,
  });
  assert.equal(last.items.length, 1);
  assert.notEqual(last.items[0].id, first.items[0].id);
  assert.equal(last.nextAfterId, null);
  await assert.rejects(
    f.call({
      action: "listVisits",
      leaderId: f.leaderId,
      status: "planned",
      afterId: first.nextAfterId,
    }),
    { code: "invalid-argument" },
  );
  await db.doc(`sources/${f.leaderId}`).update({ rootLeaderId: "moved" });
  await assert.rejects(
    f.call({ action: "getVisit", leaderId: f.leaderId, visitId: f.visit.visitId }),
    { code: "failed-precondition" },
  );
  await assert.rejects(
    f.call({
      action: "listRecordVersions",
      leaderId: f.leaderId,
      kind: "visit",
      recordId: f.visit.visitId,
    }),
    { code: "failed-precondition" },
  );
});

test("dossiê lê cartões e detalhes apenas do vínculo ativo autorizado", async()=>{
  const f=await setup(), g=await setup();
  const {mergeAmendments}=require("../lib/amendments-unified");
  const {stageSavedRevision}=require("../lib/amendment-saved-read");
  const sources=[{source:"transparencia",status:"ok"}];
  const row=mergeAmendments([{id:"sample",source:"transparencia",amendment:f.amendment,year:2026,beneficiary:"",status:"Pagamento",date:"",amount:null,payment:true,detail:"",documentCode:"250110000012026OB002570"}],2026,"1234",sources)[0];
  const revision=await stageSavedRevision(f.scope,[row],[],sources,new Date());
  await f.scope.update({consultationRevision:revision,consultationSources:sources});
  const link=await f.call({action:"linkAmendment",leaderId:f.leaderId,year:2026,amendment:f.amendment,operationId:randomUUID(),expectedRevision:0});
  const list={action:"listAmendmentSummaries",leaderId:f.leaderId};
  const detail={action:"getAmendmentDetail",leaderId:f.leaderId,relationId:link.resourceId,revision};
  const page=await f.call(list);
  assert.equal(page.items[0].summary.code,f.amendment);
  assert.equal(page.items[0].provenance,"CABINET_DECLARATION");
  assert.equal(page.items[0].summary.rows,undefined);
  assert.equal((await f.call(detail)).rows[0].documentCode,"250110000012026OB002570");
  await assert.rejects(g.call(list),{code:"not-found"});
  await assert.rejects(f.call({...detail,revision:"superseded"}),{code:"failed-precondition"});
  await f.scope.collection("amendments").doc(f.amendment).update({active:false});
  assert.equal((await f.call(list)).items[0].summary,null);
  await assert.rejects(f.call(detail),{code:"not-found"});
  await db.doc("users/"+f.uid).update({profileIds:["articulacao_territorial"]});
  await assert.rejects(f.call(list),{code:"permission-denied"});
  await assert.rejects(f.call(detail),{code:"permission-denied"});
});

test("propostas do gabinete: lote atômico, recibo, isolamento, desvinculação e permissão", async () => {
  const f = await setup(), other = await setup();
  const sources = [{source:"transparencia", status:"ok"}];
  const rows = require("../lib/amendments-unified").mergeAmendments(["001", "002"].map(proposalNumber => ({
    id:proposalNumber, proposalNumber, source:"transparencia", amendment:f.amendment, year:2026,
    beneficiary:"Município", amendmentAttributedAmount:1250, proposalPublishedPaid:500, status:"Proposta", date:"", amount:null, payment:false, detail:""
  })), 2026, "1234", sources);
  const revision = await require("../lib/amendment-saved-read").stageSavedRevision(f.scope, rows, [], sources, new Date());
  await f.scope.update({consultationRevision:revision, consultationSources:sources});
  const options = {action:"listProposalOptions", leaderId:f.leaderId, year:2026};
  const {items} = await f.call(options);
  assert.equal(items.length, 2);
  const request = { action:"linkProposals", leaderId:f.leaderId, operationId:randomUUID(), expectedRevision:0,
    proposals:items.map(({id,amendment})=>({id,amendment})) };
  const list = {action:"listRelations", leaderId:f.leaderId, kind:"proposal"};
  await assert.rejects(other.call({...request,leaderId:other.leaderId}), {code:"not-found"});
  await assert.rejects(f.call({...request, proposals:[request.proposals[0],{id:"a".repeat(64),amendment:f.amendment}]}), {code:"not-found"});
  assert.equal((await f.call(list)).items.length,0);
  const result = await f.call(request);
  assert.deepEqual(await f.call(request), result);
  const linked = (await f.call(list)).items;
  assert.equal(linked.length,2);
  for (const item of linked) {
    assert.equal(item.target.amendment, f.amendment);
    assert.deepEqual(item.target.amounts,{registered:1250,paid:500});
    assert.ok(Number.isFinite(Date.parse(item.createdAt)));
    assert.equal(item.updatedAt, item.createdAt);
  }
  const newer = linked[1].id;
  await f.profile.collection("relations").doc(newer).update({updatedAt: Timestamp.fromMillis(Date.now() + 1000)});
  const firstPage = await f.call({...list,limit:1});
  assert.equal(firstPage.items[0].id, newer);
  assert.equal((await f.call({...list,limit:1,afterId:firstPage.nextAfterId})).items[0].id,linked[0].id);
  await f.call({action:"unlinkRelation",leaderId:f.leaderId,relationId:items[0].id,operationId:randomUUID(),expectedRevision:1});
  assert.equal((await f.call(list)).items.length,1);
  const history = {...list, active:false};
  const removed = (await f.call(history)).items;
  assert.equal(removed.length,1);
  assert.equal(removed[0].active,false);
  assert.equal(removed[0].targetState,"unlinked");
  assert.deepEqual(removed[0].target,linked.find(item=>item.id===items[0].id).target);
  await db.doc("users/"+f.uid).update({profileIds:["articulacao_territorial"]});
  await assert.rejects(f.call(history), {code:"permission-denied"});
  await assert.rejects(f.call(options), {code:"permission-denied"});
});
