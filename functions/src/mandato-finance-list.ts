/** Internal FI01/FI02/FI09 read adapter. No Callable exports this handler yet. */
import { FieldPath, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { decodeScopedCursor, encodeScopedCursor } from './mandato-page-cursor';
import { parseMandatoFinanceRequest, FinanceContractError, type FinancePage, type FinanceFilter } from './mandato-finance-contract';
import { FinanceDataError, matchesFinanceExpense, projectFinanceExpense } from './mandato-finance-read';

type ListRequest = Extract<ReturnType<typeof parseMandatoFinanceRequest>, { action: 'list' }>;
type Authority = { tenantId: string; scope: readonly (string | boolean | null)[] };

function invalid(reason: string, code: ConstructorParameters<typeof HttpsError>[0] = 'failed-precondition'): never {
  throw new HttpsError(code, 'Consulta financeira indisponível.', { reason });
}

function cursorScope(uid: string, auth: Authority, request: ListRequest) {
  return [uid, auth.tenantId, ...auth.scope, request.resource, request.purpose,
    JSON.stringify(request.filter)] as const;
}

/** Scans source IDs, not matching IDs, so empty filtered pages can still advance. */
export async function scanFinanceExpenses(db: Firestore, uid: string, auth: Authority,
  request: ListRequest, cursorKey: Uint8Array): Promise<FinancePage<'expenses'>> {
  if (request.resource !== 'expenses' || request.tenantId !== auth.tenantId) invalid('ACTION_FORBIDDEN', 'permission-denied');
  const scope = cursorScope(uid, auth, request);
  let after = request.cursor ? decodeScopedCursor(request.cursor, cursorKey, scope) : undefined;
  if (request.cursor && !after) invalid('INVALID_CURSOR');
  const items: FinancePage<'expenses'>['items'] = [];
  let scanned = 0;
  let hasMore = false;
  const source = db.collection('campaignExpenses').where('tenantId', '==', auth.tenantId).orderBy(FieldPath.documentId());
  while (scanned < 1000 && items.length < request.pageSize) {
    const size = Math.min(101, 1000 - scanned + 1);
    const snapshot = await (after ? source.startAfter(after) : source).limit(size).get();
    if (!snapshot.docs.length) { hasMore = false; break; }
    let consumed = 0;
    for (const doc of snapshot.docs) {
      if (scanned >= 1000 || items.length >= request.pageSize) break;
      scanned++;
      consumed++;
      after = doc.id;
      const row = doc.data();
      if (row.tenantId !== auth.tenantId) throw new FinanceDataError();
      if (matchesFinanceExpense(row, request.filter))
        items.push(projectFinanceExpense(auth.tenantId, doc.id, row, doc.updateTime));
    }
    if (consumed < snapshot.docs.length) { hasMore = true; break; }
    if (snapshot.docs.length < size) { hasMore = false; break; }
    hasMore = true;
  }
  if (hasMore && after) {
    const probe = await source.startAfter(after).limit(1).get();
    hasMore = probe.docs.length > 0;
  }
  return { version: 1, tenantId: auth.tenantId, observedAt: new Date().toISOString(), consistency: 'live',
    warnings: [], resource: 'expenses', purpose: request.purpose, filter: request.filter as FinanceFilter,
    items, nextCursor: hasMore && after ? encodeScopedCursor(after, cursorKey, scope) : null };
}

export async function handleMandatoFinanceExpenseList(db: Firestore, uid: string | undefined,
  value: unknown, cursorKey: Uint8Array, enabled = false): Promise<FinancePage<'expenses'>> {
  if (!enabled) invalid('POLICY_UNAVAILABLE');
  let request: ListRequest;
  try {
    const parsed = parseMandatoFinanceRequest(value);
    if (parsed.action !== 'list' || parsed.resource !== 'expenses') invalid('RESOURCE_UNAVAILABLE', 'not-found');
    request = parsed;
  } catch (error) {
    if (error instanceof FinanceContractError) invalid('INVALID_REQUEST', 'invalid-argument');
    throw error;
  }
  if (!uid) invalid('AUTH_REQUIRED', 'unauthenticated');
  const action = request.purpose === 'accountantExport'
    ? ['orcamento.financeiro.read', 'orcamento.financeiro.export'] : ['orcamento.financeiro.read'];
  async function authorize() {
    try {
      return await db.runTransaction(async tx => {
        const context = await readMandatoAuthorization(db, tx, uid);
        if (context.actor.policyVersion !== 2 || context.tenantId !== request.tenantId)
          invalid('ACTION_FORBIDDEN', 'permission-denied');
        for (const permission of action) assertMandatoOperationalAction(context.actor, permission, request.tenantId);
        const planTime = context.tenant.platformBillingVersion === 1
          ? (await tx.get(db.doc(`mandatoBillingAgreements/${context.tenantId}`))).updateTime : null;
        const planVersion = planTime ? `${planTime.seconds}.${planTime.nanoseconds}` : 'legacy';
        return { tenantId: context.tenantId,
          scope: [String(context.actor.revision), String(context.actor.policyRevision),
            planVersion, [...context.actor.permissions].sort().join(',')] };
      }, { readOnly: true });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  const auth = await authorize();
  let page: FinancePage<'expenses'>;
  try { page = await scanFinanceExpenses(db, uid, auth, request, cursorKey); }
  catch (error) {
    if (error instanceof FinanceDataError) invalid('DATA_INCOMPATIBLE');
    throw error;
  }
  const current = await authorize();
  if (JSON.stringify(current) !== JSON.stringify(auth)) invalid('ACTION_FORBIDDEN', 'permission-denied');
  return page;
}
