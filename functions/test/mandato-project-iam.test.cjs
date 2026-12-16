const assert = require('node:assert/strict');
const { test } = require('node:test');
const { listProjectIamMembers, updateProjectIam } = require('../lib/mandato-project-iam');

const owner = { email: 'owner@example.invalid', googleSubject: 'owner-subject' };
const target = 'admin@example.invalid';
const condition = { title: 'Teste', expression: 'request.time < timestamp("2030-01-01T00:00:00Z")' };
const fixture = () => {
  const policy = {
    version: 3,
    etag: 'revision-1',
    bindings: [
      { role: 'roles/owner', members: [`user:${owner.email}`, `user:${target}`] },
      { role: 'roles/firebase.admin', members: [`user:${target}`, 'user:other@example.invalid', 'group:admins@example.invalid'] },
      { role: 'roles/editor', members: ['serviceAccount:service@example.invalid'] },
      { role: 'roles/firebase.viewer', members: [`user:${target}`], condition },
    ],
  };
  const writes = [];
  const dependencies = {
    projectId: 'demo-mandato',
    read: async () => policy,
    googleIdentity: async () => ({ email: owner.email, sub: owner.googleSubject, email_verified: true }),
    write: async (_, updated) => { writes.push(updated); },
  };
  const request = { email: target, revision: policy.etag, googleAccessToken: 'synthetic' };
  return { policy, dependencies, request, writes };
};

test('lista contas individuais e identifica papéis condicionais sem expor grupos ou serviços', async () => {
  const { dependencies } = fixture();
  const result = await listProjectIamMembers(dependencies, owner.email);
  assert.equal(result.revision, 'revision-1');
  assert.deepEqual(result.items.find(item => item.email === target), {
    email: target,
    roles: ['roles/firebase.admin', 'roles/owner'],
    conditionalRoles: ['roles/firebase.viewer'],
  });
  assert.equal(result.items.length, 3);
  await assert.rejects(listProjectIamMembers(dependencies, 'other@example.invalid'), { code: 'permission-denied' });
});

test('troca apenas o papel direto selecionado e preserva a revisão, grupos e condições', async () => {
  const { policy, dependencies, request, writes } = fixture();
  const result = await updateProjectIam(dependencies, owner, {
    ...request, action: 'replaceProjectRole', fromRole: 'roles/owner', toRole: 'roles/editor',
  });
  assert.equal(result.status, 'completed');
  assert.deepEqual(writes, [{ ...policy, bindings: [
    { role: 'roles/owner', members: [`user:${owner.email}`] },
    policy.bindings[1],
    { role: 'roles/editor', members: ['serviceAccount:service@example.invalid', `user:${target}`] },
    policy.bindings[3],
  ] }]);
  assert.equal(policy.bindings[0].members.length, 2);
});

test('remove todos os vínculos diretos do alvo e preserva os demais principais e vínculos condicionais', async () => {
  const { policy, dependencies, request, writes } = fixture();
  await updateProjectIam(dependencies, owner, { ...request, action: 'removeProjectMember' });
  assert.deepEqual(writes[0].bindings, [
    { role: 'roles/owner', members: [`user:${owner.email}`] },
    { role: 'roles/firebase.admin', members: ['user:other@example.invalid', 'group:admins@example.invalid'] },
    policy.bindings[2],
    policy.bindings[3],
  ]);
});

test('recusa alteração da própria conta, promoção a proprietário, revisão antiga e outra identidade Google', async () => {
  const { dependencies, request, writes } = fixture();
  const remove = { ...request, action: 'removeProjectMember' };
  await assert.rejects(updateProjectIam(dependencies, owner, { ...remove, email: owner.email }), { code: 'permission-denied' });
  await assert.rejects(updateProjectIam(dependencies, owner, {
    ...request, action: 'replaceProjectRole', fromRole: 'roles/editor', toRole: 'roles/owner',
  }), { code: 'invalid-argument' });
  await assert.rejects(updateProjectIam(dependencies, owner, { ...remove, revision: 'stale' }), { code: 'aborted' });
  await assert.rejects(updateProjectIam({
    ...dependencies, googleIdentity: async () => ({ email: owner.email, sub: 'different-subject', email_verified: true }),
  }, owner, remove), { code: 'permission-denied' });
  assert.equal(writes.length, 0);
});
