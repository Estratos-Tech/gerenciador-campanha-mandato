const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
// Never initialize Admin or the client before proving both services are local.
if (
  process.env.GCLOUD_PROJECT !== "demo-campanha-bb" ||
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180" ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099"
)
  throw Error("Este ensaio exige Auth/Firestore demo nos emuladores loopback fixados.");
require("firebase-admin/app").initializeApp({ projectId: "demo-campanha-bb" });
const db = require("firebase-admin/firestore").getFirestore(),
  adminAuth = require("firebase-admin/auth").getAuth();
const { initializeApp, deleteApp } = require("../../node_modules/firebase/app");
const client = require("../../node_modules/firebase/auth");
const { resolveMandatoAccess } = require("../lib/mandato-access");
const { handleMandatoActivation } = require("../lib/mandato-activation");
const { initializeMandatoGovernance } = require("../lib/mandato-initial-governance");
const { handleMandatoOnboarding } = require("../lib/mandato-onboarding");
const { prepareMandatoV2Migration } = require("../lib/mandato-migration-v2");
const { handleMandatoV2Cutover } = require("../lib/mandato-cutover-v2");
const { handleMandatoMembershipV2 } = require("../lib/mandato-membership-v2");
const { handleMandatoTeamV2 } = require("../lib/mandato-team-v2");
const { V2_ADMIN_ACTIONS, V2_PERMISSIONS } = require("../lib/mandato-policy-v2");
const ts = require("typescript"),
  apps = [],
  sessions = [];
after(async () => {
  sessions.forEach((s) => s.stop());
  await Promise.all(apps.map(deleteApp));
  await db.terminate();
});
const reason = (value) => (error) => error.details?.reason === value;
function browser() {
  const app = initializeApp(
    { projectId: "demo-campanha-bb", apiKey: "synthetic-auth-emulator-key" },
    randomUUID(),
  );
  apps.push(app);
  const auth = client.initializeAuth(app, { persistence: client.inMemoryPersistence });
  client.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  return auth;
}
async function identity(auth) {
  if (!auth.currentUser) return undefined;
  const claims = await adminAuth.verifyIdToken(await auth.currentUser.getIdToken());
  return { uid: claims.uid, email: claims.email, emailVerified: claims.email_verified === true };
}
async function access(auth) {
  const uid = (await identity(auth))?.uid;
  return db.runTransaction(tx => resolveMandatoAccess(uid, {}, {
    user: async (id) => (await tx.get(db.doc(`users/${id}`))).data(),
    tenant: async (id) => (await tx.get(db.doc(`tenants/${id}`))).data(),
    governance: async (id) => (await tx.get(db.doc(`mandatoGovernance/${id}`))).data(),
  }), { readOnly: true });
}
async function sessionFor(auth) {
  const source = readFileSync(
    require("node:path").join(__dirname, "../../lib/mandato-session.ts"),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const { createMandatoSession } = await import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
  const session = createMandatoSession({
    observe: (listener, error) => client.onAuthStateChanged(auth, listener, error),
    authenticate: (email, password) => client.signInWithEmailAndPassword(auth, email, password),
    resolve: () => access(auth),
    signOut: () => client.signOut(auth),
  });
  sessions.push(session);
  session.start();
  return session;
}
async function phase(session, expected) {
  if (session.getSnapshot().phase === expected) return;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      stop();
      reject(Error(`Estado local esperado: ${expected}; atual: ${session.getSnapshot().phase}.`));
    }, 5000);
    const stop = session.subscribe(() => {
      if (session.getSnapshot().phase === expected) {
        clearTimeout(timeout);
        stop();
        resolve();
      }
    });
  });
}
async function verifyEmail(auth) {
  await adminAuth.updateUser(auth.currentUser.uid, { emailVerified: true });
  await client.reload(auth.currentUser);
  await auth.currentUser.getIdToken(true);
  assert.equal((await identity(auth)).emailVerified, true);
}
test("Auth local → convite → onboarding → C02 v2 → revogação exclusiva do perfil temporário do assessor", async () => {
  const managerAuth = browser(),
    managerSession = await sessionFor(managerAuth),
    password = randomBytes(24).toString("base64url"),
    email = `manager-${randomUUID()}@example.test`;
  await phase(managerSession, "signed-out");
  await client.createUserWithEmailAndPassword(managerAuth, email, password);
  const managerUid = managerAuth.currentUser.uid;
  await phase(managerSession, "blocked");
  // A Firebase account without a cabinet invitation never gains application access.
  await assert.rejects(access(managerAuth), reason("PROFILE_UNAVAILABLE"));
  const operator = await adminAuth.createUser({
    email: `platform-${randomUUID()}@example.test`,
    password: randomBytes(24).toString("base64url"),
    emailVerified: true,
  });
  await db
    .doc(`users/${operator.uid}`)
    .set({ active: true, role: "admin", accessScope: "full", platformRole: "platform_admin" });
  const activationOptions = {
    enabled: true,
    recipientKey: randomBytes(32),
    resolveIdentity: async (source, id) => ({
      source,
      id,
      name: "Parlamentar sintético",
      uf: "ro",
      party: "SINT",
    }),
  };
  const created = await handleMandatoActivation(
    db,
    { uid: operator.uid },
    {
      version: 1,
      action: "createActivation",
      operationId: randomUUID(),
      identity: { source: "camara", id: String(Math.floor(Math.random() * 80000000) + 10000000) },
      recipient: email,
    },
    activationOptions,
  );
  const accept = { version: 1, action: "accept", token: created.token, operationId: randomUUID() };
  await assert.rejects(
    handleMandatoActivation(db, await identity(managerAuth), accept, activationOptions),
    reason("INVITATION_IDENTITY_MISMATCH"),
  );
  await verifyEmail(managerAuth);
  await handleMandatoActivation(db, await identity(managerAuth), accept, activationOptions);
  const tenant = created.resourceId,
    root = db.doc(`mandatoGovernance/${tenant}`);
  await initializeMandatoGovernance(
    db,
    operator.uid,
    {
      version: 1,
      action: "initializeGovernance",
      tenantId: tenant,
      expectedRevision: 1,
      profileIds: ["gestor_gabinete", "assessor_orcamento"],
      operationId: randomUUID(),
    },
    true,
  );
  await assert.rejects(access(managerAuth), reason("TENANT_UNAVAILABLE"));
  let revision = 2;
  for (const [step, data] of [
    ["exercise", { baseYear: 2026 }],
    ["integration", { sourceMode: "public" }],
  ]) {
    const saved = await handleMandatoOnboarding(
      db,
      managerUid,
      {
        version: 1,
        action: "save",
        step,
        data,
        expectedRevision: revision,
        operationId: randomUUID(),
      },
      true,
    );
    revision = saved.revision;
  }
  await handleMandatoOnboarding(
    db,
    managerUid,
    { version: 1, action: "complete", expectedRevision: revision, operationId: randomUUID() },
    true,
  );
  assert.equal((await access(managerAuth)).workspace.authorizationMode, "legacy");
  const plan = await prepareMandatoV2Migration(
    db,
    operator.uid,
    {
      version: 2,
      action: "prepareMigration",
      tenantId: tenant,
      expectedSourceRevision: 1,
      operationId: randomUUID(),
      profiles: [
        {
          id: "catalog-admin",
          name: "Administração explícita",
          permissionIds: [...V2_ADMIN_ACTIONS],
        },
        { id: "budget-read", name: "Consulta restrita", permissionIds: ["orcamento.emendas.read"] },
        {
          id: "temporary-team-read",
          name: "Leitura temporária de equipe",
          permissionIds: ["gabinete.equipe.read", "gabinete.perfis.read"],
        },
      ],
      members: [
        {
          uid: managerUid,
          expectedRevision: 1,
          profileIds: ["gestor_gabinete", "assessor_orcamento", "catalog-admin"],
        },
      ],
      delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id),
    },
    true,
  );
  const cutoverOptions = { enabled: true, convergenceRevision: "local-contract-surface-v1" },
    base = { version: 2, tenantId: tenant, planId: plan.planId };
  await handleMandatoV2Cutover(
    db,
    operator.uid,
    {
      ...base,
      action: "applyMigration",
      expectedSourceHash: plan.sourceHash,
      convergenceRevision: cutoverOptions.convergenceRevision,
    },
    cutoverOptions,
  );
  await assert.rejects(access(managerAuth), reason("TENANT_UNAVAILABLE"));
  let done;
  for (let i = 0; i < 6; i++) {
    done = await handleMandatoV2Cutover(
      db,
      operator.uid,
      { ...base, action: "resumeMigration" },
      cutoverOptions,
    );
    if (done.state === "completed") break;
  }
  assert.equal(done.state, "completed");
  await managerSession.signOut();
  await phase(managerSession, "signed-out");
  assert.equal(managerAuth.currentUser, null);
  await managerSession.signIn(email, password);
  await phase(managerSession, "ready-workspace");
  assert.equal(managerSession.getSnapshot().uid, managerUid);
  assert.equal(managerSession.getSnapshot().access.workspace.authorizationMode, "c02-v2");
  // Inviting assessors is optional: the manager already enters the workspace here.
  const teamOptions = {
    enabled: true,
    cursorKey: randomBytes(32),
    availableDestinationIds: ["office.team", "budget.dashboard"],
  };
  const team = async (auth, q) =>
    handleMandatoTeamV2(db, (await identity(auth))?.uid, { version: 2, ...q }, teamOptions);
  assert.ok(
    (await team(managerAuth, { action: "getNavigationContext" })).destinationIds.includes(
      "office.team",
    ),
  );
  const systemBefore = (await root.collection("profiles").doc("gestor_gabinete").get()).data();
  const memberAuth = browser(),
    memberEmail = `assessor-${randomUUID()}@example.test`;
  const membershipOptions = { enabled: true, tokenKey: randomBytes(32) };
  const invitation = await handleMandatoMembershipV2(
    db,
    await identity(managerAuth),
    {
      version: 2,
      action: "createInvitation",
      recipient: memberEmail,
      profileIds: ["budget-read"],
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      expectedPolicyRevision: (await root.get()).get("policyRevision"),
      operationId: randomUUID(),
    },
    membershipOptions,
  );
  await client.createUserWithEmailAndPassword(
    memberAuth,
    memberEmail,
    randomBytes(24).toString("base64url"),
  );
  const acceptMember = {
    version: 2,
    action: "acceptInvitation",
    token: invitation.token,
    operationId: randomUUID(),
  };
  await assert.rejects(
    handleMandatoMembershipV2(db, await identity(memberAuth), acceptMember, membershipOptions),
    reason("INVITATION_IDENTITY_MISMATCH"),
  );
  await verifyEmail(memberAuth);
  await handleMandatoMembershipV2(db, await identity(memberAuth), acceptMember, membershipOptions);
  const memberUid = memberAuth.currentUser.uid,
    memberSession = await sessionFor(memberAuth);
  await phase(memberSession, "ready-workspace");
  assert.equal(
    (await team(memberAuth, { action: "getNavigationContext" })).destinationIds.includes(
      "office.team",
    ),
    false,
  );
  await assert.rejects(team(memberAuth, { action: "listMembers" }), reason("ACTION_FORBIDDEN"));
  await team(managerAuth, {
    action: "assignProfiles",
    uid: memberUid,
    profileIds: ["budget-read", "temporary-team-read"],
    expectedRevision: 1,
    expectedPolicyRevision: (await root.get()).get("policyRevision"),
    operationId: randomUUID(),
  });
  assert.ok(
    (await team(memberAuth, { action: "getNavigationContext" })).destinationIds.includes(
      "office.team",
    ),
  );
  assert.ok((await team(memberAuth, { action: "listMembers" })).items.length >= 2);
  await assert.rejects(
    team(memberAuth, {
      action: "createProfile",
      name: "Tentativa sem autoridade",
      permissionIds: [],
      expectedPolicyRevision: (await root.get()).get("policyRevision"),
      operationId: randomUUID(),
    }),
    reason("ACTION_FORBIDDEN"),
  );
  const beforeMember = (await db.doc(`users/${memberUid}`).get()).data(),
    tokenBefore = await memberAuth.currentUser.getIdToken(),
    generation = (await root.get()).get("policyRevision");
  await team(managerAuth, {
    action: "updateProfile",
    profileId: "temporary-team-read",
    name: "Leitura temporária de equipe",
    permissionIds: [],
    expectedRevision: 1,
    expectedPolicyRevision: generation,
    operationId: randomUUID(),
  });
  const afterMember = (await db.doc(`users/${memberUid}`).get()).data();
  assert.deepEqual(afterMember, beforeMember);
  assert.ok((await root.get()).get("policyRevision") > generation);
  assert.ok(
    tokenBefore === (await memberAuth.currentUser.getIdToken()),
    "Revogação deve funcionar sem trocar a sessão Auth.",
  );
  assert.equal(
    (await team(memberAuth, { action: "getNavigationContext" })).destinationIds.includes(
      "office.team",
    ),
    false,
  );
  await assert.rejects(team(memberAuth, { action: "listMembers" }), reason("ACTION_FORBIDDEN"));
  assert.deepEqual(
    (await root.collection("profiles").doc("gestor_gabinete").get()).data(),
    systemBefore,
  );
  await memberSession.signOut();
  await phase(memberSession, "signed-out");
  assert.equal(memberAuth.currentUser, null);
  await assert.rejects(access(memberAuth), reason("AUTH_REQUIRED"));
});

test("C10 cadastro de senha pelo convidado, aceite antes da confirmação com acesso real emulado", async () => {
  const {handleMandatoPlatformBilling,handleMandatoDeploymentActivation} = require('../lib/mandato-platform-billing');
  const adminUid = randomUUID(), email = `invited-${randomUUID()}@example.test`, password = randomBytes(24).toString('base64url');
  await db.doc(`users/${adminUid}`).set({active:true,role:'admin',platformRole:'platform_admin'});
  const options = {enabled:true,recipientKey:randomBytes(32),resolveIdentity:async(source,id)=>({source,id,name:'Pessoa de teste',uf:'sp',party:'TESTE'})};
  options.isProjectAdminEmail = async () => false;
  options.lookupAccountByEmail = async address => {
    try { return await adminAuth.getUserByEmail(address); }
    catch (error) {
      if (error.code === 'auth/user-not-found') return null;
      throw error;
    }
  };
  const mutate = q=>handleMandatoPlatformBilling(db,adminUid,{version:1,operationId:randomUUID(),...q},options);
  const planId = randomUUID();
  await mutate({action:'savePlan',planId,expectedRevision:null,status:'active',plan:{name:'Teste',description:'',monthlyAmountCents:10000,permissionIds:V2_PERMISSIONS.map(item=>item.id)}});
  const deployment = await mutate({action:'createDeployment',identity:{source:'camara',id:String(Math.floor(Math.random()*80000000)+10000000),cpf:'52998224725',email:'parliamentarian@example.invalid'},planId,planRevision:1,baseYear:2026,sourceMode:'public',recipient:email});
  const auth = browser();
  const created = await client.createUserWithEmailAndPassword(auth,email,password);
  const uid = created.user.uid;
  assert.equal(created.user.emailVerified,false);
  assert.equal((await db.doc(`users/${uid}`).get()).exists,false);
  await client.signOut(auth);
  await assert.rejects(client.createUserWithEmailAndPassword(auth,email,password),error=>error.code==='auth/email-already-in-use');
  await assert.rejects(client.signInWithEmailAndPassword(auth,email,'incorrect-password'));
  await client.signInWithEmailAndPassword(auth,email,password);
  const request = {version:1,action:'accept',operationId:randomUUID(),token:deployment.token};
  await handleMandatoDeploymentActivation(db,await identity(auth),request,options);
  assert.equal(auth.currentUser.emailVerified,false);
  assert.equal((await access(auth)).linkedTenantId,deployment.resourceId);
  await client.sendEmailVerification(auth.currentUser);
  const response = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-campanha-bb/oobCodes');
  const codes = await response.json();
  const message = codes.oobCodes.find(item=>item.email===email&&item.requestType==='VERIFY_EMAIL');
  assert.ok(message,'Emulador deve registrar pedido de verificação');
  await client.applyActionCode(auth,message.oobCode);
  await client.reload(auth.currentUser);
  await auth.currentUser.getIdToken(true);
  assert.equal(auth.currentUser.emailVerified,true);
  await handleMandatoDeploymentActivation(db,await identity(auth),request,options);
  const context = await access(auth);
  assert.equal(context.linkedTenantId,deployment.resourceId);
  const detail=await handleMandatoPlatformBilling(db,adminUid,{version:1,action:'getDeployment',tenantId:deployment.resourceId},options);
  await mutate({action:'cancelDeployment',tenantId:deployment.resourceId,expectedRevision:detail.revision,reason:'Teste local de reutilização'});
  await assert.rejects(mutate({action:'createDeployment',identity:{source:'camara',id:String(Math.floor(Math.random()*80000000)+10000000),cpf:'52998224725',email:'parliamentarian@example.invalid'},planId,planRevision:1,baseYear:2026,sourceMode:'public',recipient:email}),reason('INVITED_ACCOUNT_EXISTS'));
  assert.equal((await db.doc(`tenants/${deployment.resourceId}`).get()).get('status'),'cancelled');
});
