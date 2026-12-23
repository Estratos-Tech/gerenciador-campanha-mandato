import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { individualReadFlags, individualUnreadCount, markAllIndividualRead, markIndividualRead } from './alert-read-state';
import { monitorIdentity, publicationCursorMatches, publicationRange, historyBackfillRange } from './mandate-alert-model';
import { enqueueHistory, enqueueTenant } from './mandate-alerts';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { decodeScopedCursor, encodeScopedCursor } from './mandato-page-cursor';
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { emailPreference, emailPreferenceRef } from './alert-delivery';
import { validPeriod } from './mandate-content';
import { cachedWebNewsQuery, type WebNewsCacheInput, type WebNewsResult } from './mandate-web-news-cache';

type Input = { version: 1; action: 'alertSummary' | 'alertPage' | 'alertItem' | 'state' | 'publicationPage' | 'read' | 'readAll' | 'runNow' | 'backfillPeriod' | 'preferences' | 'savePreferences' | 'deliveries' | 'webNews' | 'searchLogs'; start?: string; end?: string;
  category?: 'official' | 'news'; source?: 'camara' | 'senado' | 'stf' | 'news'; archive?: boolean; cursor?: string; id?: string;
  emailOfficial?: boolean; emailNews?: boolean; expectedRevision?: number; operationId?: string };
const invalid = (): never => { throw new HttpsError('invalid-argument', 'Consulta de notícias inválida.'); };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export function parseMandatoNewsInput(value: unknown): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const q = value as Record<string, unknown>;
  if (q.version !== 1 || !['alertSummary', 'alertPage', 'alertItem', 'state', 'publicationPage', 'read', 'readAll', 'runNow', 'backfillPeriod', 'preferences', 'savePreferences', 'deliveries', 'webNews', 'searchLogs'].includes(String(q.action))) invalid();
  const fields = q.action === 'alertPage' ? ['version','action','category','cursor'] : q.action === 'alertItem' ? ['version','action','category','id'] : q.action === 'publicationPage' ? ['version', 'action', 'start', 'end', 'category', 'source', 'archive', 'cursor'] :
    q.action === 'backfillPeriod' || q.action === 'webNews' ? ['version', 'action', 'start', 'end'] :
    q.action === 'read' ? ['version', 'action', 'id'] :
    q.action === 'savePreferences' ? ['version', 'action', 'emailOfficial', 'emailNews', 'expectedRevision', 'operationId'] : ['version', 'action'];
  if (Object.keys(q).some(key => !fields.includes(key))) invalid();
  if (q.action === 'alertPage' || q.action === 'alertItem') {
    if (!['official','news'].includes(String(q.category))) invalid();
    if(q.cursor!==undefined&&(typeof q.cursor!=='string'||q.cursor.length>216))invalid();
  }
  if (q.action === 'publicationPage') {
    try { publicationRange(q.start, q.end, today()); } catch { invalid(); }
    if (q.category !== undefined && q.category !== 'official' && q.category !== 'news') invalid();
    if (q.source !== undefined && (typeof q.source !== 'string' || !['camara','senado','stf','news'].includes(q.source))) invalid();
    if (q.source !== undefined && q.category !== undefined && q.category !== (q.source === 'news' ? 'news' : 'official')) invalid();
    if (q.archive !== undefined && typeof q.archive !== 'boolean') invalid();
    if (q.cursor !== undefined && (typeof q.cursor !== 'string' || q.cursor.length > 216)) invalid();
  }
  if (q.action === 'backfillPeriod') {
    try { historyBackfillRange(q.start, q.end, today()); } catch { invalid(); }
  }
  if (q.action === 'webNews') {
    if (typeof q.start !== 'string' || typeof q.end !== 'string') invalid();
    try { validPeriod(q.start as string, q.end as string); } catch { invalid(); }
  }
  if ((q.action === 'read' || q.action === 'alertItem') && (typeof q.id !== 'string' || !/^[a-f0-9]{64}$/.test(q.id))) invalid();
  if (q.action === 'savePreferences' && (typeof q.emailOfficial !== 'boolean' || typeof q.emailNews !== 'boolean' ||
      !Number.isSafeInteger(q.expectedRevision) || (q.expectedRevision as number) < 0 ||
      typeof q.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(q.operationId))) invalid();
  return q as Input;
}

/** One C02 origin. Other Central origins retain their own authorization and response. */
export async function handleMandatoNews(db: Firestore, uid: string | undefined, value: unknown,
  options: { enabled: boolean; cursorKey: Uint8Array; webNews?: (input: WebNewsCacheInput) => Promise<WebNewsResult> }) {
  if (!options.enabled) throw new HttpsError('failed-precondition', 'Notícias indisponíveis.', { reason: 'POLICY_UNAVAILABLE' });
  const input = parseMandatoNewsInput(value);
  if (!uid) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  async function authorize(tx: Transaction) {
    const context = await readMandatoAuthorization(db, tx, uid);
    if (context.actor.policyVersion !== 2) throw new HttpsError('permission-denied', 'Operação indisponível para este vínculo.');
    assertMandatoOperationalAction(context.actor, 'politica.noticias.read', context.tenantId);
    if (input.action === 'read' || input.action === 'readAll') assertMandatoOperationalAction(context.actor, 'politica.noticias.mark_read', context.tenantId);
    if (input.action === 'savePreferences') assertMandatoOperationalAction(context.actor, 'politica.noticias.preferences.write', context.tenantId);
    if (input.action === 'webNews') assertMandatoOperationalAction(context.actor, 'politica.noticias.web.read', context.tenantId);
    if (input.action === 'searchLogs') assertMandatoOperationalAction(context.actor, 'politica.noticias.diagnostics.read', context.tenantId);
    if (input.action === 'runNow' || input.action === 'backfillPeriod')
      assertMandatoOperationalAction(context.actor, 'politica.noticias.collect', context.tenantId);
    let identity: ReturnType<typeof monitorIdentity>;
    try { identity = monitorIdentity(context.tenant.parliamentarian); }
    catch { throw new HttpsError('failed-precondition', 'Identidade parlamentar indisponível.'); }
    return { tenantId: context.tenantId, identityKey: identity.key, identity };
  }
  async function current() {
    try { return await db.runTransaction(authorize, { readOnly: true }); }
    catch (error) { mandatoAuthorizationError(error); }
  }
  const scope = await current();
  const root = db.collection('mandateAlertTenants').doc(scope.tenantId);
  const events = root.collection('events');
  if(input.action==='alertSummary') {
    const [official,news]=await Promise.all(['official','news'].map(category=>individualUnreadCount(db,scope.tenantId,uid,'mandate',events,[scope.identityKey],'identityKey',row=>row.category===category&&row.baseline!==true)));
    const fresh=await current();if(fresh.tenantId!==scope.tenantId||fresh.identityKey!==scope.identityKey)throw new HttpsError('permission-denied','Identidade alterada.');
    return {version:1,unread:{official,news},scopeStatus:'ready'};
  }
  if(input.action==='alertPage'||input.action==='alertItem') {
    const cursorScope=['mandatoNews.alertPage.v1',scope.tenantId,uid,scope.identityKey,input.category!] as const;
    const id=input.action==='alertItem'?input.id:input.cursor?decodeScopedCursor(input.cursor,options.cursorKey,cursorScope):undefined;
    if(input.cursor&&!id)throw new HttpsError('invalid-argument','Página inválida.');
    const all=(await events.where('identityKey','==',scope.identityKey).get()).docs.filter(doc=>doc.get('category')===input.category&&doc.get('baseline')!==true)
      .sort((a,b)=>(b.get('observedAt')?.toMillis?.()??0)-(a.get('observedAt')?.toMillis?.()??0)||b.id.localeCompare(a.id));
    const anchor=id?all.findIndex(doc=>doc.id===id):-1;
    if(id&&anchor<0)throw new HttpsError(input.action==='alertItem'?'not-found':'invalid-argument','Alerta indisponível neste escopo.');
    const rows=input.action==='alertItem'?[all[anchor]]:all.slice(anchor+1,anchor+21);
    const flags=await individualReadFlags(db,scope.tenantId,uid,'mandate',rows);
    const fresh=await current();if(fresh.tenantId!==scope.tenantId||fresh.identityKey!==scope.identityKey)throw new HttpsError('permission-denied','Identidade alterada.');
    if(input.action==='alertItem')return {version:1,event:project(rows[0],flags)};
    return {version:1,events:rows.map(doc=>project(doc,flags)),nextCursor:anchor+21<all.length?encodeScopedCursor(rows.at(-1)!.id,options.cursorKey,cursorScope):null};
  }
  if (input.action === 'webNews') {
    const result = await (options.webNews ?? (value => cachedWebNewsQuery(value, { db })))(
      { tenantId: scope.tenantId, identity: scope.identity, start: input.start!, end: input.end! });
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
      throw new HttpsError('permission-denied', 'Identidade alterada.');
    return { origin: 'mandate', rows: result.rows.map(row => ({ title: row.title, publishedAt: row.publishedAt,
      url: row.url, publisher: row.publisher })), count: result.count, source: result.source,
      period: result.period, checkedAt: result.checkedAt, nextRefreshAt: result.nextRefreshAt,
      fromCache: result.fromCache, scope: result.scope };
  }
  if (input.action === 'searchLogs') {
    const recent = await db.collection('mandateAlertJobs').where('tenantId', '==', scope.tenantId)
      .orderBy('createdAt', 'desc').limit(80).get();
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
      throw new HttpsError('permission-denied', 'Identidade alterada.');
    return { origin: 'mandate', coverage: 'recent_jobs', logs: recent.docs
      .filter(doc => doc.get('identityKey') === scope.identityKey).slice(0, 40).map(doc => {
        const row = doc.data();
        return { source: row.source, period: row.period, status: row.status,
          createdAt: row.createdAt?.toDate?.().toISOString() || null,
          updatedAt: row.updatedAt?.toDate?.().toISOString() || null,
          scanned: Number(row.scanned || 0), total: Number(row.total || 0),
          attempts: Number(row.attempts || 0), archiveOnly: row.archiveOnly === true,
          warningCount: Array.isArray(row.warnings) ? row.warnings.length : 0,
          unavailableCount: Array.isArray(row.unavailable) ? row.unavailable.length : 0 };
      }) };
  }
  if (input.action === 'preferences') {
    const [central, legacy] = await Promise.all([emailPreferenceRef(db, scope.tenantId, uid).get(), root.collection('preferences').doc(uid).get()]);
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
      throw new HttpsError('permission-denied', 'Identidade alterada.');
    return { origin: 'mandate', preferences: projectPreferences(central.data(), legacy.data()) };
  }
  if (input.action === 'savePreferences') {
    const centralRef = emailPreferenceRef(db, scope.tenantId, uid);
    const legacyRef = root.collection('preferences').doc(uid);
    const receiptRef = db.collection('mandatoNewsPreferenceOperations').doc(createHash('sha256').update(JSON.stringify([scope.tenantId, uid, input.operationId])).digest('hex'));
    const payloadHash = createHash('sha256').update(JSON.stringify([input.emailOfficial, input.emailNews, input.expectedRevision])).digest('hex');
    try {
      return await db.runTransaction(async tx => {
        const fresh = await authorize(tx);
        if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
          throw new HttpsError('permission-denied', 'Identidade alterada.');
        const [receipt, central, legacy] = await Promise.all([tx.get(receiptRef), tx.get(centralRef), tx.get(legacyRef)]);
        if (receipt.exists) {
          if (receipt.get('payloadHash') !== payloadHash) throw new HttpsError('already-exists', 'Operação reutilizada com outra alteração.');
          return receipt.get('result');
        }
        const before = central.data() || legacy.data();
        const revision = Number.isSafeInteger(before?.revision) ? Number(before?.revision) : 0;
        if (revision !== input.expectedRevision) throw new HttpsError('aborted', 'Preferências alteradas. Atualize a página.');
        const now = Timestamp.now();
        const values = { tenantId: scope.tenantId, userId: uid, recipientType: 'email',
          emailOfficial: input.emailOfficial, emailNews: input.emailNews,
          emailOfficialAt: input.emailOfficial ? before?.emailOfficial && before.emailOfficialAt || now : null,
          emailNewsAt: input.emailNews ? before?.emailNews && before?.emailNewsAt || now : null,
          revision: revision + 1, updatedAt: now };
        const result = { origin: 'mandate', preferences: projectPreferences(values, values) };
        tx.set(centralRef, values, { merge: true });
        tx.set(legacyRef, values, { merge: true });
        tx.create(receiptRef, { tenantId: scope.tenantId, userId: uid, payloadHash, result, createdAt: now });
        return result;
      });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  if (input.action === 'deliveries') {
    const [email, whatsapp] = await Promise.allSettled([
      db.collection('mandateAlertEmailJobs').where('tenantId', '==', scope.tenantId).where('userId', '==', uid).orderBy('createdAt', 'desc').limit(30).get(),
      db.collection('whatsappAssistantJobs').where('tenantId', '==', scope.tenantId).where('userId', '==', uid).where('kind', '==', 'mandate-alert').orderBy('createdAt', 'desc').limit(30).get(),
    ]);
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
      throw new HttpsError('permission-denied', 'Identidade alterada.');
    const items = [...(email.status === 'fulfilled' ? email.value.docs.map(doc => projectDelivery(doc, 'email', scope.identityKey)) : []),
      ...(whatsapp.status === 'fulfilled' ? whatsapp.value.docs.map(doc => projectDelivery(doc, 'whatsapp', scope.identityKey)) : [])]
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).slice(0, 30);
    return { origin: 'mandate', items, coverage: 'recent_jobs', channels: {
      email: email.status === 'fulfilled' ? 'available' : 'unavailable',
      whatsapp: whatsapp.status === 'fulfilled' ? 'available' : 'unavailable' },
      receiptConfirmed: false };
  }
  if (input.action === 'runNow' || input.action === 'backfillPeriod') {
    const queued = input.action === 'runNow'
      ? await enqueueTenant(scope.tenantId, scope.identity, today())
      : await enqueueHistory(scope.tenantId, scope.identityKey, input.start!, input.end!);
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
      throw new HttpsError('permission-denied', 'Identidade alterada.');
    return { origin: 'mandate', queued };
  }
  if (input.action === 'read') {
    try {
      await markIndividualRead(db, scope.tenantId, uid, 'mandate', events, input.id!, [scope.identityKey], 'identityKey', async tx => {
        const fresh = await authorize(tx);
        if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
          throw new HttpsError('permission-denied', 'Identidade alterada.');
      });
    } catch (error) { mandatoAuthorizationError(error); }
    return { read: true };
  }
  if (input.action === 'readAll') {
    try {
      const marked = await markAllIndividualRead(db, scope.tenantId, uid, 'mandate', events, [scope.identityKey], 'identityKey', async tx => {
        const fresh = await authorize(tx);
        if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
          throw new HttpsError('permission-denied', 'Identidade alterada.');
      });
      return { origin: 'mandate', marked };
    } catch (error) { mandatoAuthorizationError(error); }
  }
  if (input.action === 'state') {
    const [rows, sources, unread] = await Promise.all([
      events.where('identityKey', '==', scope.identityKey).orderBy('observedAt', 'desc').limit(30).get(),
      root.collection('sources').get(),
      individualUnreadCount(db, scope.tenantId, uid, 'mandate', events, [scope.identityKey], 'identityKey'),
    ]);
    const read = await individualReadFlags(db, scope.tenantId, uid, 'mandate', rows.docs);
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
      throw new HttpsError('permission-denied', 'Identidade alterada.');
    return { origin: 'mandate', unread, sources: sources.docs.filter(doc => doc.data().identityKey === scope.identityKey)
      .map(doc => ({ source: doc.id, status: doc.get('status') || 'unknown', baselineComplete: doc.get('baselineComplete') === true,
        lastSuccessAt: doc.get('lastSuccessAt')?.toDate?.().toISOString() || null,
        warnings: doc.get('warnings') || [], unavailable: doc.get('unavailable') || [] })),
    events: rows.docs.map(doc => project(doc, read)) };
  }
  const range = publicationRange(input.start, input.end, today());
  const archive = input.archive === true;
  const cursorScope = ['mandatoNews.publicationPage.v1', scope.tenantId, uid, scope.identityKey,
    range.start, range.end, input.category || null, archive, ...(input.source ? [input.source] : [])] as const;
  let query = events.where('identityKey', '==', scope.identityKey).orderBy('publishedAt', 'desc') as FirebaseFirestore.Query;
  if (input.source) query = query.where('source', '==', input.source);
  else if (input.category) query = query.where('category', '==', input.category);
  query = archive ? query.where('publishedAt', '<', range.start) :
    query.where('publishedAt', '>=', range.start).where('publishedAt', '<', range.endExclusive);
  if (input.cursor !== undefined) {
    const id = decodeScopedCursor(input.cursor, options.cursorKey, cursorScope);
    if (!id || !/^[a-f0-9]{64}$/.test(id)) throw new HttpsError('invalid-argument', 'Página inválida.');
    const anchor = await events.doc(id).get();
    if (!publicationCursorMatches(anchor.data(), scope.identityKey, range, archive, input.category) ||
        (input.source && anchor.get('source') !== input.source))
      throw new HttpsError('invalid-argument', 'Página inválida.');
    query = query.startAfter(anchor);
  }
  const page = await query.limit(21).get();
  const rows = page.docs.slice(0, 20);
  const read = await individualReadFlags(db, scope.tenantId, uid, 'mandate', rows);
  const fresh = await current();
  if (fresh.tenantId !== scope.tenantId || fresh.identityKey !== scope.identityKey)
    throw new HttpsError('permission-denied', 'Identidade alterada.');
  return { origin: 'mandate', events: rows.map(doc => project(doc, read)),
    nextCursor: page.size > 20 ? encodeScopedCursor(rows[rows.length - 1].id, options.cursorKey, cursorScope) : null };
}

function projectPreferences(central: FirebaseFirestore.DocumentData | undefined, legacy: FirebaseFirestore.DocumentData | undefined) {
  return { emailOfficial: emailPreference(central, legacy, 'official').enabled,
    emailNews: emailPreference(central, legacy, 'news').enabled,
    revision: Number.isSafeInteger(central?.revision ?? legacy?.revision) ? central?.revision ?? legacy?.revision : 0 };
}

function projectDelivery(doc: FirebaseFirestore.QueryDocumentSnapshot, channel: 'email' | 'whatsapp', identityKey: string) {
  const row = doc.data();
  if (row.identityKey !== identityKey) return null;
  const status = String(row.status || 'unknown');
  const accepted = ['accepted', 'sent', 'delivered', 'read'].includes(status);
  const outcome = status === 'delivery_unknown' ? 'unknown' :
    status === 'failed' || status === 'cancelled' ? 'failed' :
    status === 'blocked_configuration' ? 'blocked' : accepted ? 'accepted' : 'intent';
  return { id: doc.id, channel, category: row.category === 'news' ? 'news' : 'official', outcome,
    providerStatus: status, eventId: typeof row.eventId === 'string' ? row.eventId : null,
    createdAt: row.createdAt?.toDate?.().toISOString() || '',
    providerAccepted: accepted || Boolean(channel === 'email' ? row.providerId : row.messageId),
    deliveryConfirmed: channel === 'whatsapp' && ['delivered', 'read'].includes(status) };
}

function project(doc: FirebaseFirestore.QueryDocumentSnapshot, receipts: Set<string>) {
  const row = doc.data();
  return { id: doc.id, source: row.source, category: row.category, title: row.title, summary: row.summary,
    relation: row.relation, publisher: row.publisher, url: row.url, publishedAt: row.publishedAt,
    observedAt: row.observedAt?.toDate?.().toISOString() || null,
    checkedAt: row.checkedAt?.toDate?.().toISOString() || null,
    evidence: row.evidence, read: row.read === true || receipts.has(doc.id) };
}
