import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from '../mandato-authorization';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { createResearchSources } from './official-source-runtime';
import { createOfficialSourceSearch } from './official-source-search';
import { prepareWebNewsQuery, webNewsQuery } from './mandate-web-news';
import { searchLegislativePropositions, readLegislativeProposition } from './legislative-tracking';
if (!getApps().length) initializeApp();
const runtime = createResearchSources();
const service = createOfficialSourceSearch(runtime);
const actions = new Set(['officialSources', 'officialSearch', 'officialPage', 'officialClose', 'topicNews', 'propositionSearch', 'propositionDetail']);
const newsBusy = new Set<string>();
const trackingBusy = new Set<string>();
export const isOfficialSourceResearch = (action: unknown) => typeof action === 'string' && actions.has(action);

async function authorize(request: CallableRequest) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  let tenantId: string;
  try {
    tenantId = await getFirestore().runTransaction(async tx => {
      const context = await readMandatoAuthorization(getFirestore(), tx, request.auth!.uid);
      if (context.actor.policyVersion !== 2 || context.tenantId !== request.data?.tenantId)
        throw new HttpsError('permission-denied', 'Gabinete inválido para esta consulta.');
      const action = request.data?.researchAction === 'topicNews' ? 'legislativo.monitores.manage'
        : ['propositionSearch', 'propositionDetail'].includes(request.data?.researchAction)
          ? 'legislativo.proposicoes.read' : 'legislativo.pesquisa.read';
      assertMandatoOperationalAction(context.actor, action, context.tenantId);
      return context.tenantId;
    }, { readOnly: true });
  } catch (error) { mandatoAuthorizationError(error); }
  return `${tenantId}:${request.auth.uid}`;
}

/** Existing authenticated research Callable; authentication reads are the only database operations. */
export async function handleOfficialSourceResearch(request: CallableRequest, search = service, fetchNews = webNewsQuery,
  tracking = { search: searchLegislativePropositions, detail: readLegislativeProposition }) {
  const data = request.data || {};
  // Releasing one's own query does not grant access to source data, even after revocation.
  if (data.researchAction === 'officialClose') {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no sistema.');
    if (typeof data.tenantId !== 'string' || !/^[-\w]{1,100}$/.test(data.tenantId)) throw new HttpsError('invalid-argument', 'Cliente inválido.');
    try { return await search.close(`${data.tenantId}:${request.auth.uid}`, data.cursor); }
    catch (error) {
      const code = (error as { code?: string }).code;
      throw new HttpsError(code === 'permission-denied' ? code : 'invalid-argument', 'Não foi possível descartar esta consulta.');
    }
  }
  const owner = await authorize(request);
  if (!isOfficialSourceResearch(data.researchAction)) throw new HttpsError('invalid-argument', 'Operação de leitura desconhecida.');
  try {
    if (data.researchAction === 'propositionSearch' || data.researchAction === 'propositionDetail') {
      if (trackingBusy.has(owner) || trackingBusy.size >= 4) throw new HttpsError('resource-exhausted', 'Aguarde a leitura legislativa em andamento e tente novamente.');
      trackingBusy.add(owner);
      try {
        const result = await (data.researchAction === 'propositionSearch' ? tracking.search(data) : tracking.detail(data));
        await authorize(request);
        return result;
      } finally { trackingBusy.delete(owner); }
    }
    if (data.researchAction === 'topicNews') {
      const input = { start: data.start, end: data.end, identity: { name: data.topic } };
      prepareWebNewsQuery(input);
      if (data.end > new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())) throw new HttpsError('invalid-argument', 'Não selecione datas futuras.');
      if (newsBusy.has(owner)) throw new HttpsError('resource-exhausted', 'Aguarde a consulta de notícias em andamento.');
      newsBusy.add(owner);
      try { const result = await fetchNews(input); await authorize(request); return { ...result, fromCache: false, stale: false, nextRefreshAt: '', mode: 'topic-news-read-only' }; }
      finally { newsBusy.delete(owner); }
    }
    const result = data.researchAction === 'officialSources' ? search.list()
      : data.researchAction === 'officialPage' ? await search.page(owner, data.cursor, data.page)
        : await search.query(owner, data);
    // A revoked profile or paused tenant cannot receive an in-flight result.
    try { await authorize(request); }
    catch (error) { if ('queryId' in result && typeof result.queryId === 'string') await search.close(owner, result.queryId); throw error; }
    return result;
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    const code = (error as { code?: string }).code;
    if (['invalid-argument', 'permission-denied', 'failed-precondition', 'resource-exhausted', 'cancelled', 'not-found'].includes(code || '')) {
      throw new HttpsError(code as 'invalid-argument', (error as Error).message);
    }
    throw new HttpsError('unavailable', 'Não foi possível concluir a leitura da fonte oficial.');
  }
}
