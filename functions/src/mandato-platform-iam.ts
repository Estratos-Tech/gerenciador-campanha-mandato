import { GoogleAuth } from 'google-auth-library';
import { HttpsError } from 'firebase-functions/v2/https';

/** Only direct, unconditional user grants are considered; groups and inherited roles need another contract. */
export type PlatformIamRole = 'owner' | 'firebase_admin';
export interface PlatformIamPrincipal { email: string; role: PlatformIamRole }

export function parsePlatformIamPolicy(policy: unknown): PlatformIamPrincipal[] {
  if (!policy || typeof policy !== 'object' || !Array.isArray((policy as any).bindings))
    throw new HttpsError('unavailable', 'Política IAM indisponível.');
  const principals = new Map<string, PlatformIamRole>();
  for (const binding of (policy as any).bindings) {
    if (!binding || typeof binding !== 'object') throw new HttpsError('unavailable', 'Política IAM inválida.');
    if (!['roles/owner', 'roles/firebase.admin'].includes(binding.role) || binding.condition) continue;
    if (!Array.isArray(binding.members)) throw new HttpsError('unavailable', 'Política IAM inválida.');
    for (const member of binding.members) {
      if (typeof member !== 'string') throw new HttpsError('unavailable', 'Política IAM inválida.');
      if (!member.startsWith('user:')) continue;
      const email = member.slice(5).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('unavailable', 'Política IAM inválida.');
      const role = binding.role === 'roles/owner' ? 'owner' : 'firebase_admin';
      if (role === 'owner' || !principals.has(email)) principals.set(email, role);
    }
  }
  return [...principals].map(([email, role]) => ({ email, role })).sort((a, b) => a.email.localeCompare(b.email));
}

export function projectIamResource(projectId: string): string {
  if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(projectId))
    throw new HttpsError('failed-precondition', 'Projeto Firebase indisponível.');
  return `https://cloudresourcemanager.googleapis.com/v1/projects/${projectId}`;
}

/** Reads the project policy using the runtime identity; never trusts a client-supplied project. */
export async function readPlatformIamPolicy(projectId: string): Promise<unknown> {
  const resource = projectIamResource(projectId);
  try {
    const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
    const client = await auth.getClient();
    const response = await client.request({
      url: `${resource}:getIamPolicy`,
      method: 'POST', data: { options: { requestedPolicyVersion: 3 } },
    });
    return response.data;
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('unavailable', 'Não foi possível verificar as permissões IAM.');
  }
}

export async function readPlatformIamPrincipals(projectId: string): Promise<PlatformIamPrincipal[]> {
  return parsePlatformIamPolicy(await readPlatformIamPolicy(projectId));
}
