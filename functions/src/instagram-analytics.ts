import {requireLegacyMandatoBoundary,requireLegacyMandatoTenant} from './mandato-authorization';
import { integrationSecretValue, integrationSecretBindings, assertCredentialFirestoreProject } from './integration-credentials';
import { randomBytes } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';

if (!getApps().length) initializeApp();
const db = getFirestore();
const region = 'southamerica-east1';
const appOrigin = 'https://campanha-ulissis-lima-hml.web.app';
const callbackUrl = `${appOrigin}/configuracoes`;
const instagramAppId = defineSecret('CAMPAIGN_INSTAGRAM_APP_ID');
const instagramAppSecret = defineSecret('CAMPAIGN_INSTAGRAM_APP_SECRET');
const openAiKey = defineSecret('CAMPAIGN_ANALYTICS_OPENAI_API_KEY');
export const instagramAnalyticsSecrets = [instagramAppId, instagramAppSecret, openAiKey];
const graphVersion = 'v25.0';

type Connection = {
  tenantId: string;
  accessToken: string;
  instagramUserId: string;
  username: string;
  accountType?: string;
  profilePictureUrl?: string;
  expiresAt?: Timestamp;
  tokenKind?: 'short' | 'long';
};

const strategyRead = 'politica.estrategias.read';
function strategyAccess(action: string): string[] {
  if (['bootstrap', 'strategyOverviewMessages', 'strategyMessages', 'strategyPosts', 'candidateChatBootstrap'].includes(action)) return [strategyRead];
  if (['saveCandidateContext', 'saveStrategy', 'clearStrategyOverviewMessages', 'clearStrategyMessages', 'clearCandidateMessages'].includes(action)) return [strategyRead, 'politica.estrategias.write'];
  if (['strategyOverviewChat', 'strategyChat', 'researchStrategyContent', 'candidateChat'].includes(action)) return [strategyRead, 'politica.estrategias.write', 'politica.estrategias.analyze'];
  throw new HttpsError('invalid-argument', 'Ação inválida.');
}
function instagramAccess(action: string): string[] {
  if (['status', 'metrics'].includes(action)) return [strategyRead];
  if (action === 'analyze') return [strategyRead, 'politica.estrategias.analyze'];
  if (['beginOauth', 'completeOauth', 'disconnect'].includes(action)) return ['gabinete.integracoes.read', 'gabinete.integracoes.manage'];
  throw new HttpsError('invalid-argument', 'Ação inválida.');
}
async function tenantAdmin(uid: string | undefined, permission: string[]) {
  if (!uid) throw new HttpsError('unauthenticated', 'Entre novamente para continuar.');
  assertCredentialFirestoreProject(db);
  const v2 = await requireLegacyMandatoBoundary(db, uid, undefined, permission);
  if (v2?.actor.policyVersion === 2) return { uid, tenantId: v2.tenantId, policyVersion: 2 };
  const snapshot = await db.collection('users').doc(uid).get();
  const profile = snapshot.data();
  if (!profile?.active || profile.role !== 'admin')
    throw new HttpsError('permission-denied', 'Somente o administrador da campanha pode conectar o Instagram.');
  return { uid, tenantId: String(profile.tenantId || 'ulissis-lima-2026'), policyVersion: 1 };
}

// Provider errors can echo authorization values; expose only stable application text.
async function providerResponse(url: string | URL, init: RequestInit | undefined, message: string) {
  try {
    const response = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(45_000) });
    const payload: any = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid provider response');
    return { response, payload };
  } catch { throw new HttpsError('unavailable', message); }
}

async function graphGet(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL(`https://graph.instagram.com/${graphVersion}/${path.replace(/^\//, '')}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('access_token', token);
  let { response, payload } = await providerResponse(url, undefined, 'Não foi possível consultar o Instagram agora.');
  if (
    path.replace(/^\//, '') === 'me' &&
    !response.ok &&
    /unsupported request - method type: get/i.test(String(payload?.error?.message || ''))
  ) {
    const form = new URLSearchParams({ ...params, access_token: token });
    ({ response, payload } = await providerResponse(`https://graph.instagram.com/${graphVersion}/me`, {
      method: 'POST',
      body: form,
    }, 'Não foi possível consultar o Instagram agora.'));
  }
  if (!response.ok || payload?.error)
    throw new HttpsError('unavailable', 'Não foi possível consultar o Instagram agora.');
  return payload;
}

async function connectionFor(tenantId: string) {
  assertCredentialFirestoreProject(db);
  const snapshot = await db.collection('instagramConnections').doc(tenantId).get();
  if (!snapshot.exists)
    throw new HttpsError('failed-precondition', 'Conecte uma conta profissional do Instagram primeiro.');
  return snapshot.data() as Connection;
}

export async function exchangeMyResultInstagramCode(code: string, redirectUri: string) {
  const form = new URLSearchParams({
    client_id: (await integrationSecretValue(instagramAppId)).trim(),
    client_secret: (await integrationSecretValue(instagramAppSecret)).trim(),
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
    code,
  });
  const { response: shortResponse, payload: short } = await providerResponse('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form }, 'A Meta não concluiu a autorização do Instagram.');
  if (!shortResponse.ok || short.error || !short.access_token)
    throw new HttpsError('unavailable', 'A Meta não concluiu a autorização do Instagram.');
  const exchangeForm = new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: (await integrationSecretValue(instagramAppSecret)).trim(),
    access_token: short.access_token,
  });
  const exchangeUrl = new URL('https://graph.instagram.com/access_token');
  for (const [key, value] of exchangeForm.entries()) exchangeUrl.searchParams.set(key, value);
  let { response: longResponse, payload: long } = await providerResponse(exchangeUrl, undefined, 'Não foi possível concluir a autorização do Instagram.');
  if (!longResponse.ok || !long.access_token) {
    ({ response: longResponse, payload: long } = await providerResponse('https://graph.instagram.com/access_token', {
      method: 'POST',
      body: exchangeForm,
    }, 'Não foi possível concluir a autorização do Instagram.'));
  }
  const accessToken = longResponse.ok && long.access_token ? long.access_token : short.access_token;
  const tokenKind: Connection['tokenKind'] = longResponse.ok && long.access_token ? 'long' : 'short';
  let profile: any;
  try {
    profile = await graphGet('me', accessToken, { fields: 'id,username,account_type' });
  } catch {
    throw new HttpsError('unavailable', 'Não foi possível confirmar o perfil do Instagram.');
  }
  return {
    accessToken,
    instagramUserId: String(profile.user_id || profile.id || short.user_id),
    username: String(profile.username || ''),
    accountType: String(profile.account_type || ''),
    profilePictureUrl: String(profile.profile_picture_url || ''),
    expiresAt: Timestamp.fromMillis(Date.now() + Number(long.expires_in || short.expires_in || 3_600) * 1000),
    tokenKind,
  };
}

async function completeOauthConnection(state: string, code: string, auth: { uid: string; tenantId: string }) {
  assertCredentialFirestoreProject(db);
  const stateRef = db.collection('instagramOauthStates').doc(state);
  const stateSnapshot = await stateRef.get();
  const stateData = stateSnapshot.data();
  if (
    !stateSnapshot.exists ||
    !code ||
    stateData?.expiresAt?.toMillis() < Date.now() ||
    stateData?.tenantId !== auth.tenantId ||
    stateData?.userId !== auth.uid
  ) throw new HttpsError('failed-precondition', 'Esta autorização expirou ou não pertence a este acesso.');
  const connection: Connection = { tenantId: auth.tenantId, ...await exchangeMyResultInstagramCode(code, callbackUrl) };
  await db.collection('instagramConnections').doc(connection.tenantId).set({
    ...connection,
    connectedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await stateRef.delete();
  await snapshotAccount(connection).catch(async () => {
    await db.collection('instagramConnections').doc(connection.tenantId).set({
      lastError: 'Não foi possível atualizar os dados do Instagram.',
      lastErrorAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  return { connected: true, username: connection.username };
}

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

async function snapshotAccount(connection: Connection) {
  await requireLegacyMandatoTenant(db,connection.tenantId);
  const profile = await graphGet('me', connection.accessToken, {
    fields: 'id,user_id,username,account_type,media_count,followers_count,profile_picture_url',
  });
  const today = isoDay(new Date());
  await requireLegacyMandatoTenant(db,connection.tenantId);
  await db.collection('instagramFollowerSnapshots').doc(`${connection.tenantId}__${today}`).set({
    tenantId: connection.tenantId,
    date: today,
    followers: Number(profile.followers_count || 0),
    capturedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  const stories = await graphGet(`${connection.instagramUserId}/stories`, connection.accessToken, {
    fields: 'id,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url',
    limit: '100',
  }).catch(() => ({ data: [] }));
  const batch = db.batch();
  for (const story of stories.data || []) {
    const reference = db.collection('instagramStoryMedia').doc(`${connection.tenantId}__${story.id}`);
    batch.set(reference, {
      tenantId: connection.tenantId,
      instagramMediaId: String(story.id),
      timestamp: String(story.timestamp || ''),
      permalink: String(story.permalink || ''),
      mediaType: String(story.media_type || 'STORY'),
      firstSeenAt: FieldValue.serverTimestamp(),
      lastSeenAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await batch.commit();
  return profile;
}

async function listMedia(connection: Connection, since: Date, until: Date) {
  const media: any[] = [];
  let url: string | undefined;
  let first = true;
  do {
    let payload: any;
    if (first) {
      payload = await graphGet(`${connection.instagramUserId}/media`, connection.accessToken, {
        fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url',
        limit: '100',
      });
      first = false;
    } else {
      const page = await providerResponse(url!, undefined, 'Não foi possível carregar as publicações do Instagram.');
      payload = page.payload;
      if (!page.response.ok || payload?.error) throw new HttpsError('unavailable', 'Não foi possível carregar as publicações do Instagram.');
    }
    for (const item of payload.data || []) {
      const timestamp = new Date(item.timestamp);
      if (timestamp >= since && timestamp <= until) media.push(item);
    }
    const oldest = payload.data?.length ? new Date(payload.data[payload.data.length - 1].timestamp) : null;
    url = oldest && oldest >= since ? payload.paging?.next : undefined;
  } while (url);
  return media;
}

async function followerGain(connection: Connection, since: Date, until: Date) {
  try {
    const insights = await graphGet(`${connection.instagramUserId}/insights`, connection.accessToken, {
      metric: 'follower_count',
      period: 'day',
      since: String(Math.floor(since.getTime() / 1000)),
      until: String(Math.floor(until.getTime() / 1000)),
    });
    const values = insights.data?.[0]?.values || [];
    // A Meta devolve follower_count/dia como a variação líquida de cada dia,
    // não como uma série acumulada do total de seguidores. Portanto, o ganho
    // do período é a soma dos valores diários.
    if (values.length && values.every((item: any) => Number.isSafeInteger(item.value)))
      return values.reduce((sum: number, item: any) => sum + Number(item.value || 0), 0);
  } catch {}

  const snapshots = await db.collection('instagramFollowerSnapshots')
    .where('tenantId', '==', connection.tenantId)
    .where('date', '>=', isoDay(since))
    .where('date', '<=', isoDay(until))
    .orderBy('date')
    .get();
  if (snapshots.size < 2) return null;
  if (snapshots.docs.some(doc => !Number.isSafeInteger(doc.get('followers')) || doc.get('followers') < 0)) return null;
  const first = Number(snapshots.docs[0].data().followers || 0);
  const last = Number(snapshots.docs[snapshots.size - 1].data().followers || 0);
  return last - first;
}

async function buildMetrics(connection: Connection, startValue: unknown, endValue: unknown, readOnly = false) {
  const end = new Date(`${String(endValue || isoDay(new Date()))}T23:59:59.999Z`);
  const defaultStart = new Date(end);
  defaultStart.setUTCDate(defaultStart.getUTCDate() - 29);
  const since = new Date(`${String(startValue || isoDay(defaultStart))}T00:00:00.000Z`);
  if (!Number.isFinite(since.valueOf()) || !Number.isFinite(end.valueOf()) || since > end)
    throw new HttpsError('invalid-argument', 'Informe um período válido.');
  if ((end.getTime() - since.getTime()) / 86_400_000 > 90)
    throw new HttpsError('invalid-argument', 'O período máximo por consulta é de 90 dias.');

  const [profile, media, storiesSnapshot] = await Promise.all([
    readOnly ? graphGet('me', connection.accessToken, { fields: 'id,user_id,username,account_type,followers_count,profile_picture_url' }) : snapshotAccount(connection),
    listMedia(connection, since, end),
    db.collection('instagramStoryMedia')
      .where('tenantId', '==', connection.tenantId)
      .where('timestamp', '>=', since.toISOString())
      .where('timestamp', '<=', end.toISOString())
      .get(),
  ]);
  const gained = await followerGain(connection, since, end);
  if (readOnly && (!Number.isSafeInteger(profile.followers_count) || profile.followers_count < 0 || media.some(item =>
    !Number.isSafeInteger(item.like_count) || item.like_count < 0 || !Number.isSafeInteger(item.comments_count) || item.comments_count < 0)))
    throw new HttpsError('unavailable', 'A Meta não confirmou todos os indicadores deste período.');
  const reels = media.filter((item) => String(item.media_product_type || item.media_type).toUpperCase() === 'REELS');
  const posts = media.filter((item) => !reels.includes(item));
  const likes = media.reduce((sum, item) => sum + Number(item.like_count || 0), 0);
  const comments = media.reduce((sum, item) => sum + Number(item.comments_count || 0), 0);
  const content = media.map((item) => ({
      id: String(item.id),
      type: reels.includes(item) ? 'Reel' : item.media_type === 'CAROUSEL_ALBUM' ? 'Carrossel' : 'Post',
      caption: String(item.caption || '').slice(0, 500),
      permalink: String(item.permalink || ''),
      timestamp: String(item.timestamp || ''),
      likes: Number(item.like_count || 0),
      comments: Number(item.comments_count || 0),
      interactions: Number(item.like_count || 0) + Number(item.comments_count || 0),
    }));
  const topContent = [...content]
    .sort((a, b) => b.interactions - a.interactions)
    .slice(0, 10);
  const byType = ['Reel', 'Carrossel', 'Post'].map((type) => {
    const items = content.filter((item) => item.type === type);
    const totalInteractions = items.reduce((sum, item) => sum + item.interactions, 0);
    return {
      type,
      count: items.length,
      totalInteractions,
      averageInteractions: items.length ? Math.round(totalInteractions / items.length) : 0,
    };
  });
  return {
    period: { start: isoDay(since), end: isoDay(end) },
    account: {
      username: profile.username || connection.username,
      followers: Number(profile.followers_count || 0),
      followersGained: gained,
      profilePictureUrl: profile.profile_picture_url || connection.profilePictureUrl || '',
    },
    totals: { posts: posts.length, reels: reels.length, stories: storiesSnapshot.size, likes, comments },
    topContent,
    byType,
    notes: {
      stories: 'Stories são acumulados a partir da conexão da conta.',
      interactions: 'Curtidas e comentários correspondem aos conteúdos publicados no período selecionado.',
      followers: gained === null ? 'A evolução de seguidores aparecerá após existirem ao menos dois registros no período.' : '',
    },
  };
}

function compactText(value: unknown, max = 12_000) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function isoTimestamp(value: any) {
  return value?.toDate?.().toISOString?.() || '';
}

function responseText(payload: any) {
  return (payload?.output || [])
    .flatMap((item: any) => item.content || [])
    .filter((item: any) => item.type === 'output_text')
    .map((item: any) => String(item.text || ''))
    .join('\n')
    .trim();
}

async function runStrategist(instructions: string, messages: Array<{ role: 'user' | 'assistant'; content: string }>) {
  const { response, payload } = await providerResponse('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${(await integrationSecretValue(openAiKey)).trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-5.6-sol',
      store: false,
      instructions,
      input: messages.map((message) => ({
        role: message.role,
        content: compactText(message.content, 10_000),
      })),
    }),
  }, 'A IA não conseguiu concluir esta análise agora.');
  const text = responseText(payload);
  if (!response.ok || payload?.error || !text)
    throw new HttpsError('unavailable', 'A IA não conseguiu concluir esta análise agora.');
  return text;
}

function publicPost(item: any) {
  const type = item.type || (String(item.media_product_type || item.media_type).toUpperCase() === 'REELS'
    ? 'Reel'
    : item.media_type === 'CAROUSEL_ALBUM' ? 'Carrossel' : 'Post');
  const likes = Number(item.likes ?? item.like_count ?? 0);
  const comments = Number(item.comments ?? item.comments_count ?? 0);
  return {
    id: String(item.id || ''),
    type,
    caption: String(item.caption || '').slice(0, 2_200),
    permalink: String(item.permalink || ''),
    timestamp: String(item.timestamp || ''),
    thumbnailUrl: String(item.thumbnailUrl || item.thumbnail_url || item.media_url || ''),
    likes,
    comments,
    interactions: Number(item.interactions ?? (likes + comments)),
  };
}

async function recentPosts(tenantId: string) {
  const connection = await connectionFor(tenantId);
  const end = new Date();
  const since = new Date(end);
  since.setUTCDate(since.getUTCDate() - 89);
  const media = await listMedia(connection, since, end);
  return media
    .map(publicPost)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 100);
}

async function candidateIdentity(tenantId: string) {
  const [tenantSnapshot, profileSnapshot] = await Promise.all([
    db.collection('tenants').doc(tenantId).get(),
    db.collection('campaignAiProfiles').doc(tenantId).get(),
  ]);
  const tenant = tenantSnapshot.data() || {};
  const branding = tenant.branding || {};
  const profile = profileSnapshot.data() || {};
  const isUlissis = tenantId === 'ulissis-lima-2026';
  const name = compactText(
    isUlissis ? 'Ulissis Lima' : (tenant.clientName || branding.shortName || branding.displayName || 'Candidato'),
    180,
  );
  const candidateNumber = compactText(tenant.tseCandidateNumber || branding.candidateNumber, 30);
  const savedContext = compactText(profile.candidateContext, 20_000);
  const baselineContext = isUlissis
    ? 'Ulissis Lima é candidato a deputado federal pelo Distrito Federal, número 2211. Considere sua identidade pública, o histórico da campanha, os resultados eleitorais e as métricas recentes do Instagram fornecidas pelo sistema antes de recomendar qualquer estratégia.'
    : `O candidato desta campanha é ${name}${candidateNumber ? `, número ${candidateNumber}` : ''}. Considere os dados eleitorais e as métricas recentes fornecidas pelo sistema antes de recomendar qualquer estratégia.`;
  return {
    tenantId,
    name,
    candidateNumber,
    officeCode: compactText(tenant.tseOfficeCode, 30),
    uf: compactText(tenant.tseUf, 10).toUpperCase(),
    electionCode: compactText(tenant.tseElectionCode, 30),
    context: savedContext || baselineContext,
    updatedAt: isoTimestamp(profile.updatedAt),
  };
}

async function financeIntelligence(tenantId: string) {
  const snapshot = await db.collection('campaignExpenses').where('tenantId', '==', tenantId).get();
  const expenses = snapshot.docs.map((item) => item.data()).filter((item) => item.status !== 'canceled');
  const campaignCost = expenses.reduce((sum, item) => sum + Number(item.totalValue || 0), 0);
  const paid = expenses.reduce((sum, item) => {
    const phase1 = Number(item.phase1Value || 0);
    const phase2 = Number(item.phase2Value || 0);
    const hasPhases = phase1 > 0 || phase2 > 0;
    if (!hasPhases) return sum + (item.status === 'paid' ? Number(item.totalValue || 0) : 0);
    return sum + (item.phase1Paid ? phase1 : 0) + (item.phase2Paid ? phase2 : 0);
  }, 0);
  return {
    campaignCost,
    paid,
    pending: Math.max(0, campaignCost - paid),
    expenseCount: expenses.length,
  };
}

async function electionIntelligence(profile: any) {
  const officeCode = compactText(profile.officeCode, 10);
  const candidateNumber = compactText(profile.candidateNumber, 30);
  const uf = compactText(profile.uf, 10).toLowerCase();
  if (!officeCode || !candidateNumber || !uf) return null;
  const electionCode = compactText(profile.electionCode, 20) || (officeCode === '1' ? '6257' : '6259');
  let candidate: any = null;
  let statistics: any = null;
  try {
    const office = officeCode.padStart(4, '0');
    const election = electionCode.padStart(6, '0');
    const segment = officeCode === '1' ? 'br/br' : `${uf}/${uf}`;
    const response = await fetch(`https://resultados.tse.jus.br/oficial/ele2026/${electionCode}/dados/${segment}-c${office}-e${election}-u.json`);
    if (response.ok) {
      const raw: any = await response.json();
      const candidates: any[] = [];
      for (const officeResult of Array.isArray(raw?.carg) ? raw.carg : [])
        for (const alliance of Array.isArray(officeResult?.agr) ? officeResult.agr : [])
          for (const party of Array.isArray(alliance?.par) ? alliance.par : [])
            for (const item of Array.isArray(party?.cand) ? party.cand : [])
              candidates.push({ item, party: party?.sg || alliance?.com || '' });
      const found = candidates.find(({ item }) => String(item?.n || '') === candidateNumber);
      if (found) candidate = {
        name: String(found.item?.nm || profile.name || ''),
        ballotName: String(found.item?.nmu || found.item?.nm || profile.name || ''),
        number: candidateNumber,
        party: String(found.party || ''),
        votes: Number(found.item?.vap || 0),
        percent: Number(String(found.item?.pvapn ?? found.item?.pvap ?? '0').replace(',', '.')),
        status: String(found.item?.st || ''),
        elected: String(found.item?.e || '').toLowerCase() === 's',
      };
      statistics = {
        eligibleVoters: Number(raw?.e?.te || 0),
        turnout: Number(raw?.e?.c || 0),
        abstentions: Number(raw?.e?.a || 0),
        blankVotes: Number(raw?.v?.vb || 0),
        nullVotes: Number(raw?.v?.tvn || raw?.v?.vn || 0),
        validVotes: Number(raw?.v?.vv || 0),
      };
    }
  } catch {}
  let regions: any[] = [];
  if (uf === 'df') {
    try {
      const snapshot = await db.collection('tseRaResults2026').where('candidateNumber', '==', candidateNumber).get();
      regions = snapshot.docs
        .map((item) => item.data())
        .filter((item) => String(item.officeCode || '') === officeCode)
        .map((item) => ({ name: String(item.ra || ''), votes: Number(item.votes || 0) }))
        .sort((a, b) => b.votes - a.votes);
    } catch {}
  }
  if (!candidate && regions.length) candidate = {
    name: profile.name,
    number: candidateNumber,
    votes: regions.reduce((sum, item) => sum + item.votes, 0),
  };
  return { officeCode, uf: uf.toUpperCase(), electionCode, candidate, statistics, regions };
}

async function sharedCampaignIntelligence(tenantId: string, profile: any, start?: unknown, end?: unknown) {
  const [finance, election, instagram] = await Promise.all([
    financeIntelligence(tenantId).catch(() => null),
    electionIntelligence(profile).catch(() => null),
    (async () => {
      try {
        const connection = await connectionFor(tenantId);
        return await buildMetrics(connection, start, end);
      } catch { return null; }
    })(),
  ]);
  const votes = Number(election?.candidate?.votes || 0);
  const campaignCost = Number(finance?.campaignCost || 0);
  return {
    candidate: profile,
    election,
    finance: finance ? { ...finance, costPerVote: votes > 0 ? campaignCost / votes : null } : null,
    instagram,
  };
}

function strategyForClient(snapshot: FirebaseFirestore.DocumentSnapshot) {
  const data: any = snapshot.data() || {};
  return {
    id: snapshot.id,
    title: String(data.title || ''),
    objective: String(data.objective || ''),
    context: String(data.context || ''),
    scripts: String(data.scripts || ''),
    status: String(data.status || 'active'),
    selectedPosts: Array.isArray(data.selectedPosts) ? data.selectedPosts : [],
    createdAt: isoTimestamp(data.createdAt),
    updatedAt: isoTimestamp(data.updatedAt),
  };
}

async function listStrategies(tenantId: string) {
  const snapshot = await db.collection('campaignStrategies').where('tenantId', '==', tenantId).get();
  return snapshot.docs
    .map(strategyForClient)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

async function listMessages(reference: FirebaseFirestore.CollectionReference, limit = 24) {
  const snapshot = await reference.orderBy('createdAt', 'desc').limit(limit).get();
  return snapshot.docs.reverse().map((item) => {
    const data: any = item.data();
    return {
      id: item.id,
      role: data.role === 'assistant' ? 'assistant' : 'user',
      content: String(data.content || ''),
      createdAt: isoTimestamp(data.createdAt),
    };
  });
}

async function storeConversationTurn(
  reference: FirebaseFirestore.CollectionReference,
  uid: string,
  message: string,
  answer: string,
) {
  const batch = db.batch();
  const userRef = reference.doc();
  const assistantRef = reference.doc();
  batch.set(userRef, { role: 'user', content: message, userId: uid, createdAt: FieldValue.serverTimestamp() });
  batch.set(assistantRef, { role: 'assistant', content: answer, createdAt: FieldValue.serverTimestamp() });
  await batch.commit();
}

async function clearConversation(reference: FirebaseFirestore.CollectionReference) {
  let removed = 0;
  while (true) {
    const snapshot = await reference.limit(400).get();
    if (snapshot.empty) break;
    const batch = db.batch();
    snapshot.docs.forEach((document) => batch.delete(document.ref));
    await batch.commit();
    removed += snapshot.size;
  }
  return removed;
}

async function sharedConversationMemory(tenantId: string, strategies: any[]) {
  const candidateReference = db.collection('candidateAiChats').doc(tenantId).collection('messages');
  const overviewReference = db.collection('strategyOverviewAiChats').doc(tenantId).collection('messages');
  const [candidate, overview, strategyHistories] = await Promise.all([
    listMessages(candidateReference, 8).catch(() => []),
    listMessages(overviewReference, 8).catch(() => []),
    Promise.all(strategies.slice(0, 20).map(async (strategy: any) => ({
      strategyId: strategy.id,
      title: strategy.title,
      messages: await listMessages(db.collection('campaignStrategies').doc(strategy.id).collection('messages'), 6).catch(() => []),
    }))),
  ]);
  return { candidate, overview, strategies: strategyHistories };
}

async function researchStrategyOnWeb(instructions: string, query: string) {
  const { response, payload } = await providerResponse('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${(await integrationSecretValue(openAiKey)).trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_SEARCH_MODEL || 'gpt-5.5',
      store: false,
      tools: [{ type: 'web_search', external_web_access: true }],
      tool_choice: 'required',
      include: ['web_search_call.action.sources'],
      instructions,
      input: [{ role: 'user', content: [{ type: 'input_text', text: query }] }],
    }),
  }, 'A pesquisa de conteúdos recentes não pôde ser concluída agora.');
  const text = responseText(payload);
  if (!response.ok || payload?.error || !text)
    throw new HttpsError('unavailable', 'A pesquisa de conteúdos recentes não pôde ser concluída agora.');
  return text;
}

export async function handleCampaignStrategy(request: any) {
  const action = String(request.data?.action || 'bootstrap');
  const auth = await tenantAdmin(request.auth?.uid, strategyAccess(action));
  const profile = await candidateIdentity(auth.tenantId);
  const overviewMessages = db.collection('strategyOverviewAiChats').doc(auth.tenantId).collection('messages');

  if (action === 'bootstrap') {
    const [strategies, overviewHistory, intelligence] = await Promise.all([
      listStrategies(auth.tenantId),
      listMessages(overviewMessages, 40),
      sharedCampaignIntelligence(auth.tenantId, profile),
    ]);
    return { profile, strategies, overviewMessages: overviewHistory, intelligence };
  }

  if (action === 'strategyOverviewMessages') {
    return { messages: await listMessages(overviewMessages, 40) };
  }

  if (action === 'clearStrategyOverviewMessages') {
    return { cleared: true, removed: await clearConversation(overviewMessages) };
  }

  if (action === 'strategyOverviewChat') {
    const message = compactText(request.data?.message, 6_000);
    if (!message) throw new HttpsError('invalid-argument', 'Escreva uma mensagem para a IA geral de estratégias.');
    const [strategies, intelligence] = await Promise.all([
      listStrategies(auth.tenantId),
      sharedCampaignIntelligence(auth.tenantId, profile, request.data?.start, request.data?.end),
    ]);
    const portfolio = strategies.map((strategy: any) => ({
      id: strategy.id,
      title: strategy.title,
      objective: strategy.objective,
      context: strategy.context,
      scripts: strategy.scripts,
      status: strategy.status,
      posts: (strategy.selectedPosts || []).map((post: any) => ({
        id: post.id,
        type: post.type,
        caption: compactText(post.caption, 2_200),
        timestamp: post.timestamp,
        likes: Number(post.likes || 0),
        comments: Number(post.comments || 0),
        interactions: Number(post.interactions || 0),
      })),
    }));
    const [history, sharedMemory] = await Promise.all([
      listMessages(overviewMessages, 18),
      sharedConversationMemory(auth.tenantId, strategies),
    ]);
    const instructions = [
      'Você é o diretor de estratégia desta campanha. Analise o conjunto completo de estratégias, não apenas uma iniciativa isolada.',
      'Converse em português do Brasil, mantenha memória entre rodadas e ajude a priorizar, comparar, combinar ou interromper estratégias.',
      'Use os posts vinculados e as métricas agregadas para avaliar comportamento e resultado. Diferencie dado observado, hipótese e recomendação.',
      'Não invente métricas, causalidade ou atributos pessoais da audiência. Quando faltarem dados, diga exatamente o que precisa ser medido.',
      'Compare eficiência por estratégia, concentração de desempenho, formatos, temas, sobreposição, lacunas, riscos e próximos testes mensuráveis.',
      'Leia integralmente os roteiros de cada estratégia e relacione cada roteiro aos posts e resultados correspondentes quando houver vínculo.',
      `Candidato: ${JSON.stringify(profile)}.`,
      `Base compartilhada de Meu Resultado — votação, regiões, situação eleitoral, valor da campanha, custo por voto e Instagram: ${JSON.stringify(intelligence)}.`,
      `Portfólio completo de estratégias e posts vinculados: ${JSON.stringify(portfolio)}.`,
      `Memória compartilhada recente de Meu Resultado, visão geral e páginas específicas: ${JSON.stringify(sharedMemory)}.`,
    ].join('\n');
    const answer = await runStrategist(instructions, [
      ...history.map((item: any) => ({ role: item.role, content: item.content })),
      { role: 'user', content: message },
    ]);
    await storeConversationTurn(overviewMessages, auth.uid, message, answer);
    return { answer, strategyCount: strategies.length, intelligence };
  }

  if (action === 'saveCandidateContext') {
    const candidateContext = compactText(request.data?.candidateContext, 20_000);
    await db.collection('campaignAiProfiles').doc(auth.tenantId).set({
      tenantId: auth.tenantId,
      candidateContext,
      updatedBy: auth.uid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { saved: true, candidateContext };
  }

  if (action === 'saveStrategy') {
    const title = compactText(request.data?.title, 180);
    if (!title) throw new HttpsError('invalid-argument', 'Informe o nome da estratégia.');
    const requestedId = compactText(request.data?.strategyId, 100);
    const reference = requestedId
      ? db.collection('campaignStrategies').doc(requestedId)
      : db.collection('campaignStrategies').doc();
    if (requestedId) {
      const existing = await reference.get();
      if (!existing.exists || existing.data()?.tenantId !== auth.tenantId)
        throw new HttpsError('not-found', 'Estratégia não encontrada nesta campanha.');
    }
    const selectedPosts = (Array.isArray(request.data?.selectedPosts) ? request.data.selectedPosts : [])
      .slice(0, 100)
      .map(publicPost);
    await reference.set({
      tenantId: auth.tenantId,
      title,
      objective: compactText(request.data?.objective, 4_000),
      context: compactText(request.data?.context, 20_000),
      scripts: compactText(request.data?.scripts, 30_000),
      selectedPosts,
      status: 'active',
      updatedBy: auth.uid,
      updatedAt: FieldValue.serverTimestamp(),
      ...(requestedId ? {} : { createdBy: auth.uid, createdAt: FieldValue.serverTimestamp() }),
    }, { merge: true });
    const saved = await reference.get();
    return { strategy: strategyForClient(saved) };
  }

  if (action === 'strategyMessages') {
    const strategyId = compactText(request.data?.strategyId, 100);
    const reference = db.collection('campaignStrategies').doc(strategyId);
    const snapshot = await reference.get();
    if (!snapshot.exists || snapshot.data()?.tenantId !== auth.tenantId)
      throw new HttpsError('not-found', 'Estratégia não encontrada nesta campanha.');
    const [messages, postsResult] = await Promise.all([
      listMessages(reference.collection('messages'), 40),
      recentPosts(auth.tenantId).then(
        (posts) => ({ posts, postsAvailable: true }),
        () => ({ posts: [], postsAvailable: false }),
      ),
    ]);
    return { messages, ...postsResult };
  }

  if (action === 'clearStrategyMessages') {
    const strategyId = compactText(request.data?.strategyId, 100);
    const reference = db.collection('campaignStrategies').doc(strategyId);
    const snapshot = await reference.get();
    if (!snapshot.exists || snapshot.data()?.tenantId !== auth.tenantId)
      throw new HttpsError('not-found', 'Estratégia não encontrada nesta campanha.');
    const removed = await clearConversation(reference.collection('messages'));
    await reference.set({ lastMessageAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return { cleared: true, removed };
  }

  if (action === 'strategyPosts') {
    return { posts: await recentPosts(auth.tenantId) };
  }

  if (action === 'strategyChat') {
    const strategyId = compactText(request.data?.strategyId, 100);
    const message = compactText(request.data?.message, 6_000);
    if (!message) throw new HttpsError('invalid-argument', 'Escreva uma mensagem para a IA.');
    const reference = db.collection('campaignStrategies').doc(strategyId);
    const snapshot = await reference.get();
    const strategy: any = snapshot.data();
    if (!snapshot.exists || strategy?.tenantId !== auth.tenantId)
      throw new HttpsError('not-found', 'Salve a estratégia antes de conversar com a IA.');
    const messagesReference = reference.collection('messages');
    const [history, intelligence, strategies] = await Promise.all([
      listMessages(messagesReference, 18),
      sharedCampaignIntelligence(auth.tenantId, profile, request.data?.start, request.data?.end),
      listStrategies(auth.tenantId),
    ]);
    const sharedMemory = await sharedConversationMemory(auth.tenantId, strategies);
    const instructions = [
      'Você é um estrategista sênior de campanha eleitoral. Seja analítico, prático, responsável e colaborativo.',
      'Converse em português do Brasil e ajude a melhorar a estratégia em várias rodadas. Não invente fatos, métricas ou atributos do público.',
      'Diferencie dado, hipótese e recomendação. Aponte riscos, lacunas de informação, prioridades e próximos testes mensuráveis.',
      `Candidato: ${JSON.stringify(profile)}.`,
      'O perfil acima é o perfil geral e oficial do candidato salvo na tela de Estratégias. Ele deve orientar toda resposta desta estratégia.',
      `Base compartilhada de Meu Resultado — votação, regiões, situação eleitoral, valor da campanha, custo por voto e Instagram: ${JSON.stringify(intelligence)}.`,
      `Estratégia atual: ${JSON.stringify({ title: strategy.title, objective: strategy.objective, context: strategy.context, scripts: strategy.scripts })}.`,
      'Leia integralmente os roteiros da estratégia antes de avaliar mensagens, peças, execução ou próximos passos.',
      `Posts vinculados e métricas observadas: ${JSON.stringify(strategy.selectedPosts || [])}.`,
      `Visão do conjunto das demais estratégias: ${JSON.stringify(strategies.map((item: any) => ({ id: item.id, title: item.title, objective: item.objective, context: item.context, scripts: item.scripts, selectedPosts: item.selectedPosts })))}.`,
      `Memória compartilhada recente de Meu Resultado, visão geral e páginas específicas: ${JSON.stringify(sharedMemory)}.`,
      'Responda especificamente sobre a estratégia atual, mas use o todo da campanha para evitar recomendações contraditórias ou isoladas.',
    ].join('\n');
    const answer = await runStrategist(instructions, [
      ...history.map((item: any) => ({ role: item.role, content: item.content })),
      { role: 'user', content: message },
    ]);
    await storeConversationTurn(messagesReference, auth.uid, message, answer);
    await reference.set({ updatedAt: FieldValue.serverTimestamp(), lastMessageAt: FieldValue.serverTimestamp() }, { merge: true });
    return { answer };
  }

  if (action === 'researchStrategyContent') {
    const strategyId = compactText(request.data?.strategyId, 100);
    const reference = db.collection('campaignStrategies').doc(strategyId);
    const snapshot = await reference.get();
    const strategy: any = snapshot.data();
    if (!snapshot.exists || strategy?.tenantId !== auth.tenantId)
      throw new HttpsError('not-found', 'Abra uma estratégia salva antes de pesquisar conteúdos.');
    const [intelligence, strategies] = await Promise.all([
      sharedCampaignIntelligence(auth.tenantId, profile),
      listStrategies(auth.tenantId),
    ]);
    const sharedMemory = await sharedConversationMemory(auth.tenantId, strategies);
    const researchPrompt = [
      'Pesquise na web conteúdos públicos e recentes relacionados ao tema desta estratégia.',
      'Dê prioridade a vídeos, entrevistas, Reels, Shorts, notícias e discussões/comentários públicos que revelem dúvidas, críticas, argumentos ou oportunidades editoriais.',
      'Não procure nem exponha dados pessoais. Não sugira assédio, resposta individual a pessoas ou segmentação por atributos sensíveis.',
      'Entregue: 1) achados recentes com data e link direto; 2) ângulos de conteúdo úteis ao candidato; 3) riscos de interpretação; 4) cinco sugestões concretas de conteúdo ou roteiro.',
      'Inclua URLs completas e clicáveis para todas as fontes. Não invente vídeos, comentários, falas ou links.',
      `Data atual: ${new Date().toISOString().slice(0, 10)}.`,
      `Candidato e perfil: ${JSON.stringify(profile)}.`,
      `Estratégia pesquisada: ${JSON.stringify({ title: strategy.title, objective: strategy.objective, context: strategy.context, scripts: strategy.scripts })}.`,
      `Resultados compartilhados da campanha: ${JSON.stringify(intelligence)}.`,
      `Memória recente das três áreas de IA: ${JSON.stringify(sharedMemory)}.`,
    ].join('\n');
    const answer = await researchStrategyOnWeb(
      'Você é um pesquisador editorial de campanha responsável. Faça pesquisa atual na web e baseie cada achado em fonte pública verificável.',
      researchPrompt,
    );
    const userMessage = 'Pesquisar vídeos, notícias e comentários públicos recentes relacionados a esta estratégia.';
    await storeConversationTurn(reference.collection('messages'), auth.uid, userMessage, answer);
    await reference.set({ updatedAt: FieldValue.serverTimestamp(), lastResearchAt: FieldValue.serverTimestamp() }, { merge: true });
    return { answer };
  }

  const candidateMessages = db.collection('candidateAiChats').doc(auth.tenantId).collection('messages');
  if (action === 'candidateChatBootstrap') {
    return { profile, messages: await listMessages(candidateMessages, 40) };
  }
  if (action === 'clearCandidateMessages') {
    return { cleared: true, removed: await clearConversation(candidateMessages) };
  }
  if (action === 'candidateChat') {
    const message = compactText(request.data?.message, 6_000);
    if (!message) throw new HttpsError('invalid-argument', 'Escreva uma mensagem para a IA.');
    const [history, intelligence, strategies] = await Promise.all([
      listMessages(candidateMessages, 18),
      sharedCampaignIntelligence(auth.tenantId, profile, request.data?.start, request.data?.end),
      listStrategies(auth.tenantId),
    ]);
    const strategyKnowledge = strategies.map((strategy: any) => ({
      title: strategy.title,
      objective: strategy.objective,
      context: strategy.context,
      scripts: strategy.scripts,
      selectedPosts: strategy.selectedPosts,
    }));
    const sharedMemory = await sharedConversationMemory(auth.tenantId, strategies);
    const instructions = [
      'Você é o assessor estratégico de comunicação e campanha deste candidato. Responda em português do Brasil.',
      'Use o perfil do candidato, os resultados eleitorais, os dados financeiros, as métricas do Instagram e as estratégias em andamento. Não invente fatos nem trate correlação como causa.',
      'Faça perguntas quando faltar contexto e proponha ações específicas, mensuráveis e compatíveis com a identidade do candidato.',
      `Base compartilhada de Meu Resultado e Estratégias: ${JSON.stringify(intelligence)}.`,
      `Estratégias, contextos, roteiros e posts vinculados: ${JSON.stringify(strategyKnowledge)}.`,
      `Memória compartilhada recente da visão geral e das páginas específicas: ${JSON.stringify(sharedMemory)}.`,
      'Responda a partir do resultado geral do candidato, usando o aprendizado das estratégias específicas sem perder a visão global.',
    ].join('\n');
    const answer = await runStrategist(instructions, [
      ...history.map((item: any) => ({ role: item.role, content: item.content })),
      { role: 'user', content: message },
    ]);
    await storeConversationTurn(candidateMessages, auth.uid, message, answer);
    return { answer, profile };
  }

  throw new HttpsError('invalid-argument', 'Ação estratégica inválida.');
}

export async function handleInstagramAnalytics(request: any) {
  const action = String(request.data?.action || 'status');
  const auth = await tenantAdmin(request.auth?.uid, instagramAccess(action));
  if (auth.policyVersion === 2 && ['beginOauth', 'completeOauth', 'disconnect'].includes(action))
    throw new HttpsError('failed-precondition', 'A conexão do Instagram ainda não está disponível para esta política.');
  if (action === 'status') {
    assertCredentialFirestoreProject(db);
  const snapshot = await db.collection('instagramConnections').doc(auth.tenantId).get();
    if (!snapshot.exists) return { connected: false };
    const data = snapshot.data() as Connection;
    return { connected: true, username: data.username, accountType: data.accountType || '', profilePictureUrl: data.profilePictureUrl || '' };
  }
  if (action === 'beginOauth') {
    const state = randomBytes(24).toString('hex');
    await db.collection('instagramOauthStates').doc(state).set({
      tenantId: auth.tenantId,
      userId: auth.uid,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 10 * 60_000),
    });
    const url = new URL('https://www.instagram.com/oauth/authorize');
    url.searchParams.set('client_id', (await integrationSecretValue(instagramAppId)).trim());
    url.searchParams.set('redirect_uri', callbackUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'instagram_business_basic,instagram_business_manage_insights');
    url.searchParams.set('state', state);
    url.searchParams.set('enable_fb_login', '0');
    url.searchParams.set('force_authentication', '1');
    return { url: url.toString() };
  }
  if (action === 'completeOauth') {
    return completeOauthConnection(
      String(request.data?.state || ''),
      String(request.data?.code || ''),
      auth,
    );
  }
  if (action === 'disconnect') {
    await db.collection('instagramConnections').doc(auth.tenantId).delete();
    return { disconnected: true };
  }
  const connection = await connectionFor(auth.tenantId);
  if (action === 'metrics') return buildMetrics(connection, request.data?.start, request.data?.end);
  if (action === 'analyze') {
    // Resolve outside provider handling: missing/denied credentials remain typed failures.
    const key = (await integrationSecretValue(openAiKey)).trim();
    const metrics = await buildMetrics(connection, request.data?.start, request.data?.end);
    const { response, payload } = await providerResponse('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-5.6-sol',
        store: false,
        input: [{
          role: 'user',
          content: [{ type: 'input_text', text: `Você é um estrategista de comunicação política responsável e analítico. Analise somente os dados agregados do Instagram abaixo. Explique objetivamente: (1) formatos e temas com melhor resultado; (2) padrões de engajamento; (3) três ações práticas para o próximo período; (4) cuidados para não tirar conclusões sem dados suficientes. Não invente métricas nem atributos das pessoas. Dados:\n${JSON.stringify(metrics)}` }],
        }],
      }),
    }, 'A análise do Instagram está indisponível agora. Tente novamente.');
    const text = responseText(payload);
    if (!response.ok || payload?.error || !text) throw new HttpsError('unavailable', 'A análise do Instagram está indisponível agora. Tente novamente.');
    return { analysis: text, metrics };
  }
  throw new HttpsError('invalid-argument', 'Ação inválida.');
}

export const snapshotInstagramAnalytics = onSchedule({
  region,
  schedule: 'every 60 minutes',
  timeZone: 'America/Sao_Paulo',
  secrets: integrationSecretBindings([instagramAppId, instagramAppSecret]),
}, async () => {
  assertCredentialFirestoreProject(db);
  const connections = await db.collection('instagramConnections').get();
  for (const snapshot of connections.docs) {
    const connection = snapshot.data() as Connection;
    try { await requireLegacyMandatoTenant(db,connection.tenantId); }
    catch(error) {if(error instanceof HttpsError&&error.code==='failed-precondition')continue;throw error;}
    try { await snapshotAccount(connection); }
    catch {
      await snapshot.ref.set({ lastError: 'Não foi possível atualizar os dados do Instagram.', lastErrorAt: FieldValue.serverTimestamp() }, { merge: true });
    }
  }
});

/** Internal projection. The caller authorizes the cabinet and Instagram grants before invoking it. */
export async function readMyResultInstagram(tenantId: string, start?: string, end?: string) {
  assertCredentialFirestoreProject(db);
  const snapshot = await db.collection('instagramConnections').doc(tenantId).get();
  if (!snapshot.exists) return { state: 'not_connected' as const };
  const connection = snapshot.data() as Connection;
  if (connection.tenantId !== tenantId || typeof connection.instagramUserId !== 'string' || !connection.instagramUserId ||
      typeof connection.accessToken !== 'string' || !connection.accessToken)
    throw new HttpsError('failed-precondition', 'Conexão do Instagram incompatível com o gabinete.');
  const metrics = await buildMetrics(connection, start, end, true);
  return projectMyResultInstagram(metrics);
}

export function projectMyResultInstagram(metrics: any) {
  const count = (value: unknown) => { if (!Number.isSafeInteger(value) || Number(value) < 0) throw Error('Métrica incompatível.'); return Number(value); };
  const postUrl = (value: unknown) => { try { const url = new URL(String(value)); return url.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(url.hostname) ? url.toString() : null; } catch { return null; } };
  return { state: 'available' as const, period: metrics.period, username: String(metrics.account.username || '').slice(0, 100),
    followers: count(metrics.account.followers), followersGained: metrics.account.followersGained === null ? null : Number.isSafeInteger(metrics.account.followersGained) ? Number(metrics.account.followersGained) : null,
    interactions: count(metrics.totals.likes) + count(metrics.totals.comments), posts: count(metrics.totals.posts), reels: count(metrics.totals.reels),
    likes: count(metrics.totals.likes), comments: count(metrics.totals.comments),
    byType: metrics.byType.map((row: any) => ({ type: String(row.type), count: count(row.count), totalInteractions: count(row.totalInteractions) })),
    topContent: metrics.topContent.slice(0, 5).map((row: any) => ({ id: String(row.id), type: String(row.type), caption: String(row.caption || '').slice(0, 500),
      permalink: postUrl(row.permalink), timestamp: String(row.timestamp || ''), likes: count(row.likes), comments: count(row.comments) })),
    notes: [metrics.notes.interactions, metrics.notes.followers].filter(Boolean).map((note: string) => String(note).slice(0, 500)) };
}

/** C02 callers supply only an authorized aggregate; the provider and credential remain the legacy integration. */
export async function runMyResultAnalyst(instructions: string, messages: Array<{ role: 'user' | 'assistant'; content: string }>) {
  return runStrategist(instructions, messages);
}

export async function myResultInstagramAuthorization(state: string, redirectUri: string) {
  const appId = (await integrationSecretValue(instagramAppId)).trim();
  if (!/^\d+$/.test(appId)) throw new HttpsError('failed-precondition', 'Integração do Instagram não configurada.');
  const url = new URL('https://www.instagram.com/oauth/authorize');
  for (const [key, value] of Object.entries({ client_id: appId, redirect_uri: redirectUri, response_type: 'code', scope: 'instagram_business_basic,instagram_business_manage_insights', state, enable_fb_login: '0', force_authentication: '1' })) url.searchParams.set(key, value);
  return url.toString();
}
