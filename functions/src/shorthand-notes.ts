import { createHash, randomUUID } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { DocumentReference, FieldPath, getFirestore } from 'firebase-admin/firestore';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { baselineWindow, countMentions, keywordInput, matchesKeywords, normalizeText, searchExcerpt } from './shorthand-core';
import { collectShorthandDay, ShorthandNote } from './shorthand-sources';

if (!getApps().length) initializeApp();
const db = getFirestore();
type Source = ShorthandNote['source'];
type Day = { source: Source; date: string; status: 'ok' | 'partial' | 'error'; message: string; checkedAt: string; retryAt: number };
type Context = { tenantId: string; identity: string; name: string; root: DocumentReference };
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const daysCollection = db.collection('shorthandDays');
const notesCollection = db.collection('shorthandNotes');
const dayKey = (source: Source, date: string) => `${date}_${source}`;
const noteKey = (note: ShorthandNote) => `${note.date}_${note.source}_${note.id}`;
const noteMentions = (note: ShorthandNote, name: string) => countMentions((note.contextBefore || '') + note.text, name, note.contextBefore?.length || 0);
const sources: Source[] = ['camara', 'senado'];
const pairs = () => baselineWindow().days.flatMap(date => sources.map(source => ({ source, date })));
function publicDay(data: FirebaseFirestore.DocumentData): Day {
  return { source: data.source, date: data.date, status: data.status, message: data.message,
    checkedAt: data.checkedAt, retryAt: data.retryAt };
}

function context(tenantId: string, tenant: FirebaseFirestore.DocumentData | undefined): Context {
  if (tenant?.status !== 'active' || tenant.systemMode !== 'mandate') {
    throw new HttpsError('failed-precondition', 'Disponível apenas para clientes ativos no modo Mandato.');
  }
  const p = tenant.parliamentarian;
  if (!p || !sources.includes(p.source) || !/^\d+$/.test(String(p.id)) ||
      typeof p.name !== 'string' || p.name.trim().length < 2 || p.name.length > 150) {
    throw new HttpsError('failed-precondition', 'Vincule um deputado da Câmara ou senador no cadastro do cliente. Identificadores eleitorais do TSE não identificam um mandato federal.');
  }
  // Include the name: changing a tenant's parliamentarian must not expose the previous alerts.
  const identity = sha(`${p.source}:${p.id}:${normalizeText(p.name).trim().replace(/\s+/g, ' ')}`);
  return { tenantId, identity, name: p.name.trim(), root: db.collection('shorthandClients').doc(tenantId).collection('identities').doc(identity) };
}
async function authorized(req: CallableRequest): Promise<Context> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  const tenantId = String(req.data?.tenantId || '');
  if (!/^[\w-]{1,100}$/.test(tenantId)) throw new HttpsError('invalid-argument', 'Cliente inválido.');
  const profile = (await db.collection('users').doc(req.auth.uid).get()).data();
  const platform = profile?.platformRole === 'platform_admin' || req.auth.token.email === 'gabrielols381@gmail.com';
  if (!profile?.active || profile.role !== 'admin' || profile.accessScope === 'territory_agenda' || (!platform && profile.tenantId !== tenantId)) {
    throw new HttpsError('permission-denied', 'Cliente não autorizado.');
  }
  return context(tenantId, (await db.collection('tenants').doc(tenantId).get()).data());
}
function range(collection: FirebaseFirestore.CollectionReference, from: string, to: string) {
  return collection.orderBy(FieldPath.documentId()).startAt(`${from}_`).endAt(`${to}_\uf8ff`);
}
async function acquire(ref: DocumentReference): Promise<string | null> {
  const token = randomUUID();
  return db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data();
    if ((old?.lockUntil || 0) > Date.now()) return null;
    tx.set(ref, { lockUntil: Date.now() + 10 * 60_000, lockToken: token }, { merge: true });
    return token;
  });
}
async function release(ref: DocumentReference, token: string) {
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).data()?.lockToken === token) tx.set(ref, { lockUntil: 0, lockToken: '' }, { merge: true });
  });
}
async function dayNotes(source: Source, date: string) {
  const prefix = `${dayKey(source, date)}_`;
  return notesCollection.orderBy(FieldPath.documentId()).startAt(prefix).endAt(`${prefix}\uf8ff`).get();
}

function validEventId(source: Source, value: unknown): value is string {
  return typeof value === 'string' && (source === 'camara' ? /^\d+$/.test(value) : /^(sessao|reuniao)-\d+$/.test(value));
}

/** Only exact official legacy URLs identify an event; ambiguous records survive partial days. */
function eventOf(note: ShorthandNote): string | undefined {
  if (note.eventId !== undefined) return validEventId(note.source, note.eventId) ? note.eventId : undefined;
  const match = note.source === 'camara'
    ? /^https:\/\/escriba\.camara\.leg\.br\/escriba-servicosweb\/html\/(\d+)$/.exec(note.url)
    : /^https:\/\/legis\.senado\.leg\.br\/dadosabertos\/taquigrafia\/notas\/(sessao|reuniao)\/(\d+)\?v=1$/.exec(note.url);
  return match ? (note.source === 'camara' ? match[1] : `${match[1]}-${match[2]}`) : undefined;
}

/** Public data is shared, but every tenant gets its own identity-scoped alerts. */
async function importDay(source: Source, date: string): Promise<Day> {
  const ref = daysCollection.doc(dayKey(source, date));
  const existing = (await ref.get()).data();
  if (existing?.checkedAt && existing.retryAt > Date.now()) return publicDay(existing);
  const token = await acquire(ref);
  if (!token) throw new HttpsError('aborted', 'Esta fonte/data está em coleta. Aguarde e tente novamente.');
  try {
    // Another worker may have finished between the first read and acquiring the lease.
    const latest = (await ref.get()).data();
    if (latest?.checkedAt && latest.retryAt > Date.now()) return publicDay(latest);
    const result = await collectShorthandDay(source, date).catch((error: unknown) => ({
      notes: [] as ShorthandNote[], events: [] as { id: string; complete: boolean }[], status: 'error' as const,
      message: error instanceof Error ? error.message : 'Falha inesperada na fonte oficial.',
    }));
    const complete = new Set(result.events.filter(event => event.complete && validEventId(source, event.id)).map(event => event.id));
    const notes = result.notes.filter(note => note.source === source && note.date === date && complete.has(eventOf(note) || ''));
    const ids = new Set(notes.map(noteKey));
    const previous = await dayNotes(source, date);
    // Write every replacement before deleting tails. This is not atomic version publication:
    // readers can see intermediate writes, but an incomplete collection never overwrites a snapshot.
    // Ten documents of <=150k UTF-16 chars stay below Firestore's 10 MiB request limit.
    for (let offset = 0; offset < notes.length; offset += 10) {
      const batch = db.batch();
      for (const note of notes.slice(offset, offset + 10)) batch.set(notesCollection.doc(noteKey(note)), note);
      await batch.commit();
    }
    {
      const obsolete = previous.docs.filter(doc => {
        if (ids.has(doc.id)) return false;
        const note = doc.data() as ShorthandNote;
        if (note.source !== source || note.date !== date) return false;
        const event = eventOf(note);
        if (event && complete.has(event)) return true;
        // Even an 'ok' inventory cannot authorize deleting an explicitly incomplete event.
        return result.status === 'ok' && (!event || !result.events.some(item => item.id === event && !item.complete));
      });
      for (let offset = 0; offset < obsolete.length; offset += 100) {
        const batch = db.batch();
        for (const doc of obsolete.slice(offset, offset + 100)) batch.delete(doc.ref);
        await batch.commit();
      }
    }
    const now = Date.now();
    const day: Day = { source, date, status: result.status, message: result.message.slice(0, 12000), checkedAt: new Date(now).toISOString(),
      retryAt: now + (result.status === 'ok' ? 6 * 60 : result.status === 'partial' ? 60 : 15) * 60_000 };
    await ref.set(day, { merge: true });
    return day;
  } finally { await release(ref, token); }
}

async function generateAlerts(client: Context, day: Day) {
  const notes = (await dayNotes(day.source, day.date)).docs;
  const alerts = client.root.collection('alerts');
  const retained = new Set(notes.map(doc => doc.id));
  for (let offset = 0; offset < notes.length; offset += 80) {
    const chunk = notes.slice(offset, offset + 80).map(doc => {
      const note = doc.data() as ShorthandNote;
      return { id: doc.id, note, ...noteMentions(note, client.name) };
    });
    await db.runTransaction(async tx => {
      const old = await tx.getAll(...chunk.map(item => alerts.doc(item.id)));
      chunk.forEach((item, i) => {
        const ref = alerts.doc(item.id), previous = old[i].data();
        if (!item.count) { if (old[i].exists) tx.delete(ref); return; }
        const { text: _text, contextBefore: _contextBefore, ...meta } = item.note;
        tx.set(ref, { ...meta, noteId: item.id, count: item.count, excerpt: item.excerpt,
          read: previous?.count === item.count && previous?.read === true, updatedAt: day.checkedAt });
      });
    });
  }
  const prefix = `${dayKey(day.source, day.date)}_`;
  const previous = await alerts.orderBy(FieldPath.documentId()).startAt(prefix).endAt(`${prefix}\uf8ff`).get();
  const obsolete = previous.docs.filter(doc => !retained.has(doc.id));
  for (let offset = 0; offset < obsolete.length; offset += 100) {
    const batch = db.batch();
    for (const doc of obsolete.slice(offset, offset + 100)) batch.delete(doc.ref);
    await batch.commit();
  }
  await client.root.collection('days').doc(dayKey(day.source, day.date)).set(day);
}
async function state(client: Context) {
  const window = baselineWindow();
  const [coverage, alerts, lock] = await Promise.all([
    range(client.root.collection('days'), window.from, window.to).get(),
    client.root.collection('alerts').where('date', '>=', window.from).where('date', '<=', window.to).orderBy('date', 'desc').limit(200).get(),
    client.root.get(),
  ]);
  const days = coverage.docs.map(doc => doc.data() as Day);
  const rows = alerts.docs.map(doc => ({ ...doc.data(), id: doc.id }));
  return { parliamentarian: client.name, identity: client.identity, window: { from: window.from, to: window.to }, days,
    alerts: rows, unread: alerts.docs.filter(doc => !doc.data().read).length,
    progress: { completed: days.length, total: 60 }, syncing: (lock.data()?.lockUntil || 0) > Date.now() };
}
async function sync(client: Context) {
  const token = await acquire(client.root);
  if (!token) throw new HttpsError('aborted', 'Já existe uma sincronização para este parlamentar.');
  try {
    const window = baselineWindow();
    const [snapshot, global] = await Promise.all([
      range(client.root.collection('days'), window.from, window.to).get(),
      range(daysCollection, window.from, window.to).get(),
    ]);
    const checked = new Map(snapshot.docs.map(doc => [doc.id, doc.data() as Day]));
    const known = new Map(global.docs.map(doc => [doc.id, publicDay(doc.data())]));
    const priority = (pair: { source: Source; date: string }) => {
      const key = dayKey(pair.source, pair.date), local = checked.get(key), shared = known.get(key);
      if (!local) return 0;
      if (shared && local.checkedAt !== shared.checkedAt) return 1;
      return (shared?.retryAt || 0) <= Date.now() ? 2 : 3;
    };
    const next = pairs().filter(pair => priority(pair) < 3).sort((a, b) => {
      const left = checked.get(dayKey(a.source, a.date))?.checkedAt || '';
      const right = checked.get(dayKey(b.source, b.date))?.checkedAt || '';
      return priority(a) - priority(b) || left.localeCompare(right) || b.date.localeCompare(a.date);
    })[0];
    if (next) await generateAlerts(client, await importDay(next.source, next.date));
  } finally { await release(client.root, token); }
}
async function search(client: Context, data: Record<string, unknown>) {
  let terms: string[];
  try { terms = keywordInput(data.query); } catch (error) { throw new HttpsError('invalid-argument', (error as Error).message); }
  const source = data.source ?? 'all';
  if (!['all', ...sources].includes(source as string)) throw new HttpsError('invalid-argument', 'Fonte inválida.');
  const window = baselineWindow();
  const fingerprint = sha(JSON.stringify([client.identity, window.from, window.to, terms, source]));
  let after = '';
  if (data.cursor !== undefined) {
    try {
      if (typeof data.cursor !== 'string' || data.cursor.length > 1000) throw Error();
      const cursor = JSON.parse(Buffer.from(data.cursor, 'base64url').toString('utf8'));
      if (cursor.fingerprint !== fingerprint || typeof cursor.after !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}_(camara|senado)_[a-f0-9]{64}$/.test(cursor.after) ||
          cursor.after < `${window.from}_` || cursor.after > `${window.to}_\uf8ff`) throw Error();
      after = cursor.after;
    } catch { throw new HttpsError('invalid-argument', 'Paginação inválida ou janela alterada. Faça uma nova busca.',
      { reason: 'shorthand-search-cursor-invalid' }); }
  }
  let query = notesCollection.orderBy(FieldPath.documentId()).endAt(`${window.to}_\uf8ff`);
  query = after ? query.startAfter(after) : query.startAt(`${window.from}_`);
  const [snapshot, coverage] = await Promise.all([query.limit(301).get(), range(daysCollection, window.from, window.to).get()]);
  const rows: Record<string, unknown>[] = [];
  let scanned = 0, last = '';
  for (const doc of snapshot.docs.slice(0, 300)) {
    scanned++; last = doc.id;
    const note = doc.data() as ShorthandNote;
    if ((source === 'all' || note.source === source) && matchesKeywords(note.text, terms)) {
      const { text, contextBefore: _contextBefore, ...meta } = note;
      rows.push({ ...meta, id: doc.id, excerpt: searchExcerpt(text, terms), mentions: noteMentions(note, client.name).count });
      if (rows.length === 50) break;
    }
  }
  const relevant = coverage.docs.map(doc => doc.data() as Day).filter(day => source === 'all' || day.source === source);
  return { context: { tenantId: client.tenantId, identity: client.identity, window: { from: window.from, to: window.to } },
    rows, scanned, nextCursor: scanned < snapshot.size ? Buffer.from(JSON.stringify({ fingerprint, after: last })).toString('base64url') : null,
    partial: relevant.length < (source === 'all' ? 60 : 30) || relevant.some(day => day.status !== 'ok') };
}
export async function handleShorthandNotes(req: CallableRequest) {
  const client = await authorized(req);
  switch (req.data.notesAction) {
    case 'state': return state(client);
    case 'sync': {
      await sync(client);
      // Re-authorize after a long collection, including a possible change of parliamentarian.
      const current = await authorized(req);
      return state(current);
    }
    case 'search': return search(client, req.data);
    case 'read': {
      const id = String(req.data.id || '');
      if (!/^\d{4}-\d{2}-\d{2}_(camara|senado)_[a-f0-9]{64}$/.test(id)) throw new HttpsError('invalid-argument', 'Alerta inválido.');
      const ref = client.root.collection('alerts').doc(id);
      await db.runTransaction(async tx => {
        if (!(await tx.get(ref)).exists) throw new HttpsError('not-found', 'Alerta não encontrado para este parlamentar.');
        tx.update(ref, { read: true });
      });
      return { ok: true };
    }
    default: throw new HttpsError('invalid-argument', 'Ação de notas taquigráficas inválida.');
  }
}

/** One public source/day per tick; the UI can accelerate/resume the same baseline. */
export async function pollShorthandNotes() {
  const worker = db.collection('shorthandWorkers').doc('baseline');
  const token = await acquire(worker);
  if (!token) return;
  try {
    const eligible = (await db.collection('tenants').where('status', '==', 'active').get()).docs.flatMap(doc => {
      try { return [context(doc.id, doc.data())]; } catch { return []; }
    });
    if (!eligible.length) return;
    const window = baselineWindow();
    const global = await range(daysCollection, window.from, window.to).get();
    const known = new Map(global.docs.map(doc => [doc.id, publicDay(doc.data())]));
    const due = pairs().filter(pair => (known.get(dayKey(pair.source, pair.date))?.retryAt || 0) <= Date.now())
      .sort((a, b) => (known.get(dayKey(a.source, a.date))?.checkedAt || '').localeCompare(known.get(dayKey(b.source, b.date))?.checkedAt || '') || b.date.localeCompare(a.date))[0];
    if (due) {
      try { const day = await importDay(due.source, due.date); known.set(dayKey(day.source, day.date), day); }
      catch (error) { console.warn('Coleta de notas adiada', error instanceof Error ? error.message : error); }
    }
    // Persist a round-robin cursor: a busy tenant never starves the rest of the platform.
    const cursor = String((await worker.get()).data()?.tenantCursor || '');
    const ordered = eligible.sort((a, b) => a.tenantId.localeCompare(b.tenantId));
    const rotated = [...ordered.filter(c => c.tenantId > cursor), ...ordered.filter(c => c.tenantId <= cursor)].slice(0, 10);
    for (const client of rotated) {
      const lease = await acquire(client.root);
      if (!lease) continue;
      try {
        const previous = await range(client.root.collection('days'), window.from, window.to).get();
        const checked = new Map(previous.docs.map(doc => [doc.id, doc.data()?.checkedAt]));
        const pending = [...known.entries()].filter(([id, day]) => checked.get(id) !== day.checkedAt)
          .sort((a, b) => String(checked.get(a[0]) || '').localeCompare(String(checked.get(b[0]) || '')) || b[0].localeCompare(a[0]))[0];
        if (pending) await generateAlerts(client, pending[1]);
      } catch (error) { console.warn('Alertas de notas adiados', client.tenantId, error instanceof Error ? error.message : error); }
      finally { await release(client.root, lease); }
      await worker.set({ tenantCursor: client.tenantId }, { merge: true });
    }
  } finally { await release(worker, token); }
}
export const refreshShorthandNotes = onSchedule({ region: 'southamerica-east1',
  serviceAccount: 'firebase-adminsdk-fbsvc@campanha-ulissis-lima.iam.gserviceaccount.com',
  schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo',
  timeoutSeconds: 540, memory: '1GiB', maxInstances: 1, retryCount: 0 }, pollShorthandNotes);
