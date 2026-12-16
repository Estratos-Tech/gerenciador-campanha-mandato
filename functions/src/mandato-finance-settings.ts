/** Internal FI04 settings read adapter. No Callable or route exports this handler. */
import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { parseMandatoFinanceRequest, FinanceContractError, FINANCE_DEFAULT_CATEGORIES,
  type FinanceSettingsDTO, type FinanceSettingsValues } from './mandato-finance-contract';
import { financeRevision, FinanceDataError } from './mandato-finance-read';

const fields = ['phase1Budget', 'phase2Budget', 'personnelLimit', 'vehicleRentalPercentLimit', 'fuelLimit'] as const;
function fail(reason: string, code: ConstructorParameters<typeof HttpsError>[0] = 'failed-precondition'): never {
  throw new HttpsError(code, 'Configuração financeira indisponível.', { reason });
}

export async function handleMandatoFinanceSettingsRead(db: Firestore, uid: string | undefined,
  value: unknown, enabled = false): Promise<FinanceSettingsDTO> {
  if (!enabled) fail('POLICY_UNAVAILABLE');
  let request: { version: 1; tenantId: string; action: 'getSettings' };
  try {
    const parsed = parseMandatoFinanceRequest(value);
    if (parsed.action !== 'getSettings') fail('RESOURCE_UNAVAILABLE', 'not-found');
    request = { version: 1, tenantId: parsed.tenantId, action: 'getSettings' };
  } catch (error) {
    if (error instanceof FinanceContractError) fail('INVALID_REQUEST', 'invalid-argument');
    throw error;
  }
  if (!uid) fail('AUTH_REQUIRED', 'unauthenticated');
  async function authorized() {
    try {
      return await db.runTransaction(async tx => {
        const context = await readMandatoAuthorization(db, tx, uid);
        if (context.actor.policyVersion !== 2 || context.tenantId !== request.tenantId)
          fail('ACTION_FORBIDDEN', 'permission-denied');
        assertMandatoOperationalAction(context.actor, 'orcamento.financeiro.read', context.tenantId);
        const planTime = context.tenant.platformBillingVersion === 1
          ? (await tx.get(db.doc(`mandatoBillingAgreements/${context.tenantId}`))).updateTime : null;
        return [String(context.actor.revision), String(context.actor.policyRevision),
          planTime ? `${planTime.seconds}.${planTime.nanoseconds}` : 'legacy',
          [...context.actor.permissions].sort().join(',')].join('|');
      }, { readOnly: true });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  const initialAuthority = await authorized();
  const id = `${request.tenantId}--current`;
  let snapshot;
  try { snapshot = await db.doc(`financeSettings/${id}`).get(); }
  catch { fail('DEPENDENCY_UNAVAILABLE', 'unavailable'); }
  let result: FinanceSettingsDTO;
  if (!snapshot.exists) {
    result = { version: 1, tenantId: request.tenantId, observedAt: new Date().toISOString(),
      consistency: 'live', warnings: ['SETTINGS_NOT_STORED'], stored: false, revision: null,
      values: { phase1Budget: 0, phase2Budget: 0, personnelLimit: 0,
        vehicleRentalPercentLimit: 0, fuelLimit: 0 }, categories: [...FINANCE_DEFAULT_CATEGORIES] };
  } else {
    const row = snapshot.data() ?? {};
    if (row.tenantId !== request.tenantId || !snapshot.updateTime) fail('DATA_INCOMPATIBLE');
    const values = {} as FinanceSettingsValues;
    for (const field of fields) {
      const item = row[field];
      if (item !== undefined && (typeof item !== 'number' || !Number.isFinite(item) || item < 0))
        fail('DATA_INCOMPATIBLE');
      values[field] = item ?? 0;
    }
    const stored = row.categories;
    if (stored !== undefined && (!Array.isArray(stored) || stored.some(item => typeof item !== 'string')))
      fail('DATA_INCOMPATIBLE');
    let revision: string;
    try { revision = financeRevision(request.tenantId, 'financeSettings', id, snapshot.updateTime); }
    catch (error) { if (error instanceof FinanceDataError) fail('DATA_INCOMPATIBLE'); throw error; }
    result = { version: 1, tenantId: request.tenantId, observedAt: new Date().toISOString(),
      consistency: 'live', warnings: [], stored: true, revision, values,
      categories: [...new Set([...FINANCE_DEFAULT_CATEGORIES, ...(stored ?? [])])] };
  }
  if (await authorized() !== initialAuthority) fail('ACTION_FORBIDDEN', 'permission-denied');
  return result;
}
