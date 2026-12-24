import {emailDeliveryId,emailHistoryRef,emailHistoryRecord,ensureEmailHistory,updateEmailHistory,emailFailure,recoverEmailHistory} from './platform-email-history';
import {requireLegacyMandatoBoundary} from './mandato-authorization';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { configurationEncryptionKey, integrationCredentialParam, integrationSecretBindings, integrationSecretValue } from './integration-credentials';
import {hostingerSender,sendHostingerEmail} from './hostinger-email';
import {renderAlertEmail} from './alert-email-template';
import { communicationQuery } from './mandate-communication';
import { cachedWebNewsQuery } from './mandate-web-news-cache';
import { alertHash, alertTitle, canManageMandateAlerts, historyAgainstDailyJob, historyBackfillRange, MANDATE_ALERT_SOURCES, monitorEventId, monitorIdentity, monitorPeriod, publicationCursorMatches, publicationRange, type MandateAlertSource } from './mandate-alert-model';
import { queueMandateWhatsAppAlerts,queuePaymentWhatsAppAlertsForEvent } from './whatsapp-assistant';
import {individualReadFlags,individualUnreadCount,markAllIndividualRead,markIndividualRead} from './alert-read-state';
import {alertDeliveryRef,deliveryIntent,emailPreference,emailPreferenceRef} from './alert-delivery';

if (!getApps().length) initializeApp();
const db = getFirestore();
const tenants = db.collection('tenants');
const monitorRoots = db.collection('mandateAlertTenants');
const jobs = db.collection('mandateAlertJobs');
const outbox = db.collection('mandateAlertOutbox');
const emailJobs = db.collection('mandateAlertEmailJobs');
const emailPassword = integrationCredentialParam('MANDATE_ALERT_SMTP_PASSWORD');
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

export async function enqueueTenant(tenantId: string, identity: { name: string; id: string; source: string; key: string }, date: string) {
  const root = monitorRoots.doc(tenantId);
  let queued = 0;
  for (const source of MANDATE_ALERT_SOURCES) {
    const state = (await root.collection('sources').doc(source).get()).data();
    const baselineComplete = state?.identityKey === identity.key && state?.baselineComplete === true;
    const period = monitorPeriod(date, !baselineComplete && source !== 'news');
    const ref = jobs.doc(alertHash([tenantId, identity.key, source, date]));
    try {
      await ref.create({ tenantId, identityKey: identity.key, source, date, period, baselineComplete,
        status: 'queued', offset: 0, snapshot: '', attempts: 0, warnings: [], unavailable: [],
        readyAt: Timestamp.now(), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
      queued++;
      await root.collection('sources').doc(source).set({ identityKey: identity.key, baselineComplete,
        status: 'queued', lastAttemptAt: Timestamp.now(), warnings: [], unavailable: [], message: '',
        ...(state?.identityKey !== identity.key ? { lastSuccessAt: null } : {}) }, { merge: true });
    } catch (error: any) {
      if (error.code !== 6 && error.code !== 'already-exists') throw error;
      const existing = (await ref.get()).data();
      if (existing?.status === 'error' || existing?.status === 'partial') {
        await ref.update({ status: 'queued', baselineComplete, offset: 0, snapshot: '', attempts: 0,
          readyAt: Timestamp.now(), error: '', warnings: [], unavailable: [], updatedAt: Timestamp.now() });
        queued++;
        await root.collection('sources').doc(source).set({ status: 'queued', lastAttemptAt: Timestamp.now(),
          warnings: [], unavailable: [], message: '' }, { merge: true });
      }
    }
  }
  return queued;
}

export async function enqueueHistory(tenantId: string, identityKey: string, start: string, end: string) {
  const root = monitorRoots.doc(tenantId);
  let queued = 0;
  for (const source of MANDATE_ALERT_SOURCES) {
    let sourceQueued = 0;
    const sourceRef = root.collection('sources').doc(source);
    const state = (await sourceRef.get()).data();
    const coveredFrom = state?.identityKey === identityKey && state?.status === 'complete'
      ? String(state.coveredFrom || state.period?.start || '') : '';
    if (coveredFrom && coveredFrom <= start) continue;
    const missingEnd = coveredFrom && coveredFrom <= end ? new Date(`${coveredFrom}T12:00:00Z`) : new Date(`${end}T12:00:00Z`);
    if (coveredFrom && coveredFrom <= end) missingEnd.setUTCDate(missingEnd.getUTCDate() - 1);
    let cursor = new Date(`${start}T12:00:00Z`);
    while (cursor <= missingEnd) {
      const chunkStart = cursor.toISOString().slice(0, 10);
      const chunkEndDate = new Date(cursor);
      chunkEndDate.setUTCDate(chunkEndDate.getUTCDate() + 31);
      const chunkEnd = new Date(Math.min(chunkEndDate.getTime(), missingEnd.getTime())).toISOString().slice(0, 10);
      const ref = jobs.doc(alertHash([tenantId, identityKey, source, 'history', chunkStart, chunkEnd]));
      try {
        await ref.create({ tenantId, identityKey, source, date: end, period: { start: chunkStart, end: chunkEnd },
          archiveOnly: true, baselineComplete: false, status: 'queued', offset: 0, snapshot: '',
          attempts: 0, warnings: [], unavailable: [], readyAt: Timestamp.now(), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
        queued++;
        sourceQueued++;
      } catch (error: any) {
        if (error.code !== 6 && error.code !== 'already-exists') throw error;
        const previous = (await ref.get()).data();
        if ((previous?.status === 'error' || previous?.status === 'partial') &&
            (!previous.updatedAt || previous.updatedAt.toMillis() < Date.now() - 6 * 60 * 60_000)) {
          await ref.update({ status: 'queued', offset: 0, snapshot: '', attempts: 0, warnings: [],
            unavailable: [], error: '', readyAt: Timestamp.now(), updatedAt: Timestamp.now() });
          queued++; sourceQueued++;
        }
      }
      cursor = new Date(`${chunkEnd}T12:00:00Z`);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (sourceQueued) await sourceRef.set({ identityKey, historyStatus: 'queued' }, { merge: true });
  }
  return queued;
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
  const root = monitorRoots.doc(tenantId), ref = root.collection('events').doc(id), delivery = alertDeliveryRef(db,tenantId,'mandate',id);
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
    if (baselineComplete) tx.create(delivery, deliveryIntent(tenantId,'mandate',id,{identityKey}));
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
    if (job.archiveOnly) {
      const daily = (await jobs.doc(alertHash([job.tenantId, job.identityKey, source, job.date])).get()).data();
      const relation = historyAgainstDailyJob(job.period, daily?.identityKey === identity.key ? daily : undefined);
      if (relation === 'wait') {
        await ref.update({ status: 'queued', readyAt: Timestamp.fromMillis(Date.now() + 2 * 60_000),
          warnings: [...new Set([...(job.warnings || []), 'Aguardando a leitura diária da mesma fonte antes da recuperação histórica.'])].slice(0, 40),
          updatedAt: Timestamp.now() });
        return;
      }
      if (relation === 'covered') {
        await ref.update({ status: 'cancelled',
          warnings: [...new Set([...(job.warnings || []), 'Período coberto pela leitura diária; nenhuma segunda consulta foi feita.'])].slice(0, 40),
          updatedAt: Timestamp.now() });
        return;
      }
    }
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
    if (attempts >= 3) await monitorRoots.doc(job.tenantId).collection('sources').doc(source).set(job.archiveOnly
      ? { identityKey: identity.key, historyStatus: 'error', historyMessage: message(error) }
      : { identityKey: identity.key, baselineComplete: job.baselineComplete === true,
        status: 'error', lastAttemptAt: Timestamp.now(), message: message(error) }, { merge: true });
  }
}

async function completeJob(ref: FirebaseFirestore.DocumentReference, job: any, result: Record<string, unknown>) {
  const now = Timestamp.now();
  await db.runTransaction(async tx => {
    const sourceRef = monitorRoots.doc(job.tenantId).collection('sources').doc(job.source);
    const old = (await tx.get(sourceRef)).data();
    tx.update(ref, { ...result, updatedAt: now });
    if (job.archiveOnly) {
      tx.set(sourceRef, { identityKey: job.identityKey, historyStatus: result.status,
        historyMessage: result.status === 'complete' ? '' : 'A recuperação histórica teve cobertura parcial.' }, { merge: true });
      return;
    }
    tx.set(sourceRef, {
      identityKey: job.identityKey, baselineComplete: job.baselineComplete === true || result.sourceAvailable !== false, status: result.status,
      lastAttemptAt: now, ...(result.status === 'complete' ? { lastSuccessAt: now } : {}),
      period: job.period, warnings: result.warnings || [],
      unavailable: result.unavailable || [], count: result.count || 0,
      ...(result.status === 'complete' ? { coveredFrom: !old?.coveredFrom || job.period.start < old.coveredFrom ? job.period.start : old.coveredFrom } : {}),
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

export async function queueEmail(tenantId: string, eventId: string, event: FirebaseFirestore.DocumentData) {
  const key=event.category === 'news' ? 'emailNews' : 'emailOfficial';
  const [legacy,central]=await Promise.all([
    monitorRoots.doc(tenantId).collection('preferences').where(key,'==',true).get(),
    db.collection('alertDeliveryTenants').doc(tenantId).collection('recipients').where(key,'==',true).get(),
  ]);
  const users=new Set([...legacy.docs.map(doc=>doc.id),...central.docs.map(doc=>String(doc.data().userId||''))].filter(Boolean));
  for (const uid of users) {
    const [centralSnapshot,legacySnapshot]=await Promise.all([
      emailPreferenceRef(db,tenantId,uid).get(),
      monitorRoots.doc(tenantId).collection('preferences').doc(uid).get(),
    ]);
    const preference=emailPreference(centralSnapshot.data(),legacySnapshot.data(),event.category==='news'?'news':'official');
    const startedAt=preference.enabledAt;
    if(!preference.enabled)continue;
    if (!startedAt || startedAt.toMillis() > event.observedAt.toMillis()) continue;
    const user = (await db.collection('users').doc(uid).get()).data();
    if (user?.tenantId !== tenantId || user.active !== true ||
        typeof user.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) continue;
    let managed: boolean;
    try { managed = !!(await requireLegacyMandatoBoundary(db, uid, tenantId, 'politica.noticias.read')); }
    catch (error) {
      if (error instanceof HttpsError && ['permission-denied', 'unauthenticated', 'failed-precondition'].includes(error.code)) continue;
      throw error;
    }
    if (!managed && (user.role !== 'admin' || user.accessScope === 'territory_agenda')) continue;
    const ref = emailJobs.doc(alertHash([tenantId, eventId, uid]));
    try {
      const id=emailDeliveryId(`alert:${ref.path}:1`),batch=db.batch();
      batch.create(ref,{tenantId,eventId,identityKey:event.identityKey,userId:uid,category:event.category,status:'queued',attempts:0,readyAt:Timestamp.now(),createdAt:Timestamp.now()});
      batch.create(emailHistoryRef(db,id),emailHistoryRecord(id,{type:event.category==='news'?'news_alert':'official_alert',tenantId,recipient:user.email,templateId:'alert'},configurationEncryptionKey(),'queued'));
      await batch.commit();
    }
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
    if(row.kind==='amendment_payment'){
      await queuePaymentWhatsAppAlertsForEvent(row.tenantId,row.eventId,row.scope);
      await ref.update({status:'complete',processedAt:Timestamp.now(),error:''});
      return;
    }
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
    if (/Template WhatsApp de (Comunicação|Emendas) não configurado/.test(message(error))) {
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
  for(const collection of [outbox,db.collection('alertDeliveryOutbox')]){
    const stuck = await collection.where('status', '==', 'processing').where('leaseUntil', '<=', Timestamp.now()).orderBy('leaseUntil').limit(20).get();
    for (const doc of stuck.docs)
      await doc.ref.update({ status: 'queued', readyAt: Timestamp.now() });
    const pending = await collection.where('status', '==', 'queued').where('readyAt', '<=', Timestamp.now()).orderBy('readyAt').limit(20).get();
    await Promise.all(pending.docs.map(doc => processOutbox(doc.ref)));
  }
});

export async function sendEmailJob(ref: FirebaseFirestore.DocumentReference) {
  const job = await db.runTransaction(async tx => {
    const doc = await tx.get(ref), data = doc.data();
    if (!data || data.status !== 'queued' || data.readyAt?.toMillis?.() > Date.now()) return null;
    tx.update(ref, { status: 'sending', leaseUntil: Timestamp.fromMillis(Date.now() + 2 * 60_000) });
    return data;
  });
  if (!job) return;
  const attempt=(Number.isSafeInteger(job.attempts)?job.attempts:0)+1;
  const historyId=emailDeliveryId(`alert:${ref.path}:${attempt}`);
  async function markHistory(status: import('./platform-email-history').EmailState,errorCode: string|null=null) {
    if((await emailHistoryRef(db,historyId).get()).exists)await updateEmailHistory(db,historyId,status,{errorCode});
  }
  const [tenant, event, user, preference, centralPreference, authUser] = await Promise.all([
    tenants.doc(job.tenantId).get(), monitorRoots.doc(job.tenantId).collection('events').doc(job.eventId).get(),
    db.collection('users').doc(job.userId).get(), monitorRoots.doc(job.tenantId).collection('preferences').doc(job.userId).get(),
    emailPreferenceRef(db,job.tenantId,job.userId).get(),
    getAuth().getUser(job.userId).catch(() => null),
  ]);
  let managed: boolean;
  try { managed = !!(await requireLegacyMandatoBoundary(db,job.userId,job.tenantId,'politica.noticias.read')); } catch(error){
    if(error instanceof HttpsError&&['permission-denied','unauthenticated','failed-precondition'].includes(error.code))
      {await ref.update({status:'cancelled',processedAt:Timestamp.now()});await markHistory('cancelled');}
    else await ref.update({status:'queued',readyAt:Timestamp.fromMillis(Date.now()+2*60_000),leaseUntil:Timestamp.fromMillis(0),
      error:'Autorização temporariamente indisponível; envio não iniciado.'});
    return;
  }
  const profile = user.data(), alert = event.data();
  const subscription=emailPreference(centralPreference.data(),preference.data(),job.category==='news'?'news':'official');
  if (tenant.data()?.status !== 'active' || !alert || !profile || profile.tenantId !== job.tenantId ||
      profile.active !== true || (!managed && (profile.role !== 'admin' || profile.accessScope === 'territory_agenda')) ||
      !authUser || authUser.disabled || authUser.email?.toLowerCase() !== String(profile.email || '').toLowerCase() ||
      !subscription.enabled || !subscription.enabledAt ||
      subscription.enabledAt.toMillis() > alert.observedAt.toMillis() ||
      monitorIdentity(tenant.data()?.parliamentarian).key !== job.identityKey) {
    await ref.update({ status: 'cancelled', processedAt: Timestamp.now() }); await markHistory('cancelled'); return;
  }
  const to = String(profile.email || '');
  try {await ensureEmailHistory(db,historyId,{type:job.category==='news'?'news_alert':'official_alert',tenantId:job.tenantId,recipient:to,templateId:'alert'},configurationEncryptionKey(),'sending');await ref.update({attempts:attempt});}
  catch {await ref.update({status:'blocked_configuration',error:'Histórico protegido de e-mail indisponível.'});await markHistory('blocked_configuration','HISTORY_UNAVAILABLE');return;}

  const sender = hostingerSender();
  let password = '';
  try { password = await integrationSecretValue(emailPassword); } catch { /* Missing configuration is visible in job status. */ }
  if (!password || !sender || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    await ref.update({ status: 'blocked_configuration', error: 'Configure a caixa remetente, a senha SMTP da Hostinger e o destinatário.' }); await markHistory('blocked_configuration','EMAIL_CONFIGURATION_UNAVAILABLE'); return;
  }
  const category = job.category === 'news' ? 'Notícia encontrada pelo nome' : 'Comunicação oficial';
  const title = String(alert.title || '').slice(0, 240);
  const source = sourceLabel[alert.source as MandateAlertSource] || 'Fonte oficial';
  const body = renderAlertEmail({category,title,fields:[{label:'Fonte',value:source},{label:'Publicação',value:String(alert.publishedAt||'').slice(0,10)}],
    detail:[String(alert.relation||''),String(alert.evidence||'')].filter(Boolean).join('\n'),
    link:{label:'Abrir na fonte',url:String(alert.url||'')}});
  try {
    const messageId=await sendHostingerEmail({from:sender.from,to,subject:`${category} · ${title}`.slice(0,240),html:body,password});
    await ref.update({ status: 'accepted', providerId:messageId, processedAt: Timestamp.now(), error: '' });
    await updateEmailHistory(db,historyId,'accepted',{providerId:messageId});
  } catch(error) {
    const code=(error as {code?:string})?.code;
    const failure=emailFailure(error);await markHistory(failure.status,failure.errorCode);
    // SMTP has no provider idempotency key. An ambiguous result must never be resent.
    await ref.update({ status:code==='EAUTH'||code==='EENVELOPE'?'failed':'delivery_unknown',
      error:code==='EAUTH'?'A Hostinger recusou a autenticação SMTP.':code==='EENVELOPE'?'A Hostinger recusou o destinatário.':'Resultado SMTP incerto; confira o envio antes de repetir.',processedAt:Timestamp.now() });
  }
}

export const sendMandateAlertEmails = onSchedule({ ...options, secrets: integrationSecretBindings([emailPassword, protectionKey]), schedule: 'every 2 minutes', retryCount: 0 }, async () => {
  await recoverEmailHistory(db);
  const uncertain = await emailJobs.where('status', '==', 'sending').where('leaseUntil', '<=', Timestamp.now()).orderBy('leaseUntil').limit(20).get();
  for (const doc of uncertain.docs)
    await doc.ref.update({ status: 'delivery_unknown', error: 'Processamento interrompido após iniciar o envio; confira no provedor.' });
  const pending = await emailJobs.where('status', '==', 'queued').where('readyAt', '<=', Timestamp.now()).orderBy('readyAt').limit(20).get();
  await Promise.all(pending.docs.map(doc => sendEmailJob(doc.ref)));
  // A configuration change may unblock previous deliveries without recreating alerts.
  if (hostingerSender()) {
    let password = ''; try { password = await integrationSecretValue(emailPassword); } catch { /* see status */ }
    if (password) {
      const blocked = await emailJobs.where('status', '==', 'blocked_configuration').limit(20).get();
      for (const doc of blocked.docs) await doc.ref.update({ status: 'queued', readyAt: Timestamp.now(), error: '' });
    }
  }
});

async function authorizedTenant(request: any) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  const profile = (await db.collection('users').doc(request.auth.uid).get()).data();
  const tenantId = request.data?.tenantId ?? profile?.tenantId;
  await requireLegacyMandatoBoundary(db,request.auth.uid,tenantId);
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
  if (action === 'publicationPage') {
    let range: ReturnType<typeof publicationRange>;
    try { range = publicationRange(request.data?.start, request.data?.end, todayInBrazil()); }
    catch (error) { throw new HttpsError('invalid-argument', message(error)); }
    const archive = request.data?.archive === true;
    const category = request.data?.category;
    if (category !== undefined && category !== 'official' && category !== 'news')
      throw new HttpsError('invalid-argument', 'Tipo de publicação inválido.');
    let query = root.collection('events').where('identityKey', '==', identity.key)
      .orderBy('publishedAt', 'desc') as FirebaseFirestore.Query;
    if (category) query = query.where('category', '==', category);
    query = archive ? query.where('publishedAt', '<', range.start)
      : query.where('publishedAt', '>=', range.start).where('publishedAt', '<', range.endExclusive);
    const cursorId = request.data?.cursor;
    if (cursorId !== undefined && cursorId !== null) {
      if (typeof cursorId !== 'string' || !/^[a-f0-9]{64}$/.test(cursorId))
        throw new HttpsError('invalid-argument', 'Página inválida.');
      const cursor = await root.collection('events').doc(cursorId).get();
      if (!publicationCursorMatches(cursor.data(), identity.key, range, archive, category))
        throw new HttpsError('invalid-argument', 'Página inválida.');
      query = query.startAfter(cursor);
    }
    const page = await query.limit(21).get();
    const rows = page.docs.slice(0, 20);
    const read=await individualReadFlags(db,tenantId,uid,'mandate',rows);
    return { events: rows.map(doc => ({ id: doc.id, ...doc.data(), read:doc.data().read===true||read.has(doc.id), observedAt: iso(doc.data().observedAt),
      checkedAt: iso(doc.data().checkedAt), readAt: iso(doc.data().readAt) })),
      nextCursor: page.size > 20 ? rows[rows.length - 1].id : null };
  }
  if (action === 'backfillPeriod') {
    let range: ReturnType<typeof historyBackfillRange>;
    try { range = historyBackfillRange(request.data?.start, request.data?.end, todayInBrazil()); }
    catch (error) { throw new HttpsError('invalid-argument', message(error)); }
    return { queued: await enqueueHistory(tenantId, identity.key, range.start, range.end) };
  }
  if (action === 'searchLogs') {
    const recent = await jobs.where('tenantId', '==', tenantId).orderBy('createdAt', 'desc').limit(80).get();
    return { logs: recent.docs.filter(doc => doc.data().identityKey === identity.key).slice(0, 40).map(doc => {
      const row = doc.data();
      return { source: row.source, period: row.period, status: row.status,
        createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
        scanned: Number(row.scanned || 0), total: Number(row.total || 0),
        attempts: Number(row.attempts || 0), archiveOnly: row.archiveOnly === true,
        warnings: Array.isArray(row.warnings) ? row.warnings.slice(0, 3) : [],
        unavailableCount: Array.isArray(row.unavailable) ? row.unavailable.length : 0,
        error: String(row.error || '').slice(0, 240) };
    }) };
  }
  if (action === 'runNow') {
    await enqueueTenant(tenantId, identity, todayInBrazil());
  } else if (action === 'savePreferences') {
    if (typeof request.data.emailOfficial !== 'boolean' || typeof request.data.emailNews !== 'boolean')
      throw new HttpsError('invalid-argument', 'Preferências inválidas.');
    const prefRef = root.collection('preferences').doc(uid),centralRef=emailPreferenceRef(db,tenantId,uid);
    await db.runTransaction(async tx => {
      const [legacy,central]=await Promise.all([tx.get(prefRef),tx.get(centralRef)]);
      const old=central.data()||legacy.data();
      const values={tenantId,userId:uid,recipientType:'email',emailOfficial:request.data.emailOfficial,emailNews:request.data.emailNews,
        emailOfficialAt: request.data.emailOfficial ? old?.emailOfficial ? old.emailOfficialAt || Timestamp.now() : Timestamp.now() : null,
        emailNewsAt: request.data.emailNews ? old?.emailNews ? old.emailNewsAt || Timestamp.now() : Timestamp.now() : null,
        updatedAt: Timestamp.now() };
      tx.set(centralRef,values,{merge:true});
      tx.set(prefRef,values,{merge:true});
    });
  } else if (action === 'read' || action === 'readAll') {
    if (action === 'read') {
      const id = String(request.data?.id || '');
      if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpsError('invalid-argument', 'Alerta inválido.');
      await markIndividualRead(db,tenantId,uid,'mandate',root.collection('events'),id,[identity.key],'identityKey');
    } else {
      await markAllIndividualRead(db,tenantId,uid,'mandate',root.collection('events'),[identity.key],'identityKey');
    }
  } else if (action !== 'state') throw new HttpsError('invalid-argument', 'Ação inválida.');
  const [events, preference, centralPreference, sources, unread, deliveries] = await Promise.all([
    root.collection('events').where('identityKey', '==', identity.key).orderBy('observedAt', 'desc').limit(30).get(),
    root.collection('preferences').doc(uid).get(),emailPreferenceRef(db,tenantId,uid).get(),root.collection('sources').get(),
    individualUnreadCount(db,tenantId,uid,'mandate',root.collection('events'),[identity.key],'identityKey'),
    emailJobs.where('tenantId', '==', tenantId).orderBy('createdAt', 'desc').limit(30).get(),
  ]);
  const read=await individualReadFlags(db,tenantId,uid,'mandate',events.docs);
  return { unread, preferences: { emailOfficial: emailPreference(centralPreference.data(),preference.data(),'official').enabled,
    emailNews: emailPreference(centralPreference.data(),preference.data(),'news').enabled },
    sources: sources.docs.filter(doc => doc.data().identityKey === identity.key).map(doc => ({ source: doc.id, status: doc.data().status,
      baselineComplete: doc.data().baselineComplete === true, lastSuccessAt: iso(doc.data().lastSuccessAt),
      message: doc.data().message || '', warnings: doc.data().warnings || [], unavailable: doc.data().unavailable || [] })),
    events: events.docs.map(doc => ({ id: doc.id, ...doc.data(), read:doc.data().read===true||read.has(doc.id), observedAt: iso(doc.data().observedAt), checkedAt: iso(doc.data().checkedAt), readAt: iso(doc.data().readAt) })),
    emailDeliveries: deliveries.docs.filter(doc => doc.data().identityKey === identity.key).map(doc => ({
      id: doc.id, status: doc.data().status, eventId: doc.data().eventId,
      createdAt: iso(doc.data().createdAt), error: String(doc.data().error || ''),
    })),
  };
});
