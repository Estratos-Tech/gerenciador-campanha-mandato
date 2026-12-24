const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180" ||
  process.env.GCLOUD_PROJECT !== "demo-campanha-bb"
)
  throw Error("Somente emulador demo local.");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const {
  handleMandatoPlatformBilling: handle,
  handleMandatoDeploymentActivation: accept,
} = require("../lib/mandato-platform-billing");
const { V2_PERMISSIONS, readMandatoV2Context } = require("../lib/mandato-policy-v2");
const { handleMandatoTeamV2 } = require("../lib/mandato-team-v2");
const {
  readMandatoAuthorization,
  assertMandatoOperationalAction,
} = require("../lib/mandato-authorization");
const { civilDate, dueOn, addMonths } = require("../lib/mandato-plan-entitlements");
const db = getFirestore(
  initializeApp({ projectId: "demo-campanha-bb" }, "billing-" + randomUUID()),
);
after(() => db.terminate());
const permissions = V2_PERMISSIONS.map((p) => p.id).sort();
const cpf = "52998224725";
const { electoralBindingKey, parliamentarianKey } = require('../lib/mandato-my-result-identity');
const reason = (r) => (e) => e.details?.reason === r;
async function setup() {
  const uid = randomUUID();
  await db.doc(`users/${uid}`).set({ active: true, role: "admin", platformRole: "platform_admin" });
  let time = Date.parse("2026-01-12T15:00:00Z");
  const options = {
    enabled: true,
    emailHistoryKey: () => Buffer.alloc(32,1).toString("base64"),
    recipientKey: randomBytes(32),
    now: () => time,
    lookupAccountByEmail: async () => null,
    isProjectAdminEmail: async () => false,
    resolveIdentity: async (source, id) => ({
      source,
      id,
      name: "Pessoa Sintética " + randomUUID().slice(0, 8),
      uf: "sp",
      party: "TESTE",
    }),
  };
  const call = (q) => handle(db, uid, { version: 1, ...q }, options),
    mut = (q) => call({ operationId: randomUUID(), ...q });
  const planId = randomUUID(),
    plan = {
      name: "Plano sintético",
      description: "Teste local",
      monthlyAmountCents: 10000,
      permissionIds: permissions,
    };
  await mut({ action: "savePlan", planId, expectedRevision: null, status: "active", plan });
  const create = () =>
    mut({
      action: "createDeployment",
      identity: { source: "camara", id: String(Math.floor(Math.random() * 80000000) + 10000000), cpf, email: "parliamentarian@example.invalid" },
      planId,
      planRevision: 1,
      baseYear: 2026,
      sourceMode: "public",
      recipient: "fixture@example.invalid",
    });
  const deployment = await create();
  return {
    uid,
    call,
    mut,
    planId,
    plan,
    options,
    create,
    deployment,
    setTime: (value) => (time = Date.parse(value)),
  };
}
const get = (f) => f.call({ action: "getDeployment", tenantId: f.deployment.resourceId });
const activate = async (f) =>
  f.mut({
    action: "activateDeployment",
    tenantId: f.deployment.resourceId,
    expectedRevision: (await get(f)).revision,
  });
const accepted = async (f) => {
  const uid = randomUUID();
  await accept(
    db,
    { uid, email: "fixture@example.invalid", emailVerified: true },
    { version: 1, action: "accept", operationId: randomUUID(), token: f.deployment.token },
    f.options,
  );
  return uid;
};

test("C10 salvar funcionalidades propaga teto sem alterar acordo, preço ou fatura emitida", async () => {
  const { readMandatoPlanCeiling } = require("../lib/mandato-plan-entitlements");
  const f = await setup();
  await activate(f);
  await accepted(f);
  const tenantId = f.deployment.resourceId;
  f.setTime("2026-02-01T12:00:00Z");
  const invoice = await f.mut({ action: "generateInvoice", tenantId, competence: "2026-02" });
  const agreementRef = db.doc(`mandatoBillingAgreements/${tenantId}`);
  const chargeRef = db.doc(`mandatoBillingCharges/${invoice.resourceId}`);
  const beforeAgreement = (await agreementRef.get()).data(), beforeCharge = (await chargeRef.get()).data();
  const ceiling = () => db.runTransaction(async tx => readMandatoPlanCeiling(db, tx, tenantId,
    (await tx.get(db.doc(`tenants/${tenantId}`))).data()));
  assert.ok(!(await ceiling()).has("umbrella.manage"));
  await f.mut({ action: "savePlan", planId: f.planId, expectedRevision: 1, status: "active",
    plan: { ...f.plan, monthlyAmountCents: 90000, permissionIds: [...permissions, "umbrella.manage"] } });
  assert.ok((await ceiling()).has("umbrella.manage"));
  const targetPlanId = randomUUID();
  await f.mut({ action: "savePlan", planId: targetPlanId, expectedRevision: null, status: "active", plan: f.plan });
  const downgrade = { tenantId, planId: targetPlanId, planRevision: 1, effectiveCompetence: "2027-01" };
  const preview = await f.call({ action: "previewPlanChange", ...downgrade });
  assert.equal(preview.umbrellaLossPolicyRequired, true);
  await assert.rejects(f.mut({ action: "changePlan", ...downgrade, expectedRevision: beforeAgreement.revision }), reason("INVALID_REQUEST"));
  await f.mut({ action: "savePlan", planId: f.planId, expectedRevision: 2, status: "active", plan: f.plan });
  assert.ok(!(await ceiling()).has("umbrella.manage"));
  assert.deepEqual((await agreementRef.get()).data(), beforeAgreement);
  assert.deepEqual((await chargeRef.get()).data(), beforeCharge);
  assert.equal(beforeCharge.dueCents, 10000);
});

test('C10 registra candidatura e número confirmados pelo servidor na implantação', async () => {
  const f = await setup();
  const original = f.options.resolveIdentity;
  f.options.resolveIdentity = async (source, id) => {
    const identity = await original(source, id);
    const binding = { year: 2022, office: 6, uf: 'sp', number: '1234', sequence: '1234567' };
    return { ...identity, myResultDefault: { binding, evidence: { version: 1, identityKey: parliamentarianKey(identity), bindingKey: electoralBindingKey(binding), identitySource: 'https://dadosabertos.camara.leg.br/api/v2/deputados/' + id, registrationSource: 'https://cdn.tse.jus.br/estatistica/sead/odsele/consulta_cand/consulta_cand_2022.zip', registrationUpdatedAt: null, checkedAt: new Date().toISOString() } } };
  };
  const deployment = await f.create();
  const tenant = (await db.doc(`tenants/${deployment.resourceId}`).get()).data();
  assert.equal(tenant.tseCandidateNumber, '1234');
  assert.equal(tenant.tseYear, 2022);
  assert.equal(tenant.myResultElections['2022'].binding.sequence, '1234567');
  assert.equal(tenant.parliamentarian.myResultDefault, undefined);
});

test("C10 recusa conta preexistente e identidade IAM; reemite ao destinatário que criou conta após o convite", async () => {
  const f = await setup();
  f.options.lookupAccountByEmail = async address => ({ uid: randomUUID(), email: address, emailVerified: false, disabled: false });
  await assert.rejects(f.create(), reason("INVITED_ACCOUNT_EXISTS"));
  const revision = (await get(f)).revision;
  const reissued = await f.mut({ action: "reissueAdministratorInvitation", tenantId: f.deployment.resourceId,
    expectedRevision: revision, recipient: "fixture@example.invalid" });
  assert.ok(reissued.token);
  await assert.rejects(f.mut({ action: "reissueAdministratorInvitation", tenantId: f.deployment.resourceId,
    expectedRevision: reissued.revision, recipient: "other@example.invalid" }), reason("INVITED_ACCOUNT_EXISTS"));
  f.options.isProjectAdminEmail = async address => address === "fixture@example.invalid";
  await assert.rejects(accept(db, { uid: randomUUID(), email: "fixture@example.invalid", emailVerified: false },
    { version: 1, action: "accept", operationId: randomUUID(), token: reissued.token }, f.options), reason("PLATFORM_IDENTITY_FORBIDDEN"));
  await assert.rejects(f.create(), reason("PLATFORM_IDENTITY_FORBIDDEN"));
  f.options.isProjectAdminEmail = async () => { throw Error("IAM unavailable"); };
  await assert.rejects(f.create(), reason("DEPENDENCY_UNAVAILABLE"));
});

test("C10 implantação e ativação independem da verificação do e-mail", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  assert.equal((await get(f)).administratorUid, null);
  const detail = await get(f);
  assert.equal(detail.sourceMode, 'both');
  assert.equal(detail.identity.cpf, cpf);
  assert.equal(detail.identity.email, 'parliamentarian@example.invalid');
  const agreement = (await db.doc(`mandatoBillingAgreements/${tenantId}`).get()).data();
  assert.ok(agreement.parliamentarianCpfEncrypted?.ciphertext);
  assert.doesNotMatch(JSON.stringify(agreement), new RegExp(cpf));
  assert.ok(agreement.parliamentarianEmailEncrypted?.ciphertext);
  assert.doesNotMatch(JSON.stringify(agreement), /parliamentarian@example\.invalid/);
  assert.equal((await db.doc(`tenants/${tenantId}`).get()).get('parliamentarian.email'), undefined);
  const summaries=await f.call({action:'listDeployments'});
  assert.ok(summaries.items.every(row=>row.identity.email===undefined));
  assert.equal((await db.doc(`tenants/${tenantId}`).get()).get("parliamentarian.cpf"), undefined);
  await activate(f);
  assert.equal((await get(f)).status, "active");
  const op = randomUUID(),
    actor = { uid: randomUUID(), email: "fixture@example.invalid", emailVerified: false },
    q = { version: 1, action: "accept", operationId: op, token: f.deployment.token };
  await assert.rejects(
    accept(db, { ...actor, emailVerified: true, email: "other@example.invalid" }, q, f.options),
    reason("INVITATION_IDENTITY_MISMATCH"),
  );
  const result = await accept(db, actor, q, f.options);
  assert.deepEqual(await accept(db, actor, q, f.options), result);
  const user = (await db.doc(`users/${actor.uid}`).get()).data();
  assert.equal(user.platformRole, null);
  assert.equal(user.onboardingOnly, false);
  const context = await db.runTransaction((tx) => readMandatoV2Context(db, tx, actor.uid));
  assert.deepEqual(context.permissionIds, [...new Set([...permissions,"gabinete.entregas.read","gabinete.entregas.test"])].sort());
  const nav = await handleMandatoTeamV2(
    db,
    actor.uid,
    { version: 2, action: "getNavigationContext" },
    {
      enabled: true,
      cursorKey: randomBytes(32),
      availableDestinationIds: ["office.team", "budget.dashboard"],
    },
  );
  assert.ok(nav.destinationIds.includes("office.team"));
  const reread = await f.call({
    action: "inspectOperation",
    operationId: f.deployment.operationId,
  });
  assert.equal(reread.token, undefined);
  const stored = JSON.stringify(
    (await db.doc(`mandatoBillingAgreements/${tenantId}`).get()).data(),
  );
  assert.ok(!stored.includes("fixture@example.invalid"));
  assert.ok(!stored.includes(f.deployment.token));
  assert.ok(!stored.includes(cpf), "Plain CPF must not be persisted in the agreement");
});

test("C10 rejeita CPF inválido antes de criar implantação", async () => {
  const f = await setup();
  await assert.rejects(f.mut({
    action: "createDeployment",
    identity: { source: "camara", id: String(Math.floor(Math.random() * 80000000) + 10000000), cpf: "11111111111", email: "parliamentarian@example.invalid" },
    planId: f.planId,
    planRevision: 1,
    baseYear: 2026,
    sourceMode: "public",
    recipient: "fixture@example.invalid",
  }), reason("INVALID_REQUEST"));
});

test("C10 aceite com implantação incompleta fica restrito; conclusão administrativa posterior libera membro seguro", async () => {
  const f = await setup();
  await db.doc(`mandatoBillingAgreements/${f.deployment.resourceId}`).update({baseYear:null});
  const uid = await accepted(f);
  assert.equal((await db.doc(`users/${uid}`).get()).get("onboardingOnly"), true);
  await assert.rejects(
    db.runTransaction((tx) => readMandatoV2Context(db, tx, uid)),
    reason("TENANT_UNAVAILABLE"),
  );
  await f.mut({action:'configureDeployment',tenantId:f.deployment.resourceId,expectedRevision:(await get(f)).revision,baseYear:2026,sourceMode:'public',dueDay:10});
  await activate(f);
  assert.equal((await db.doc(`users/${uid}`).get()).get("onboardingOnly"), false);
  assert.equal(
    (await db.runTransaction((tx) => readMandatoV2Context(db, tx, uid))).tenantId,
    f.deployment.resourceId,
  );
});

test("C10 autorização persistida, validação, revisão e UUID impedem escalada e duplicação", async () => {
  const f = await setup();
  await assert.rejects(
    handle(db, undefined, { version: 1, action: "listPlans" }, f.options),
    reason("AUTH_REQUIRED"),
  );
  const actor = randomUUID();
  await db.doc(`users/${actor}`).set({ active: true, role: "admin", platformRole: null });
  await assert.rejects(
    handle(db, actor, { version: 1, action: "listPlans" }, f.options),
    reason("ACTION_FORBIDDEN"),
  );
  const operationId = randomUUID(),
    q = {
      action: "configureDeployment",
      tenantId: f.deployment.resourceId,
      expectedRevision: 1,
      baseYear: 2027,
      sourceMode: "authenticated",
      dueDay: 31,
      operationId,
    };
  const first = await f.call(q);
  assert.equal((await get(f)).sourceMode, 'both');
  assert.deepEqual(await f.call(q), first);
  await assert.rejects(f.call({ ...q, baseYear: 2028 }), reason("IDEMPOTENCY_CONFLICT"));
  await assert.rejects(
    f.mut({ ...q, operationId: randomUUID(), expectedRevision: 1 }),
    reason("REVISION_CONFLICT"),
  );
  await assert.rejects(
    f.mut({
      action: "savePlan",
      planId: randomUUID(),
      expectedRevision: null,
      status: "active",
      plan: { ...f.plan, permissionIds: ["platform.enter"] },
    }),
    reason("UNKNOWN_PERMISSION"),
  );
  await assert.rejects(
    f.call({ action: "getDeployment", tenantId: f.deployment.resourceId, role: "platform_admin" }),
    reason("INVALID_REQUEST"),
  );
  await db.doc(`users/${f.uid}`).update({ active: false });
  await assert.rejects(
    f.call({ action: "inspectOperation", operationId }),
    reason("ACTION_FORBIDDEN"),
  );
});

test("C10 primeira fatura integral no mês seguinte; pagamento parcial vencido, estorno e histórico imutável", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  await activate(f);
  await assert.rejects(
    f.mut({ action: "generateInvoice", tenantId, competence: "2026-01" }),
    reason("INVOICE_NOT_ELIGIBLE"),
  );
  f.setTime("2026-02-09T15:00:00Z");
  const generated = await f.mut({ action: "generateInvoice", tenantId, competence: "2026-02" }),
    invoiceId = generated.resourceId;
  const again = await f.mut({ action: "generateInvoice", tenantId, competence: "2026-02" });
  assert.equal(again.resourceId, invoiceId);
  let invoice = (await f.call({ action: "getInvoice", invoiceId })).invoice;
  assert.equal(invoice.dueCents, 10000);
  assert.equal(invoice.dueOn, "2026-02-10");
  assert.equal(invoice.state, "pending");
  const payment = await f.mut({
    action: "recordPayment",
    invoiceId,
    expectedRevision: 1,
    amountCents: 3000,
    paidOn: "2026-02-09",
    observation: "Parcial sintético",
  });
  assert.equal((await f.call({ action: "getInvoice", invoiceId })).invoice.state, "partial");
  f.setTime("2026-02-11T03:00:00Z");
  assert.equal((await f.call({ action: "getInvoice", invoiceId })).invoice.state, "overdue");
  await assert.rejects(
    f.mut({
      action: "recordPayment",
      invoiceId,
      expectedRevision: 2,
      amountCents: 8000,
      paidOn: "2026-02-11",
      observation: "",
    }),
    reason("PAYMENT_EXCEEDS_BALANCE"),
  );
  await f.mut({
    action: "reversePayment",
    invoiceId,
    expectedRevision: 2,
    paymentId: payment.entryId,
    reason: "Correção sintética",
  });
  const history = await f.call({ action: "getInvoice", invoiceId });
  assert.equal(history.entries.length, 2);
  assert.equal(history.entries[0].amountCents, 3000);
  assert.equal(history.entries[1].amountCents, -3000);
  await assert.rejects(
    f.mut({
      action: "reversePayment",
      invoiceId,
      expectedRevision: 3,
      paymentId: payment.entryId,
      reason: "Repetição",
    }),
    reason("SCHEDULE_CONFLICT"),
  );
  await f.mut({
    action: "recordPayment",
    invoiceId,
    expectedRevision: 3,
    amountCents: 10000,
    paidOn: "2026-02-11",
    observation: "",
  });
  invoice = (await f.call({ action: "getInvoice", invoiceId })).invoice;
  assert.equal(invoice.state, "paid");
  assert.equal(invoice.balanceCents, 0);
  const listed = await f.call({
    action: "listInvoices",
    fromCompetence: "2026-02",
    toCompetence: "2026-02",
    tenantId,
    state: "paid",
  });
  assert.equal(listed.items.length, 1);
  assert.equal(listed.totals.paidCents, 10000);
});

test("C10 cancelamento preserva competência em curso, corta futuras e libera identidade para novo gabinete", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  await activate(f);
  f.setTime("2026-03-11T15:00:00Z");
  await f.mut({
    action: "cancelDeployment",
    tenantId,
    expectedRevision: (await get(f)).revision,
    reason: "Encerramento sintético",
  });
  await f.mut({ action: "generateInvoice", tenantId, competence: "2026-03" });
  f.setTime("2026-04-11T15:00:00Z");
  await assert.rejects(
    f.mut({ action: "generateInvoice", tenantId, competence: "2026-04" }),
    reason("INVOICE_NOT_ELIGIBLE"),
  );
  assert.equal(
    (
      await accept(
        db,
        undefined,
        { version: 1, action: "inspect", token: f.deployment.token },
        f.options,
      )
    ).state,
    "unavailable",
  );
  const identity = (await get(f)).identity;
  const next = await f.mut({
    action: "createDeployment",
    identity: { source: identity.source, id: identity.id, cpf, email: "parliamentarian@example.invalid" },
    planId: f.planId,
    planRevision: 1,
    baseYear: 2026,
    sourceMode: "public",
    recipient: "fixture@example.invalid",
  });
  assert.notEqual(next.resourceId, tenantId);
});

test("C10 reajuste preserva primeira cobrança, só selecionados, calendário estritamente posterior e snapshots", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  await activate(f);
  const other = await f.create();
  await f.mut({ action: "activateDeployment", tenantId: other.resourceId, expectedRevision: 1 });
  await f.mut({
    action: "savePlan",
    planId: f.planId,
    expectedRevision: 1,
    status: "active",
    plan: { ...f.plan, monthlyAmountCents: 20000 },
  });
  f.setTime("2026-03-09T15:00:00Z");
  const result = await f.mut({
    action: "repriceCabinets",
    planId: f.planId,
    planRevision: 2,
    tenantIds: [tenantId],
    expectedRevisions: { [tenantId]: (await get(f)).revision },
    reason: "Reajuste sintético",
  });
  assert.equal(result.items[0].effectiveCompetence, "2026-04");
  assert.equal(
    (await f.call({ action: "getDeployment", tenantId: other.resourceId })).terms.length,
    1,
  );
  const march = await f.mut({ action: "generateInvoice", tenantId, competence: "2026-03" });
  assert.equal(
    (await f.call({ action: "getInvoice", invoiceId: march.resourceId })).invoice.dueCents,
    10000,
  );
  f.setTime("2026-04-11T15:00:00Z");
  const april = await f.mut({ action: "generateInvoice", tenantId, competence: "2026-04" });
  assert.equal(
    (await f.call({ action: "getInvoice", invoiceId: april.resourceId })).invoice.dueCents,
    20000,
  );
  // Changing on due day at midnight local: next eligible due is April, new price in May.
  const g = await setup();
  await activate(g);
  await g.mut({
    action: "savePlan",
    planId: g.planId,
    expectedRevision: 1,
    status: "active",
    plan: { ...g.plan, monthlyAmountCents: 12000 },
  });
  g.setTime("2026-03-10T03:00:00Z");
  const edge = await g.mut({
    action: "repriceCabinets",
    planId: g.planId,
    planRevision: 2,
    tenantIds: [g.deployment.resourceId],
    expectedRevisions: { [g.deployment.resourceId]: 2 },
    reason: "Fronteira",
  });
  assert.equal(edge.items[0].effectiveCompetence, "2026-05");
});

test("C10 troca de plano prévia e teto transacional removem e restauram grants sem apagar atribuições", async () => {
  const f = await setup();
  await activate(f);
  const uid = await accepted(f),
    tenantId = f.deployment.resourceId;
  const before = (await db.doc(`users/${uid}`).get()).data(),
    restricted = randomUUID(),
    permission = "orcamento.emendas.read";
  const reduced = permissions.filter((x) => !x.startsWith("orcamento."));
  await f.mut({
    action: "savePlan",
    planId: restricted,
    expectedRevision: null,
    status: "active",
    plan: {
      ...f.plan,
      name: "Restrito",
      permissionIds: reduced,
    },
  });
  const preview = await f.call({
    action: "previewPlanChange",
    tenantId,
    planId: restricted,
    planRevision: 1,
    effectiveCompetence: "2026-02",
  });
  assert.ok(preview.removedPermissionIds.includes(permission));
  assert.ok(preview.affectedUsers.some((u) => u.uid === uid));
  await f.mut({
    action: "changePlan",
    tenantId,
    expectedRevision: (await get(f)).revision,
    planId: restricted,
    planRevision: 1,
    effectiveCompetence: "2026-02",
  });
  let context = await db.runTransaction((tx) => readMandatoAuthorization(db, tx, uid));
  assert.throws(() => assertMandatoOperationalAction(context.actor, permission, tenantId));
  const current = (await db.doc(`users/${uid}`).get()).data();
  assert.deepEqual(current, before);
  const currentMonth = civilDate().slice(0, 7),
    future = addMonths(currentMonth, 1);
  f.setTime(currentMonth + "-15T15:00:00Z");
  await f.mut({
    action: "changePlan",
    tenantId,
    expectedRevision: (await get(f)).revision,
    planId: f.planId,
    planRevision: 1,
    effectiveCompetence: future,
  });
  // Observe the same scheduled snapshot at a future clock without rewriting members.
  const originalNow = Date.now;
  Date.now = () => Date.parse(future + "-01T15:00:00Z");
  try {
    context = await db.runTransaction((tx) => readMandatoAuthorization(db, tx, uid));
    assert.doesNotThrow(() => assertMandatoOperationalAction(context.actor, permission, tenantId));
  } finally {
    Date.now = originalNow;
  }
  assert.deepEqual((await db.doc(`users/${uid}`).get()).data(), before);
});

test("C10 antecipa acesso do plano agendado sem antecipar preço ou vencimento", async () => {
  const f = await setup();
  await activate(f);
  const uid = await accepted(f), tenantId = f.deployment.resourceId;
  const restrictedPlanId = randomUUID();
  await f.mut({ action: "savePlan", planId: restrictedPlanId, expectedRevision: null, status: "active",
    plan: { ...f.plan, name: "Restrito", permissionIds: permissions.filter(p => !p.startsWith("orcamento.")) } });
  await f.mut({ action: "changePlan", tenantId, expectedRevision: (await get(f)).revision,
    planId: restrictedPlanId, planRevision: 1, effectiveCompetence: "2026-02" });
  await assert.rejects(f.mut({ action: "advancePlanAccess", tenantId,
    expectedRevision: (await get(f)).revision, planId: restrictedPlanId,
    planRevision: 1, effectiveCompetence: "2026-02" }), reason("SCHEDULE_CONFLICT"));
  const currentMonth = civilDate().slice(0, 7), future = addMonths(currentMonth, 1);
  f.setTime(currentMonth + "-01T12:00:00Z");
  await f.mut({ action: "changePlan", tenantId, expectedRevision: (await get(f)).revision,
    planId: f.planId, planRevision: 1, effectiveCompetence: future });
  const before = await get(f);
  assert.ok(before.capabilities.includes("advancePlanAccess"));
  const deniedBefore = await db.runTransaction(tx => readMandatoAuthorization(db, tx, uid));
  assert.throws(() => assertMandatoOperationalAction(deniedBefore.actor, "orcamento.emendas.read", tenantId));
  await assert.rejects(f.mut({ action: "advancePlanAccess", tenantId, expectedRevision: before.revision,
    planId: restrictedPlanId, planRevision: 1, effectiveCompetence: future }), reason("SCHEDULE_CONFLICT"));
  const operationId = randomUUID();
  const request = { action: "advancePlanAccess", operationId, tenantId, expectedRevision: before.revision,
    planId: f.planId, planRevision: 1, effectiveCompetence: future };
  const advanced = await f.call(request);
  assert.deepEqual(await f.call(request), advanced);
  const after = await get(f);
  assert.deepEqual(after.terms, before.terms);
  assert.equal(after.dueDay, before.dueDay);
  assert.deepEqual(after.earlyAccess, { planId: f.planId, planRevision: 1,
    effectiveCompetence: future, activatedAt: advanced.accessActivatedAt });
  const permitted = await db.runTransaction(tx => readMandatoAuthorization(db, tx, uid));
  assert.doesNotThrow(() => assertMandatoOperationalAction(permitted.actor, "orcamento.emendas.read", tenantId));
  await assert.rejects(f.mut({ ...request, operationId: randomUUID(), expectedRevision: after.revision }), reason("SCHEDULE_CONFLICT"));
  const invoice = await f.mut({ action: "generateInvoice", tenantId, competence: currentMonth });
  const charged = await f.call({ action: "getInvoice", invoiceId: invoice.resourceId });
  assert.equal(charged.invoice.planId, restrictedPlanId);
  assert.equal(charged.invoice.dueOn, dueOn(currentMonth, before.dueDay));
  const originalNow = Date.now;
  Date.now = () => Date.parse(future + "-01T15:00:00Z");
  try {
    const next = await db.runTransaction(tx => readMandatoV2Context(db, tx, uid));
    assert.ok(next.permissionIds.includes("orcamento.emendas.read"));
  } finally { Date.now = originalNow; }
});

test("C10 reemissão invalida token, recusa adoção de conta e não vaza destinatário", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId,
    old = f.deployment.token;
  const issued = await f.mut({
    action: "reissueAdministratorInvitation",
    tenantId,
    expectedRevision: 1,
    recipient: "fixture@example.invalid",
  });
  assert.equal(
    (await accept(db, undefined, { version: 1, action: "inspect", token: old }, f.options)).state,
    "unavailable",
  );
  assert.equal(
    (await accept(db, undefined, { version: 1, action: "inspect", token: issued.token }, f.options))
      .state,
    "available",
  );
  const actor = { uid: randomUUID(), email: "fixture@example.invalid", emailVerified: true };
  await db
    .doc(`users/${actor.uid}`)
    .set({ active: true, role: "admin", platformRole: "platform_admin" });
  await assert.rejects(
    accept(
      db,
      actor,
      { version: 1, action: "accept", operationId: randomUUID(), token: issued.token },
      f.options,
    ),
    reason("IDENTITY_ALREADY_BOUND"),
  );
  assert.equal((await db.doc(`users/${actor.uid}`).get()).get("platformRole"), "platform_admin");
});

test("C10 datas civis, virada de ano e fevereiro usam calendário contratado", () => {
  assert.equal(civilDate(Date.parse("2026-03-10T02:59:59Z")), "2026-03-09");
  assert.equal(civilDate(Date.parse("2026-03-10T03:00:00Z")), "2026-03-10");
  assert.equal(dueOn("2028-02", 31), "2028-02-29");
  assert.equal(dueOn("2026-02", 31), "2026-02-28");
  assert.equal(addMonths("2026-12", 1), "2027-01");
});

test("C10 concorrência serializa geração e pagamentos; falha de um selecionado não reajusta os demais", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  await activate(f);
  f.setTime("2026-02-09T15:00:00Z");
  const results = await Promise.all(
    Array.from({ length: 3 }, () =>
      f.mut({ action: "generateInvoice", tenantId, competence: "2026-02" }),
    ),
  );
  assert.equal(new Set(results.map((r) => r.resourceId)).size, 1);
  const invoiceId = results[0].resourceId;
  const payments = await Promise.allSettled(
    [1, 2].map(() =>
      f.mut({
        action: "recordPayment",
        invoiceId,
        expectedRevision: 1,
        amountCents: 7000,
        paidOn: "2026-02-09",
        observation: "",
      }),
    ),
  );
  assert.equal(payments.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(payments.filter((r) => r.status === "rejected").length, 1);
  const invoice = await f.call({ action: "getInvoice", invoiceId });
  assert.equal(invoice.invoice.paidCents, 7000);
  assert.equal(invoice.entries.length, 1);
  const before = (await get(f)).terms;
  await f.mut({
    action: "savePlan",
    planId: f.planId,
    expectedRevision: 1,
    status: "active",
    plan: { ...f.plan, monthlyAmountCents: 20000 },
  });
  const other = await f.mut({
    action: "createDeployment",
    identity: { source: "camara", id: String(Math.floor(Math.random() * 80000000) + 10000000), cpf, email: "parliamentarian@example.invalid" },
    planId: f.planId,
    planRevision: 2,
    baseYear: 2026,
    sourceMode: "public",
    recipient: "fixture@example.invalid",
  });
  await f.mut({ action: "activateDeployment", tenantId: other.resourceId, expectedRevision: 1 });
  await assert.rejects(
    f.mut({
      action: "repriceCabinets",
      planId: f.planId,
      planRevision: 2,
      tenantIds: [tenantId, other.resourceId],
      expectedRevisions: { [tenantId]: (await get(f)).revision, [other.resourceId]: 99 },
      reason: "Lote inválido",
    }),
    reason("REVISION_CONFLICT"),
  );
  assert.deepEqual((await get(f)).terms, before);
});

test("C10 falha de catálogo não cria tenant; limite e calendário inválido não deixam recibo financeiro", async () => {
  const f = await setup(),
    operationId = randomUUID();
  await assert.rejects(
    handle(
      db,
      f.uid,
      {
        version: 1,
        action: "createDeployment",
        operationId,
        identity: { source: "camara", id: "99999999", cpf, email: "parliamentarian@example.invalid" },
        planId: f.planId,
        planRevision: 1,
        baseYear: 2026,
        sourceMode: "public",
        recipient: "fixture@example.invalid",
      },
      {
        ...f.options,
        resolveIdentity: async () => {
          throw Error("synthetic");
        },
      },
    ),
    reason("OFFICIAL_IDENTITY_UNAVAILABLE"),
  );
  assert.equal((await f.call({ action: "inspectOperation", operationId })).status, "unknown");
  await activate(f);
  f.setTime("2026-02-09T15:00:00Z");
  const generated = await f.mut({
    action: "generateInvoice",
    tenantId: f.deployment.resourceId,
    competence: "2026-02",
  });
  await assert.rejects(
    f.mut({
      action: "recordPayment",
      invoiceId: generated.resourceId,
      expectedRevision: 1,
      amountCents: 100,
      paidOn: "2026-02-30",
      observation: "",
    }),
    reason("INVALID_REQUEST"),
  );
  assert.equal(
    (await f.call({ action: "getInvoice", invoiceId: generated.resourceId })).entries.length,
    0,
  );
  await assert.rejects(
    f.call({ action: "listInvoices", fromCompetence: "2026-01", toCompetence: "2027-01" }),
    reason("INVALID_REQUEST"),
  );
});

test("C10 reajuste antes da primeira cobrança preserva a primeira; dia 31 e ano bissexto", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  await f.mut({
    action: "configureDeployment",
    tenantId,
    expectedRevision: 1,
    baseYear: 2028,
    sourceMode: "public",
    dueDay: 31,
  });
  f.setTime("2028-01-12T15:00:00Z");
  // Initial invitation needs reissue after the simulated two-year gap.
  await f.mut({
    action: "reissueAdministratorInvitation",
    tenantId,
    expectedRevision: 2,
    recipient: "fixture@example.invalid",
  });
  await activate(f);
  await f.mut({
    action: "savePlan",
    planId: f.planId,
    expectedRevision: 1,
    status: "active",
    plan: { ...f.plan, monthlyAmountCents: 15000 },
  });
  const repriced = await f.mut({
    action: "repriceCabinets",
    planId: f.planId,
    planRevision: 2,
    tenantIds: [tenantId],
    expectedRevisions: { [tenantId]: (await get(f)).revision },
    reason: "Primeira cobrança",
  });
  assert.equal(repriced.items[0].effectiveCompetence, "2028-03");
  f.setTime("2028-02-29T02:59:59Z");
  const feb = await f.mut({ action: "generateInvoice", tenantId, competence: "2028-02" });
  let invoice = (await f.call({ action: "getInvoice", invoiceId: feb.resourceId })).invoice;
  assert.equal(invoice.dueOn, "2028-02-29");
  assert.equal(invoice.dueCents, 10000);
  assert.equal(invoice.state, "pending");
  f.setTime("2028-03-01T03:00:00Z");
  invoice = (await f.call({ action: "getInvoice", invoiceId: feb.resourceId })).invoice;
  assert.equal(invoice.state, "overdue");
  const march = await f.mut({ action: "generateInvoice", tenantId, competence: "2028-03" });
  assert.equal(
    (await f.call({ action: "getInvoice", invoiceId: march.resourceId })).invoice.dueCents,
    15000,
  );
});

test("C10 primeiro gestor usa equipe/perfis C02 e não delega ação retirada do plano", async () => {
  const { handleMandatoMembershipV2 } = require("../lib/mandato-membership-v2");
  const f = await setup();
  await activate(f);
  const manager = await accepted(f),
    tenantId = f.deployment.resourceId;
  const generation = async () =>
    (await db.doc(`mandatoGovernance/${tenantId}`).get()).get("policyRevision");
  const team = (q) =>
    handleMandatoTeamV2(
      db,
      manager,
      { version: 2, ...q },
      { enabled: true, cursorKey: randomBytes(32) },
    );
  const made = await team({
    action: "createProfile",
    name: "Assessoria de teste",
    permissionIds: ["orcamento.emendas.read"],
    operationId: randomUUID(),
    expectedPolicyRevision: await generation(),
  });
  const options = { enabled: true, tokenKey: randomBytes(32) };
  const invite = await handleMandatoMembershipV2(
    db,
    { uid: manager, email: "fixture@example.invalid", emailVerified: true },
    {
      version: 2,
      action: "createInvitation",
      operationId: randomUUID(),
      recipient: "assessor@example.invalid",
      profileIds: [made.resourceId],
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      expectedPolicyRevision: await generation(),
    },
    options,
  );
  const assessor = randomUUID();
  await handleMandatoMembershipV2(
    db,
    { uid: assessor, email: "assessor@example.invalid", emailVerified: true },
    { version: 2, action: "acceptInvitation", operationId: randomUUID(), token: invite.token },
    options,
  );
  const before = (await db.doc(`users/${assessor}`).get()).data();
  assert.deepEqual(
    (await db.runTransaction((tx) => readMandatoV2Context(db, tx, assessor))).permissionIds,
    ["orcamento.emendas.read"],
  );
  const reduced = permissions.filter((x) => !x.startsWith("orcamento.")),
    planId = randomUUID();
  await f.mut({
    action: "savePlan",
    planId,
    expectedRevision: null,
    status: "active",
    plan: {
      ...f.plan,
      name: "Sem orçamento",
      permissionIds: reduced,
    },
  });
  await f.mut({
    action: "changePlan",
    tenantId,
    expectedRevision: (await get(f)).revision,
    planId,
    planRevision: 1,
    effectiveCompetence: "2026-02",
  });
  assert.deepEqual(
    (await db.runTransaction((tx) => readMandatoV2Context(db, tx, assessor))).permissionIds,
    [],
  );
  assert.deepEqual((await db.doc(`users/${assessor}`).get()).data(), before);
  await assert.rejects(
    team({
      action: "createProfile",
      name: "Tentativa fora do plano",
      permissionIds: ["orcamento.emendas.read"],
      operationId: randomUUID(),
      expectedPolicyRevision: await generation(),
    }),
    reason("ACTION_FORBIDDEN"),
  );
  // Removing ineffective grants from someone else's profile remains possible.
  await team({
    action: "updateProfile",
    profileId: made.resourceId,
    name: "Assessoria de teste",
    permissionIds: [],
    expectedRevision: 1,
    operationId: randomUUID(),
    expectedPolicyRevision: await generation(),
  });
  assert.deepEqual(
    (await db.doc(`mandatoGovernance/${tenantId}/profiles/${made.resourceId}`).get()).get(
      "permissionIds",
    ),
    [],
  );
  await db.doc(`mandatoBillingAgreements/${tenantId}`).delete();
  await assert.rejects(
    db.runTransaction((tx) => readMandatoV2Context(db, tx, manager)),
    reason("POLICY_UNAVAILABLE"),
  );
});

test("C10 lista somente implantações Mandato C10 e não aceita reajuste disfarçado de troca", async () => {
  const f = await setup(),
    tenantId = f.deployment.resourceId;
  const legacyId = randomUUID();
  await db.doc(`tenants/${legacyId}`).set({ systemMode: "campaign", status: "active" });
  // Use a filtered isolated read: other scenarios may retain cancelled historical agreements.
  f.setTime("2028-12-01T15:00:00Z");
  const page = await f.call({ action: "listDeployments", status: "onboarding" });
  assert.ok(page.items.some((row) => row.tenantId === tenantId));
  assert.ok(!page.items.some((row) => row.tenantId === legacyId));
  const row = page.items.find((row) => row.tenantId === tenantId);
  assert.equal(row.planId, f.planId);
  assert.equal(row.administratorLinked, false);
  assert.equal(row.invitation.tokenHash, undefined);
  await assert.rejects(
    f.call({
      action: "previewPlanChange",
      tenantId,
      planId: f.planId,
      planRevision: 1,
      effectiveCompetence: "2029-01",
    }),
    reason("SCHEDULE_CONFLICT"),
  );
  await assert.rejects(
    f.mut({
      action: "savePlan",
      planId: randomUUID(),
      expectedRevision: null,
      status: "active",
      plan: {
        ...f.plan,
        initialProfiles: [{ name: "Administração do plano", permissionIds: permissions }],
      },
    }),
    reason("INVALID_REQUEST"),
  );
});


test("C10 destinatário recuperável somente nos detalhes, cifrado por gabinete e atualizado na reemissão", async () => {
  const f = await setup(), tenantId = f.deployment.resourceId;
  const ref = db.doc(`mandatoBillingAgreements/${tenantId}`);
  assert.equal((await get(f)).invitation.recipient, "fixture@example.invalid");
  const inspect = token => accept(db,undefined,{version:1,action:'inspect',token},f.options);
  assert.deepEqual(await inspect(f.deployment.token),{version:1,state:'available',recipient:'fixture@example.invalid'});
  assert.deepEqual(await inspect(randomBytes(32).toString('base64url')),{version:1,state:'unavailable'});
  const stored = (await ref.get()).data();
  assert.ok(stored.invitation.recipientEncrypted);
  assert.ok(!JSON.stringify(stored).includes("fixture@example.invalid"));
  await activate(f); // No administrator acceptance or email verification required.
  await f.mut({action:"reissueAdministratorInvitation",tenantId,expectedRevision:(await get(f)).revision,recipient:"next@example.invalid"});
  assert.equal((await get(f)).invitation.recipient,"next@example.invalid");
  assert.deepEqual(await inspect(f.deployment.token),{version:1,state:'unavailable'});
  const latest = (await ref.get()).data();
  const other = await f.create();
  await db.doc(`mandatoBillingAgreements/${other.resourceId}`).update({"invitation.recipientEncrypted":latest.invitation.recipientEncrypted});
  await assert.rejects(f.call({action:"getDeployment",tenantId:other.resourceId}));
  await ref.update({invitation: {...latest.invitation, recipientEncrypted: null}});
  assert.equal((await get(f)).invitation.recipient,null);
  const pending = await f.mut({action:'reissueAdministratorInvitation',tenantId,expectedRevision:(await get(f)).revision,recipient:'url@example.invalid'});
  const address = (await ref.get()).data().invitation;
  await ref.update({invitation:{...address,recipientEncrypted:null}});
  const inspectWith = recipient => accept(db,undefined,{version:1,action:'inspect',token:pending.token,recipient},f.options);
  assert.deepEqual(await inspectWith('url@example.invalid'),{version:1,state:'available',recipient:'url@example.invalid'});
  assert.deepEqual(await inspectWith('other@example.invalid'),{version:1,state:'unavailable'});

});


test("C10 aceite ativa implantação pronta atomicamente e retry não altera ativação", async () => {
  const f=await setup(), uid=randomUUID();
  const actor={uid,email:'fixture@example.invalid',emailVerified:true};
  const request={version:1,action:'accept',operationId:randomUUID(),token:f.deployment.token};
  const result=await accept(db,actor,request,f.options);
  assert.equal(result.tenantStatus,'active');
  assert.deepEqual(await accept(db,actor,request,f.options),result);
  const detail=await get(f);
  assert.equal(detail.status,'active');assert.ok(detail.activatedAt);
  assert.equal(detail.revision,result.revision);
  assert.equal((await db.doc(`users/${uid}`).get()).get('onboardingOnly'),false);
  assert.equal((await db.doc(`mandatoActivation/v1/bindings/${uid}`).get()).get('status'),'active');
  assert.equal((await db.runTransaction(tx=>readMandatoV2Context(db,tx,uid))).tenantId,f.deployment.resourceId);
});

test("C10 retomada de convite já aceito exige identidade, preparo e vínculo; não reinicia ativação", async () => {
  const f=await setup(), uid=await accepted(f), tenantId=f.deployment.resourceId;
  const agreement=db.doc(`mandatoBillingAgreements/${tenantId}`), tenant=db.doc(`tenants/${tenantId}`), user=db.doc(`users/${uid}`);
  // State left by the release which required an additional manual activation.
  await agreement.update({activatedAt:null});await tenant.update({status:'onboarding'});
  await user.update({onboardingOnly:true});
  await db.doc(`mandatoActivation/v1/bindings/${uid}`).update({status:'onboarding'});
  const actor={uid,email:'fixture@example.invalid',emailVerified:false}, request={version:1,action:'resume',operationId:randomUUID()};
  await assert.rejects(accept(db,undefined,request,f.options),reason('AUTH_REQUIRED'));
  await assert.rejects(accept(db,{...actor,email:undefined},request,f.options),reason('INVITATION_IDENTITY_MISMATCH'));
  await assert.rejects(accept(db,{...actor,email:'foreign@example.invalid'},request,f.options),reason('INVITATION_IDENTITY_MISMATCH'));
  await assert.rejects(accept(db,{...actor,uid:randomUUID()},request,f.options),reason('ACTION_FORBIDDEN'));
  await assert.rejects(accept(db,actor,{...request,tenantId:'foreign'},f.options),reason('INVALID_REQUEST'));
  await agreement.update({baseYear:null});
  await assert.rejects(accept(db,actor,request,f.options),reason('ONBOARDING_INCOMPLETE'));
  assert.equal((await tenant.get()).get('status'),'onboarding');
  await agreement.update({baseYear:2026});
  const [first,retry]=await Promise.all([accept(db,actor,request,f.options),accept(db,actor,request,f.options)]);
  assert.deepEqual(first,retry);assert.equal(first.tenantStatus,'active');
  const activated=(await agreement.get()).get('activatedAt');
  assert.equal((await tenant.get()).get('status'),'active');assert.equal((await user.get()).get('onboardingOnly'),false);
  await accept(db,actor,{...request,operationId:randomUUID()},f.options);
  assert.equal((await agreement.get()).get('activatedAt'),activated);
  for(const status of ['paused','cancelled']){
    await tenant.update({status});
    await assert.rejects(accept(db,actor,{...request,operationId:randomUUID()},f.options),reason('TENANT_UNAVAILABLE'));
    assert.equal((await tenant.get()).get('status'),status);
  }
});


test("C10 mesmo administrador reutiliza conta após cancelamento sem herdar perfis ou alterar histórico financeiro", async () => {
  const f=await setup(), uid=await accepted(f), oldTenant=f.deployment.resourceId;
  const user=db.doc(`users/${uid}`);
  await user.update({profileIds:[...(await user.get()).get('profileIds'),'previous_tenant_profile']});
  f.setTime('2026-02-12T15:00:00Z');
  const invoice=await f.mut({action:'generateInvoice',tenantId:oldTenant,competence:'2026-02'});
  const invoiceRef=db.doc(`mandatoBillingCharges/${invoice.resourceId}`), originalInvoice=(await invoiceRef.get()).data();
  await f.mut({action:'cancelDeployment',tenantId:oldTenant,expectedRevision:(await get(f)).revision,reason:'Teste de reutilização após cancelamento'});
  const agreement=db.doc(`mandatoBillingAgreements/${oldTenant}`), originalAgreement=(await agreement.get()).data();
  const deployment=await f.create(), request={version:1,action:'accept',operationId:randomUUID(),token:deployment.token};
  const actor={uid,email:'fixture@example.invalid',emailVerified:true};
  const result=await accept(db,actor,request,f.options);
  assert.equal(result.tenantStatus,'active');
  assert.deepEqual(await accept(db,actor,request,f.options),result);
  const current=(await user.get()).data();
  assert.equal(current.tenantId,deployment.resourceId);assert.equal(current.governanceTenantId,deployment.resourceId);
  assert.equal(current.profileIds.includes('previous_tenant_profile'),false);
  assert.equal((await db.doc(`mandatoActivation/v1/bindings/${uid}`).get()).get('tenantId'),deployment.resourceId);
  assert.equal((await db.doc(`tenants/${oldTenant}`).get()).get('status'),'cancelled');
  assert.equal((await db.doc(`mandatoGovernance/${oldTenant}`).get()).get('managerCount'),0);
  const archived=await agreement.collection('formerAdministrators').get();
  assert.equal(archived.size,1);assert.ok(archived.docs[0].get('profileIds').includes('previous_tenant_profile'));
  assert.deepEqual((await agreement.get()).data(),originalAgreement);
  assert.deepEqual((await invoiceRef.get()).data(),originalInvoice);
  assert.equal((await db.runTransaction(tx=>readMandatoV2Context(db,tx,uid))).tenantId,deployment.resourceId);
});

test("C10 conta existente não sai de gabinete ativo, em implantação ou pausado; desativado/inconsistente é recusado", async () => {
  const f=await setup(),uid=await accepted(f), oldTenant=f.deployment.resourceId, deployment=await f.create();
  const actor={uid,email:'fixture@example.invalid',emailVerified:true}, request={version:1,action:'accept',operationId:randomUUID(),token:deployment.token};
  const tenant=db.doc(`tenants/${oldTenant}`),user=db.doc(`users/${uid}`),binding=db.doc(`mandatoActivation/v1/bindings/${uid}`);
  for(const status of ['active','onboarding','paused']){
    await tenant.update({status});
    await assert.rejects(accept(db,actor,request,f.options),reason('IDENTITY_ALREADY_BOUND'));
    assert.equal((await user.get()).get('tenantId'),oldTenant);
  }
  await tenant.update({status:'cancelled'});await user.update({active:false});
  await assert.rejects(accept(db,actor,request,f.options),reason('IDENTITY_ALREADY_BOUND'));
  await user.update({active:true});await binding.update({tenantId:'inconsistent-tenant'});
  await assert.rejects(accept(db,actor,request,f.options),reason('IDENTITY_ALREADY_BOUND'));
  assert.equal((await f.call({action:'getDeployment',tenantId:deployment.resourceId})).administratorUid,null);
});

test("C10 disputa entre novos convites mantém exatamente um vínculo para a conta do gabinete cancelado", async () => {
  const f=await setup(), uid=await accepted(f), oldTenant=f.deployment.resourceId;
  await f.mut({action:'cancelDeployment',tenantId:oldTenant,expectedRevision:(await get(f)).revision,reason:'Teste de concorrência'});
  const invitations=[await f.create(),await f.create()];
  const results=await Promise.allSettled(invitations.map(item=>accept(db,{uid,email:'fixture@example.invalid',emailVerified:true},{version:1,action:'accept',operationId:randomUUID(),token:item.token},f.options)));
  assert.equal(results.filter(item=>item.status==='fulfilled').length,1);
  assert.equal(results.find(item=>item.status==='rejected').reason.details.reason,'IDENTITY_ALREADY_BOUND');
  assert.equal((await db.doc(`mandatoGovernance/${oldTenant}`).get()).get('managerCount'),0);
  assert.equal((await db.collection(`mandatoBillingAgreements/${oldTenant}/formerAdministrators`).get()).size,1);
});

test('envio do convite valida destinatário persistido, origem e token atual; recibo evita duplicação', async () => {
  const f = await setup();
  f.options.invitationOrigins = ['http://127.0.0.1:5173'];
  const sends = [];
  f.options.deliverInvitation = async (to, url) => { sends.push({to,url}); };
  const request = {action:'sendAdministratorInvitation',tenantId:f.deployment.resourceId,token:f.deployment.token,
    origin:'http://127.0.0.1:5173',operationId:randomUUID()};
  const results = await Promise.all([f.call(request),f.call(request)]);
  assert.equal(sends.length,1);
  assert.ok(results.some(r=>r.deliveryState==='accepted'));
  assert.equal(sends[0].to,'fixture@example.invalid');
  const url = new URL(sends[0].url);
  assert.equal(url.pathname,'/ativar-mandato');
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('convite'),f.deployment.token);
  const receipt = await f.call({action:'inspectOperation',operationId:request.operationId});
  assert.equal(receipt.deliveryState,'accepted');
  assert.equal((await f.call(request)).deliveryState,'accepted');
  assert.equal(sends.length,1);
  const persisted = JSON.stringify((await db.doc(`mandatoBillingOperations/${f.uid}/operations/${request.operationId}`).get()).data());
  assert.ok(!persisted.includes(f.deployment.token));
  assert.ok(!persisted.includes(sends[0].to));
  await assert.rejects(f.call({...request,origin:'https://attacker.invalid'}),reason('INVALID_REQUEST'));
  await assert.rejects(f.call({...request,token:'B'.repeat(43)}),reason('IDEMPOTENCY_CONFLICT'));
  await assert.rejects(f.call({...request,operationId:randomUUID()}),reason('EMAIL_RATE_LIMIT'));
});

test('resultado SMTP incerto não reenvia automaticamente nem expõe erro do provedor', async () => {
  const f = await setup(); let sends=0;
  f.options.invitationOrigins=['http://127.0.0.1:5173'];
  f.options.deliverInvitation=async()=>{sends++;throw Error('Erro sintético privado');};
  const request={action:'sendAdministratorInvitation',tenantId:f.deployment.resourceId,token:f.deployment.token,
    origin:'http://127.0.0.1:5173',operationId:randomUUID()};
  assert.equal((await f.call(request)).deliveryState,'delivery_unknown');
  assert.equal((await f.call(request)).deliveryState,'delivery_unknown');
  assert.equal(sends,1);
  assert.ok(!JSON.stringify(await f.call(request)).includes('privado'));
});

test('falha antes de SMTP é explícita; token expirado ou ator sem autoridade não envia', async () => {
  const f=await setup(); let sends=0;
  f.options.invitationOrigins=['http://127.0.0.1:5173'];
  f.options.deliverInvitation=async()=>{sends++;throw Object.assign(Error('sem configuração'),{beforeSmtp:true});};
  const request={action:'sendAdministratorInvitation',tenantId:f.deployment.resourceId,token:f.deployment.token,
    origin:'http://127.0.0.1:5173',operationId:randomUUID()};
  assert.equal((await f.call(request)).deliveryState,'failed');
  assert.equal(sends,1);
  await assert.rejects(handle(db,'unauthorized-fixture',{version:1,...request,operationId:randomUUID()},f.options),reason('ACTION_FORBIDDEN'));
  f.setTime('2026-02-12T15:00:00Z');
  await assert.rejects(f.call({...request,operationId:randomUUID()}),reason('INVITATION_UNAVAILABLE'));
  assert.equal(sends,1);
});

test('central de e-mails filtra tipo/gabinete/status e mantém destinatário histórico cifrado',async()=>{
 const f=await setup();const {emailDeliveryId,emailHistoryRecord}=require('../lib/platform-email-history');
 const key=f.options.emailHistoryKey(),at=Date.parse('2026-01-15T12:00:00Z');
 const id=emailDeliveryId(randomUUID());
 await db.doc(`platformEmailDeliveries/${id}`).set(emailHistoryRecord(id,{type:'invitation',tenantId:f.deployment.resourceId,recipient:'original@example.invalid',templateId:'onboarding'},key,'accepted',at));
 const query={action:'listEmailDeliveries',type:'invitation',tenantId:f.deployment.resourceId,status:'accepted',from:'2026-01-01T00:00:00.000Z',to:'2026-02-01T00:00:00.000Z'};
 const result=await f.call(query);assert.equal(result.items.length,1);assert.equal(result.items[0].recipient,'original@example.invalid');
 assert.equal((await f.call({...query,status:'failed'})).items.length,0);
 assert.equal((await f.call({...query,tenantId:null})).items.length,0);
 await assert.rejects(f.call({...query,from:'2026-02-31T00:00:00.000Z',to:'2026-04-01T00:00:00.000Z'}),e=>e.code==='invalid-argument');
 const saved=JSON.stringify((await db.doc(`platformEmailDeliveries/${id}`).get()).data());assert.ok(!saved.includes('original@example.invalid'));
 await assert.rejects(handle(db,'unauthorized-email-reader',{version:1,...query},f.options),reason('ACTION_FORBIDDEN'));
});

test('central pagina 50 itens com cursor opaco vinculado ao operador e aos filtros',async()=>{
 const f=await setup();const {emailDeliveryId,emailHistoryRecord}=require('../lib/platform-email-history');
 const tenantId=randomUUID(),batch=db.batch();
 for(let n=0;n<52;n++){const id=emailDeliveryId(randomUUID());batch.create(db.doc(`platformEmailDeliveries/${id}`),emailHistoryRecord(id,{type:'delivery_test',tenantId,recipient:'test@example.invalid',templateId:'delivery-test'},f.options.emailHistoryKey(),'accepted',Date.parse('2026-01-15T12:00:00Z')));}
 await batch.commit();const q={action:'listEmailDeliveries',tenantId,from:'2026-01-01T00:00:00.000Z',to:'2026-02-01T00:00:00.000Z'};
 const first=await f.call(q);assert.equal(first.items.length,50);assert.ok(first.nextCursor);
 const second=await f.call({...q,cursor:first.nextCursor});assert.equal(second.items.length,2);assert.equal(second.nextCursor,null);
 assert.equal(new Set([...first.items,...second.items].map(r=>r.id)).size,52);
 await assert.rejects(f.call({...q,status:'accepted',cursor:first.nextCursor}),e=>e.code==='invalid-argument');
 const other=await setup();await assert.rejects(other.call({...q,cursor:first.nextCursor}),e=>e.code==='invalid-argument');
});

test('teste de entrega da plataforma usa template pronto, histórico cifrado e recibo idempotente',async()=>{
 const f=await setup();let sends=0;
 f.options.deliverEmail=async(to,subject,html)=>{sends++;assert.equal(to,'destination@example.invalid');assert.match(subject,/teste/);assert.ok(html.includes('TESTE DE ENTREGA'));return 'synthetic-test-message';};
 const q={action:'sendEmailDeliveryTest',operationId:randomUUID(),recipient:'Destination@example.invalid',tenantId:f.deployment.resourceId};
 const before=(await db.doc(`mandatoBillingAgreements/${f.deployment.resourceId}`).get()).data();
 const results=await Promise.all([f.call(q),f.call(q)]);assert.ok(results.some(r=>r.deliveryState==='accepted'));assert.equal(sends,1);
 const result=await f.call(q);assert.equal(result.deliveryState,'accepted');assert.equal((await f.call({action:'inspectOperation',operationId:q.operationId})).deliveryState,'accepted');
 const record=await db.doc(`platformEmailDeliveries/${result.resourceId}`).get();assert.equal(record.get('type'),'delivery_test');assert.equal(record.get('tenantId'),f.deployment.resourceId);assert.equal(record.get('status'),'accepted');
 assert.ok(!JSON.stringify(record.data()).includes('destination@example.invalid'));
 assert.deepEqual((await db.doc(`mandatoBillingAgreements/${f.deployment.resourceId}`).get()).data(),before);
 await assert.rejects(f.call({...q,recipient:'different@example.invalid'}),reason('IDEMPOTENCY_CONFLICT'));
 await assert.rejects(f.call({...q,operationId:randomUUID()}),reason('EMAIL_RATE_LIMIT'));
 assert.equal(sends,1);
});
test('teste de entrega exige plataforma, valida entrada e gabinete sem iniciar SMTP',async()=>{
 const f=await setup();let sends=0;f.options.deliverEmail=async()=>{sends++;};
 const q={version:1,action:'sendEmailDeliveryTest',operationId:randomUUID(),recipient:'test@example.invalid'};
 await assert.rejects(handle(db,'non-platform-test-user',q,f.options),reason('ACTION_FORBIDDEN'));
 await assert.rejects(f.call({...q,recipient:'invalid'}),reason('INVALID_REQUEST'));
 await assert.rejects(f.call({...q,body:'mensagem arbitrária'}),reason('INVALID_REQUEST'));
 await assert.rejects(f.call({...q,tenantId:randomUUID()}),reason('TENANT_UNAVAILABLE'));
 assert.equal(sends,0);
});
test('teste com timeout permanece incerto sem reenvio; falha de configuração fica visível',async()=>{
 const f=await setup();let sends=0;f.options.deliverEmail=async()=>{sends++;throw Error('Timeout sintético privado');};
 const q={action:'sendEmailDeliveryTest',operationId:randomUUID(),recipient:'test@example.invalid',tenantId:null};
 const result=await f.call(q);assert.equal(result.deliveryState,'delivery_unknown');assert.equal((await f.call(q)).deliveryState,'delivery_unknown');assert.equal(sends,1);
 assert.equal((await db.doc(`platformEmailDeliveries/${result.resourceId}`).get()).get('status'),'delivery_unknown');
 const other=await setup();other.options.deliverEmail=async()=>{throw Object.assign(Error('Configuração sintética'),{beforeSmtp:true,code:'EMAIL_CONFIGURATION_UNAVAILABLE'});};
 const failed=await other.mut({action:'sendEmailDeliveryTest',recipient:'test@example.invalid'});assert.equal(failed.deliveryState,'failed');
 assert.equal((await db.doc(`platformEmailDeliveries/${failed.resourceId}`).get()).get('status'),'blocked_configuration');
});

test('C10 exige email do parlamentar, protege listagens e admite detalhes legados',async()=>{
 const f=await setup();
 for(const address of [undefined,'','sem-email','nome <mail@example.invalid>'])await assert.rejects(f.mut({action:'createDeployment',identity:{source:'camara',id:'99999998',cpf,email:address},planId:f.planId,planRevision:1,baseYear:2026,sourceMode:'public',recipient:'admin@example.invalid'}),reason('INVALID_REQUEST'));
 await db.doc(`mandatoBillingAgreements/${f.deployment.resourceId}`).update({parliamentarianEmailEncrypted:require('firebase-admin/firestore').FieldValue.delete()});
 assert.equal((await get(f)).identity.email,null);
});

test('C10 contas da implantação: escopo, paginação e convite com conta existente',async()=>{
 const f=await setup(),tenantId=f.deployment.resourceId,other=await f.create();
 const users=Array.from({length:51},(_,i)=>({uid:`member-${String(i).padStart(3,'0')}-${f.uid}`,email:`member${i}@example.invalid`,displayName:'Conta sintética',emailVerified:i!==0,disabled:i===1}));
 const batch=db.batch();for(const user of users)batch.set(db.doc(`users/${user.uid}`),{tenantId,active:user.uid!==users[2].uid});
 batch.set(db.doc(`users/other-${f.uid}`),{tenantId:other.resourceId,active:true});await batch.commit();
 f.options.lookupAccounts=async ids=>users.filter(u=>ids.includes(u.uid));
 f.options.lookupAccountByEmail=async email=>({uid:'unbound',email,emailVerified:false,disabled:false});
 const first=await f.call({action:'listDeploymentAccounts',tenantId});
 assert.equal(first.items.length,50);assert.ok(first.nextCursor);
 assert.equal(first.invitedAdministrator.authState,'registered');
 assert.equal(first.invitedAdministrator.email,'fixture@example.invalid');
 assert.ok(!first.items.some(u=>u.uid===`other-${f.uid}`));
 const second=await f.call({action:'listDeploymentAccounts',tenantId,cursor:first.nextCursor});
 assert.equal(second.items.length,1);assert.equal(second.nextCursor,null);
 await assert.rejects(f.call({action:'listDeploymentAccounts',tenantId:other.resourceId,cursor:first.nextCursor}),reason('INVALID_REQUEST'));
 const intruder=require('node:crypto').randomUUID();
 await db.doc(`users/${intruder}`).set({tenantId,active:true,role:'admin'});
 await assert.rejects(handle(db,intruder,{version:1,action:'listDeploymentAccounts',tenantId},f.options),reason('ACTION_FORBIDDEN'));
 await assert.rejects(handle(db,undefined,{version:1,action:'listDeploymentAccounts',tenantId},f.options),reason('AUTH_REQUIRED'));
});

test('C10 consulta de contas falha fechada após revogação ou erro Auth',async()=>{
 const f=await setup(),tenantId=f.deployment.resourceId;
 f.options.lookupAccounts=async()=>[];
 f.options.lookupAccountByEmail=async()=>{throw Error('Falha sintética Auth');};
 await assert.rejects(f.call({action:'listDeploymentAccounts',tenantId}),reason('DEPENDENCY_UNAVAILABLE'));
 f.options.lookupAccountByEmail=async()=>{await db.doc(`users/${f.uid}`).update({active:false});return null;};
 await assert.rejects(f.call({action:'listDeploymentAccounts',tenantId}),reason('ACTION_FORBIDDEN'));
});
