/** Transport only: no Firebase, browser or Node imports. Never use this DTO as a token. */
export interface MandatoAccessRequest {
  /** Omit for the linked gabinete. Only explicit platform admins may select another. */
  tenantId?: string;
}

export type MandatoAccessReason =
  | 'AUTH_REQUIRED'
  | 'INVALID_REQUEST'
  | 'PROFILE_UNAVAILABLE'
  | 'PROFILE_UNSUPPORTED'
  | 'TENANT_UNBOUND'
  | 'TENANT_FORBIDDEN'
  | 'TENANT_UNAVAILABLE';

export interface MandatoAccessContext {
  version: 1;
  uid: string;
  /** Exactly one persisted gabinete; never a list of memberships. */
  linkedTenantId: string | null;
  platformAdmin: boolean;
  legacy: { role: 'admin' | 'leader'; accessScope: 'full' | 'territory_agenda' };
  /** Login/navigation only. Operational handlers must authorize each action themselves. */
  capabilities: Array<'workspace.enter' | 'platform.enter'>;
  workspace: {
    tenantId: string;
    systemMode: 'campaign' | 'mandate';
    /** Routing only. Required for an operational Mandato member. */
    authorizationMode?: 'legacy' | 'c02-v2';
  } | null;
}
