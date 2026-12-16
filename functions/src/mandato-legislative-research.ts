import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { authorInput, officialUrl, topicInput, type Evidence } from './legislative-research-core';
import { researchTopic, analyzeLegislativeResearch } from './legislative-research';

type Input = { version: 1; action: 'history' | 'get' | 'search' | 'analyze'; searchId?: string; topic?: string; author?: string };
const invalid = (): never => { throw new HttpsError('invalid-argument', 'Pesquisa legislativa inválida.'); };
const corrupt = (): never => { throw new HttpsError('data-loss', 'Pesquisa salva com formato inválido.'); };
const string = (value: unknown, max: number) => typeof value === 'string' && value.length <= max ? value : corrupt();
const sourceUrl = (value: unknown) => officialUrl(string(value, 2048)) || corrupt();
const list = (value: unknown, max: number): Record<string, unknown>[] =>
  Array.isArray(value) && value.length <= max && value.every(item => item && typeof item === 'object' && !Array.isArray(item)) ? value : corrupt();

export function parseMandatoLegislativeResearchInput(value: unknown): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const row = value as Record<string, unknown>;
  if (row.version !== 1 || !['history', 'get', 'search', 'analyze'].includes(String(row.action))) invalid();
  const fields = row.action === 'get' || row.action === 'analyze' ? ['version', 'action', 'searchId'] :
    row.action === 'search' ? ['version', 'action', 'topic', 'author'] : ['version', 'action'];
  if (Object.keys(row).some(key => !fields.includes(key))) invalid();
  if ((row.action === 'get' || row.action === 'analyze') && (typeof row.searchId !== 'string' || !/^[\w-]{1,100}$/.test(row.searchId))) invalid();
  if (row.action === 'search') {
    try {
      const topic = row.topic === undefined || row.topic === '' ? undefined : topicInput(row.topic);
      const author = row.author === undefined || row.author === '' ? undefined : authorInput(row.author);
      if (!topic && !author) invalid();
      return { version: 1, action: 'search', ...(topic ? { topic } : {}), ...(author ? { author } : {}) };
    }
    catch { invalid(); }
  }
  return row as Input;
}

function projectSearch(id: string, row: FirebaseFirestore.DocumentData) {
  const evidence: Evidence[] = list(row.rows, 700).map(item => ({
    id: string(item.id, 120), source: string(item.source, 100), kind: item.kind === 'projeto' || item.kind === 'norma' ? item.kind : corrupt(),
    title: string(item.title, 500), summary: string(item.summary, 10000), status: string(item.status, 500),
    url: sourceUrl(item.url), ...(item.documentUrl === undefined ? {} : { documentUrl: sourceUrl(item.documentUrl) }),
    ...(item.author === undefined ? {} : { author: string(item.author, 500) }),
  }));
  const sources = list(row.sources, 10).map(item => ({ source: string(item.source, 100),
    status: string(item.status, 30), message: string(item.message, 1000), url: sourceUrl(item.url) }));
  let analysis: unknown;
  if (row.analysis !== undefined) {
    const value = row.analysis;
    if (!value || typeof value !== 'object' || Array.isArray(value)) corrupt();
    const ideas = list(value.ideas, 5).map(item => ({ title: string(item.title, 6000), gap: string(item.gap, 6000),
      proposal: string(item.proposal, 6000), differences: string(item.differences, 6000), review: string(item.review, 6000),
      evidenceIds: Array.isArray(item.evidenceIds) && item.evidenceIds.length <= 60 &&
        item.evidenceIds.every(id => typeof id === 'string' && evidence.some(row => row.id === id)) ? item.evidenceIds : corrupt() }));
    analysis = { ideas, analyzedAt: string(value.analyzedAt, 40), evidenceCount:
      Number.isSafeInteger(value.evidenceCount) && value.evidenceCount >= 0 && value.evidenceCount <= 60 ? value.evidenceCount : corrupt() };
  }
  return { id, topic: string(row.topic, 150), ...(row.author === undefined ? {} : { author: string(row.author, 120) }), checkedAt: string(row.checkedAt, 40),
    limits: string(row.limits, 2000), rows: evidence, sources, ...(analysis ? { analysis } : {}) };
}

export async function handleMandatoLegislativeResearch(db: Firestore, uid: string | undefined, value: unknown, enabled = false,
  search = researchTopic, analyze = analyzeLegislativeResearch) {
  if (!enabled) throw new HttpsError('failed-precondition', 'Pesquisa legislativa indisponível.', { reason: 'POLICY_UNAVAILABLE' });
  const input = parseMandatoLegislativeResearchInput(value);
  if (!uid) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  const actions = input.action === 'analyze' ? ['legislativo.pesquisa.read', 'legislativo.pesquisa.analyze'] : ['legislativo.pesquisa.read'];
  async function check(tx: FirebaseFirestore.Transaction) {
    const context = await readMandatoAuthorization(db, tx, uid!);
    if (context.actor.policyVersion !== 2) throw new HttpsError('permission-denied', 'Operação indisponível para este vínculo.');
    for (const action of actions) assertMandatoOperationalAction(context.actor, action, context.tenantId);
    return context.tenantId;
  }
  async function authorize() {
    try {
      return await db.runTransaction(check, { readOnly: true });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  const tenantId = await authorize();
  const root = db.collection('legislativeResearchClients').doc(tenantId);
  const collection = root.collection('searches');
  async function reserve(key: 'lastRequest' | 'lastAnalysisRequest') {
    try {
      await db.runTransaction(async tx => {
        if (await check(tx) !== tenantId) throw new HttpsError('permission-denied', 'Cliente alterado.');
        const previous = (await tx.get(root)).get(key);
        if (typeof previous === 'number' && Date.now() - previous < 10000)
          throw new HttpsError('resource-exhausted', 'Aguarde 10 segundos entre solicitações.');
        tx.set(root, { [key]: Date.now() }, { merge: true });
      });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  if (input.action === 'history') {
    const history = await collection.orderBy('createdAt', 'desc').limit(15).get();
    if (await authorize() !== tenantId) throw new HttpsError('permission-denied', 'Cliente alterado.');
    return { history: history.docs.map(doc => ({ id: doc.id, topic: string(doc.get('topic'), 150),
      ...(doc.get('author') === undefined ? {} : { author: string(doc.get('author'), 120) }),
      checkedAt: string(doc.get('checkedAt'), 40), analyzed: !!doc.get('analysis') })) };
  }
  if (input.action === 'search') {
    await reserve('lastRequest');
    const result = await search(input.topic, input.author);
    if (result.sources.slice(0, 2).every(source => source.status === 'error'))
      throw new HttpsError('unavailable', 'Câmara e Senado indisponíveis. Tente novamente.');
    const ref = collection.doc();
    const projected = projectSearch(ref.id, result);
    try {
      await db.runTransaction(async tx => {
        if (await check(tx) !== tenantId) throw new HttpsError('permission-denied', 'Cliente alterado.');
        tx.create(ref, { ...result, createdAt: Timestamp.now(), createdBy: uid });
      });
    } catch (error) { mandatoAuthorizationError(error); }
    return projected;
  }
  if (input.action === 'analyze') {
    const ref = collection.doc(input.searchId!);
    const snapshot = await ref.get();
    if (await authorize() !== tenantId) throw new HttpsError('permission-denied', 'Cliente alterado.');
    if (!snapshot.exists) throw new HttpsError('not-found', 'Pesquisa não encontrada neste cliente.');
    const original = projectSearch(snapshot.id, snapshot.data()!);
    if (!original.rows.length) throw new HttpsError('failed-precondition', 'Sem documentos para fundamentar a análise.');
    await reserve('lastAnalysisRequest');
    const analysis = await analyze(original);
    const projected = projectSearch(snapshot.id, { ...snapshot.data(), analysis });
    try {
      await db.runTransaction(async tx => {
        if (await check(tx) !== tenantId) throw new HttpsError('permission-denied', 'Cliente alterado.');
        const current = await tx.get(ref);
        if (!current.exists || !current.updateTime?.isEqual(snapshot.updateTime!))
          throw new HttpsError('aborted', 'Pesquisa alterada durante a análise. Consulte novamente.');
        tx.update(ref, { analysis });
      });
    } catch (error) { mandatoAuthorizationError(error); }
    return projected;
  }
  const snapshot = await collection.doc(input.searchId!).get();
  if (await authorize() !== tenantId) throw new HttpsError('permission-denied', 'Cliente alterado.');
  if (!snapshot.exists) throw new HttpsError('not-found', 'Pesquisa não encontrada neste cliente.');
  return projectSearch(snapshot.id, snapshot.data()!);
}
