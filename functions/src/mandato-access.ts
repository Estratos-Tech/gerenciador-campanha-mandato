import { HttpsError } from 'firebase-functions/v2/https';
import type { MandatoAccessContext, MandatoAccessReason } from './mandato-access-contract';
import {runtimeReauthenticationRequired} from './callable-audit';

export function rethrowMandatoAccessRuntimeFailure(cause:unknown):never {
  if(runtimeReauthenticationRequired(cause))
    throw new HttpsError('failed-precondition','A sessão Google das Functions locais expirou. Reautentique a mesma conta CLI e reinicie o ambiente.',{reason:'RUNTIME_REAUTH_REQUIRED'});
  throw cause;
}

type RecordData = Record<string, unknown>;
export function isMandatoPlatformAdmin(profile: RecordData | undefined) {
  return profile?.active === true && profile.role === 'admin' &&
    profile.platformRole === 'platform_admin' &&
    (profile.accessScope === undefined || profile.accessScope === 'full');
}

export interface MandatoAccessReader {
  user(uid: string): Promise<RecordData | undefined>;
  tenant(tenantId: string): Promise<RecordData | undefined>;
  governance(tenantId: string): Promise<RecordData | undefined>;
}

function deny(code: 'unauthenticated' | 'invalid-argument' | 'permission-denied' | 'failed-precondition', reason: MandatoAccessReason): never {
  // No email, source document, payload or foreign tenant details in errors.
  throw new HttpsError(code, 'Não foi possível autorizar o acesso ao gabinete.', { reason });
}

function validTenant(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
}

/** Fresh persisted authorization for login. Does not migrate or modify profiles. */
export async function resolveMandatoAccess(
  uid: string | undefined,
  input: unknown,
  reader: MandatoAccessReader,
): Promise<MandatoAccessContext> {
  if (!uid) deny('unauthenticated', 'AUTH_REQUIRED');
  const raw = input === undefined || input === null ? {} : input;
  if (typeof raw !== 'object' || Array.isArray(raw)) deny('invalid-argument', 'INVALID_REQUEST');
  const data = raw as RecordData;
  // Reject attempted privilege assignments instead of silently accepting them.
  if (Object.keys(data).some(key => key !== 'tenantId') ||
      ('tenantId' in data && !validTenant(data.tenantId))) deny('invalid-argument', 'INVALID_REQUEST');

  const profile = await reader.user(uid);
  if (profile?.active !== true) deny('permission-denied', 'PROFILE_UNAVAILABLE');
  if ((profile.role !== 'admin' && profile.role !== 'leader') ||
      (profile.accessScope !== undefined && profile.accessScope !== 'full' && profile.accessScope !== 'territory_agenda')) {
    deny('permission-denied', 'PROFILE_UNSUPPORTED');
  }
  const role = profile.role;
  const accessScope = profile.accessScope === 'territory_agenda' ? 'territory_agenda' : 'full';
  const platformAdmin = isMandatoPlatformAdmin(profile);
  const linkedTenantId = validTenant(profile.tenantId) ? profile.tenantId : null;
  const requestedTenantId = data.tenantId as string | undefined;
  // Check the boundary before even reading the selected tenant.
  if (requestedTenantId && requestedTenantId !== linkedTenantId && !platformAdmin) {
    deny('permission-denied', 'TENANT_FORBIDDEN');
  }
  const tenantId = requestedTenantId ?? linkedTenantId;
  if (!tenantId && !platformAdmin) deny('failed-precondition', 'TENANT_UNBOUND');
  const base: MandatoAccessContext = {
    version: 1, uid, linkedTenantId, platformAdmin,
    legacy: { role, accessScope },
    capabilities: platformAdmin ? ['platform.enter'] : [],
    workspace: null,
  };
  // Platform console without an implicit fallback gabinete.
  if (!tenantId) return base;
  const tenant = await reader.tenant(tenantId);
  if (tenant?.status !== 'active' ||
      (tenant.systemMode !== undefined && tenant.systemMode !== 'campaign' && tenant.systemMode !== 'mandate')) {
    deny('failed-precondition', 'TENANT_UNAVAILABLE');
  }
  const workspace: NonNullable<MandatoAccessContext['workspace']> = {
    tenantId,
    systemMode: tenant.systemMode === 'mandate' ? 'mandate' : 'campaign',
  };
  if (!platformAdmin) {
    if (profile.onboardingOnly === true) deny('failed-precondition', 'TENANT_UNAVAILABLE');
    const profileVersion = profile.policyVersion === undefined ? 1 : profile.policyVersion;
    if (workspace.systemMode === 'mandate') {
      const guard = await reader.governance(tenantId);
      const guardVersion = guard?.policyVersion === undefined ? 1 : guard.policyVersion;
      if (profileVersion === 1 && guardVersion === 1 && guard?.state !== 'migrating') {
        workspace.authorizationMode = 'legacy';
      } else if (profileVersion === 2 && guardVersion === 2 && profile.governanceTenantId === tenantId &&
                 guard?.catalogVersion === 2 && guard.state === 'ready' && guard.legacyConverged === true) {
        workspace.authorizationMode = 'c02-v2';
      } else {
        deny('failed-precondition', 'TENANT_UNAVAILABLE');
      }
    } else if (profileVersion !== 1) {
      deny('failed-precondition', 'TENANT_UNAVAILABLE');
    }
  }
  return {
    ...base,
    capabilities: [...base.capabilities, 'workspace.enter'],
    workspace,
  };
}
