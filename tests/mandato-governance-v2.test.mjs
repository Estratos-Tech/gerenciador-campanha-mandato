import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compile = (s) =>
  `data:text/javascript;base64,${Buffer.from(ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString("base64")}`;
const navUrl = compile(
    await readFile(new URL("../lib/mandato-navigation-v2.ts", import.meta.url), "utf8"),
  ),
  profilesUrl = compile(
    await readFile(new URL("../lib/mandato-profiles-v2.ts", import.meta.url), "utf8"),
  );
const { activeMandatoNavigation, mandateCanonicalPath, mandateNavigation, validNavigationContext } = await import(navUrl),
  { validProfileName, validProfile } = await import(profilesUrl);
const fixtureText = (
  await readFile(new URL("./fixtures/mandato-governance-v2-source.ts", import.meta.url), "utf8")
)
  .replaceAll('"../../lib/mandato-navigation-v2"', JSON.stringify(navUrl))
  .replaceAll('"../../lib/mandato-profiles-v2"', JSON.stringify(profilesUrl));
const { createGovernanceV2Fixture, v2ImplementedPaths } = await import(compile(fixtureText));

test('direct URL for a child destination cannot inherit access from its parent', async () => {
  const fixture = createGovernanceV2Fixture('');
  const context = await fixture.source.request({ version: 2, action: 'getNavigationContext' });
  const modules = mandateNavigation({ ...context, destinationIds: ['legislative.production', 'budget.amendments'] }, v2ImplementedPaths);
  assert.equal(activeMandatoNavigation('/propostas', modules)?.page.path, '/propostas');
  assert.equal(activeMandatoNavigation('/propostas/monitores/', modules), null);
  assert.equal(activeMandatoNavigation('/emendas/consulta/detalhe', modules)?.page.path, '/emendas/consulta');
});
test('legacy agenda bookmark resolves to the C02 event destination', () => {
  assert.equal(mandateCanonicalPath('/agenda'), '/eventos');
  assert.equal(mandateCanonicalPath('/agenda/'), '/eventos');
  assert.equal(mandateCanonicalPath('/agenda-outra'), '/agenda-outra');
});
test("C02 v2 intersection, fixed order, unknown IDs and profile names never authorize routes", async () => {
  const a = createGovernanceV2Fixture("name-a"),
    b = createGovernanceV2Fixture("name-b");
  const ac = await a.source.request({ version: 2, action: "getNavigationContext" }),
    bc = await b.source.request({ version: 2, action: "getNavigationContext" });
  assert.deepEqual(
    mandateNavigation(ac, v2ImplementedPaths),
    mandateNavigation(bc, v2ImplementedPaths),
  );
  assert.deepEqual(
    mandateNavigation(ac, v2ImplementedPaths).map((a) => a.id),
    ["budget", "political"],
  );
  assert.deepEqual(mandateNavigation(ac, []), []);
  assert.deepEqual(
    mandateNavigation({ ...ac, destinationIds: ["unknown"] }, v2ImplementedPaths),
    [],
  );
  assert.equal(
    validNavigationContext({ ...ac, tenantId: "another" }, "synthetic-v2-office"),
    false,
  );
  assert.equal(
    validNavigationContext({ ...ac, destinationIds: ["x", "x"] }, "synthetic-v2-office"),
    false,
  );
  assert.deepEqual(
    mandateNavigation(createGovernanceV2Fixture().projection(), v2ImplementedPaths).map(
      (a) => a.id,
    ),
    ["office", "legislative", "budget", "political"],
  );
});
test("C02 v2 profile names, revisions, system protection, in-use and own assignment", async () => {
  assert.equal(validProfileName(""), false);
  assert.equal(validProfileName("A\0B"), false);
  const f = createGovernanceV2Fixture(),
    q = {
      version: 2,
      action: "createProfile",
      name: "Perfil livre",
      permissionIds: [],
      operationId: crypto.randomUUID(),
      expectedPolicyRevision: 1,
    };
  const receipt = await f.source.request(q);
  assert.deepEqual(await f.source.request(q), receipt);
  assert.deepEqual(
    await f.source.request({ ...q, operationId: q.operationId.toUpperCase() }),
    receipt,
  );
  const p = await f.source.request({
    version: 2,
    action: "getProfile",
    profileId: receipt.resourceId,
  });
  assert.equal(validProfile(p.profile), true);
  assert.deepEqual(p.profile.permissionIds, []);
  await assert.rejects(
    f.source.request({ ...q, operationId: crypto.randomUUID(), name: "outro" }),
    (e) => e.details.reason === "REVISION_CONFLICT",
  );
  await assert.rejects(
    f.source.request({
      ...q,
      operationId: crypto.randomUUID(),
      name: "PERFIL LIVRE",
      expectedPolicyRevision: 2,
    }),
    (e) => e.details.reason === "PROFILE_NAME_CONFLICT",
  );
  await assert.rejects(
    f.source.request({
      ...q,
      operationId: crypto.randomUUID(),
      expectedPolicyRevision: 2,
      permissionIds: ["platform.*"],
    }),
    (e) => e.details.reason === "UNKNOWN_PERMISSION",
  );
  for (const [profileId, reason] of [
    ["system-manager", "PROFILE_PROTECTED"],
    ["custom-used", "PROFILE_IN_USE"],
    ["custom-self", "SELF_ESCALATION"],
  ])
    await assert.rejects(
      f.source.request({
        version: 2,
        action: "archiveProfile",
        profileId,
        expectedRevision: 1,
        expectedPolicyRevision: 2,
        operationId: crypto.randomUUID(),
      }),
      (e) => e.details.reason === reason,
    );
});
test("C02 v2 cannot invent endpoints or tenant/authority fields; read grant cannot write", async () => {
  const f = createGovernanceV2Fixture("readonly");
  for (const q of [
    { version: 1, action: "listMembers" },
    { version: 2, action: "inspectOperation", operationId: "invalid" },
    { version: 2, action: "getNavigationContext", tenantId: "other" },
  ])
    await assert.rejects(f.source.request(q), { code: "invalid-argument" });
  await assert.rejects(
    f.source.request({
      version: 2,
      action: "createProfile",
      name: "Nome",
      permissionIds: [],
      operationId: crypto.randomUUID(),
      expectedPolicyRevision: 1,
    }),
    { code: "permission-denied" },
  );
});

test("C02 v2 member pagination, coherent assignment and preservation of non-delegable profiles", async () => {
  const f = createGovernanceV2Fixture(),
    call = (q) => f.source.request({ version: 2, ...q });
  const first = await call({ action: "listMembers", pageSize: 5 });
  assert.equal(first.items.length, 5);
  assert.ok(first.nextCursor);
  assert.equal(first.items[0].phone, undefined);
  const page2 = await call({ action: "listMembers", pageSize: 5, cursor: first.nextCursor });
  assert.equal(page2.items.length, 5);
  assert.notEqual(page2.items[0].uid, first.items[0].uid);
  await assert.rejects(
    call({ action: "listMembers", pageSize: 5, cursor: first.nextCursor, active: false }),
    { code: "invalid-argument" },
  );
  const m = await call({ action: "getMember", uid: "member-001" }),
    p = await call({ action: "listAssignableProfiles" });
  assert.equal(m.policyRevision, p.policyRevision);
  assert.equal(
    p.items.some((p) => p.id === "custom-fixed"),
    false,
  );
  const operationId = crypto.randomUUID(),
    q = {
      action: "assignProfiles",
      uid: "member-001",
      profileIds: ["custom-b", "custom-fixed"],
      expectedRevision: 1,
      expectedPolicyRevision: 1,
      operationId,
    };
  const receipt = await call(q);
  assert.equal(receipt.revision, 2);
  assert.deepEqual(await call(q), receipt);
  assert.deepEqual((await call({ action: "getMember", uid: "member-001" })).member.profileIds, [
    "custom-b",
    "custom-fixed",
  ]);
  await assert.rejects(call({ action: "listMembers", cursor: first.nextCursor }), {
    code: "aborted",
  });
  await assert.rejects(
    call({
      ...q,
      operationId: crypto.randomUUID(),
      expectedRevision: 2,
      expectedPolicyRevision: 2,
      profileIds: ["custom-b"],
    }),
    { code: "permission-denied" },
  );
  await assert.rejects(
    call({
      ...q,
      operationId: crypto.randomUUID(),
      uid: "synthetic-v2-user",
      expectedPolicyRevision: 2,
    }),
    (e) => e.details.reason === "SELF_ESCALATION",
  );
});
test("C02 v2 manual inspection confirms historical receipts and retains unknown operations", async () => {
  const f = createGovernanceV2Fixture("uncertain-unknown"),
    operationId = crypto.randomUUID(),
    call = (q) => f.source.request({ version: 2, ...q });
  await assert.rejects(
    call({
      action: "createProfile",
      name: "Perfil conciliado",
      permissionIds: [],
      operationId,
      expectedPolicyRevision: 1,
    }),
    { code: "unavailable" },
  );
  assert.equal((await call({ action: "inspectOperation", operationId })).status, "unknown");
  const r = await call({ action: "inspectOperation", operationId });
  assert.equal(r.status, "completed");
  assert.equal(
    (await call({ action: "getProfile", profileId: r.resourceId })).profile.revision,
    r.revision,
  );
  assert.equal(f.calls.filter((q) => q.action === "createProfile").length, 1);
  f.setMode("readonly");
  await assert.rejects(call({ action: "inspectOperation", operationId }), {
    code: "permission-denied",
  });
});

test("C02 v2 preserves the last active system manager", async () => {
  const f = createGovernanceV2Fixture();
  await assert.rejects(
    f.source.request({
      version: 2,
      action: "assignProfiles",
      uid: "member-023",
      profileIds: [],
      expectedRevision: 1,
      expectedPolicyRevision: 1,
      operationId: crypto.randomUUID(),
    }),
    (e) => e.details.reason === "LAST_MANAGER",
  );
});
