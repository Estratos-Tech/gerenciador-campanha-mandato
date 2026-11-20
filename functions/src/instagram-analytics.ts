import { applicationOrigin } from './runtime-environment';
import { randomBytes } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';

if (!getApps().length) initializeApp();
const db = getFirestore();
const region = 'southamerica-east1';
const callbackUrl = () => `${applicationOrigin()}/configuracoes`;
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

async function tenantAdmin(uid?: string) {
  if (!uid) throw new HttpsError('unauthenticated', 'Entre novamente para continuar.');
  const snapshot = await db.collection('users').doc(uid).get();
  const profile = snapshot.data();
  if (!profile?.active || profile.role !== 'admin')
    throw new HttpsError('permission-denied', 'Somente o administrador da campanha pode conectar o Instagram.');
  return { uid, tenantId: String(profile.tenantId || 'ulissis-lima-2026') };
}

async function graphGet(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL(`https://graph.instagram.com/${graphVersion}/${path.replace(/^\//, '')}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('access_token', token);
  let response = await fetch(url);
  let payload: any = await response.json().catch(() => ({}));
  if (
    path.replace(/^\//, '') === 'me' &&
    !response.ok &&
    /unsupported request - method type: get/i.test(String(payload?.error?.message || ''))
  ) {
    const form = new URLSearchParams({ ...params, access_token: token });
    response = await fetch(`https://graph.instagram.com/${graphVersion}/me`, {
      method: 'POST',
      body: form,
    });
    payload = await response.json().catch(() => ({}));
  }
  if (!response.ok || payload?.error)
    throw new Error(payload?.error?.message || `Instagram respondeu ${response.status}.`);
  return payload;
}

async function connectionFor(tenantId: string) {
  const snapshot = await db.collection('instagramConnections').doc(tenantId).get();
  if (!snapshot.exists)
    throw new HttpsError('failed-precondition', 'Conecte uma conta profissional do Instagram primeiro.');
  return snapshot.data() as Connection;
}

async function completeOauthConnection(state: string, code: string, auth: { uid: string; tenantId: string }) {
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
  const form = new URLSearchParams({
    client_id: instagramAppId.value().trim(),
    client_secret: instagramAppSecret.value().trim(),
    grant_type: 'authorization_code',
    redirect_uri: callbackUrl(),
    code,
  });
  const shortResponse = await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form });
  const short: any = await shortResponse.json();
  if (!shortResponse.ok || !short.access_token)
    throw new HttpsError('unavailable', `Token inicial: ${short?.error_message || 'A Meta não concluiu a autorização.'}`);
  const exchangeForm = new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: instagramAppSecret.value().trim(),
    access_token: short.access_token,
  });
  const exchangeUrl = new URL('https://graph.instagram.com/access_token');
  for (const [key, value] of exchangeForm.entries()) exchangeUrl.searchParams.set(key, value);
  let longResponse = await fetch(exchangeUrl);
  let long: any = await longResponse.json().catch(() => ({}));
  if (!longResponse.ok || !long.access_token) {
    longResponse = await fetch('https://graph.instagram.com/access_token', {
      method: 'POST',
      body: exchangeForm,
    });
    long = await longResponse.json().catch(() => ({}));
  }
  const accessToken = longResponse.ok && long.access_token ? long.access_token : short.access_token;
  const tokenKind: Connection['tokenKind'] = longResponse.ok && long.access_token ? 'long' : 'short';
  let profile: any;
  try {
    profile = await graphGet('me', accessToken, { fields: 'id,username,account_type' });
  } catch (error) {
    throw new HttpsError('unavailable', `Perfil do Instagram: ${error instanceof Error ? error.message : String(error)}`);
  }
  const connection: Connection = {
    tenantId: auth.tenantId,
    accessToken,
    instagramUserId: String(profile.user_id || profile.id || short.user_id),
    username: String(profile.username || ''),
    accountType: String(profile.account_type || ''),
    profilePictureUrl: String(profile.profile_picture_url || ''),
    expiresAt: Timestamp.fromMillis(Date.now() + Number(long.expires_in || short.expires_in || 3_600) * 1000),
    tokenKind,
  };
  await db.collection('instagramConnections').doc(connection.tenantId).set({
    ...connection,
    connectedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await stateRef.delete();
  await snapshotAccount(connection).catch(async (error) => {
    await db.collection('instagramConnections').doc(connection.tenantId).set({
      lastError: error instanceof Error ? error.message : String(error),
      lastErrorAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  return { connected: true, username: connection.username };
}

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

async function snapshotAccount(connection: Connection) {
  const profile = await graphGet('me', connection.accessToken, {
    fields: 'id,user_id,username,account_type,media_count,followers_count,profile_picture_url',
  });
  const today = isoDay(new Date());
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
      const response = await fetch(url!);
      payload = await response.json();
      if (!response.ok || payload?.error) throw new Error(payload?.error?.message || 'Falha ao paginar publicações.');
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
    if (values.length)
      return values.reduce((sum: number, item: any) => sum + Number(item.value || 0), 0);
  } catch {}

  const snapshots = await db.collection('instagramFollowerSnapshots')
    .where('tenantId', '==', connection.tenantId)
    .where('date', '>=', isoDay(since))
    .where('date', '<=', isoDay(until))
    .orderBy('date')
    .get();
  if (snapshots.size < 2) return null;
  const first = Number(snapshots.docs[0].data().followers || 0);
  const last = Number(snapshots.docs[snapshots.size - 1].data().followers || 0);
  return last - first;
}

async function buildMetrics(connection: Connection, startValue: unknown, endValue: unknown) {
  const end = new Date(`${String(endValue || isoDay(new Date()))}T23:59:59.999Z`);
  const defaultStart = new Date(end);
  defaultStart.setUTCDate(defaultStart.getUTCDate() - 29);
  const since = new Date(`${String(startValue || isoDay(defaultStart))}T00:00:00.000Z`);
  if (!Number.isFinite(since.valueOf()) || !Number.isFinite(end.valueOf()) || since > end)
    throw new HttpsError('invalid-argument', 'Informe um período válido.');
  if ((end.getTime() - since.getTime()) / 86_400_000 > 90)
    throw new HttpsError('invalid-argument', 'O período máximo por consulta é de 90 dias.');

  const [profile, media, storiesSnapshot] = await Promise.all([
    snapshotAccount(connection),
    listMedia(connection, since, end),
    db.collection('instagramStoryMedia')
      .where('tenantId', '==', connection.tenantId)
      .where('timestamp', '>=', since.toISOString())
      .where('timestamp', '<=', end.toISOString())
      .get(),
  ]);
  const gained = await followerGain(connection, since, end);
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

function localStrategicAnalysis(metrics: any) {
  const formats = [...(metrics.byType || [])]
    .filter((item: any) => Number(item.count || 0) > 0)
    .sort((a: any, b: any) => Number(b.averageInteractions || 0) - Number(a.averageInteractions || 0));
  const best = formats[0];
  const runnerUp = formats[1];
  const top = metrics.topContent?.[0];
  const interactions = Number(metrics.totals?.likes || 0) + Number(metrics.totals?.comments || 0);
  const published = Number(metrics.totals?.posts || 0) + Number(metrics.totals?.reels || 0);
  const followerText = metrics.account?.followersGained === null
    ? 'Ainda não há dois registros de seguidores no período para medir a evolução com segurança.'
    : `A variação líquida foi de ${Number(metrics.account?.followersGained || 0).toLocaleString('pt-BR')} seguidores.`;
  const formatText = best
    ? `${best.type} liderou o desempenho, com média de ${Number(best.averageInteractions || 0).toLocaleString('pt-BR')} interações considerando todos os conteúdos do formato no período${runnerUp ? `; ${runnerUp.type} veio em seguida, com média de ${Number(runnerUp.averageInteractions || 0).toLocaleString('pt-BR')}` : ''}.`
    : 'Ainda não há conteúdo suficiente no período para comparar formatos.';
  const topText = top
    ? `O conteúdo de maior resultado foi um ${String(top.type).toLowerCase()}, com ${Number(top.likes || 0).toLocaleString('pt-BR')} curtidas e ${Number(top.comments || 0).toLocaleString('pt-BR')} comentários.`
    : 'Não houve conteúdo publicado no período selecionado.';

  return [
    'Resumo do período',
    `${published.toLocaleString('pt-BR')} publicações geraram ${interactions.toLocaleString('pt-BR')} interações (${Number(metrics.totals?.likes || 0).toLocaleString('pt-BR')} curtidas e ${Number(metrics.totals?.comments || 0).toLocaleString('pt-BR')} comentários). ${followerText}`,
    '',
    'Formatos e conteúdos com melhor resultado',
    `${formatText} ${topText}`,
    '',
    'Ações recomendadas',
    `1. Priorize ${best?.type ? String(best.type).toLowerCase() + 's' : 'os formatos que já demonstraram melhor resposta'} e reutilize a estrutura dos conteúdos líderes sem repetir a mensagem integralmente.`,
    '2. Transforme os temas que mais geraram comentários em uma sequência de conteúdos curtos, com chamada clara para compartilhar e responder.',
    '3. Compare semanalmente alcance, interações e ganho de seguidores; mantenha o formato vencedor e teste uma variável por vez.',
    '',
    'Cuidados de interpretação',
    'As médias consideram apenas os dados disponíveis neste período. Curtidas e comentários não medem, sozinhos, intenção de voto, e stories só entram no histórico a partir da conexão da conta.',
  ].join('\n');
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
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${openAiKey.value().trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-5.6-sol',
      store: false,
      instructions,
      input: messages.map((message) => ({
        role: message.role,
        content: compactText(message.content, 10_000),
      })),
    }),
  });
  const payload: any = await response.json();
  const text = responseText(payload);
  if (!response.ok || !text)
    throw new HttpsError('unavailable', payload?.error?.message || 'A IA não conseguiu concluir esta análise agora.');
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
  try {
    const connection = await connectionFor(tenantId);
    const end = new Date();
    const since = new Date(end);
    since.setUTCDate(since.getUTCDate() - 89);
    const media = await listMedia(connection, since, end);
    return media
      .map(publicPost)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 100);
  } catch {
    return [];
  }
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
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${openAiKey.value().trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_SEARCH_MODEL || 'gpt-5.5',
      store: false,
      tools: [{ type: 'web_search', external_web_access: true }],
      tool_choice: 'required',
      include: ['web_search_call.action.sources'],
      instructions,
      input: [{ role: 'user', content: [{ type: 'input_text', text: query }] }],
    }),
  });
  const payload: any = await response.json();
  const text = responseText(payload);
  if (!response.ok || !text)
    throw new HttpsError('unavailable', payload?.error?.message || 'A pesquisa de conteúdos recentes não pôde ser concluída agora.');
  return text;
}

export async function handleCampaignStrategy(request: any) {
  const auth = await tenantAdmin(request.auth?.uid);
  const action = String(request.data?.action || 'bootstrap');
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
    const [messages, posts] = await Promise.all([
      listMessages(reference.collection('messages'), 40),
      recentPosts(auth.tenantId),
    ]);
    return { messages, posts };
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
  const auth = await tenantAdmin(request.auth?.uid);
  const action = String(request.data?.action || 'status');
  if (action === 'status') {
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
    url.searchParams.set('client_id', instagramAppId.value().trim());
    url.searchParams.set('redirect_uri', callbackUrl());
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
    const metrics = await buildMetrics(connection, request.data?.start, request.data?.end);
    try {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openAiKey.value().trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-5.6-sol',
          store: false,
          input: [{
            role: 'user',
            content: [{ type: 'input_text', text: `Você é um estrategista de comunicação política responsável e analítico. Analise somente os dados agregados do Instagram abaixo. Explique objetivamente: (1) formatos e temas com melhor resultado; (2) padrões de engajamento; (3) três ações práticas para o próximo período; (4) cuidados para não tirar conclusões sem dados suficientes. Não invente métricas nem atributos das pessoas. Dados:\n${JSON.stringify(metrics)}` }],
          }],
        }),
      });
      const payload: any = await response.json();
      if (response.ok) {
        const text = (payload.output || []).flatMap((item: any) => item.content || []).find((item: any) => item.type === 'output_text')?.text || '';
        if (text) return { analysis: text, metrics };
      }
    } catch {}
    return { analysis: localStrategicAnalysis(metrics), metrics };
  }
  throw new HttpsError('invalid-argument', 'Ação inválida.');
}

export const snapshotInstagramAnalytics = onSchedule({
  region,
  schedule: 'every 60 minutes',
  timeZone: 'America/Sao_Paulo',
  secrets: [instagramAppId, instagramAppSecret],
}, async () => {
  const connections = await db.collection('instagramConnections').get();
  for (const snapshot of connections.docs) {
    const connection = snapshot.data() as Connection;
    try { await snapshotAccount(connection); }
    catch (error) {
      await snapshot.ref.set({ lastError: error instanceof Error ? error.message : String(error), lastErrorAt: FieldValue.serverTimestamp() }, { merge: true });
    }
  }
});
