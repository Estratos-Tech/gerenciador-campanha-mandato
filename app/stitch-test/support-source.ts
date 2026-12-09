import fixture from './support.json';
import { V2_PERMISSIONS } from '../../functions/src/mandato-permission-catalog';
import { testPlatformOfficeActive } from './platform-source';
import type { PlatformScenario } from './platform-source';

type Create = { version: 1; action: 'createSupportSession'; operationId: string; tenantId: string; permissionIds: string[]; justification: string; expiresInMinutes: 15 | 30 | 60 };
type Revoke = { version: 1; action: 'revokeSupportSession'; operationId: string; supportToken: string };
type Team = { version: 2; action: 'getNavigationContext' | 'listMembers' | 'listProfiles'; supportToken: string; pageSize?: number; cursor?: string };
export type SupportRequest = { version: 1; action: 'listSupportPermissions'; tenantId: string } | Create | Revoke | Team;
const allowed = new Set(['gabinete.equipe.read', 'gabinete.perfis.read']);
let current: { token: string; sessionId: string; tenantId: string; permissionIds: string[]; expiresAt: number; operationId: string; fingerprint: string } | null = null;
const cursors = new Map<string, { token: string; action: string; position: number }>();
const creations = new Map<string, { fingerprint: string; token: string }>();
const revocations = new Map<string, { token: string; result: object }>();
const fail = (code: string, reason: string): never => { throw { code, details: { reason } }; };
const uuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function createTestSupportSource(scenario: PlatformScenario) {
  return { async request(input: SupportRequest): Promise<unknown> {
    if (scenario === 'unavailable') return fail('functions/unavailable', 'DEPENDENCY_UNAVAILABLE');
    if (scenario === 'denied') return fail('functions/permission-denied', 'ACTION_FORBIDDEN');
    if (scenario === 'malformed') return { version: 999 };
    if (input.action === 'listSupportPermissions') {
      if (input.version !== 1 || !testPlatformOfficeActive(input.tenantId)) return fail('functions/failed-precondition', 'TENANT_UNAVAILABLE');
      return { version: 1, items: structuredClone(V2_PERMISSIONS.filter(permission => allowed.has(permission.id))) };
    }
    if (input.action === 'createSupportSession') {
      if (input.version !== 1 || !uuid(input.operationId) || !input.permissionIds.length || new Set(input.permissionIds).size !== input.permissionIds.length || input.permissionIds.some(id => !allowed.has(id)) || input.justification.trim().length < 20 || input.justification.trim().length > 500 || ![15, 30, 60].includes(input.expiresInMinutes)) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      const fingerprint = JSON.stringify({ tenantId: input.tenantId, permissionIds: [...input.permissionIds].sort(), justification: input.justification.trim(), expiresInMinutes: input.expiresInMinutes });
      const previous = creations.get(input.operationId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) return fail('functions/already-exists', 'IDEMPOTENCY_CONFLICT');
        if (!current || previous.token !== current.token || current.expiresAt <= Date.now() || !testPlatformOfficeActive(current.tenantId)) return fail('functions/failed-precondition', 'SESSION_UNAVAILABLE');
        return { version: 1, operationId: input.operationId, status: 'completed', sessionId: current.sessionId, tenantId: current.tenantId, expiresAt: new Date(current.expiresAt).toISOString(), supportToken: current.token };
      }
      if (!testPlatformOfficeActive(input.tenantId)) return fail('functions/failed-precondition', 'TENANT_UNAVAILABLE');
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const sessionId = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      current = { token, sessionId, tenantId: input.tenantId, permissionIds: [...input.permissionIds], expiresAt: Date.now() + input.expiresInMinutes * 60000, operationId: input.operationId, fingerprint };
      creations.set(input.operationId, { fingerprint, token: current.token });
      return { version: 1, operationId: input.operationId, status: 'completed', sessionId: current.sessionId, tenantId: current.tenantId, expiresAt: new Date(current.expiresAt).toISOString(), supportToken: current.token };
    }
    if (input.action === 'revokeSupportSession') {
      if (input.version !== 1 || !uuid(input.operationId)) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      const previous = revocations.get(input.operationId);
      if (previous) { if (previous.token !== input.supportToken) return fail('functions/already-exists', 'IDEMPOTENCY_CONFLICT'); return structuredClone(previous.result); }
      if (!current || current.token !== input.supportToken) return fail('functions/failed-precondition', 'SESSION_UNAVAILABLE');
      const result = { version: 1, operationId: input.operationId, status: 'completed', sessionId: current.sessionId, state: 'revoked' };
      revocations.set(input.operationId, { token: input.supportToken, result }); current = null; return result;
    }
    if (input.version !== 2 || !current || current.token !== input.supportToken || current.expiresAt <= Date.now() || !testPlatformOfficeActive(current.tenantId)) return fail('functions/permission-denied', 'SESSION_UNAVAILABLE');
    if (input.action === 'getNavigationContext') return { version: 2, tenantId: current.tenantId, policyRevision: 1, memberRevision: 1, destinationIds: current.permissionIds.includes('gabinete.equipe.read') ? ['office.team'] : [], effectivePermissionIds: [...current.permissionIds] };
    if (input.action !== 'listMembers' && input.action !== 'listProfiles') return fail('functions/invalid-argument', 'INVALID_REQUEST');
    const grant = input.action === 'listMembers' ? 'gabinete.equipe.read' : 'gabinete.perfis.read';
    if (!current.permissionIds.includes(grant)) return fail('functions/permission-denied', 'ACTION_FORBIDDEN');
    const office = (fixture as Record<string, { members: unknown[]; profiles: unknown[] }>)[current.tenantId];
    const all = input.action === 'listMembers' ? office?.members ?? [] : office?.profiles ?? [];
    const size = input.pageSize ?? 20;
    if (!Number.isInteger(size) || size < 1 || size > 50) return fail('functions/invalid-argument', 'INVALID_REQUEST');
    const cursor = input.cursor ? cursors.get(input.cursor) : null;
    if (input.cursor && (!cursor || cursor.token !== current.token || cursor.action !== input.action)) return fail('functions/invalid-argument', 'INVALID_REQUEST');
    const start = cursor?.position ?? 0, items = structuredClone(all.slice(start, start + size));
    let nextCursor: string | null = null;
    if (start + size < all.length) { nextCursor = crypto.randomUUID(); cursors.set(nextCursor, { token: current.token, action: input.action, position: start + size }); }
    return { version: 2, policyRevision: 1, items, nextCursor };
  } };
}
