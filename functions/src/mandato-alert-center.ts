import {isAmendmentChangeAlert} from './amendment-alert-change';
import {repairTransferProgramText,repairSourceText} from './transfer-programs';
import { createHash } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { individualReadFlags, individualUnreadCount, markIndividualRead } from './alert-read-state';
import { notificationPage } from './amendment-notifications';
import { amendmentIdentityFingerprint } from './amendment-cache';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { decodeScopedCursor, encodeScopedCursor } from './mandato-page-cursor';
import { handleLegislativeAlerts } from './mandato-legislative-alerts';

type Origin = 'amendments' | 'programs';
type Input = { version: 1; origin: Origin; action: 'state' | 'page' | 'read' | 'summary' | 'item'; cursor?: string; id?: string };
const invalid = (): never => { throw new HttpsError('invalid-argument', 'Consulta de alertas inválida.'); };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function parseMandatoAlertCenterInput(value: unknown): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const q = value as Record<string, unknown>;
  if (q.version !== 1 || !['amendments', 'programs'].includes(String(q.origin)) ||
      !['state', 'page', 'read', 'summary', 'item'].includes(String(q.action))) invalid();
  const fields = q.action === 'page' ? ['version', 'origin', 'action', 'cursor'] :
    (q.action === 'read' || q.action === 'item') ? ['version', 'origin', 'action', 'id'] : ['version', 'origin', 'action'];
  if (Object.keys(q).some(key => !fields.includes(key))) invalid();
  if (q.action === 'page' && q.cursor !== undefined && (typeof q.cursor !== 'string' || q.cursor.length > 216)) invalid();
  if ((q.action === 'read' || q.action === 'item') && (typeof q.id !== 'string' || !/^[a-f0-9]{64}$/.test(q.id))) invalid();
  return q as Input;
}

/** Each origin is requested independently so an unavailable source cannot erase another source's count. */
export async function handleMandatoAlertCenter(db: Firestore, uid: string | undefined, value: unknown,
  options: { enabled: boolean; cursorKey: Uint8Array; legislativeEnabled?: boolean }) {
  if (!options.enabled) throw new HttpsError('failed-precondition', 'Central indisponível.', { reason: 'POLICY_UNAVAILABLE' });
  if (value && typeof value === 'object' && (value as Record<string, unknown>).origin === 'legislative') {
    if (!options.legislativeEnabled) throw new HttpsError('failed-precondition', 'Monitoramento legislativo indisponível.', {reason:'POLICY_UNAVAILABLE'});
    try { return await handleLegislativeAlerts(db, uid, value as Record<string, unknown>, options.cursorKey); }
    catch (error) { mandatoAuthorizationError(error); }
  }
  const input = parseMandatoAlertCenterInput(value);
  if (!uid) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  const origin = input.origin;
  const monitor = (tenantId: string) => db.collection('amendmentMonitors').doc(tenantId);
  async function authorize(tx: Transaction) {
    const context = await readMandatoAuthorization(db, tx, uid);
    if (context.actor.policyVersion !== 2) throw new HttpsError('permission-denied', 'Operação indisponível para este vínculo.');
    assertMandatoOperationalAction(context.actor, 'orcamento.emendas.read', context.tenantId);
    if (input.action === 'read') assertMandatoOperationalAction(context.actor, 'orcamento.alertas.mark_read', context.tenantId);
    const owner = context.tenant.parliamentarian;
    if (!owner?.source || !owner?.id || !owner?.name) throw new HttpsError('failed-precondition', 'Identidade parlamentar indisponível.');
    const raw = (await tx.get(monitor(context.tenantId))).data() ?? {};
    const fingerprint = amendmentIdentityFingerprint(owner);
    const scopes = origin === 'programs' ?
      (raw.identityFingerprint === fingerprint && typeof raw.programScope === 'string' &&
        /^[a-f0-9]{64}$/.test(raw.programScope) ? [raw.programScope] : []) :
      (raw.identityFingerprint === fingerprint && Array.isArray(raw.activeScopes) ?
        raw.activeScopes.filter((entry: Record<string, unknown>) => entry?.verified === true &&
          (!owner.budgetAuthorCode || entry.authorCode === owner.budgetAuthorCode) &&
          typeof entry.scope === 'string' && /^[a-f0-9]{64}$/.test(entry.scope)).map((entry: { scope: string }) => entry.scope) : []);
    return { tenantId: context.tenantId, fingerprint, scopes: [...new Set(scopes)].sort() };
  }
  async function current() {
    try { return await db.runTransaction(authorize, { readOnly: true }); }
    catch (error) { mandatoAuthorizationError(error); }
  }
  const scope = await current();
  const root = monitor(scope.tenantId);
  const events = root.collection(origin === 'programs' ? 'programNotifications' : 'notifications');
  const same = (fresh: typeof scope) => fresh.tenantId === scope.tenantId &&
    fresh.fingerprint === scope.fingerprint && hash(fresh.scopes) === hash(scope.scopes);
  if (input.action === 'read') {
    try {
      await markIndividualRead(db, scope.tenantId, uid, origin, events, input.id!, scope.scopes, 'scope', async tx => {
        const fresh = await authorize(tx);
        if (!same(fresh)) throw new HttpsError('permission-denied', 'Escopo alterado.');
      });
    } catch (error) { mandatoAuthorizationError(error); }
    return { version: 1, origin, id: input.id, read: true };
  }
  if (input.action === 'summary') {
    const unread = scope.scopes.length ? await individualUnreadCount(db, scope.tenantId, uid, origin, events, scope.scopes,'scope',origin==='amendments'?isAmendmentChangeAlert:undefined) : null;
    if(!same(await current())) throw new HttpsError('permission-denied', 'Escopo alterado.');
    return {version:1,origin,unread,scopeStatus:scope.scopes.length?'ready':'unavailable'};
  }
  if (input.action === 'item') {
    const doc = await events.doc(input.id!).get();
    if(!doc.exists || !scope.scopes.includes(doc.get('scope')) || origin==='amendments'&&!isAmendmentChangeAlert(doc.data()!)) throw new HttpsError('not-found','Alerta não encontrado neste escopo.');
    const flags = await individualReadFlags(db,scope.tenantId,uid,origin,[doc as FirebaseFirestore.QueryDocumentSnapshot]);
    if(!same(await current())) throw new HttpsError('permission-denied','Escopo alterado.');
    const row = doc.data()!;
    return {version:1,origin,event:{id:doc.id,title:origin==='programs'?repairSourceText(row.title):row.title,note:origin==='programs'?repairSourceText(row.note):row.note,source:row.source,
      createdAt:row.createdAt?.toDate?.().toISOString()||null,read:row.read===true||flags.has(doc.id),
      ...(origin==='programs'?{program:row.program?repairTransferProgramText(row.program):row.program}:{row:row.row,reason:row.reason})}};
  }
  const cursorScope = ['mandatoAlertCenter.page.v1', scope.tenantId, uid, origin, scope.fingerprint, hash(scope.scopes)] as const;
  const after = input.action === 'page' && input.cursor !== undefined ?
    decodeScopedCursor(input.cursor, options.cursorKey, cursorScope) : undefined;
  if (input.action === 'page' && input.cursor !== undefined && (!after || !/^[a-f0-9]{64}$/.test(after)))
    throw new HttpsError('invalid-argument', 'Página inválida.');
  const [page, unread] = await Promise.all([
    notificationPage(root, uid, { amendments: origin === 'amendments' ? scope.scopes : [],
      programs: origin === 'programs' ? scope.scopes : [] }, origin, after),
    input.action === 'state' && scope.scopes.length ?
      individualUnreadCount(db, scope.tenantId, uid, origin, events, scope.scopes,'scope',origin==='amendments'?isAmendmentChangeAlert:undefined) : Promise.resolve(null),
  ]);
  const fresh = await current();
  if (!same(fresh)) throw new HttpsError('permission-denied', 'Escopo alterado.');
  return { version: 1, origin, scopeStatus: scope.scopes.length ? 'ready' : 'unavailable',
    ...(input.action === 'state' ? { unread } : {}),
    events: page.items.map(item => {
      const event = item as Record<string, any>;
      return { id: item.id, source: event.source, title: event.title,
        note: event.note, createdAt: item.createdAt, read: item.read,
        ...(origin === 'programs' ? { program: event.program } : { row: event.row, reason: event.reason }) };
    }),
    nextCursor: page.nextCursor ? encodeScopedCursor(page.nextCursor, options.cursorKey, cursorScope) : null };
}
