/** Internal finance command adapter. Not exported by a Callable or granted in C02 yet. */
import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { parseMandatoFinanceRequest, FinanceContractError, FINANCE_DEFAULT_CATEGORIES,
  type FinanceReceipt, type FinanceOperationResult } from './mandato-finance-contract';
import { financeRevision, FinanceDataError } from './mandato-finance-read';

type Input = Extract<ReturnType<typeof parseMandatoFinanceRequest>,
  { action: 'saveExpense' | 'createFuel' | 'createVehicle' | 'saveSettings' | 'addCategory' | 'inspectOperation' }>;
type WriteAction = Exclude<Input['action'], 'inspectOperation'>;
const resourceByAction = { saveExpense: 'expenses', createFuel: 'fuel', createVehicle: 'vehicles',
  saveSettings: 'settings', addCategory: 'settings' } as const;
const collectionByAction = { saveExpense: 'campaignExpenses', createFuel: 'fuelEntries',
  createVehicle: 'campaignVehicles', saveSettings: 'financeSettings', addCategory: 'financeSettings' } as const;
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const categoryKey = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
function fail(reason: string, code: ConstructorParameters<typeof HttpsError>[0] = 'failed-precondition'): never {
  throw new HttpsError(code, 'Operação financeira indisponível.', { reason });
}

export async function handleMandatoFinanceExpenseWrite(db: Firestore, uid: string | undefined,
  value: unknown, enabled = false): Promise<FinanceOperationResult> {
  if (!enabled) fail('POLICY_UNAVAILABLE');
  let request: Input;
  try {
    const parsed = parseMandatoFinanceRequest(value);
    if (parsed.action !== 'saveExpense' && parsed.action !== 'createFuel' &&
        parsed.action !== 'createVehicle' && parsed.action !== 'saveSettings' &&
        parsed.action !== 'addCategory' && parsed.action !== 'inspectOperation')
      fail('RESOURCE_UNAVAILABLE', 'not-found');
    request = parsed;
  } catch (error) {
    if (error instanceof FinanceContractError) fail('INVALID_REQUEST', 'invalid-argument');
    throw error;
  }
  if (!uid) fail('AUTH_REQUIRED', 'unauthenticated');
  try {
    return await db.runTransaction(async tx => {
      const context = await readMandatoAuthorization(db, tx, uid);
      if (context.actor.policyVersion !== 2 || context.tenantId !== request.tenantId)
        fail('ACTION_FORBIDDEN', 'permission-denied');
      assertMandatoOperationalAction(context.actor, 'orcamento.financeiro.read', context.tenantId);
      if (request.action !== 'inspectOperation')
        assertMandatoOperationalAction(context.actor,
          request.action === 'saveSettings' || request.action === 'addCategory'
            ? 'orcamento.financeiro.settings.manage' : 'orcamento.financeiro.write', context.tenantId);

      const receiptRef = db.doc(`mandatoFinance/${context.tenantId}/operators/${uid}/operations/${request.operationId}`);
      const saved = (await tx.get(receiptRef)).data();
      if (saved) {
        if (saved.tenantId !== context.tenantId || saved.actorUid !== uid ||
            !Object.hasOwn(resourceByAction, saved.action) || !saved.result ||
            saved.result.version !== 1 || saved.result.tenantId !== context.tenantId ||
            saved.result.operationId !== request.operationId ||
            saved.result.action !== saved.action || saved.result.status !== 'confirmed' ||
            saved.result.resource !== resourceByAction[saved.action as WriteAction] || typeof saved.result.id !== 'string' ||
            saved.result.revision !== null || typeof saved.result.confirmedAt !== 'string')
          fail('DATA_INCOMPATIBLE');
        if (request.action !== 'inspectOperation' && saved.requestHash !== digest(request))
          fail('OPERATION_CONFLICT', 'already-exists');
        if (request.action === 'inspectOperation')
          assertMandatoOperationalAction(context.actor,
            saved.action === 'saveSettings' || saved.action === 'addCategory'
              ? 'orcamento.financeiro.settings.manage' : 'orcamento.financeiro.write', context.tenantId);
        const result = saved.result as FinanceReceipt;
        return { version: 1, tenantId: context.tenantId, operationId: request.operationId,
          action: result.action, status: 'confirmed', resource: result.resource, id: result.id,
          revision: null, confirmedAt: result.confirmedAt };
      }
      if (request.action === 'inspectOperation')
        return { version: 1, tenantId: context.tenantId, operationId: request.operationId, status: 'unknown' };

      const settingsAction = request.action === 'saveSettings' || request.action === 'addCategory';
      const id = settingsAction ? `${context.tenantId}--current`
        : request.action === 'saveExpense' && request.id !== null ? request.id
          : `fin-${digest([context.tenantId, uid, request.operationId]).slice(0, 40)}`;
      const collection = collectionByAction[request.action];
      const ref = db.doc(`${collection}/${id}`);
      const snapshot = await tx.get(ref);
      if (settingsAction) {
        if (snapshot.exists && snapshot.get('tenantId') !== context.tenantId)
          fail('DATA_INCOMPATIBLE');
        if (snapshot.exists !== (request.expectedRevision !== null)) fail('REVISION_CONFLICT', 'aborted');
        if (snapshot.exists) {
          if (!snapshot.updateTime) fail('DATA_INCOMPATIBLE');
          let actual: string;
          try { actual = financeRevision(context.tenantId, collection, id, snapshot.updateTime); }
          catch (error) { if (error instanceof FinanceDataError) fail('DATA_INCOMPATIBLE'); throw error; }
          if (actual !== request.expectedRevision) fail('REVISION_CONFLICT', 'aborted');
        }
      } else if (request.action !== 'saveExpense' || request.id === null) {
        if (snapshot.exists) fail('OPERATION_CONFLICT', 'already-exists');
      } else {
        if (!snapshot.exists || snapshot.get('tenantId') !== context.tenantId)
          fail('RESOURCE_UNAVAILABLE', 'not-found');
        if (!snapshot.updateTime) fail('DATA_INCOMPATIBLE');
        let actual: string;
        try { actual = financeRevision(context.tenantId, collection, id, snapshot.updateTime); }
        catch (error) { if (error instanceof FinanceDataError) fail('DATA_INCOMPATIBLE'); throw error; }
        if (actual !== request.expectedRevision) fail('REVISION_CONFLICT', 'aborted');
      }
      const auditRef = db.doc(`mandatoFinance/${context.tenantId}/audit/${request.operationId}`);
      if ((await tx.get(auditRef)).exists) fail('OPERATION_CONFLICT', 'already-exists');
      let categories: string[] | undefined;
      if (request.action === 'addCategory') {
        const stored = snapshot.get('categories');
        if (stored !== undefined && (!Array.isArray(stored) || stored.some(item => typeof item !== 'string')))
          fail('DATA_INCOMPATIBLE');
        const existing = [...FINANCE_DEFAULT_CATEGORIES, ...(stored ?? [])];
        const expenses = await tx.get(db.collection('campaignExpenses').where('tenantId', '==', context.tenantId).limit(5001));
        if (expenses.size > 5000) fail('SCAN_LIMIT', 'resource-exhausted');
        for (const expense of expenses.docs) {
          const category = expense.get('category');
          if (category !== undefined && typeof category !== 'string') fail('DATA_INCOMPATIBLE');
          if (category) existing.push(category);
        }
        if (existing.some(name => categoryKey(name) === categoryKey(request.name)))
          fail('CATEGORY_EXISTS', 'already-exists');
        categories = [...(stored ?? []), request.name];
      }
      const now = Timestamp.now();
      const values = request.action === 'saveExpense' ? { ...request.values,
        totalValue: request.values.phase1Value + request.values.phase2Value,
        unitValue: request.values.unitValue ||
          (request.values.phase1Value + request.values.phase2Value) / request.values.quantity }
        : request.action === 'addCategory' ? { categories }
          : request.values;
      const data = { ...values, updatedAt: now };
      if (settingsAction) {
        if (snapshot.exists) tx.update(ref, { ...data, updatedBy: uid });
        else tx.create(ref, { ...data, tenantId: context.tenantId, createdAt: now,
          createdBy: uid, updatedBy: uid });
      } else if (request.action === 'saveExpense' && request.id !== null) tx.update(ref, data);
      else tx.create(ref, { ...data, tenantId: context.tenantId,
        ...(request.action === 'saveExpense' ? { source: 'manual' } : {}),
        ...(request.action === 'createVehicle' ? { active: true } : {}),
        createdAt: now, createdBy: uid });
      const result: FinanceReceipt = { version: 1, tenantId: context.tenantId,
        operationId: request.operationId, action: request.action, status: 'confirmed',
        resource: resourceByAction[request.action], id, revision: null, confirmedAt: now.toDate().toISOString() };
      tx.create(receiptRef, { tenantId: context.tenantId, actorUid: uid,
        action: request.action, requestHash: digest(request), result, confirmedAt: now });
      tx.create(auditRef, { action: request.action, actorHash: digest(uid), resourceHash: digest(id),
        operationId: request.operationId, confirmedAt: now });
      return result;
    });
  } catch (error) { mandatoAuthorizationError(error); }
}
