import { HttpsError } from 'firebase-functions/v2/https';
import { projectIamResource, readPlatformIamPolicy } from './mandato-platform-iam';

const assignableRoles = ['roles/firebase.admin', 'roles/editor', 'roles/viewer'] as const;
type AssignableRole = (typeof assignableRoles)[number];
type Binding = { role: string; members: string[]; condition?: unknown };
type IamPolicy = { version?: number; etag: string; bindings: Binding[] };
type Change = { action: 'removeProjectMember' } | { action: 'replaceProjectRole'; fromRole: string; toRole: AssignableRole };

const memberEmail = (member: string) => member.startsWith('user:') ? emailOf(member.slice(5)) : '';
const emailOf = (value: string) => value.trim().toLowerCase();
const isEmail = (value: string) => value.length <= 254 && /^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/.test(value);
const forbidden = () => new HttpsError('permission-denied', 'A alteração exige a conta proprietária autorizada.');
const conflict = () => new HttpsError('aborted', 'O IAM mudou desde a consulta. Atualize a lista e revise a alteração.');

export interface ProjectIamDependencies {
  projectId: string;
  read(): Promise<unknown>;
  googleIdentity(token: string): Promise<{ sub?: string; email?: string; email_verified?: boolean }>;
  write(token: string, policy: IamPolicy): Promise<void>;
}

function policyFrom(value: unknown): IamPolicy {
  const policy = value as Partial<IamPolicy> | null;
  if (!policy?.etag || typeof policy.etag !== 'string' || !Array.isArray(policy.bindings) ||
      policy.bindings.some(binding => !binding || typeof binding.role !== 'string' ||
        !Array.isArray(binding.members) || binding.members.some(member => typeof member !== 'string'))) {
    throw new HttpsError('unavailable', 'Política IAM indisponível.');
  }
  return { etag: policy.etag, version: 3, bindings: policy.bindings };
}

function ownerIn(policy: IamPolicy, email: string) {
  return policy.bindings.some(binding => !binding.condition && binding.role === 'roles/owner' &&
    binding.members.some(member => memberEmail(member) === email));
}

export async function listProjectIamMembers(deps: ProjectIamDependencies, actorEmail: string) {
  const policy = policyFrom(await deps.read());
  if (!ownerIn(policy, actorEmail)) throw forbidden();
  const rolesByEmail = new Map<string, { direct: Set<string>; conditional: Set<string> }>();
  for (const binding of policy.bindings) {
    for (const member of binding.members) {
      const email = memberEmail(member);
      if (!isEmail(email)) continue;
      const roles = rolesByEmail.get(email) ?? { direct: new Set<string>(), conditional: new Set<string>() };
      (binding.condition ? roles.conditional : roles.direct).add(binding.role);
      rolesByEmail.set(email, roles);
    }
  }
  const items = [...rolesByEmail].sort(([a], [b]) => a.localeCompare(b)).map(([email, roles]) => ({
    email, roles: [...roles.direct].sort(), conditionalRoles: [...roles.conditional].sort(),
  }));
  return { version: 1, projectId: deps.projectId, revision: policy.etag, actorEmail, assignableRoles, items };
}

export async function updateProjectIam(
  deps: ProjectIamDependencies,
  actor: { email: string; googleSubject?: string },
  input: Record<string, unknown>,
) {
  const { email, revision, googleAccessToken, fromRole, toRole } = input;
  if ((input.action !== 'removeProjectMember' && input.action !== 'replaceProjectRole') ||
      typeof email !== 'string' || !isEmail(email) || typeof revision !== 'string' || !revision || revision.length > 256 ||
      typeof googleAccessToken !== 'string' || !/^[A-Za-z0-9._~+\/=-]{1,4096}$/.test(googleAccessToken)) {
    throw new HttpsError('invalid-argument', 'Dados da alteração IAM inválidos.');
  }
  if (input.action === 'replaceProjectRole' && (typeof fromRole !== 'string' || fromRole === toRole ||
      !assignableRoles.some(role => role === toRole))) {
    throw new HttpsError('invalid-argument', 'Selecione um papel permitido. Para convidar proprietário, use o Google Cloud.');
  }
  const target = emailOf(email);
  if (target === actor.email || !actor.googleSubject) throw forbidden();

  const google = await deps.googleIdentity(googleAccessToken);
  if (google.email_verified !== true || google.sub !== actor.googleSubject ||
      typeof google.email !== 'string' || emailOf(google.email) !== actor.email) throw forbidden();

  const policy = policyFrom(await deps.read());
  if (!ownerIn(policy, actor.email)) throw forbidden();
  if (policy.etag !== revision) throw conflict();
  const change: Change = input.action === 'replaceProjectRole'
    ? { action: 'replaceProjectRole', fromRole: fromRole as string, toRole: toRole as AssignableRole }
    : { action: 'removeProjectMember' };

  let found = false;
  const bindings: Binding[] = [];
  for (const binding of policy.bindings) {
    if (binding.condition || (change.action === 'replaceProjectRole' && binding.role !== change.fromRole)) {
      bindings.push(binding);
      continue;
    }
    const members = binding.members.filter(member => memberEmail(member) !== target);
    if (members.length === binding.members.length) {
      bindings.push(binding);
      continue;
    }
    found = true;
    if (members.length) bindings.push({ ...binding, members });
  }
  if (!found) throw conflict();
  if (change.action === 'replaceProjectRole') {
    const index = bindings.findIndex(binding => !binding.condition && binding.role === change.toRole);
    if (index < 0) bindings.push({ role: change.toRole, members: [`user:${target}`] });
    else if (!bindings[index].members.some(member => memberEmail(member) === target)) {
      bindings[index] = { ...bindings[index], members: [...bindings[index].members, `user:${target}`] };
    }
  }
  await deps.write(googleAccessToken, { ...policy, bindings });
  return { version: 1, status: 'completed' } as const;
}

async function authorizedRequest(url: string, token: string, body?: object) {
  try {
    return await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(12_000),
      redirect: 'error',
    });
  } catch {
    throw new HttpsError('unavailable', 'Google Cloud indisponível. Atualize a lista antes de tentar novamente.');
  }
}

export function projectIamDependencies(projectId: string): ProjectIamDependencies {
  const resource = projectIamResource(projectId);
  return {
    projectId,
    read: () => readPlatformIamPolicy(projectId),
    async googleIdentity(token) {
      const response = await authorizedRequest('https://openidconnect.googleapis.com/v1/userinfo', token);
      if (response.status === 401 || response.status === 403) throw forbidden();
      if (!response.ok) throw new HttpsError('unavailable', 'Não foi possível verificar a autorização Google.');
      try { return await response.json(); }
      catch { throw new HttpsError('unavailable', 'Resposta inválida da autorização Google.'); }
    },
    async write(token, policy) {
      const response = await authorizedRequest(`${resource}:setIamPolicy`, token, { policy, updateMask: 'bindings,etag' });
      if (response.status === 409 || response.status === 412) throw conflict();
      if (response.status === 401 || response.status === 403) throw new HttpsError('permission-denied', 'O Google Cloud recusou a autorização para editar o IAM.');
      if (response.status === 400) throw new HttpsError('failed-precondition', 'O Google Cloud recusou a alteração pela política do projeto.');
      if (!response.ok) throw new HttpsError('unavailable', 'Não foi possível confirmar a alteração. Atualize a lista antes de tentar novamente.');
    },
  };
}
