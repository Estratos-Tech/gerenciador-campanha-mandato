const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
require("firebase-admin/app").initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore, Timestamp } = require("firebase-admin/firestore"),
  db = getFirestore();
const { handleMandatoTeamV2 } = require("../lib/mandato-team-v2");
const { handleMandatoTeam, firestoreMandatoTeamStore } = require("../lib/mandato-team");
const { MANDATO_PROFILES } = require("../lib/mandato-policy");
const { setupV2, hash } = require("./helpers/mandato-v2-fixture.cjs");
const reason = (r) => (e) => e.details?.reason === r;
after(() => db.terminate());
test("catálogo de Meu Resultado preserva navegação do dashboard e não concede acesso por cadastro", async () => {
  const f = await setupV2(db);
  const { V2_MY_RESULT_ACTIONS } = require("../lib/mandato-permission-catalog");
  const profile = await f.custom("result-and-dashboard", [...V2_MY_RESULT_ACTIONS, "orcamento.emendas.read"]);
  const uid = await f.user([profile]);
  const availableDestinationIds = ["budget.dashboard", "political.myResult"];
  const navigation = await f.as(uid, { action: "getNavigationContext" }, { availableDestinationIds });
  assert.deepEqual(navigation.destinationIds, availableDestinationIds);
  for (const permission of V2_MY_RESULT_ACTIONS) assert.ok(navigation.effectivePermissionIds.includes(permission));
  const withoutGrant = await f.as(await f.user([]), { action: "getNavigationContext" }, { availableDestinationIds });
  assert.deepEqual(withoutGrant.destinationIds, []);
});
test("C02 v2 cria/edita/arquiva perfil com revisão, nome NFC, recibo estável e auditoria mínima", async () => {
  const f = await setupV2(db),
    q = f.create("  Cafe\u0301 sintético  ", ["politica.eventos.read", "orcamento.emendas.read"]);
  const [a, b] = await Promise.all([
    f.call(q),
    f.call({
      ...q,
      operationId: q.operationId.toUpperCase(),
      permissionIds: [...q.permissionIds].reverse(),
    }),
  ]);
  assert.deepEqual(a, b);
  const replay = Object.fromEntries(Object.entries({ version: 2, ...q }).reverse());
  assert.deepEqual(await handleMandatoTeamV2(db, f.a, replay, f.options), a);
  let p = await f.call({ action: "getProfile", profileId: a.resourceId });
  assert.equal(p.profile.name, "Café sintético");
  assert.equal(p.policyRevision, 2);
  const update = {
    action: "updateProfile",
    profileId: a.resourceId,
    operationId: randomUUID(),
    expectedRevision: 1,
    expectedPolicyRevision: 2,
    name: "Nome alterado",
    permissionIds: [],
  };
  const changed = await f.call(update);
  assert.equal(changed.revision, 2);
  assert.equal(changed.policyRevision, 3);
  const archived = await f.call({
    action: "archiveProfile",
    profileId: a.resourceId,
    operationId: randomUUID(),
    expectedRevision: 2,
    expectedPolicyRevision: 3,
  });
  assert.equal(archived.revision, 3);
  assert.equal(
    (await f.call({ action: "getProfile", profileId: a.resourceId })).profile.status,
    "archived",
  );
  assert.equal(
    (await f.root.collection("profileNames").doc(hash("nome alterado")).get()).exists,
    false,
  );
  assert.deepEqual(await f.call({ action: "inspectOperation", operationId: q.operationId }), a);
  const audit = (await f.root.collection("v2Audit").get()).docs.map((d) => d.data());
  assert.equal(audit.length, 3);
  assert.doesNotMatch(JSON.stringify(audit), /Café|Nome alterado|5500000000000|fixture@example/);
  assert.equal((await f.root.get()).get("profileCount"), 8);
});
test("C02 v2 unicidade de nomes é concorrente, por gabinete, NFC e sem distinção de caixa", async () => {
  const f = await setupV2(db),
    commands = [f.create("Café"), f.create("CAFE\u0301")],
    results = await Promise.allSettled(commands.map(f.call));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await f.root.get()).get("policyRevision"), 2);
  await assert.rejects(
    f.call({ ...f.create("CAFÉ"), expectedPolicyRevision: 2 }),
    reason("PROFILE_NAME_CONFLICT"),
  );
  const other = await setupV2(db);
  await other.call(other.create("Café"));
  await assert.rejects(f.call({ ...f.create(""), expectedPolicyRevision: 2 }), {
    code: "invalid-argument",
  });
  await assert.rejects(f.call({ ...f.create("Nome\u0000"), expectedPolicyRevision: 2 }), {
    code: "invalid-argument",
  });
  await assert.rejects(f.call({ ...f.create("X".repeat(81)), expectedPolicyRevision: 2 }), {
    code: "invalid-argument",
  });
});
test("C02 v2 nomes não autorizam; catálogo/grants desconhecidos, tenant e autoridade do cliente são recusados", async () => {
  const f = await setupV2(db);
  for (const extra of [
    { tenantId: "other" },
    { role: "admin" },
    { effectivePermissionIds: [] },
    { kind: "system" },
    { legacyConverged: true },
  ])
    await assert.rejects(f.call({ ...f.create("Teste"), ...extra }), { code: "invalid-argument" });
  await assert.rejects(f.call(f.create("Gestor", ["platform.*"])), reason("UNKNOWN_PERMISSION"));
  await assert.rejects(
    f.call(f.create("Gestor", ["gabinete.perfis.read", "gabinete.perfis.read"])),
    { code: "invalid-argument" },
  );
  const uid = await f.user([]),
    view = await f.as(uid, { action: "getNavigationContext" });
  assert.deepEqual(view.destinationIds, []);
  assert.deepEqual(view.effectivePermissionIds, []);
  await db
    .doc(`users/${uid}`)
    .update({ name: "Gestor do gabinete", platformRole: "platform_admin" });
  await assert.rejects(f.as(uid, f.create("Elevado")), reason("ACTION_FORBIDDEN"));
  await assert.rejects(f.call({ version: 1, action: "listMembers" }), { code: "invalid-argument" });
  await assert.rejects(
    handleMandatoTeamV2(db, f.a, { version: 2, action: "getNavigationContext" }),
    reason("POLICY_UNAVAILABLE"),
  );
});
test("arquiva perfil de sistema sem vínculos e preserva gestor e ações", async () => {
  const f = await setupV2(db);
  const profileId = Object.keys(MANDATO_PROFILES).find(id => id !== "gestor_gabinete");
  const before = (await f.call({ action: "getProfile", profileId })).profile;
  await f.custom("substituto", before.permissionIds);
  const actor = db.doc(`users/${f.a}`);
  const current = (await actor.get()).get("profileIds");
  await actor.update({ profileIds: [...current.filter(id => id !== profileId), "substituto"].sort() });
  const request = { action: "archiveProfile", profileId, operationId: randomUUID(), expectedRevision: before.revision, expectedPolicyRevision: 1 };
  const receipt = await f.call(request);
  assert.deepEqual(await f.call(request), receipt);
  const after = (await f.call({ action: "getProfile", profileId })).profile;
  assert.equal(after.status, "archived");
  assert.deepEqual(after.permissionIds, before.permissionIds);
  const available = await f.call({ action: "listAssignableProfiles" });
  assert.equal(available.items.some(profile => profile.id === profileId), false);
});
test("C02 v2 protege sistema e perfil próprio, revalida delegação atual e resultante", async () => {
  const f = await setupV2(db);
  await assert.rejects(
    f.call({
      action: "archiveProfile",
      profileId: "gestor_gabinete",
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 1,
    }),
    reason("PROFILE_PROTECTED"),
  );
  await assert.rejects(
    f.call({
      action: "updateProfile",
      profileId: "v2-administration",
      name: "Outro",
      permissionIds: [],
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 1,
    }),
    reason("SELF_ESCALATION"),
  );
  const id = await f.custom("locked", ["orcamento.emendas.read"]);
  const catalog = (await f.call({ action: "listPermissionCatalog", pageSize: 50 })).items;
  await f.root.update({
    delegablePermissionIds: catalog
      .map((p) => p.id)
      .filter((id) => id !== "orcamento.emendas.read"),
  });
  await assert.rejects(
    f.call({
      action: "updateProfile",
      profileId: id,
      name: "Limpo",
      permissionIds: [],
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 1,
    }),
    reason("ACTION_FORBIDDEN"),
  );
  await assert.rejects(
    f.call({ ...f.create("Novo", ["orcamento.emendas.read"]) }),
    reason("ACTION_FORBIDDEN"),
  );
  assert.equal(
    (await f.call({ action: "listAssignableProfiles", pageSize: 50 })).items.some(
      (p) => p.id === id,
    ),
    false,
  );
});
test("C02 v2 atribui apenas diferenças delegáveis e preserva perfis atuais fora da autoridade", async () => {
  const f = await setupV2(db),
    fixed = await f.custom("fixed", ["gabinete.perfil.self.update"]),
    next = await f.custom("next", ["politica.eventos.read"]),
    uid = await f.user([fixed]);
  await f.root.update({
    delegablePermissionIds: (await f.root.get())
      .get("delegablePermissionIds")
      .filter((id) => id !== "gabinete.perfil.self.update"),
  });
  const q = {
      action: "assignProfiles",
      uid,
      profileIds: [fixed, next],
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 1,
    },
    receipt = await f.call(q);
  assert.equal(receipt.revision, 2);
  assert.deepEqual((await db.doc(`users/${uid}`).get()).get("profileIds"), [fixed, next].sort());
  await assert.rejects(
    f.call({
      ...q,
      profileIds: [next],
      operationId: randomUUID(),
      expectedRevision: 2,
      expectedPolicyRevision: 2,
    }),
    reason("ACTION_FORBIDDEN"),
  );
  await assert.rejects(
    f.call({ ...q, uid: f.a, operationId: randomUUID(), expectedPolicyRevision: 2 }),
    reason("SELF_ESCALATION"),
  );
  const other = await setupV2(db);
  await assert.rejects(
    f.call({ ...q, uid: other.b, operationId: randomUUID(), expectedPolicyRevision: 2 }),
    reason("ACTION_FORBIDDEN"),
  );
});
test("administrador vinculado ao plano pode alterar os próprios perfis dentro da delegação", async () => {
  const f = await setupV2(db);
  await f.custom("plan_administrator", [...require("../lib/mandato-policy-v2").V2_ADMIN_ACTIONS]);
  const actor = db.doc(`users/${f.a}`);
  const original = (await actor.get()).get("profileIds");
  await actor.update({ profileIds: [...original, "plan_administrator"].sort() });
  const request = {
    action: "assignProfiles", uid: f.a, profileIds: original,
    expectedRevision: 1, expectedPolicyRevision: 1, operationId: randomUUID(),
  };
  await assert.rejects(f.call(request), reason("SELF_ESCALATION"));
  await db.doc(`mandatoBillingAgreements/${f.tenant}`).set({ tenantId: f.tenant, administratorUid: f.b });
  await assert.rejects(f.call(request), reason("SELF_ESCALATION"));
  assert.equal((await f.call({ action: "listMembers" })).canManageSelf, false);
  await db.doc(`mandatoBillingAgreements/${f.tenant}`).update({ administratorUid: f.a });
  assert.equal((await f.call({ action: "listMembers" })).canManageSelf, true);
  await actor.update({ profileIds: original });
  assert.equal((await f.call({ action: "listMembers" })).canManageSelf, false);
  await assert.rejects(f.call(request), reason("SELF_ESCALATION"));
  await actor.update({ profileIds: [...original, "plan_administrator"].sort() });
  const ownProfile = await f.call({ action: "getProfile", profileId: "v2-administration" });
  const updated = await f.call({
    action: "updateProfile", profileId: "v2-administration", name: "Administração própria",
    permissionIds: ownProfile.profile.permissionIds, expectedRevision: 1,
    expectedPolicyRevision: 1, operationId: randomUUID(),
  });
  assert.equal(updated.revision, 2);
  const granted = await f.custom("self-extra", ["politica.eventos.read"]);
  const result = await f.call({
    ...request, profileIds: [...original, "plan_administrator", granted].sort(),
    expectedPolicyRevision: 2, operationId: randomUUID(),
  });
  assert.equal(result.revision, 2);
  assert.equal((await actor.get()).get("profileIds").includes(granted), true);
  const withoutManager = [...original.filter((id) => id !== "gestor_gabinete"), "plan_administrator", granted].sort();
  await f.call({
    ...request, profileIds: withoutManager, expectedRevision: 2,
    expectedPolicyRevision: 3, operationId: randomUUID(),
  });
  assert.equal((await f.root.get()).get("managerCount"), 1);
  await f.root.update({ delegablePermissionIds: ["gabinete.perfis.assign"] });
  await assert.rejects(f.call({
    ...request, profileIds: [...original, "plan_administrator"].sort(),
    expectedRevision: 3, expectedPolicyRevision: 4, operationId: randomUUID(),
  }), reason("ACTION_FORBIDDEN"));
});

test("gestor do gabinete pode editar perfis de sistema sem alterar a própria atribuição", async () => {
  const f = await setupV2(db);
  const system = await f.as(f.b, { action: "getProfile", profileId: "assessor_orcamento" });
  const updated = await f.as(f.b, {
    action: "updateProfile",
    profileId: "assessor_orcamento",
    name: "Orçamento do gabinete",
    permissionIds: system.profile.permissionIds,
    expectedRevision: system.profile.revision,
    expectedPolicyRevision: system.policyRevision,
    operationId: randomUUID(),
  });
  assert.equal(updated.revision, system.profile.revision + 1);
  assert.equal((await f.root.collection("profiles").doc("assessor_orcamento").get()).get("name"), "Orçamento do gabinete");
  await assert.rejects(f.as(f.b, {
    action: "updateProfile",
    profileId: "gestor_gabinete",
    name: "Gestor alterado",
    permissionIds: (await f.as(f.b, { action: "getProfile", profileId: "gestor_gabinete" })).profile.permissionIds,
    expectedRevision: 1,
    expectedPolicyRevision: updated.policyRevision,
    operationId: randomUUID(),
  }), reason("SELF_ESCALATION"));
});
test("administrador C10 delega ações do plano sem possuí-las, respeitando revogação e teto", async () => {
  const f = await setupV2(db);
  const resultActions = require("../lib/mandato-permission-catalog").V2_MY_RESULT_ACTIONS;
  await f.custom("plan_administrator", [...require("../lib/mandato-policy-v2").V2_ADMIN_ACTIONS]);
  const actor = db.doc(`users/${f.a}`);
  await actor.update({ profileIds: [...(await actor.get()).get("profileIds"), "plan_administrator"].sort() });
  const ceiling = [...new Set([...require("../lib/mandato-policy-v2").V2_ADMIN_ACTIONS, ...resultActions])].sort();
  await db.doc(`tenants/${f.tenant}`).update({ platformBillingVersion: 1 });
  await db.doc(`mandatoBillingAgreements/${f.tenant}`).set({ tenantId: f.tenant, administratorUid: f.a, terms: [{ effectiveCompetence: "2000-01", permissionIds: ceiling }] });
  await f.root.update({ delegablePermissionIds: (await f.root.get()).get("delegablePermissionIds").filter(id => !id.startsWith("politica.estrategias.")) });
  const items = [];
  let cursor;
  do {
    const page = await f.call({ action: "listPermissionCatalog", pageSize: 50, ...(cursor ? { cursor } : {}) });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  for (const id of resultActions) assert.equal(items.find(p => p.id === id)?.delegable, true);
  for (const id of ["politica.estrategias.read", "politica.estrategias.write", "politica.estrategias.analyze"])
    assert.equal(items.find(p => p.id === id)?.delegable, true);
  const created = await f.call(f.create("Resultado em perfil", [...resultActions]));
  assert.ok(created.resourceId);
  await f.root.update({ delegablePermissionIds: (await f.root.get()).get("delegablePermissionIds").filter(id => id !== resultActions[0]) });
  await assert.rejects(f.call({ ...f.create("Revogado", [resultActions[0]]), expectedPolicyRevision: 2 }), reason("ACTION_FORBIDDEN"));
  await assert.rejects(f.call({ ...f.create("Fora do plano", ["politica.territorio.read"]), expectedPolicyRevision: 2 }), reason("ACTION_FORBIDDEN"));
});
test("C02 v2 protege último gestor também com contador corrompido e em remoções concorrentes", async () => {
  const f = await setupV2(db),
    copy = await f.custom("management-copy", [...MANDATO_PROFILES.gestor_gabinete]);
  await db.doc(`users/${f.a}`).update({ profileIds: ["management-copy", "v2-administration"] });
  await f.root.update({ managerCount: 99 });
  const remove = {
    action: "assignProfiles",
    uid: f.b,
    profileIds: [],
    expectedRevision: 1,
    expectedPolicyRevision: 1,
    operationId: randomUUID(),
  };
  await assert.rejects(f.call(remove), reason("LAST_MANAGER"));
  const g = await setupV2(db);
  await db
    .doc(`users/${g.b}`)
    .update({ profileIds: (await db.doc(`users/${g.a}`).get()).get("profileIds") });
  const q = {
    action: "assignProfiles",
    profileIds: [],
    expectedRevision: 1,
    expectedPolicyRevision: 1,
  };
  const results = await Promise.allSettled([
    g.call({ ...q, uid: g.b, operationId: randomUUID() }),
    g.as(g.b, { ...q, uid: g.a, operationId: randomUUID() }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await g.root.get()).get("managerCount"), 1);
  assert.equal(
    (
      await db
        .collection("users")
        .where("tenantId", "==", g.tenant)
        .where("profileIds", "array-contains", "gestor_gabinete")
        .get()
    ).size,
    1,
  );
  assert.ok(copy);
});
test("C02 v2 arquivamento bloqueia membro ativo/convite vigente; inativo e convite vencido não bloqueiam", async () => {
  const f = await setupV2(db),
    id = await f.custom("used", []),
    uid = await f.user([id]),
    q = {
      action: "archiveProfile",
      profileId: id,
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 1,
    };
  await assert.rejects(f.call(q), reason("PROFILE_IN_USE"));
  await db.doc(`users/${uid}`).update({ active: false });
  const invite = f.root.collection("v2Invitations").doc(randomUUID());
  await invite.set({
    state: "pending",
    profileIds: [id],
    expiresAt: Timestamp.fromMillis(Date.now() + 3600000),
  });
  await assert.rejects(f.call(q), reason("PROFILE_IN_USE"));
  await invite.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  await f.call(q);
  assert.equal((await f.call({ action: "getMember", uid })).member.active, false);
  await assert.rejects(
    f.call({
      action: "assignProfiles",
      uid: f.b,
      profileIds: [id],
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 2,
    }),
    reason("POLICY_UNAVAILABLE"),
  );
});
test("C02 v2 cursor vincula ator/filtro/ação/gabinete e revisão sem misturar páginas", async () => {
  const f = await setupV2(db);
  for (let i = 0; i < 4; i++) await f.user([]);
  const first = await f.call({ action: "listMembers", pageSize: 2 });
  assert.ok(first.nextCursor);
  assert.equal(first.items.length, 2);
  assert.doesNotMatch(
    JSON.stringify(first.items),
    /fixture@example|5500000000000|platform_admin|tenantId/,
  );
  const second = await f.call({ action: "listMembers", pageSize: 2, cursor: first.nextCursor });
  assert.equal(new Set([...first.items, ...second.items].map((m) => m.uid)).size, 4);
  for (const q of [{ action: "listMembers", active: true }, { action: "listProfiles" }])
    await assert.rejects(f.call({ ...q, cursor: first.nextCursor }), reason("INVALID_REQUEST"));
  await assert.rejects(
    f.as(f.b, { action: "listMembers", cursor: first.nextCursor }),
    reason("INVALID_REQUEST"),
  );
  const catalog = await f.call({ action: "listPermissionCatalog", pageSize: 2 });
  assert.ok(catalog.nextCursor);
  assert.equal(
    (await f.call({ action: "listPermissionCatalog", pageSize: 2, cursor: catalog.nextCursor }))
      .items.length,
    2,
  );
  await f.call(f.create());
  await assert.rejects(
    f.call({ action: "listMembers", cursor: first.nextCursor }),
    reason("REVISION_CONFLICT"),
  );
  await assert.rejects(
    f.as(f.a, { action: "listMembers", cursor: second.nextCursor }, { cursorKey: randomBytes(32) }),
    reason("INVALID_REQUEST"),
  );
});
test("C02 v2 projeção usa ações e disponibilidade do servidor, sem inferir área por nome", async () => {
  const f = await setupV2(db),
    one = await f.custom("one", ["orcamento.emendas.read", "politica.eventos.read", "politica.eventos.write"]),
    two = await f.custom("two", ["orcamento.emendas.read", "politica.eventos.read", "politica.eventos.write"]),
    writeOnly = await f.custom("write-only", ["politica.eventos.write"]),
    a = await f.user([one]),
    b = await f.user([two]),
    c = await f.user([writeOnly]),
    availableDestinationIds = [
      "budget.amendments",
      "political.eventCheckIn",
      "office.team",
      "unknown",
    ];
  const x = await f.as(a, { action: "getNavigationContext" }, { availableDestinationIds }),
    y = await f.as(b, { action: "getNavigationContext" }, { availableDestinationIds });
  assert.deepEqual(x.destinationIds, ["budget.amendments", "political.eventCheckIn"]);
  assert.deepEqual(x.destinationIds, y.destinationIds);
  assert.deepEqual((await f.as(c, { action: "getNavigationContext" }, { availableDestinationIds })).destinationIds, []);
  assert.deepEqual((await f.as(a, { action: "getNavigationContext" })).destinationIds, []);
  assert.deepEqual((await f.call({ action: "getNavigationContext" })).destinationIds, [
    "office.team",
  ]);
  const changed = await f.call({
    action: "updateProfile",
    profileId: one,
    name: "Gestor completo",
    permissionIds: [],
    operationId: randomUUID(),
    expectedRevision: 1,
    expectedPolicyRevision: 1,
  });
  const revoked = await f.as(a, { action: "getNavigationContext" }, { availableDestinationIds });
  assert.equal(revoked.policyRevision, changed.policyRevision);
  assert.deepEqual(revoked.destinationIds, []);
});
test("C02 v2 abre mapa territorial somente com grant específico e destino disponível", async () => {
  const f = await setupV2(db),
    territory = await f.custom("territory-map", ["politica.territorio.read"]),
    leaders = await f.custom("territory-leaders", ["politica.liderancas.read"]),
    authorized = await f.user([territory]),
    unrelated = await f.user([leaders]),
    availableDestinationIds = ["political.territory", "political.leaders"];
  const context = await f.as(authorized, { action: "getNavigationContext" }, { availableDestinationIds });
  assert.deepEqual(context.destinationIds, ["political.territory"]);
  assert.deepEqual(context.effectivePermissionIds, ["politica.territorio.read"]);
  assert.deepEqual((await f.as(unrelated, { action: "getNavigationContext" }, { availableDestinationIds })).destinationIds, ["political.leaders"]);
  assert.deepEqual((await f.as(authorized, { action: "getNavigationContext" })).destinationIds, []);
});
test("C02 v2 anuncia Lideranças para leitura ou escrita, sem conceder a outra ação", async () => {
  const f = await setupV2(db);
  const write = await f.custom("leader-write-" + randomUUID(), ["politica.liderancas.write"]);
  const reader = await f.custom("leader-read-" + randomUUID(), ["politica.liderancas.read"]);
  const writer = await f.user([write]);
  const viewer = await f.user([reader]);
  const request = { action: "getNavigationContext" };
  const options = { availableDestinationIds: ["political.leaders"] };
  const writerContext = await f.as(writer, request, options);
  assert.deepEqual(writerContext.destinationIds, ["political.leaders"]);
  assert.deepEqual(writerContext.effectivePermissionIds, ["politica.liderancas.write"]);
  const viewerContext = await f.as(viewer, request, options);
  assert.deepEqual(viewerContext.destinationIds, ["political.leaders"]);
  assert.deepEqual(viewerContext.effectivePermissionIds, ["politica.liderancas.read"]);
});
test("C02 v2 separa destino de planos TSE da produção legislativa", async () => {
  const f = await setupV2(db);
  const plans = await f.custom("electoral-plans-" + randomUUID(), ["legislativo.planos-eleitorais.read"]);
  const production = await f.custom("legislative-production-" + randomUUID(), ["legislativo.proposicoes.read"]);
  const electoralUser = await f.user([plans]);
  const productionUser = await f.user([production]);
  const availableDestinationIds = ["legislative.electoralPlans", "legislative.production"];
  const context = { action: "getNavigationContext" };
  assert.deepEqual((await f.as(electoralUser, context, { availableDestinationIds })).destinationIds, ["legislative.electoralPlans"]);
  assert.deepEqual((await f.as(productionUser, context, { availableDestinationIds })).destinationIds, ["legislative.production"]);
  assert.deepEqual((await f.as(electoralUser, context)).destinationIds, []);
});
test("C02 v2 concede planos TSE à assessoria legislativa antiga e respeita o teto C10", async () => {
  const f = await setupV2(db);
  const uid = await f.user(["assessor_legislativo"]);
  const profile = f.root.collection("profiles").doc("assessor_legislativo");
  await profile.update({ permissionIds: [...MANDATO_PROFILES.assessor_legislativo].sort() });
  const availableDestinationIds = ["legislative.electoralPlans", "legislative.production", "political.strategies"];
  const granted = await f.as(uid, { action: "getNavigationContext" }, { availableDestinationIds });
  assert.ok(granted.effectivePermissionIds.includes("legislativo.planos-eleitorais.read"));
  for (const action of ["politica.estrategias.read", "politica.estrategias.write", "politica.estrategias.analyze"])
    assert.ok(granted.effectivePermissionIds.includes(action));
  assert.deepEqual(granted.destinationIds, ["legislative.production", "legislative.electoralPlans", "political.strategies"]);
  await db.doc(`tenants/${f.tenant}`).update({ platformBillingVersion: 1 });
  await db.doc(`mandatoBillingAgreements/${f.tenant}`).set({ tenantId: f.tenant,
    terms: [{ effectiveCompetence: "2000-01", permissionIds: ["legislativo.proposicoes.read"] }] });
  const limited = await f.as(uid, { action: "getNavigationContext" }, { availableDestinationIds });
  assert.deepEqual(limited.destinationIds, ["legislative.production", "political.strategies"]);
  assert.ok(!limited.effectivePermissionIds.includes("legislativo.planos-eleitorais.read"));
  for (const action of ["politica.estrategias.read", "politica.estrategias.write", "politica.estrategias.analyze"])
    assert.ok(limited.effectivePermissionIds.includes(action));
  const terms = (await db.doc(`mandatoBillingAgreements/${f.tenant}`).get()).data().terms;
  assert.deepEqual(terms[0].permissionIds, ["legislativo.proposicoes.read"]);
  await profile.update({ permissionIds: [...MANDATO_PROFILES.assessor_legislativo, "orcamento.emendas.read"].sort() });
  await assert.rejects(f.as(uid, { action: "getNavigationContext" }, { availableDestinationIds }), reason("POLICY_UNAVAILABLE"));
});
test("C02 v2 separa pesquisa legislativa da produção e exige seu grant", async () => {
  const f = await setupV2(db);
  const research = await f.user([await f.custom("legislative-research-" + randomUUID(), ["legislativo.pesquisa.read"])]);
  const production = await f.user([await f.custom("legislative-production-" + randomUUID(), ["legislativo.proposicoes.read"])]);
  const availableDestinationIds = ["legislative.research", "legislative.production"];
  const input = { action: "getNavigationContext" };
  assert.deepEqual((await f.as(research, input, { availableDestinationIds })).destinationIds, ["legislative.research"]);
  assert.deepEqual((await f.as(production, input, { availableDestinationIds })).destinationIds, ["legislative.production"]);
  assert.deepEqual((await f.as(research, input)).destinationIds, []);
});
test("C02 v2 só anuncia notícias oficiais com grant próprio e destino disponível", async () => {
  const f = await setupV2(db);
  const news = await f.user([await f.custom("official-news-" + randomUUID(), ["politica.noticias.read"])]);
  const segments = await f.user([await f.custom("event-communications-" + randomUUID(), ["politica.segmentos.read"])]);
  const events = await f.user([await f.custom("event-reader-" + randomUUID(), ["politica.eventos.read"])]);
  const communication = await f.user([await f.custom("event-communications-full-" + randomUUID(),
    ["politica.segmentos.read", "politica.eventos.read"])]);
  const input = { action: "getNavigationContext" };
  const availableDestinationIds = ["political.officialNews", "political.communications"];
  assert.deepEqual((await f.as(news, input, { availableDestinationIds })).destinationIds, ["political.officialNews"]);
  assert.deepEqual((await f.as(segments, input, { availableDestinationIds })).destinationIds, []);
  assert.deepEqual((await f.as(events, input, { availableDestinationIds })).destinationIds, []);
  assert.deepEqual((await f.as(communication, input, { availableDestinationIds })).destinationIds, ["political.communications"]);
  assert.deepEqual((await f.as(news, input)).destinationIds, []);
});
test("C02 v2 separa a Agenda Oficial de Eventos e exige disponibilidade explícita", async () => {
  const f = await setupV2(db);
  const agenda = await f.user([await f.custom("official-agenda-" + randomUUID(), ["politica.agenda.read"])]);
  const events = await f.user([await f.custom("agenda-events-" + randomUUID(), ["politica.eventos.read"])]);
  const input = { action: "getNavigationContext" };
  const availableDestinationIds = ["political.officialAgenda", "political.events"];
  assert.deepEqual((await f.as(agenda, input, { availableDestinationIds })).destinationIds, ["political.officialAgenda"]);
  assert.deepEqual((await f.as(events, input, { availableDestinationIds })).destinationIds, ["political.events"]);
  assert.deepEqual((await f.as(agenda, input)).destinationIds, []);
});
test("C02 v2 recibo histórico é privado, permanece após arquivo/inativação e revalida grant exato", async () => {
  const f = await setupV2(db),
    q = f.create(),
    result = await f.call(q),
    inspect = { action: "inspectOperation", operationId: q.operationId };
  assert.equal((await f.as(f.b, inspect)).status, "unknown");
  await f.call({
    action: "archiveProfile",
    profileId: result.resourceId,
    operationId: randomUUID(),
    expectedRevision: 1,
    expectedPolicyRevision: 2,
  });
  assert.deepEqual(await f.call(inspect), result);
  const member = await f.user([]),
    assigned = await f.call({
      action: "assignProfiles",
      uid: member,
      profileIds: [],
      operationId: randomUUID(),
      expectedRevision: 1,
      expectedPolicyRevision: 3,
    });
  await db.doc(`users/${member}`).update({ active: false });
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: assigned.operationId }),
    assigned,
  );
  await db.doc(`users/${f.a}`).update({ profileIds: ["gestor_gabinete"] });
  assert.deepEqual(await f.call(inspect), result);
  const op = f.root.collection("v2Operators").doc(f.a).collection("operations").doc(q.operationId);
  await op.update({ "result.version": 1 });
  await db
    .doc(`users/${f.a}`)
    .update({ profileIds: ["gestor_gabinete", "v2-administration"].sort() });
  await assert.rejects(f.call(inspect), reason("POLICY_UNAVAILABLE"));
});
test("C02 v2 metadados corrompidos, revogação, gate e vínculo estrangeiro falham fechados", async () => {
  const f = await setupV2(db),
    other = await setupV2(db);
  for (const uid of [randomUUID(), other.b])
    await assert.rejects(f.call({ action: "getMember", uid }), reason("ACTION_FORBIDDEN"));
  await db.doc(`users/${f.b}`).update({ revision: -1 });
  await assert.rejects(f.call({ action: "listMembers" }), reason("POLICY_UNAVAILABLE"));
  await db.doc(`users/${f.b}`).update({ revision: 1 });
  await f.root.update({ legacyConverged: false });
  await assert.rejects(f.call({ action: "getNavigationContext" }), reason("POLICY_UNAVAILABLE"));
  await f.root.update({ legacyConverged: true });
  await db.doc(`users/${f.a}`).update({ active: false });
  await assert.rejects(f.call({ action: "getNavigationContext" }), reason("ACTION_FORBIDDEN"));
  await db.doc(`users/${f.a}`).update({ active: true, tenantId: other.tenant });
  await assert.rejects(f.call({ action: "getNavigationContext" }), reason("POLICY_UNAVAILABLE"));
  await db.doc(`users/${f.a}`).update({ tenantId: f.tenant });
  await f.root.collection("profiles").doc("gestor_gabinete").update({ permissionIds: [] });
  await assert.rejects(f.call({ action: "getNavigationContext" }), reason("POLICY_UNAVAILABLE"));
});
test("C02 v2 conflitos de revisão/conteúdo e limite de perfis não deixam gravação parcial", async () => {
  const f = await setupV2(db),
    q = f.create();
  await f.call(q);
  await assert.rejects(f.call({ ...q, name: "Diferente" }), reason("IDEMPOTENCY_CONFLICT"));
  await assert.rejects(f.call({ ...f.create("Segundo") }), reason("REVISION_CONFLICT"));
  const before = (await f.root.get()).data();
  await f.root.update({ profileCount: 200 });
  await assert.rejects(
    f.call({ ...f.create("Excedente"), expectedPolicyRevision: 2 }),
    reason("PROFILE_LIMIT"),
  );
  assert.equal((await f.root.collection("profiles").get()).size, 8);
  assert.equal((await f.root.get()).get("policyRevision"), before.policyRevision);
});
test("C02 v1 continua operacional no gabinete original e não opera sobre usuário/gabinete v2", async () => {
  const f = await setupV2(db),
    tenant = randomUUID(),
    uid = randomUUID(),
    profile = {
      active: true,
      tenantId: tenant,
      role: "admin",
      policyVersion: 1,
      revision: 0,
      profileIds: ["gestor_gabinete"],
    };
  await db.doc(`tenants/${tenant}`).set({ status: "active" });
  await db.doc(`users/${uid}`).set(profile);
  await db
    .doc(`mandatoGovernance/${tenant}`)
    .set({ policyVersion: 1, state: "ready", managerCount: 1, revision: 0 });
  const store = firestoreMandatoTeamStore(db),
    q = { version: 1, action: "listAssignableProfiles" };
  assert.equal((await handleMandatoTeam(uid, q, store, true)).version, 1);
  await assert.rejects(
    handleMandatoTeamV2(db, uid, { version: 2, action: "getNavigationContext" }, f.options),
    reason("POLICY_UNAVAILABLE"),
  );
  await assert.rejects(handleMandatoTeam(f.a, q, store, true), reason("POLICY_UNAVAILABLE"));
  assert.deepEqual((await db.doc(`users/${uid}`).get()).data(), profile);
});

test("C02 v2 disputa entre arquivar e atribuir perfil tem um único efeito confirmado", async () => {
  const f = await setupV2(db),
    id = await f.custom("race", []),
    results = await Promise.allSettled([
      f.call({
        action: "archiveProfile",
        profileId: id,
        operationId: randomUUID(),
        expectedRevision: 1,
        expectedPolicyRevision: 1,
      }),
      f.call({
        action: "assignProfiles",
        uid: f.b,
        profileIds: [id],
        operationId: randomUUID(),
        expectedRevision: 1,
        expectedPolicyRevision: 1,
      }),
    ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const p = (await f.root.collection("profiles").doc(id).get()).data(),
    user = (await db.doc(`users/${f.b}`).get()).data();
  assert.equal(p.status === "archived" && user.profileIds.includes(id), false);
  assert.equal((await f.root.get()).get("policyRevision"), 2);
  assert.equal((await f.root.collection("v2Audit").get()).size, 1);
});

test("C02 v2 histórico arquivado libera nome e paginação de perfis conserva filtro e geração", async () => {
  const f = await setupV2(db),
    created = await f.call(f.create("Reutilizável"));
  await f.call({
    action: "archiveProfile",
    profileId: created.resourceId,
    operationId: randomUUID(),
    expectedRevision: 1,
    expectedPolicyRevision: 2,
  });
  const next = await f.call({ ...f.create("REUTILIZÁVEL"), expectedPolicyRevision: 3 });
  assert.notEqual(next.resourceId, created.resourceId);
  const first = await f.call({ action: "listProfiles", status: "active", pageSize: 2 });
  assert.ok(first.nextCursor);
  const second = await f.call({
    action: "listProfiles",
    status: "active",
    pageSize: 2,
    cursor: first.nextCursor,
  });
  assert.equal(new Set([...first.items, ...second.items].map((p) => p.id)).size, 4);
  await assert.rejects(
    f.call({ action: "listProfiles", status: "archived", cursor: first.nextCursor }),
    reason("INVALID_REQUEST"),
  );
  const archived = await f.call({ action: "listProfiles", status: "archived" });
  assert.deepEqual(
    archived.items.map((p) => p.id),
    [created.resourceId],
  );
});
