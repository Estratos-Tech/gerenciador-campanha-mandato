const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180" ||
  process.env.GCLOUD_PROJECT !== "demo-campanha-bb"
)
  throw Error("Somente emulador demo local.");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { handleMandatoUmbrella, UMBRELLA_FEATURE } = require("../lib/mandato-umbrella");
const { systemProfileSeedV2 } = require("../lib/mandato-migration-v2");
const { V2_PERMISSIONS, readMandatoV2Context } = require("../lib/mandato-policy-v2");
const db = getFirestore(initializeApp({ projectId: "demo-campanha-bb" }, randomUUID()));
after(() => db.terminate());
const permissionIds = V2_PERMISSIONS.map((item) => item.id);
async function cabinet(feature = false) {
  const tenantId = randomUUID(),
    uid = randomUUID(),
    planId = randomUUID();
  const profiles = systemProfileSeedV2(tenantId);
  const root = db.doc(`mandatoGovernance/${tenantId}`);
  const batch = db.batch();
  batch.set(db.doc(`tenants/${tenantId}`), {
    clientName: `Sintético ${tenantId}`,
    status: "active",
    systemMode: "mandate",
    platformBillingVersion: 1,
  });
  batch.set(db.doc(`mandatoPlans/${planId}`), { status: "active", revision: 1, permissionIds: feature ? [...permissionIds, UMBRELLA_FEATURE] : permissionIds });
  batch.set(db.doc(`mandatoBillingAgreements/${tenantId}`), {
    revision: 1,
    administratorUid: uid,
    terms: [
      {
        planId, planRevision: 1,
        effectiveCompetence: "2020-01",
        planName: "Plano sintético",
        monthlyAmountCents: 12000,
        permissionIds: feature ? [...permissionIds, UMBRELLA_FEATURE] : permissionIds,
      },
    ],
  });
  batch.set(db.doc(`users/${uid}`), {
    tenantId,
    governanceTenantId: tenantId,
    active: true,
    policyVersion: 2,
    revision: 1,
    profileIds: ["gestor_gabinete"],
  });
  batch.set(root, {
    policyVersion: 2,
    catalogVersion: 2,
    state: "ready",
    legacyConverged: true,
    policyRevision: 1,
    revision: 1,
    managerCount: 1,
    profileCount: profiles.length,
    delegablePermissionIds: permissionIds,
  });
  for (const profile of profiles) batch.set(root.collection("profiles").doc(profile.id), profile);
  await batch.commit();
  return { tenantId, uid, planId, actor: { uid, emailVerified: false } };
}
const call = (actor, q, now = Date.now()) =>
  handleMandatoUmbrella(db, actor, { version: 1, ...q }, { enabled: true, now: () => now });
const write = (actor, q, now) => call(actor, { operationId: randomUUID(), ...q }, now);
const deny = (reason) => (err) => err.details?.reason === reason;

test("C12 alteração do catálogo libera navegação e suspende delegação sem modificar contrato", async () => {
  const { handleMandatoTeamV2 } = require("../lib/mandato-team-v2");
  const { reconcileUmbrellaHead } = require("../lib/mandato-umbrella");
  const head = await cabinet(), member = await cabinet();
  const agreementRef = db.doc(`mandatoBillingAgreements/${head.tenantId}`);
  const originalAgreement = (await agreementRef.get()).data();
  const navigation = () => handleMandatoTeamV2(db, head.uid,
    { version: 2, action: "getNavigationContext" }, { enabled: true, umbrellaEnabled: true });
  assert.ok(!(await navigation()).destinationIds.includes("office.umbrella"));
  await db.doc(`mandatoPlans/${head.planId}`).update({ revision: 2, permissionIds: [...permissionIds, UMBRELLA_FEATURE] });
  assert.ok((await navigation()).destinationIds.includes("office.umbrella"));
  const invite = await write(head.actor, { action: "inviteExisting", memberTenantId: member.tenantId, payer: "member" });
  await write(member.actor, { action: "acceptInvitation", token: invite.invitationToken });
  const context = await call(head.actor, { action: "enterMember", memberTenantId: member.tenantId });
  const delegatedRead = () => db.runTransaction(tx => readMandatoV2Context(db, tx, head.uid,
    { token: context.contextToken, operation: "listMembers", umbrella: true }));
  await delegatedRead();
  await db.doc(`mandatoPlans/${head.planId}`).update({ revision: 3, permissionIds });
  assert.ok(!(await navigation()).destinationIds.includes("office.umbrella"));
  await assert.rejects(delegatedRead(), deny("PERMISSION_DENIED"));
  await reconcileUmbrellaHead(db, head.tenantId);
  assert.equal((await db.doc(`mandatoUmbrellaMemberships/${member.tenantId}`).get()).get("status"), "suspended");
  assert.deepEqual((await agreementRef.get()).data(), originalAgreement);
});

test("C12 existing: verifies plan, recipient, idempotency and exclusive network; revoke prevents replay", async () => {
  await assert.rejects(call(undefined, { action: "listMembers" }), deny("AUTH_REQUIRED"));
  const head = await cabinet(true),
    member = await cabinet(true),
    other = await cabinet(true),
    unauthorized = await cabinet();
  await assert.rejects(
    write(unauthorized.actor, {
      action: "inviteExisting",
      memberTenantId: member.tenantId,
      payer: "member",
    }),
    deny("PERMISSION_DENIED"),
  );
  const q = {
    operationId: randomUUID(),
    action: "inviteExisting",
    memberTenantId: member.tenantId,
    payer: "head",
  };
  const issued = await call(head.actor, q);
  assert.ok(issued.invitationToken);
  const retry = await call(head.actor, q);
  assert.equal(retry.invitationToken, undefined);
  assert.equal(retry.revision, 1);
  await assert.rejects(
    write(other.actor, {
      action: "inviteExisting",
      memberTenantId: member.tenantId,
      payer: "member",
    }),
    deny("CONFLICT"),
  );
  await assert.rejects(
    write(member.actor, {
      action: "inviteExisting",
      memberTenantId: other.tenantId,
      payer: "member",
    }),
    deny("PERMISSION_DENIED"),
  );
  const inspected = await call(undefined, {
    action: "inspectInvitation",
    token: issued.invitationToken,
  });
  assert.equal(inspected.state, "available");
  assert.ok(Number.isFinite(Date.parse(inspected.expiresAt)));
  assert.equal(inspected.monthlyAmountCents, 12000);
  assert.equal(inspected.planName, "Plano sintético");
  await assert.rejects(
    write(other.actor, { action: "acceptInvitation", token: issued.invitationToken }),
    deny("INVITATION_UNAVAILABLE"),
  );
  const accepted = await write(member.actor, {
    action: "acceptInvitation",
    token: issued.invitationToken,
  });
  assert.equal(accepted.status, "active");
  assert.equal((await call(head.actor, { action: "listMembers" })).items[0].status, "active");
  const context = await call(head.actor, {
    action: "enterMember",
    memberTenantId: member.tenantId,
  });
  const readContext = (uid) =>
    db.runTransaction((tx) =>
      readMandatoV2Context(db, tx, uid, {
        token: context.contextToken,
        operation: "listMembers",
        umbrella: true,
      }),
    );
  const delegated = await readContext(head.uid);
  assert.equal(delegated.uid, head.uid);
  assert.equal(delegated.tenantId, member.tenantId);
  assert.ok(delegated.permissionIds.includes("gabinete.equipe.read"));
  assert.ok(!delegated.permissionIds.includes(UMBRELLA_FEATURE));
  await assert.rejects(readContext(other.uid), deny("ACTION_FORBIDDEN"));
  await db.doc(`mandatoPlans/${head.planId}`).update({ revision: 2, permissionIds });
  await assert.rejects(readContext(head.uid), deny("PERMISSION_DENIED"));
  await db.doc(`mandatoPlans/${head.planId}`).update({ revision: 3, permissionIds: [...permissionIds, UMBRELLA_FEATURE] });
  await assert.rejects(
    write(member.actor, {
      action: "detachMember",
      memberTenantId: member.tenantId,
      expectedRevision: 2,
      reason: "Teste",
    }),
    deny("PERMISSION_DENIED"),
  );
  await write(head.actor, {
    action: "detachMember",
    memberTenantId: member.tenantId,
    expectedRevision: 2,
    reason: "Teste",
  });
  assert.equal(
    (await call(undefined, { action: "inspectInvitation", token: issued.invitationToken })).state,
    "unavailable",
  );
  await assert.rejects(readContext(head.uid), deny("ACTION_FORBIDDEN"));
  assert.equal(
    (
      await write(other.actor, {
        action: "inviteExisting",
        memberTenantId: member.tenantId,
        payer: "member",
      })
    ).status,
    "pending",
  );
});

test("C12 reissue invalidates old tokens and expiry prevents acceptance", async () => {
  const head = await cabinet(true),
    member = await cabinet();
  const now = Date.now();
  const first = await write(
    head.actor,
    { action: "inviteExisting", memberTenantId: member.tenantId, payer: "member" },
    now,
  );
  const second = await write(
    head.actor,
    { action: "reissueInvitation", memberTenantId: member.tenantId, expectedRevision: 1 },
    now,
  );
  assert.equal(
    (await call(undefined, { action: "inspectInvitation", token: first.invitationToken }, now))
      .state,
    "unavailable",
  );
  await assert.rejects(
    write(
      member.actor,
      { action: "acceptInvitation", token: second.invitationToken },
      now + 8 * 86400000,
    ),
    deny("INVITATION_UNAVAILABLE"),
  );
  await write(
    head.actor,
    { action: "revokeInvitation", memberTenantId: member.tenantId, expectedRevision: 2 },
    now,
  );
  assert.equal(
    (await call(undefined, { action: "inspectInvitation", token: second.invitationToken }, now))
      .state,
    "unavailable",
  );
});

test("C12 creates a new C10 cabinet at the plan price and requires explicit authenticated umbrella acceptance", async () => {
  const {
    handleMandatoPlatformBilling,
    handleMandatoDeploymentActivation,
  } = require("../lib/mandato-platform-billing");
  const { randomBytes } = require("node:crypto");
  const head = await cabinet(true),
    operator = randomUUID(),
    planId = randomUUID();
  await db
    .doc(`users/${operator}`)
    .set({ active: true, role: "admin", platformRole: "platform_admin" });
  const options = {
    enabled: true,
    recipientKey: randomBytes(32),
    lookupAccountByEmail: async () => null,
    isProjectAdminEmail: async () => false,
    resolveIdentity: async (source, id) => ({
      source,
      id,
      name: "Parlamentar sintético " + randomUUID().slice(0, 8),
      uf: "DF",
      party: "TESTE",
    }),
  };
  const platform = (uid, input, extra = {}) =>
    handleMandatoPlatformBilling(
      db,
      uid,
      { version: 1, operationId: randomUUID(), ...input },
      { ...options, ...extra },
    );
  await platform(operator, {
    action: "savePlan",
    planId,
    expectedRevision: null,
    status: "active",
    plan: {
      name: "Plano de teste",
      description: "",
      monthlyAmountCents: 12000,
      permissionIds: [...permissionIds, UMBRELLA_FEATURE],
    },
  });
  const email = "new-cabinet@example.invalid";
  const created = await platform(
    head.uid,
    {
      action: "createDeployment",
      identity: {
        source: "camara",
        id: String(Math.floor(Math.random() * 80000000) + 10000000),
        cpf: "52998224725",
        email: "parliamentarian@example.invalid",
      },
      planId,
      planRevision: 1,
      recipient: email,
      baseYear: 2026,
      sourceMode: "both",
    },
    { umbrellaCreate: { payer: "head" } },
  );
  const targetRef = db.doc(`mandatoUmbrellaMemberships/${created.resourceId}`);
  assert.equal((await targetRef.get()).get("status"), "pending");
  const agreement = (await db.doc(`mandatoBillingAgreements/${created.resourceId}`).get()).data();
  assert.equal(agreement.terms[0].monthlyAmountCents, 12000);
  assert.ok(agreement.terms[0].permissionIds.includes(UMBRELLA_FEATURE));
  assert.ok(!agreement.initialProfiles[0].permissionIds.includes(UMBRELLA_FEATURE));
  const activation = (actor, input, umbrellaInvitation) =>
    handleMandatoDeploymentActivation(
      db,
      actor,
      { version: 1, ...input },
      { ...options, umbrellaInvitation },
    );
  assert.equal(
    (await activation(undefined, { action: "inspect", token: created.token }, false)).state,
    "unavailable",
  );
  const inspected = await activation(undefined, { action: "inspect", token: created.token }, true);
  assert.equal(inspected.state, "available");
  assert.ok(Number.isFinite(Date.parse(inspected.expiresAt)));
  assert.equal(inspected.monthlyAmountCents, 12000);
  const actor = { uid: randomUUID(), email, emailVerified: false };
  await assert.rejects(
    activation({ ...actor, email: "outro@example.invalid" }, { action: "accept", token: created.token, operationId: randomUUID() }, true),
    deny("INVITATION_IDENTITY_MISMATCH"),
  );
  const accepted = await activation(
    actor,
    { action: "accept", token: created.token, operationId: randomUUID() },
    true,
  );
  assert.equal(accepted.tenantStatus, "active");
  assert.equal((await targetRef.get()).get("status"), "active");
  assert.equal(
    (await db.doc(`mandatoBillingAgreements/${created.resourceId}`).get()).get(
      "umbrellaPayerTerms",
    )[0].payerTenantId,
    head.tenantId,
  );
  const { civilDate, addMonths } = require("../lib/mandato-plan-entitlements");
  const next = addMonths(civilDate().slice(0, 7), 1),
    after = addMonths(next, 1),
    invoiceTime = () => Date.parse(`${next}-15T12:00:00Z`);
  const invoice = await platform(
    operator,
    { action: "generateInvoice", tenantId: created.resourceId, competence: next },
    { now: invoiceTime },
  );
  const invoiceRef = db.doc(`mandatoBillingCharges/${invoice.resourceId}`),
    originalInvoice = (await invoiceRef.get()).data();
  assert.equal(originalInvoice.payerTenantId, head.tenantId);
  await assert.rejects(
    platform(head.uid, {
      action: "detachUmbrellaMember",
      tenantId: created.resourceId,
      expectedLinkRevision: 2,
      reason: "Teste",
    }),
  );
  await platform(
    operator,
    {
      action: "detachUmbrellaMember",
      tenantId: created.resourceId,
      expectedLinkRevision: 2,
      reason: "Teste de plataforma",
    },
    { now: invoiceTime },
  );
  assert.equal((await targetRef.get()).get("status"), "detached");
  assert.deepEqual((await invoiceRef.get()).data(), originalInvoice);
  const futureInvoice = await platform(
    operator,
    { action: "generateInvoice", tenantId: created.resourceId, competence: after },
    { now: () => Date.parse(`${after}-15T12:00:00Z`) },
  );
  assert.equal(
    (await db.doc(`mandatoBillingCharges/${futureInvoice.resourceId}`).get()).get("payerTenantId"),
    created.resourceId,
  );
});

test("C12 delegated membership invitation is bound to the live link and cannot be accepted after detach", async () => {
  const { handleMandatoMembershipV2 } = require("../lib/mandato-membership-v2");
  const { handleMandatoTeamV2 } = require("../lib/mandato-team-v2");
  const { randomBytes } = require("node:crypto");
  const head = await cabinet(true),
    member = await cabinet();
  const invite = await write(head.actor, {
    action: "inviteExisting",
    memberTenantId: member.tenantId,
    payer: "member",
  });
  await write(member.actor, { action: "acceptInvitation", token: invite.invitationToken });
  const context = await call(head.actor, {
    action: "enterMember",
    memberTenantId: member.tenantId,
  });
  const team = await handleMandatoTeamV2(
    db,
    head.uid,
    { version: 2, action: "getNavigationContext", umbrellaToken: context.contextToken },
    { enabled: true, umbrellaEnabled: true },
  );
  assert.equal(team.tenantId, member.tenantId);
  const profile = await handleMandatoTeamV2(
    db,
    head.uid,
    {
      version: 2,
      action: "createProfile",
      name: "Perfil delegado",
      permissionIds: ["orcamento.emendas.read"],
      operationId: randomUUID(),
      expectedPolicyRevision: team.policyRevision,
      umbrellaToken: context.contextToken,
    },
    { enabled: true, umbrellaEnabled: true },
  );
  const options = { enabled: true, umbrellaEnabled: true, tokenKey: randomBytes(32) };
  const email = "delegate-member@example.invalid";
  const created = await handleMandatoMembershipV2(
    db,
    head.actor,
    {
      version: 2,
      action: "createInvitation",
      umbrellaToken: context.contextToken,
      recipient: email,
      profileIds: [profile.resourceId],
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      operationId: randomUUID(),
      expectedPolicyRevision: profile.policyRevision,
    },
    options,
  );
  assert.ok(created.token);
  await write(head.actor, {
    action: "detachMember",
    memberTenantId: member.tenantId,
    expectedRevision: 2,
    reason: "Teste de revogação",
  });
  await assert.rejects(
    handleMandatoMembershipV2(
      db,
      { uid: randomUUID(), email, emailVerified: true },
      { version: 2, action: "acceptInvitation", token: created.token, operationId: randomUUID() },
      options,
    ),
    deny("ACTION_FORBIDDEN"),
  );
});

test("C12 loss of feature suspends or detaches at the scheduled competence", async () => {
  const { reconcileUmbrellaHead } = require("../lib/mandato-umbrella");
  const { civilDate, addMonths } = require("../lib/mandato-plan-entitlements");
  for (const policy of ["suspend", "detach"]) {
    const head = await cabinet(true),
      member = await cabinet();
    const issued = await write(head.actor, {
      action: "inviteExisting",
      memberTenantId: member.tenantId,
      payer: "head",
    });
    await write(member.actor, { action: "acceptInvitation", token: issued.invitationToken });
    const future = addMonths(civilDate().slice(0, 7), 1);
    await db.doc(`mandatoBillingAgreements/${head.tenantId}`).update({
      terms: [
        { effectiveCompetence: "2020-01", planId: head.planId, permissionIds: [...permissionIds, UMBRELLA_FEATURE] },
        { effectiveCompetence: future, planId: member.planId, permissionIds, umbrellaLossPolicy: policy },
      ],
    });
    const now = Date.parse(`${future}-02T12:00:00Z`);
    assert.equal(await reconcileUmbrellaHead(db, head.tenantId, now), 1);
    assert.equal(
      (await db.doc(`mandatoUmbrellaMemberships/${member.tenantId}`).get()).get("status"),
      policy === "detach" ? "detached" : "suspended",
    );
    assert.equal(await reconcileUmbrellaHead(db, head.tenantId, now), 0);
  }
});
