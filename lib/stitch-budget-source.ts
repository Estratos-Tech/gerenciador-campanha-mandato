import type { BudgetSource } from './mandato-budget-design';

type TestBudgetSource = BudgetSource;
type LiveRequest = (tenantId: string, action: string, payload: Record<string, unknown>) => Promise<unknown>;

async function requestLive(tenantId: string, action: string, payload: Record<string, unknown>) {
  const [{ httpsCallable }, { functions }] = await Promise.all([
    import('firebase/functions'),
    import('./firebase'),
  ]);
  return (await httpsCallable(functions, 'manageAmendments', { timeout: 540000 })({
    ...payload,
    tenantId,
    action,
    clientRequestId: crypto.randomUUID(),
  })).data;
}

/** Selects TEST fixtures or the authorized C05 Callable at the app boundary. */
export function createStitchBudgetSource(
  environment: string,
  tenantId: string,
  testSource: TestBudgetSource,
  liveRequest: LiveRequest = requestLive,
): BudgetSource {
  if (environment === 'TEST') return testSource;
  return {
    async unifiedSearch(input) {
      return await liveRequest(tenantId, input.action, { filter: input.filter }) as Awaited<ReturnType<BudgetSource['unifiedSearch']>>;
    },
    async housePosition(input) {
      return await liveRequest(tenantId, input.action, { year: input.year }) as Awaited<ReturnType<BudgetSource['housePosition']>>;
    },
  };
}
