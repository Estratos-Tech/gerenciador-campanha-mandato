import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { integrationSecretBindings, integrationSecretValue } from './integration-credentials';
import { communicationQuery } from './mandate-communication';
import { cachedWebNewsQuery } from './mandate-web-news-cache';
import { alertHash, alertTitle, canManageMandateAlerts, MANDATE_ALERT_SOURCES, monitorEventId, monitorIdentity, monitorPeriod, type MandateAlertSource } from './mandate-alert-model';
import { queueMandateWhatsAppAlerts } from './whatsapp-assistant';

if (!getApps().length) initializeApp();
const db = getFirestore();
const tenants = db.collection('tenants');
const monitorRoots = db.collection('mandateAlertTenants');
const jobs = db.collection('mandateAlertJobs');
const outbox = db.collection('mandateAlertOutbox');
const emailJobs = db.collection('mandateAlertEmailJobs');
const emailKey = defineSecret('MANDATE_ALERT_RESEND_API_KEY');
const protectionKey = defineSecret('BB_BANK_CONFIG_KEY');
const options = {
  region: 'southamerica-east1',
  serviceAccount: 'firebase-adminsdk-fbsvc@campanha-ulissis-lima-hml.iam.gserviceaccount.com',
  memory: '512MiB' as const,
  timeoutSeconds: 540,
};
const todayInBrazil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const sourceLabel: Record<MandateAlertSource, string> = { camara: 'Câmara', senado: 'Senado', stf: 'STF', news: 'Google News RSS' };
const message = (error: unknown) => (error instanceof Error ? error.message : 'Falha na consulta').slice(0, 240);
const iso = (value: unknown) => value instanceof Timestamp ? value.toDate().toISOString() : null;

async function enqueueTenant(tenantId: string, identity: { name: string; id: string; source: string; key: string }, date: string) {
  const root = monitorRoots.doc(tenantId);
  for (const source of MANDATE_ALERT_SOURCES) {
    const state = (await root.collection('sources').doc(source).get()).data();
    const baselineComplete = state?.identityKey === identity.key && state?.baselineComplete === true;
    const period = monitorPeriod(date, !baselineComplete && source !== 'news');
    const ref = jobs.doc(alertHash([tenantId, identity.key, source, date]));
    try {
      await ref.create({ tenantId, identityKey: identity.key, source, date, period, baselineComplete,
        status: 'queued', offset: 0, snapshot: '', attempts: 0, warnings: [], unavailable: [],
        readyAt: Timestamp.now(), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
      await root.collection('sources').doc(source).set({ identityKey: identity.key, baselineComplete,
        status: 'queued', lastAttemptAt: Timestamp.now(), warnings: [], unavailable: [], message: '',
        ...(state?.identityKey !== identity.key ? { lastSuccessAt: null } : {}) }, { merge: true });
    } catch (error: any) {
      if (error.code !== 6 && error.code !== 'already-exists') throw error;
      const existing = (await ref.get()).data();
      if (existing?.status === 'error' || existing?.status === 'partial') {
        await ref.update({ status: 'queued', baselineComplete, offset: 0, snapshot: '', attempts: 0,
          readyAt: Timestamp.now(), error: '', warnings: [], unavailable: [], updatedAt: Timestamp.now() });
        await root.collection('sources').doc(source).set({ status: 'queued', lastAttemptAt: Timestamp.now(),
          warnings: [], unavailable: [], message: '' }, { merge: true });
      }
    }
  }
}

export const scheduleMandateAlerts = onSchedule({ ...options, schedule: '0 6 * * *', timeZone: 'America/Sao_Paulo', retryCount: 0 }, async () => {
  const date = todayInBrazil();
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let query = tenants.orderBy(FieldPath.documentId()).limit(200);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;
    for (let start = 0; start < page.docs.length; start += 8) {
      await Promise.all(page.docs.slice(start, start + 8).map(async tenant => {
        const data = tenant.data();
        if (data.status !== 'active' || data.systemMode !== 'mandate') return;
        try { await enqueueTenant(tenant.id, monitorIdentity(data.parliamentarian), date); }
        catch (error) { console.warn('Mandate monitor not queued', tenant.id, message(error)); }
      }));
    }
    cursor = page.docs[page.docs.length - 1];
    if (page.size < 200) break;
  }
});

async function claimJob(ref: FirebaseFirestore.DocumentReference) {
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref), data = snapshot.data();
    if (!data || data.status !== 'queued' || data.readyAt?.toMillis?.() > Date.now()) return null;
    tx.update(ref, { status: 'running', leaseUntil: Timestamp.fromMillis(Date.now() + 10 * 60_000), updatedAt: Timestamp.now() });
    return data;
  });
}

async function recordEvent(tenantId: string, source: MandateAlertSource, identityKey: string, baselineComplete: boolean, raw: Record<string, unknown>) {
  if (/falha na leitura do inteiro teor/i.test(String(raw.matchSource || ''))) return;
  const id = monitorEventId(identityKey, source, raw);
  if (!id) return;
  const title = alertTitle(source, raw);
  if (!title) return;
  const publishedAt = String(raw.publishedAt || raw.date || '').slice(0, 32);
  const url = String(raw.url || '');
  if (!url.startsWith('https://')) return;
  const root = monitorRoots.doc(tenantId), ref = root.collection('events').doc(id), delivery = outbox.doc(alertHash([tenantId, id]));
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return;
    const event = { tenantId, identityKey, source, sourceId: String(raw.id || ''), category: source === 'news' ? 'news' : 'official',
      title, summary: source === 'news' ? '' : String(raw.summary || '').slice(0, 1100),
      relation: source === 'news' ? 'Possível notícia sobre o parlamentar, apenas pelos metadados do RSS' : String(raw.relation || ''),
      publisher: source === 'news' ? String(raw.publisher || '') : '', url, publishedAt,
      observedAt: Timestamp.now(), checkedAt: Timestamp.now(), baseline: !baselineComplete,
      read: !baselineComplete, evidence: source === 'news' ? 'Google News RSS: título, publicação e link; conteúdo não lido, sujeito a homônimos.' : String(raw.matchSource || 'Registro oficial'),
    };
    tx.create(ref, event);
    if (baselineComplete) tx.create(delivery, { tenantId, eventId: id, identityKey, status: 'queued', attempts: 0,
      readyAt: Timestamp.now(), createdAt: Timestamp.now() });
  });
}

async function processJob(ref: FirebaseFirestore.DocumentReference) {
  const job = await claimJob(ref);
  if (!job) return;
  const tenant = (await tenants.doc(job.tenantId).get()).data();
  let identity: ReturnType<typeof monitorIdentity>;
  try { identity = monitorIdentity(tenant?.parliamentarian); }
  catch { await ref.update({ status: 'cancelled', error: 'Identidade parlamentar indisponível.', updatedAt: Timestamp.now() }); return; }
  if (tenant?.status !== 'active' || tenant?.systemMode !== 'mandate' || identity.key !== job.identityKey) {
    await ref.update({ status: 'cancelled', error: 'Tenant inativo ou identidade alterada.', updatedAt: Timestamp.now() }); return;
  }
  const source = job.source as MandateAlertSource;
  try {
    if (source === 'news') {
      const result = await cachedWebNewsQuery({ tenantId: job.tenantId, start: job.period.start, end: job.period.end, identity });
      for (const row of result.rows) await recordEvent(job.tenantId, source, identity.key, job.baselineComplete, row);
      await completeJob(ref, job, { status: 'complete', count: result.count, checkedAt: result.checkedAt, warnings: [result.scope] });
      return;
    }
    const sourceFilter = sourceLabel[source];
    const response = await communicationQuery({ name: identity.name, identity, start: job.period.start, end: job.period.end,
      sourceFilter, offset: job.offset, snapshot: job.snapshot });
    for (const row of response.rows) await recordEvent(job.tenantId, source, identity.key, job.baselineComplete, row);
    const warnings = [...new Set([...(job.warnings || []), ...response.warnings])].slice(0, 40);
    const unavailable = [...(job.unavailable || []), ...response.unavailable].slice(0, 80);
    if (response.nextOffset !== null) {
      await ref.update({ status: 'queued', offset: response.nextOffset, snapshot: response.snapshot, warnings, unavailable,
        scanned: response.scanned, total: response.total, attempts: 0, readyAt: Timestamp.now(), updatedAt: Timestamp.now() });
    } else {
      const partial = unavailable.length > 0;
      await completeJob(ref, job, { status: partial ? 'partial' : 'complete', count: response.total,
        checkedAt: response.checkedAt, warnings, unavailable, scanned: response.scanned, total: response.total,
        sourceAvailable: !unavailable.some((item: { kind?: string }) => item.kind === 'source') });
    }
  } catch (error) {
    const attempts = Number(job.attempts || 0) + 1;
    const snapshotChanged = /fonte publicou novos registros/i.test(message(error));
    await ref.update({ status: attempts < 3 ? 'queued' : 'error', attempts,
      ...(snapshotChanged ? { offset: 0, snapshot: '' } : {}),
      readyAt: Timestamp.fromMillis(Date.now() + attempts * 5 * 60_000),
      error: message(error), updatedAt: Timestamp.now() });
    if (attempts >= 3) await monitorRoots.doc(job.tenantId).collection('sources').doc(source).set({
      identityKey: identity.key, baselineComplete: job.baselineComplete === true,
      status: 'error', lastAttemptAt: Timestamp.now(), message: message(error),
    }, { merge: true });
  }
}

async function completeJob(ref: FirebaseFirestore.DocumentReference, job: any, result: Record<string, unknown>) {
  const now = Timestamp.now();
  await db.runTransaction(async tx => {
    tx.update(ref, { ...result, updatedAt: now });
    tx.set(monitorRoots.doc(job.tenantId).collection('sources').doc(job.source), {
      identityKey: job.identityKey, baselineComplete: job.baselineComplete === true || result.sourceAvailable !== false, status: result.status,
      lastAttemptAt: now, ...(result.status === 'complete' ? { lastSuccessAt: now } : {}),
      period: job.period, warnings: result.warnings || [],
      unavailable: result.unavailable || [], count: result.count || 0,
    }, { merge: true });
  });
}

export const processMandateAlertJobs = onSchedule({ ...options, schedule: 'every 2 minutes', retryCount: 0 }, async () => {
  const now = Date.now();
  const stuck = await jobs.where('status', '==', 'running').where('leaseUntil', '<=', Timestamp.fromMillis(now)).orderBy('leaseUntil').limit(20).get();
  for (const doc of stuck.docs)
    await doc.ref.update({ status: 'queued', readyAt: Timestamp.now(), updatedAt: Timestamp.now() });
  const queued = await jobs.where('status', '==', 'queued').where('readyAt', '<=', Timestamp.now()).orderBy('readyAt').limit(4).get();
  await Promise.all(queued.docs.map(doc => processJob(doc.ref)));
});

async function queueEmail(tenantId: string, eventId: string, event: FirebaseFirestore.DocumentData) {
  const preferences = await monitorRoots.doc(tenantId).collection('preferences')
    .where(event.category === 'news' ? 'emailNews' : 'emailOfficial', '==', true).get();
  for (const preference of preferences.docs) {
    const startedAt = preference.data()[event.category === 'news' ? 'emailNewsAt' : 'emailOfficialAt'];
    if (!startedAt || startedAt.toMillis() > event.observedAt.toMillis()) continue;
    const uid = preference.id;
    const user = (await db.collection('users').doc(uid).get()).data();
    if (user?.tenantId !== tenantId || user.active !== true || user.role !== 'admin' ||
        user.accessScope === 'territory_agenda' || typeof user.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) continue;
    const ref = emailJobs.doc(alertHash([tenantId, eventId, uid]));
    try { await ref.create({ tenantId, eventId, identityKey: event.identityKey, userId: uid,
      category: event.category, status: 'queued', attempts: 0, readyAt: Timestamp.now(), createdAt: Timestamp.now() }); }
    catch (error: any) { if (error.code !== 6 && error.code !== 'already-exists') throw error; }
  }
}

async function processOutbox(ref: FirebaseFirestore.DocumentReference) {
  const row = await db.runTransaction(async tx => {
    const doc = await tx.get(ref), data = doc.data();
    if (!data || data.status !== 'queued' || data.readyAt?.toMillis?.() > Date.now()) return null;
    tx.update(ref, { status: 'processing', leaseUntil: Timestamp.fromMillis(Date.now() + 10 * 60_000) });
    return data;
  });
  if (!row) return;
  try {
    const [tenant, event] = await Promise.all([
      tenants.doc(row.tenantId).get(), monitorRoots.doc(row.tenantId).collection('events').doc(row.eventId).get(),
    ]);
    if (tenant.data()?.status !== 'active' || !event.exists ||
        monitorIdentity(tenant.data()?.parliamentarian).key !== row.identityKey) {
      await ref.update({ status: 'cancelled', processedAt: Timestamp.now() }); return;
    }
    const alert = event.data()!;
    await queueEmail(row.tenantId, row.eventId, alert);
    await queueMandateWhatsAppAlerts(row.tenantId, row.eventId, alert);
    await ref.update({ status: 'complete', processedAt: Timestamp.now() });
  } catch (error) {
    if (/Template WhatsApp de Comunicação não configurado/.test(message(error))) {
      await ref.update({ status: 'queued', readyAt: Timestamp.fromMillis(Date.now() + 60 * 60_000),
        error: message(error), updatedAt: Timestamp.now() });
      return;
    }
    const attempts = Number(row.attempts || 0) + 1;
    await ref.update({ status: attempts >= 12 ? 'blocked' : 'queued', attempts,
      readyAt: Timestamp.fromMillis(Date.now() + Math.min(attempts * 10, 120) * 60_000),
      error: message(error), updatedAt: Timestamp.now() });
  }
}

export const queueMandateAlertDeliveries = onSchedule({ ...options, secrets: integrationSecretBindings([protectionKey]), schedule: 'every 2 minutes', retryCount: 0 }, async () => {
  const stuck = await outbox.where('status', '==', 'processing').where('leaseUntil', '<=', Timestamp.now()).orderBy('leaseUntil').limit(20).get();
  for (const doc of stuck.docs)
    await doc.ref.update({ status: 'queued', readyAt: Timestamp.now() });
  const pending = await outbox.where('status', '==', 'queued').where('readyAt', '<=', Timestamp.now()).orderBy('readyAt').limit(20).get();
  await Promise.all(pending.docs.map(doc => processOutbox(doc.ref)));
});

const emailEnabled = (pref: FirebaseFirestore.DocumentData | undefined, category: string) =>
  pref?.[category === 'news' ? 'emailNews' : 'emailOfficial'] === true;
const emailFrom = () => String(process.env.MANDATE_ALERT_EMAIL_FROM || '').trim();
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

async function sendEmailJob(ref: FirebaseFirestore.DocumentReference) {
  const job = await db.runTransaction(async tx => {
    const doc = await tx.get(ref), data = doc.data();
    if (!data || data.status !== 'queued' || data.readyAt?.toMillis?.() > Date.now()) return null;
    tx.update(ref, { status: 'sending', leaseUntil: Timestamp.fromMillis(Date.now() + 2 * 60_000) });
    return data;
  });
  if (!job) return;
  const [tenant, event, user, preference, authUser] = await Promise.all([
    tenants.doc(job.tenantId).get(), monitorRoots.doc(job.tenantId).collection('events').doc(job.eventId).get(),
    db.collection('users').doc(job.userId).get(), monitorRoots.doc(job.tenantId).collection('preferences').doc(job.userId).get(),
    getAuth().getUser(job.userId).catch(() => null),
  ]);
  const profile = user.data(), alert = event.data();
  if (tenant.data()?.status !== 'active' || !alert || !profile || profile.tenantId !== job.tenantId ||
      profile.active !== true || profile.role !== 'admin' || profile.accessScope === 'territory_agenda' ||
      !authUser || authUser.disabled || authUser.email?.toLowerCase() !== String(profile.email || '').toLowerCase() ||
      !emailEnabled(preference.data(), job.category) ||
      !preference.data()?.[job.category === 'news' ? 'emailNewsAt' : 'emailOfficialAt'] ||
      preference.data()![job.category === 'news' ? 'emailNewsAt' : 'emailOfficialAt'].toMillis() > alert.observedAt.toMillis() ||
      monitorIdentity(tenant.data()?.parliamentarian).key !== job.identityKey) {
    await ref.update({ status: 'cancelled', processedAt: Timestamp.now() }); return;
  }
  const to = String(profile.email || '');
  const from = emailFrom();
  let key = '';
  try { key = await integrationSecretValue(emailKey); } catch { /* Missing configuration is visible in job status. */ }
  if (!key || !from || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    await ref.update({ status: 'blocked_configuration', error: 'Configure o remetente e a chave Resend; confira o e-mail do destinatário.' }); return;
  }
  const category = job.category === 'news' ? 'Notícia encontrada pelo nome' : 'Comunicação oficial';
  const title = String(alert.title || '').slice(0, 240);
  const source = sourceLabel[alert.source as MandateAlertSource] || 'Fonte oficial';
  const body = `<main style="font:16px/1.5 system-ui;color:#17304a;max-width:640px;margin:auto"><h1 style="color:#195f9e">${escapeHtml(category)}</h1><p><strong>${escapeHtml(title)}</strong></p><p>Fonte: ${escapeHtml(source)} · Publicação: ${escapeHtml(String(alert.publishedAt || '').slice(0, 10))}</p><p>${escapeHtml(String(alert.relation || ''))}</p><p>${escapeHtml(String(alert.evidence || ''))}</p><p><a href="${escapeHtml(String(alert.url || ''))}">Abrir na fonte</a></p></main>`;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': ref.id },
      body: JSON.stringify({ from, to: [to], subject: `${category} · ${title}`.slice(0, 240), html: body }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const attempts = Number(job.attempts || 0) + 1;
      await ref.update({ status: attempts < 3 && (response.status === 429 || response.status >= 500) ? 'queued' : 'failed',
        attempts, readyAt: Timestamp.fromMillis(Date.now() + attempts * 10 * 60_000),
        error: `Resend HTTP ${response.status}`, processedAt: Timestamp.now() });
      return;
    }
    const result = await response.json() as { id?: string };
    await ref.update({ status: 'accepted', providerId: String(result.id || ''), processedAt: Timestamp.now(), error: '' });
  } catch {
    // A timeout can happen after acceptance. Never send a second unconfirmed request.
    await ref.update({ status: 'delivery_unknown', error: 'Resposta do provedor indisponível; confira o envio antes de repetir.', processedAt: Timestamp.now() });
  }
}

export const sendMandateAlertEmails = onSchedule({ ...options, secrets: integrationSecretBindings([emailKey, protectionKey]), schedule: 'every 2 minutes', retryCount: 0 }, async () => {
  const uncertain = await emailJobs.where('status', '==', 'sending').where('leaseUntil', '<=', Timestamp.now()).orderBy('leaseUntil').limit(20).get();
  for (const doc of uncertain.docs)
    await doc.ref.update({ status: 'delivery_unknown', error: 'Processamento interrompido após iniciar o envio; confira no provedor.' });
  const pending = await emailJobs.where('status', '==', 'queued').where('readyAt', '<=', Timestamp.now()).orderBy('readyAt').limit(20).get();
  await Promise.all(pending.docs.map(doc => sendEmailJob(doc.ref)));
  // A configuration change may unblock previous deliveries without recreating alerts.
  if (emailFrom()) {
    let key = ''; try { key = await integrationSecretValue(emailKey); } catch { /* see status */ }
    if (key) {
      const blocked = await emailJobs.where('status', '==', 'blocked_configuration').limit(20).get();
      for (const doc of blocked.docs) await doc.ref.update({ status: 'queued', readyAt: Timestamp.now(), error: '' });
    }
  }
});

async function authorizedTenant(request: any) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  const profile = (await db.collection('users').doc(request.auth.uid).get()).data();
  const tenantId = request.data?.tenantId ?? profile?.tenantId;
  if (!canManageMandateAlerts(profile, tenantId))
    throw new HttpsError('permission-denied', 'Cliente não autorizado.');
  const tenant = (await tenants.doc(tenantId).get()).data();
  if (tenant?.status !== 'active' || tenant.systemMode !== 'mandate')
    throw new HttpsError('failed-precondition', 'Monitor disponível apenas para tenants ativos do Mandato.');
  return { tenantId, uid: request.auth.uid, tenant };
}

export const manageMandateAlerts = onCall({ ...options, cors: true, invoker: 'private', timeoutSeconds: 120 }, async request => {
  const { tenantId, uid, tenant } = await authorizedTenant(request);
  const identity = monitorIdentity(tenant.parliamentarian);
  const action = request.data?.action || 'state';
  const root = monitorRoots.doc(tenantId);
  if (action === 'runNow') {
    await enqueueTenant(tenantId, identity, todayInBrazil());
  } else if (action === 'savePreferences') {
    if (typeof request.data.emailOfficial !== 'boolean' || typeof request.data.emailNews !== 'boolean')
      throw new HttpsError('invalid-argument', 'Preferências inválidas.');
    const prefRef = root.collection('preferences').doc(uid);
    await db.runTransaction(async tx => {
      const old = (await tx.get(prefRef)).data();
      tx.set(prefRef, { tenantId, emailOfficial: request.data.emailOfficial, emailNews: request.data.emailNews,
        emailOfficialAt: request.data.emailOfficial ? old?.emailOfficial ? old.emailOfficialAt || Timestamp.now() : Timestamp.now() : null,
        emailNewsAt: request.data.emailNews ? old?.emailNews ? old.emailNewsAt || Timestamp.now() : Timestamp.now() : null,
        updatedAt: Timestamp.now() }, { merge: true });
    });
  } else if (action === 'read' || action === 'readAll') {
    if (action === 'read') {
      const id = String(request.data?.id || '');
      if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpsError('invalid-argument', 'Alerta inválido.');
      const doc = root.collection('events').doc(id);
      if ((await doc.get()).data()?.identityKey !== identity.key) throw new HttpsError('not-found', 'Alerta não encontrado.');
      await doc.update({ read: true, readAt: Timestamp.now() });
    } else {
      for (let page = 0; page < 25; page++) {
        const unread = await root.collection('events').where('identityKey', '==', identity.key).where('read', '==', false).limit(400).get();
        if (unread.empty) break;
        const batch = db.batch(); unread.docs.forEach(doc => batch.update(doc.ref, { read: true, readAt: Timestamp.now() }));
        await batch.commit();
        if (unread.size < 400) break;
      }
    }
  } else if (action !== 'state') throw new HttpsError('invalid-argument', 'Ação inválida.');
  const [events, preference, sources, unread, deliveries] = await Promise.all([
    root.collection('events').where('identityKey', '==', identity.key).orderBy('observedAt', 'desc').limit(30).get(),
    root.collection('preferences').doc(uid).get(), root.collection('sources').get(),
    root.collection('events').where('identityKey', '==', identity.key).where('read', '==', false).count().get(),
    emailJobs.where('tenantId', '==', tenantId).orderBy('createdAt', 'desc').limit(30).get(),
  ]);
  return { unread: unread.data().count, preferences: { emailOfficial: preference.data()?.emailOfficial === true,
    emailNews: preference.data()?.emailNews === true },
    sources: sources.docs.filter(doc => doc.data().identityKey === identity.key).map(doc => ({ source: doc.id, status: doc.data().status,
      baselineComplete: doc.data().baselineComplete === true, lastSuccessAt: iso(doc.data().lastSuccessAt),
      message: doc.data().message || '', warnings: doc.data().warnings || [], unavailable: doc.data().unavailable || [] })),
    events: events.docs.map(doc => ({ id: doc.id, ...doc.data(), observedAt: iso(doc.data().observedAt), checkedAt: iso(doc.data().checkedAt), readAt: iso(doc.data().readAt) })),
    emailDeliveries: deliveries.docs.filter(doc => doc.data().identityKey === identity.key).map(doc => ({
      id: doc.id, status: doc.data().status, eventId: doc.data().eventId,
      createdAt: iso(doc.data().createdAt), error: String(doc.data().error || ''),
    })),
  };
});
