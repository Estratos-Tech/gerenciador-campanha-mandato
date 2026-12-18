import { createHash, randomUUID } from 'node:crypto';
import { matchExpressions, occurrenceIdFor, UNCONFIRMED_ISSUER_WARNING, type MonitorEvent, type MonitorEventKind, type MonitorSource, type MonitorSourceState, type MonitorSourceResponse } from './legislative-monitor-core';
import { collectionWindowEnd, decodeSourceCheckpoint, encodeSourceCheckpoint } from './legislative-monitor-recovery';
import { withOfficialSourceRead } from './official-source-read-context';

type Query = { sourceId: string; start: string; end: string; terms: string[]; cursor?: string; queryId?: string };
type SearchRow = { id: string; kind: MonitorEventKind | 'document-excerpt'; pages?: number[]; pageKind?: 'printed' | 'physical'; observedAt?: string; capturedAt?: string; officialStatus?: string; officialOrgan?: string; issuerConfirmation?: 'unconfirmed'; title: string; date: string; url: string; summary: string; text: string; textTruncated: boolean; matchedTerms: string[]; matchingRepresentation?: 'previous'; contentSha256: string; bodySha256: string; coverageWarnings: string[]; previousTexts: Array<{ text: string; bodySha256: string; truncated: boolean }> };
type Session = { owner: string; query: Query; signature: string; expiresAt: number; state: MonitorSourceState; rows: Map<string, SearchRow>; changed: Set<string>; resources: Map<string, unknown>; controller: AbortController; timer?: ReturnType<typeof setTimeout>; terminal: boolean; status: 'ok' | 'partial' | 'error'; warning?: string; error?: string; checkedAt?: string; retryAfterMs?: number; readProgress?: { enumerated: number; pending: number; unavailable: number }; limited: boolean; observations: number; documents: number };
class SearchError extends Error { constructor(public code: 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'resource-exhausted' | 'cancelled', message: string) { super(message); } }
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const validDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const ttl = 15 * 60_000;
const officialText = (value: unknown) => typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 500) || undefined : undefined;
const capturedInstant = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;
function legislativeFields(sourceId: string, event: MonitorEvent): { officialStatus?: string; officialOrgan?: string } {
  const raw = event.rawPayload as any;
  const detail = raw?.detail || raw?.proposal;
  if (sourceId === 'camara' && String(detail?.id) === event.subjectId) {
    const fields = event.kind === 'movement' ? raw?.movement : detail.statusProposicao;
    return { officialStatus: officialText(fields?.descricaoSituacao), officialOrgan: officialText(fields?.siglaOrgao) };
  }
  if (sourceId === 'senado') {
    if (event.kind === 'proposal' && String(detail?.id) === event.subjectId) return { officialStatus: officialText(detail.situacaoAtual) };
    if (event.kind === 'movement' && String(raw?.processId) === event.subjectId) return { officialOrgan: officialText(raw?.informe?.colegiado?.sigla || raw?.informe?.enteAdministrativo?.sigla) };
  }
  return {};
}

/** Interactive, read-only sessions. Source recovery exists only in bounded process memory. */
export function createOfficialSourceSearch({ sources, sourceUfs = {}, now = () => new Date().toISOString(), idleTimeoutMs = ttl, onRead }: { onRead?: (sourceId: string, response: MonitorSourceResponse) => void; sources: MonitorSource[]; sourceUfs?: Record<string, string>; now?: () => string; idleTimeoutMs?: number }) {
  if (!Number.isSafeInteger(idleTimeoutMs) || idleTimeoutMs < 1 || idleTimeoutMs > ttl) throw Error('Prazo da consulta inválido.');
  const registry = new Map(sources.map(source => [source.id, source]));
  const sessions = new Map<string, Session>();
  const busy = new Set<string>();
  // Opaque cancellation markers prevent a late request from starting after Cancel.
  const cancelled = new Map<string, ReturnType<typeof setTimeout>>();
  function markCancelled(owner: string, cursor: string) {
    const key = JSON.stringify([owner, cursor]);
    clearTimeout(cancelled.get(key));
    if (cancelled.size >= 256 && !cancelled.has(key)) { const first = cancelled.keys().next().value!; clearTimeout(cancelled.get(first)); cancelled.delete(first); }
    const timer = setTimeout(() => cancelled.delete(key), 30000); timer.unref(); cancelled.set(key, timer);
  }
  const timestamp = () => Date.parse(now());
  function discard(cursor: string, session: Session, abort = true) {
    if (sessions.get(cursor) === session) sessions.delete(cursor);
    clearTimeout(session.timer); session.rows.clear(); session.changed.clear(); session.resources.clear(); session.state = {};
    if (abort) session.controller.abort();
  }
  function renew(cursor: string, session: Session) {
    clearTimeout(session.timer); session.expiresAt = timestamp() + idleTimeoutMs;
    session.timer = setTimeout(() => discard(cursor, session), idleTimeoutMs); session.timer.unref();
  }
  function validate(data: any): Query {
    if (!data || !registry.has(data.sourceId) || !validDay(data.start) || !validDay(data.end) || data.start > data.end ||
        data.end > dayFormat.format(new Date(now())) ||
        !Array.isArray(data.terms) || !data.terms.length || data.terms.length > 50 ||
        data.terms.some((term: unknown) => typeof term !== 'string' || !term.trim() || term.length > 100 || /[\u0000-\u001f\u007f]/.test(term)) ||
        data.cursor !== undefined && (typeof data.cursor !== 'string' || !/^[a-f\d-]{36}$/.test(data.cursor)) ||
        data.queryId !== undefined && (typeof data.queryId !== 'string' || !/^[a-f\d-]{36}$/.test(data.queryId)) ||
        data.queryId && data.cursor && data.queryId !== data.cursor) {
      throw new SearchError('invalid-argument', 'Selecione uma fonte, intervalo válido, sem datas futuras, e de 1 a 50 termos.');
    }
    return { sourceId: data.sourceId, start: data.start, end: data.end, terms: [...new Set<string>((data.terms as string[]).map(term => term.trim()))].sort(), ...(data.cursor ? { cursor: data.cursor } : {}), ...(data.queryId ? { queryId: data.queryId } : {}) };
  }
  const signature = (query: Query) => sha(JSON.stringify([query.sourceId, query.start, query.end, query.terms]));
  function get(owner: string, cursor: string) {
    const session = sessions.get(cursor);
    if (!session || session.expiresAt <= timestamp()) {
      if (session) discard(cursor, session);
      throw new SearchError('failed-precondition', 'A sessão de leitura expirou ou a instância reiniciou. Inicie uma nova consulta.');
    }
    if (session.owner !== owner) throw new SearchError('permission-denied', 'A sessão pertence a outro usuário ou cliente.');
    return session;
  }
  function result(cursor: string, session: Session, page?: number) {
    if (page !== undefined && (!Number.isSafeInteger(page) || page < 1 || page > Math.max(1, Math.ceil(session.rows.size / 100)))) throw new SearchError('invalid-argument', 'Página inválida.');
    const canContinue = !session.terminal && !session.limited && session.status !== 'ok' && !!session.state.sourceCheckpoint;
    return { sourceId: session.query.sourceId, status: session.status, checkedAt: session.checkedAt, warning: session.warning, error: session.error,
      rows: page === undefined ? [...session.changed].map(id => session.rows.get(id)!) : [...session.rows.values()].slice((page - 1) * 100, page * 100), page: page || 1, total: session.rows.size, pages: Math.ceil(session.rows.size / 100),
      observationsRead: session.observations, documentsRead: session.documents, retryAfterMs: session.retryAfterMs, readProgress: session.readProgress, queryId: cursor, cursor: canContinue ? cursor : null, canContinue, queryEnded: !canContinue,
      displayLimited: session.limited, coverageCertified: false, mode: 'official-read-only', expiresAt: canContinue ? new Date(session.expiresAt).toISOString() : null };
  }
  return {
    list() {
      const labels: Record<string, string> = { camara: 'Câmara dos Deputados', senado: 'Senado Federal', dou: 'DOU — regular e extra', 'camara-comissoes': 'Comissões da Câmara', 'senado-comissoes': 'Comissões do Senado' };
      return { sources: [...registry.keys()], details: [...registry.keys()].map(id => {
        const uf = sourceUfs[id] || (id.startsWith('executivo-') ? id.slice(-2).toUpperCase() : undefined);
        return { id, ...(uf ? { uf } : {}), label: labels[id] || (uf ? `${id.startsWith('executivo-') ? 'Executivo' : 'Legislativo'} — ${uf}` : id) };
      }), mode: 'official-read-only' };
    },
    async page(owner: string, cursor: string, page: number) { return result(cursor, get(owner, cursor), page); },
    dispose() {
      for (const [cursor, session] of sessions) discard(cursor, session);
      for (const timer of cancelled.values()) clearTimeout(timer);
      cancelled.clear();
    },
    async close(owner: string, cursor: string) {
      if (typeof cursor !== 'string' || !/^[a-f\d-]{36}$/.test(cursor)) throw new SearchError('invalid-argument', 'Identificador de consulta inválido.');
      const session = sessions.get(cursor);
      if (session && session.owner !== owner) throw new SearchError('permission-denied', 'A consulta pertence a outro usuário ou cliente.');
      markCancelled(owner, cursor);
      if (session) discard(cursor, session);
      return { closed: true };
    },
    async query(owner: string, data: unknown) {
      const query = validate(data);
      if (cancelled.has(JSON.stringify([owner, query.cursor || query.queryId]))) throw new SearchError('cancelled', 'Consulta cancelada. Inicie uma nova pesquisa.');
      if (busy.has(owner)) throw new SearchError('resource-exhausted', 'Aguarde a consulta atual deste usuário concluir.');
      if (busy.size >= 2) throw new SearchError('resource-exhausted', 'Duas fontes estão em leitura nesta instância. Aguarde e tente novamente.');
      for (const [id, session] of sessions) if (session.expiresAt <= timestamp()) discard(id, session);
      const cursor = query.cursor || query.queryId || randomUUID();
      if (!query.cursor && sessions.has(cursor)) throw new SearchError('invalid-argument', 'Identificador de consulta já utilizado.');
      let session = query.cursor ? get(owner, cursor) : undefined;
      if (session && session.signature !== signature(query)) throw new SearchError('invalid-argument', 'Os filtros mudaram. Inicie uma nova consulta.');
      if (!session) {
        if (sessions.size >= 24 || [...sessions.values()].filter(value => value.owner === owner).length >= 6) throw new SearchError('resource-exhausted', 'Limite de sessões em memória atingido. Aguarde a expiração.');
        const previousDay = new Date(Date.parse(query.start) - 86_400_000).toISOString().slice(0, 10);
        session = { owner, query, signature: signature(query), expiresAt: timestamp() + idleTimeoutMs, state: { baselineAt: collectionWindowEnd({ now: now(), queryThroughDay: previousDay }) }, rows: new Map(), changed: new Set(), resources: new Map(), controller: new AbortController(), terminal: false, status: 'partial', limited: false, observations: 0, documents: 0 };
        sessions.set(cursor, session);
      }
      renew(cursor, session); session.changed.clear();
      busy.add(owner);
      try {
        const previousCheckpoint = session.state.sourceCheckpoint;
        const state = { ...session.state, ...(session.state.sourceCheckpoint ? { sourceCheckpoint: decodeSourceCheckpoint(session.state.sourceCheckpoint) } : {}) };
        let response;
        let abortListener: (() => void) | undefined;
        try {
          const signal = session.controller.signal;
          response = await withOfficialSourceRead(signal, () => Promise.race([
            registry.get(query.sourceId)!.collect({ state, cursor: state.cursor, now: now(), queryFromDay: query.start, queryThroughDay: query.end, signal }),
            new Promise<never>((_, reject) => { abortListener = () => reject(new SearchError('cancelled', 'Consulta cancelada ou expirada.')); signal.addEventListener('abort', abortListener, { once: true }); }),
          ]), session.resources);
        }
        catch {
          if (session.controller.signal.aborted) throw new SearchError('cancelled', 'Consulta cancelada ou expirada.');
          response = { status: 'error' as const, events: [], error: 'A fonte não respondeu. A consulta foi encerrada sem confirmar ausência.' };
        } finally { if (abortListener) session.controller.signal.removeEventListener('abort', abortListener); }
        onRead?.(query.sourceId, response);
        session.checkedAt = now(); renew(cursor, session);
        session.retryAfterMs = Number.isFinite(response.retryAfterMs) && response.retryAfterMs! > 0 ? Math.min(7 * 86400000, Math.ceil(response.retryAfterMs!)) : undefined;
        session.readProgress = response.readProgress;
        session.status = response.status === 'error' && session.rows.size ? 'partial' : response.status;
        session.terminal = response.status === 'error';
        session.warning = response.warning; session.error = response.error;
        if (response.status !== 'error') {
          // Encode before replacing state. An oversized queue must not discard the previous checkpoint.
          try {
            const checkpoint = response.sourceCheckpoint === '' ? undefined : response.sourceCheckpoint !== undefined ? encodeSourceCheckpoint(response.sourceCheckpoint) : session.state.sourceCheckpoint;
            if (response.sourceCheckpoint === '') delete session.state.sourceCheckpoint;
            session.state = { ...session.state, ...(checkpoint ? { sourceCheckpoint: checkpoint } : {}),
              ...(response.status === 'ok' && response.nextCursor !== undefined ? { cursor: response.nextCursor } : {}) };
          } catch { session.status = 'partial'; session.error = 'Checkpoint acima do orçamento; progresso anterior preservado.'; }
        }
        session.observations = response.events.length;
        session.documents = response.documentExcerpts?.length || 0;
        let unverified = false;
        for (const event of response.events) {
          const time = Date.parse(event.occurredAt || '');
          const day = validDay(event.occurredOn) ? event.occurredOn : Number.isFinite(time) ? dayFormat.format(new Date(time)) : undefined;
          if (!day) { unverified = true; continue; }
          if (day < query.start || day > query.end) continue;
          const matches = matchExpressions(query.terms, [event.title, event.summary, event.body, event.content]);
          const id = occurrenceIdFor({ sourceId: query.sourceId, subjectId: event.subjectId, sourceEventId: event.sourceEventId });
          let url: URL;
          try { url = new URL(event.url); } catch { unverified = true; continue; }
          if (url.protocol !== 'https:' || url.port || url.username || url.password || !/(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname)) { unverified = true; continue; }
          const text = String(event.body || event.content || event.summary || '');
          const bodySha256 = sha(text);
          const coverageWarnings = [...new Set([...(event.coverageWarnings || []), ...(event.issuerConfirmation === 'unconfirmed' ? [UNCONFIRMED_ISSUER_WARNING] : [])])];
          const previous = session.rows.get(id);
          const fields = legislativeFields(query.sourceId, event);
          if (previous && previous.issuerConfirmation !== event.issuerConfirmation) {
            if (event.issuerConfirmation === 'unconfirmed') previous.issuerConfirmation = 'unconfirmed';
            else { delete previous.issuerConfirmation; previous.coverageWarnings = previous.coverageWarnings.filter(value => value !== UNCONFIRMED_ISSUER_WARNING); }
            session.changed.add(id);
          }
          if (!matches.length) {
            if (previous && previous.matchingRepresentation !== 'previous') {
              previous.matchingRepresentation = 'previous'; session.changed.add(id);
            }
            continue;
          }
          if (previous) {
            const before = JSON.stringify([previous.matchedTerms, previous.coverageWarnings, previous.bodySha256, previous.matchingRepresentation, previous.officialStatus, previous.officialOrgan]);
            delete previous.matchingRepresentation;
            previous.matchedTerms = [...new Set([...previous.matchedTerms, ...matches])];
            previous.coverageWarnings = [...new Set([...previous.coverageWarnings, ...coverageWarnings])];
            previous.officialStatus = fields.officialStatus; previous.officialOrgan = fields.officialOrgan;
            if (previous.bodySha256 !== bodySha256) {
              previous.previousTexts = [...previous.previousTexts, { text: previous.text.slice(0, 1000), bodySha256: previous.bodySha256, truncated: previous.textTruncated || previous.text.length > 1000 }].slice(-3);
              previous.text = text.slice(0, 4000); previous.textTruncated = text.length > 4000;
              previous.bodySha256 = bodySha256; previous.contentSha256 = event.evidence?.contentSha256 || bodySha256;
            }
            if (before !== JSON.stringify([previous.matchedTerms, previous.coverageWarnings, previous.bodySha256, previous.matchingRepresentation, previous.officialStatus, previous.officialOrgan])) {
              previous.observedAt = session.checkedAt; previous.capturedAt = capturedInstant(event.evidence?.capturedAt); session.changed.add(id);
            }
            continue;
          }
          if (session.rows.size >= 2000) { session.limited = true; session.status = 'partial'; session.warning = 'Limite de 2.000 resultados da sessão atingido. Restrinja o período ou os termos; esta consulta não certifica cobertura integral.'; continue; }
          session.rows.set(id, { id, kind: event.kind, ...fields, observedAt: session.checkedAt, capturedAt: capturedInstant(event.evidence?.capturedAt), ...(event.issuerConfirmation === 'unconfirmed' ? { issuerConfirmation: 'unconfirmed' as const } : {}), title: event.title, date: day, url: url.href, summary: String(event.summary || '').slice(0, 800),
            text: text.slice(0, 4000), textTruncated: text.length > 4000, matchedTerms: matches,
            contentSha256: event.evidence?.contentSha256 || bodySha256, bodySha256, previousTexts: [], coverageWarnings });
          session.changed.add(id);
        }
        for (const document of response.documentExcerpts || []) {
          if (!document || typeof document.sourceDocumentId !== 'string' || !document.sourceDocumentId.trim() || document.sourceDocumentId.length > 500 ||
              !validDay(document.publishedOn) || !['printed', 'physical'].includes(document.pageKind) || typeof document.capturedAt !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(document.capturedAt) || !Number.isFinite(Date.parse(document.capturedAt)) || !Array.isArray(document.pages) || !document.pages.length || document.pages.length > 2000 ||
              document.pages.some(page => !Number.isSafeInteger(page) || page < 1) || !/^[a-f\d]{64}$/i.test(document.contentSha256 || '') ||
              typeof document.text !== 'string' || !document.text.trim()) { unverified = true; continue; }
          if (document.publishedOn < query.start || document.publishedOn > query.end) continue;
          let url: URL;
          try { url = new URL(document.url); } catch { unverified = true; continue; }
          if (url.protocol !== 'https:' || url.port || url.username || url.password || !/(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname)) { unverified = true; continue; }
          const matches = matchExpressions(query.terms, [document.title, document.text]);
          const id = sha(JSON.stringify(['official-document-excerpt-v1', query.sourceId, document.sourceDocumentId]));
          const previous = session.rows.get(id);
          const bodySha256 = sha(document.text);
          if (!matches.length) {
            if (previous && previous.matchingRepresentation !== 'previous') { previous.matchingRepresentation = 'previous'; session.changed.add(id); }
            continue;
          }
          if (!previous && session.rows.size >= 2000) { session.limited = true; session.status = 'partial'; session.warning = 'Limite de 2.000 resultados da sessão atingido. Restrinja o período ou os termos; esta consulta não certifica cobertura integral.'; continue; }
          const row: SearchRow = { id, kind: 'document-excerpt', pageKind: document.pageKind, capturedAt: document.capturedAt, pages: [...new Set(document.pages)].sort((a, b) => a - b),
            ...(document.issuerConfirmation === 'unconfirmed' ? { issuerConfirmation: 'unconfirmed' as const } : {}),
            title: document.title || 'Trecho de documento oficial', date: document.publishedOn, url: url.href, summary: '',
            text: document.text.slice(0, 4000), textTruncated: document.text.length > 4000,
            matchedTerms: [...new Set([...(previous?.matchedTerms || []), ...matches])], contentSha256: document.contentSha256, bodySha256,
            coverageWarnings: [...new Set(['Trecho documental: não constitui ato individual validado; a data exibida é a da publicação.', ...(document.warnings || [])])],
            previousTexts: previous?.previousTexts || [] };
          if (previous && previous.bodySha256 !== bodySha256) row.previousTexts = [...previous.previousTexts, { text: previous.text.slice(0, 1000), bodySha256: previous.bodySha256, truncated: previous.textTruncated || previous.text.length > 1000 }].slice(-3);
          if (JSON.stringify(previous) !== JSON.stringify(row)) { session.rows.set(id, row); session.changed.add(id); }
          session.status = session.status === 'error' ? 'error' : 'partial';
        }
        if (unverified) { session.status = session.status === 'error' ? 'error' : 'partial'; session.warning = [session.warning, 'Eventos ou trechos sem data, páginas ou identidade de origem verificável foram omitidos; cobertura parcial.'].filter(Boolean).join(' '); }
        if ([...session.rows.values()].some(row => row.kind !== 'document-excerpt' && row.issuerConfirmation === 'unconfirmed')) {
          session.status = session.status === 'error' ? 'error' : 'partial';
          session.warning = [session.warning, UNCONFIRMED_ISSUER_WARNING].filter(Boolean).join(' ');
        }
        if (session.status === 'error' && session.rows.size) session.status = 'partial';
        if (previousCheckpoint && previousCheckpoint === session.state.sourceCheckpoint && !session.changed.size && !session.retryAfterMs) {
          session.terminal = true;
          session.warning = [session.warning, 'A fonte não avançou. A consulta foi encerrada com cobertura parcial; uma nova tentativa consultará a fonte novamente.'].filter(Boolean).join(' ');
        }
        const output = result(cursor, session);
        if (output.queryEnded) discard(cursor, session, false);
        return output;
      } catch (error) { discard(cursor, session); throw error; }
      finally { busy.delete(owner); }
    },
  };
}
