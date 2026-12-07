import { createTestPlatformSource, type PlatformRequest, type PlatformScenario } from '../app/stitch-test/platform-source';

type PendingOperation = { id: string; action: string };
let pending: PendingOperation[] = [];
const listeners = new Set<() => void>();
const publish = (items: PendingOperation[]) => { pending = items; listeners.forEach(listener => listener()); };
export const pendingPlatformOperations = {
  getSnapshot: () => pending,
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
const remember = (id: string, action: string) => { if (!pending.some(item => item.id === id)) publish([...pending, { id, action }]); };
const forget = (id: string) => { if (pending.some(item => item.id === id)) publish(pending.filter(item => item.id !== id)); };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';
const confirmed = (value: unknown, id: string) => record(value) && value.version === 1 && value.operationId === id && value.status === 'completed' && typeof value.resourceId === 'string' && Number.isSafeInteger(value.revision);

/** C10 is selected at the request boundary; unresolved operation IDs stay in memory. */
export function createStitchPlatformSource(environment: string, scenario: PlatformScenario) {
  const test = environment === 'TEST' ? createTestPlatformSource(scenario) : null;
  return { async request(input: PlatformRequest): Promise<unknown> {
    const mutation = 'operationId' in input && input.action !== 'inspectOperation';
    if (mutation && pending.some(item => item.id !== input.operationId)) throw { code: 'functions/failed-precondition', details: { reason: 'OPERATION_PENDING' } };
    try {
      let result: unknown;
      if (test) result = await test.request(input);
      else {
        const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
        result = (await httpsCallable(functions, input.action === 'listIdentityCatalog' ? 'mandatoPlatform' : 'mandatoPlatformBilling')(input)).data;
      }
      if (mutation) {
        if (confirmed(result, input.operationId)) forget(input.operationId);
        else remember(input.operationId, input.action);
      } else if (input.action === 'inspectOperation' && confirmed(result, input.operationId)) forget(input.operationId);
      return result;
    } catch (error) {
      if (mutation) {
        const code = (error as { code?: string })?.code?.replace(/^functions\//, '');
        if (!code || !['invalid-argument', 'unauthenticated', 'permission-denied', 'failed-precondition', 'aborted', 'already-exists', 'not-found', 'resource-exhausted'].includes(code)) remember(input.operationId, input.action);
      }
      throw error;
    }
  } };
}
