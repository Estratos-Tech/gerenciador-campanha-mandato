import { FieldPath, Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { legislativeContext } from './mandato-legislative-context';
import { MandatoPolicyError } from './mandato-policy';
import { decodeScopedCursor, encodeScopedCursor } from './mandato-page-cursor';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const eventKey = new RegExp('^(' + uuid + ')_(\\d{16}-[a-f0-9]{64})$');
const invalid = (): never => { throw new HttpsError('invalid-argument', 'Alerta legislativo inválido.'); };
const denied = (): never => { throw new HttpsError('permission-denied', 'Acesso aos alertas legislativos indisponível.'); };

async function parallel<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({length: Math.min(16, items.length)}, async () => {
    while (next < items.length) { const index = next++; result[index] = await fn(items[index]); }
  }));
  return result;
}

/** Reads canonical monitor events. Read receipts remain private to each user. */
export async function handleLegislativeAlerts(db: Firestore, uid: string | undefined, input: Record<string, unknown>,
  cursorKey: Uint8Array) {
  const action = input.action;
  if (input.version !== 1 || !['summary','page','item','read'].includes(String(action)) ||
    Object.keys(input).some(key => !['version','action','origin', ...(action === 'page' ? ['cursor'] : action === 'item' || action === 'read' ? ['id'] : [])].includes(key)) ||
    input.origin !== 'legislative' || ((action === 'item' || action === 'read') && (typeof input.id !== 'string' || !eventKey.test(input.id))) ||
    (action === 'page' && input.cursor !== undefined && typeof input.cursor !== 'string')) invalid();
  async function authorize(tx: Transaction) {
    try { return await legislativeContext(db, tx, uid, 'legislativo.proposicoes.read'); }
    catch (error) {
      if (error instanceof MandatoPolicyError && error.reason === 'ACTION_FORBIDDEN')
        return legislativeContext(db, tx, uid, 'legislativo.monitores.manage').catch(second => {
          if (second instanceof MandatoPolicyError && second.reason === 'ACTION_FORBIDDEN') return denied();
          throw second;
        });
      throw error;
    }
  }
  const current = () => db.runTransaction(authorize, {readOnly:true});
  const actor = await current();
  const receipts = db.collection('alertReadTenants').doc(actor.tenantId).collection('users').doc(actor.uid)
    .collection('kinds').doc('legislative').collection('items');
  const monitors = actor.root.collection('monitors');
  const refFor = (id: string) => {
    const match = id.match(eventKey); if (!match) return invalid();
    return monitors.doc(match[1]).collection('events').doc(match[2]);
  };
  const project = (id: string, data: FirebaseFirestore.DocumentData, read: boolean) => ({
    id, title: String(data.record?.title || 'Atualização legislativa'),
    note: String(data.record?.summary || data.topic || ''), source: String(data.source || ''),
    createdAt: data.createdAt?.toDate?.().toISOString() ?? null,
    ...(typeof data.record?.url === 'string' ? {url: data.record.url} : {}),
    read, monitorId: id.slice(0, 36),
  });
  if (action === 'read' || action === 'item') {
    const id = input.id as string, ref = refFor(id);
    return db.runTransaction(async tx => {
      const fresh = await authorize(tx);
      if (fresh.tenantId !== actor.tenantId) denied();
      const [event, receipt] = await tx.getAll(ref, receipts.doc(id));
      if (!event.exists) throw new HttpsError('not-found','Alerta legislativo não encontrado.');
      if (action === 'read') {
        if (!receipt.exists) tx.create(receipts.doc(id), {monitorId:id.slice(0,36), readAt:Timestamp.now()});
        return {version:1, origin:'legislative', id, read:true};
      }
      return {version:1, origin:'legislative', event:project(id,event.data()!,receipt.exists)};
    }, {readOnly: action === 'item'});
  }
  const scope = ['legislative.alerts.v1', actor.tenantId, actor.uid] as const;
  let anchor: string | undefined;
  if (action === 'page' && input.cursor !== undefined) {
    anchor = decodeScopedCursor(input.cursor as string, cursorKey, scope);
    if (!anchor || !eventKey.test(anchor)) invalid();
  }
  let anchorTime: Timestamp | undefined;
  if (anchor) {
    const doc = await refFor(anchor).get();
    if (!doc.exists || !(doc.get('createdAt') instanceof Timestamp)) invalid();
    anchorTime = doc.get('createdAt');
  }
  const monitorDocs = await monitors.select().get();
  if (action === 'summary') {
    // Events and their receipts are retained. A receipt is created only after
    // checking the canonical event in the same transaction.
    const [counts, read] = await Promise.all([
      parallel(monitorDocs.docs, async monitor => (await monitor.ref.collection('events').count().get()).data().count),
      receipts.count().get(),
    ]);
    const unread = Math.max(0, counts.reduce((sum, count) => sum + count, 0) - read.data().count);
    const fresh = await current(); if (fresh.tenantId !== actor.tenantId) denied();
    return {version:1, origin:'legislative', unread};
  }
  const chunks = await parallel(monitorDocs.docs, async monitor => {
    let query: FirebaseFirestore.Query = monitor.ref.collection('events')
      .orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
    if (anchor && anchorTime) {
      const anchorMonitor = anchor.slice(0,36), anchorEvent = anchor.slice(37);
      query = monitor.id === anchorMonitor ? query.startAfter(anchorTime, anchorEvent) :
        monitor.id < anchorMonitor ? query.startAt(anchorTime) : query.startAfter(anchorTime);
    }
    query = query.limit(21);
    const docs = await query.get();
    return docs.docs.map(doc => ({id:monitor.id + '_' + doc.id, data:doc.data()}));
  });
  const rows = chunks.flat();
  rows.sort((a,b) => b.data.createdAt.toMillis() - a.data.createdAt.toMillis() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const page = rows.slice(0,20);
  const flags = page.length ? await db.getAll(...page.map(row => receipts.doc(row.id))) : [];
  const fresh = await current(); if (fresh.tenantId !== actor.tenantId) denied();
  return {version:1, origin:'legislative', events:page.map((row,i) => project(row.id,row.data,flags[i].exists)),
    nextCursor:rows.length > 20 ? encodeScopedCursor(page[page.length-1].id,cursorKey,scope) : null};
}
