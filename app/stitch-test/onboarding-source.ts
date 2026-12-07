import fixture from './onboarding.json';

type Save = { version: 1; action: 'save'; operationId: string; expectedRevision: number; step: 'exercise' | 'integration'; data: { baseYear: number } | { sourceMode: 'public' | 'authenticated' } };
export type OnboardingRequest = { version: 1; action: 'get' } | Save | { version: 1; action: 'complete'; operationId: string; expectedRevision: number };
const fail = (code: string, reason: string): never => { throw { code, details: { reason } }; };

export function createTestOnboardingSource() {
  let revision = fixture.revision, status: 'onboarding' | 'active' = 'onboarding';
  let baseYear: number | null = null, sourceMode: 'public' | 'authenticated' | null = null, managerReady = false;
  const operations = new Map<string, { fingerprint: string; result: unknown }>();
  return {
    markManagerReady() { managerReady = true; },
    async request(input: OnboardingRequest): Promise<unknown> {
      if (input.version !== 1) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      const requirements = [
        { code: 'official_identity', status: 'ready' },
        { code: 'exercise', status: baseYear === null ? 'pending' : 'ready' },
        { code: 'integration_preferences', status: sourceMode === null ? 'pending' : 'ready' },
        { code: 'initial_manager', status: managerReady ? 'ready' : 'pending' },
      ];
      if (input.action === 'get') return { tenantId: fixture.tenantId, status, revision, step: requirements.find(x => x.status === 'pending')?.code ?? 'review', data: { identity: fixture.identity, baseYear, sourceMode }, requirements };
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.operationId)) return fail('functions/invalid-argument', 'INVALID_REQUEST');
      const fingerprint = JSON.stringify(input);
      const prior = operations.get(input.operationId);
      if (prior) { if (prior.fingerprint !== fingerprint) return fail('functions/aborted', 'IDEMPOTENCY_CONFLICT'); return prior.result; }
      if (status !== 'onboarding') return fail('functions/failed-precondition', 'TENANT_UNAVAILABLE');
      if (input.expectedRevision !== revision) return fail('functions/aborted', 'REVISION_CONFLICT');
      if (input.action === 'complete' && requirements.some(x => x.status === 'pending')) return fail('functions/failed-precondition', 'ONBOARDING_INCOMPLETE');
      if (input.action === 'save') {
        if (input.step === 'exercise' && 'baseYear' in input.data && Number.isInteger(input.data.baseYear) && input.data.baseYear >= 2000 && input.data.baseYear <= 2100) baseYear = input.data.baseYear;
        else if (input.step === 'integration' && 'sourceMode' in input.data && ['public', 'authenticated'].includes(input.data.sourceMode)) sourceMode = input.data.sourceMode;
        else return fail('functions/invalid-argument', 'INVALID_REQUEST');
      } else status = 'active';
      const result = { version: 1, operationId: input.operationId, status: 'completed', resourceId: fixture.tenantId, revision: ++revision };
      operations.set(input.operationId, { fingerprint, result });
      return result;
    },
  };
}
