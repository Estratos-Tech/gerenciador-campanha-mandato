import fixture from './deployment.json';
import { inspectTestPlatformInvitation, acceptTestPlatformInvitation } from './platform-source';

export type DeploymentScenario = 'ready' | 'incomplete' | 'legacy' | 'unavailable' | 'missing-recipient' | 'service-error';
export type ActivationRequest = { version: 1; action: 'inspect' | 'accept'; token: string; operationId?: string; recipient?: string } | { version: 1; action: 'resume'; operationId: string };
export type TestIdentity = { uid: string; verified: boolean; email: string } | null;
export type ActivationEndpoint = 'mandatoDeploymentActivation' | 'mandatoActivation';
type Receipt = { version: 1; operationId: string; status: 'completed'; resourceId: string; revision: number; tenantStatus?: 'active' | 'onboarding' };
const fail = (code: string, reason: string): never => { throw { code, details: { reason } }; };

/** TEST-only invitation source. Tokens, identity and mutations exist only in memory. */
export function createTestDeploymentSource(scenario: DeploymentScenario, invitationToken?: string, invitedRecipient?: string, platformIssued = false) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = invitationToken ?? btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const receipts = new Map<string, { action: string; uid: string; token?: string; value: Receipt }>();
  let acceptedBy: string | null = null;
  const recipient = invitedRecipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedRecipient) ? invitedRecipient.trim().toLowerCase() : fixture.recipient;
  let ready = scenario !== 'incomplete';
  return {
    token,
    markPrepared() { ready = true; },
    async request(input: ActivationRequest, identity: TestIdentity = null, endpoint: ActivationEndpoint = 'mandatoDeploymentActivation'): Promise<unknown> {
      if (scenario === 'service-error') return fail('functions/unavailable', 'DEPENDENCY_UNAVAILABLE');
      if (input.version !== 1) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      const legacy = endpoint === 'mandatoActivation';
      if (input.action !== 'resume' && !/^[A-Za-z0-9_-]{43}$/.test(input.token)) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      if (platformIssued) {
        if (legacy) return input.action === 'inspect' ? { kind: 'activation', state: 'unavailable' } : fail('functions/failed-precondition', 'INVITATION_UNAVAILABLE');
        if (input.action === 'inspect') return inspectTestPlatformInvitation(input.token, input.recipient);
        if (input.action === 'resume') return fail('functions/failed-precondition', 'ONBOARDING_INCOMPLETE');
        if (!input.operationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId) || input.recipient !== undefined) return fail('functions/invalid-argument', 'INVALID_REQUEST');
        if (!identity || !/^[A-Za-z0-9_-]{1,100}$/.test(identity.uid)) return fail('functions/unauthenticated', 'AUTH_REQUIRED');
        return acceptTestPlatformInvitation(input.token, input.operationId, identity);
      }
      if (input.action === 'inspect') {
        if (input.operationId !== undefined) return fail('functions/invalid-argument', 'INVALID_REQUEST');
        const available = input.token === token && !acceptedBy && (legacy ? scenario === 'legacy' : !['legacy', 'unavailable'].includes(scenario));
        if (legacy) return { kind: 'activation', state: available ? 'available' : 'unavailable' };
        return available ? { version: 1, state: 'available', recipient: scenario === 'missing-recipient' ? null : recipient } : { version: 1, state: 'unavailable' };
      }
      if (!input.operationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      if (!identity || !/^[A-Za-z0-9_-]{1,100}$/.test(identity.uid)) return fail('functions/unauthenticated', 'AUTH_REQUIRED');
      if (!identity.verified || identity.email.toLowerCase() !== recipient) return fail('functions/permission-denied', 'INVITATION_IDENTITY_MISMATCH');
      const previous = receipts.get(input.operationId);
      if (previous) {
        if (previous.uid !== identity.uid || previous.action !== input.action || (input.action === 'accept' && previous.token !== input.token)) return fail('functions/aborted', 'IDEMPOTENCY_CONFLICT');
        return { ...previous.value };
      }
      if (input.action === 'resume') {
        if (legacy || acceptedBy !== identity.uid || scenario !== 'incomplete') return fail('functions/permission-denied', 'ACTION_FORBIDDEN');
        if (!ready) return fail('functions/failed-precondition', 'ONBOARDING_INCOMPLETE');
        const value: Receipt = { version: 1, operationId: input.operationId, status: 'completed', resourceId: fixture.tenantId, revision: fixture.revision + 1, tenantStatus: 'active' };
        receipts.set(input.operationId, { action: input.action, uid: identity.uid, value });
        return value;
      }
      if (input.token !== token || acceptedBy || (legacy ? scenario !== 'legacy' : ['legacy', 'unavailable'].includes(scenario))) return fail('functions/failed-precondition', 'INVITATION_UNAVAILABLE');
      acceptedBy = identity.uid;
      const value: Receipt = { version: 1, operationId: input.operationId, status: 'completed', resourceId: fixture.tenantId, revision: fixture.revision, ...(legacy ? {} : { tenantStatus: ready ? 'active' : 'onboarding' }) };
      receipts.set(input.operationId, { action: input.action, uid: identity.uid, token: input.token, value });
      return { ...value };
    },
  };
}
