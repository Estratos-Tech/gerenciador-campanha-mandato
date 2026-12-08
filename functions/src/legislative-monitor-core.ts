import { createHash } from 'node:crypto';

export type MonitorEventKind = 'proposal' | 'movement' | 'publication';
export type MonitorSourceStatus = 'ok' | 'partial' | 'error';
export const UNCONFIRMED_ISSUER_WARNING = 'Órgão ainda não confirmado; este ato não comprova vínculo com o Executivo.';

/** Query-only excerpt; never an individually validated act or notifiable event. */
export type OfficialSourceDocument = {
  sourceDocumentId: string;
  title: string;
  publishedOn: string;
  url: string;
  text: string;
  contentSha256: string;
  pages: number[];
  pageKind: 'printed' | 'physical';
  capturedAt: string;
  issuerConfirmation?: 'unconfirmed';
  warnings: string[];
};

/** Evidence of a source document, never an act or a notifiable occurrence. */
export type MonitorSourceDocument = {
  id: string;
  kind: 'edition-catalog' | 'edition-page' | 'act-attachment';
  sourceUrl: string;
  capturedAt: string;
  contentType: string;
  contentSha256: string;
  rawContentBase64: string;
  metadata: Record<string, unknown>;
};

export type MonitorEvent = {
  sourceEventId: string;
  subjectId: string;
  kind: MonitorEventKind;
  /** Official publication whose issuing institution has not been verified. Never implies Executive scope. */
  issuerConfirmation?: 'unconfirmed';
  title: string;
  url: string;
  summary?: string;
  body?: string;
  content?: string;
  occurredAt?: string;
  occurredOn?: string;
  publishedAfter?: string;
  rawPayload?: unknown;
  evidence?: {
    sourceUrl?: string;
    contentSha256?: string;
    capturedAt?: string;
    storagePath?: string;
    rawContentBase64?: string;
    contentType?: string;
    bodyTextPath?: string;
    payloadPath?: string;
  };
  coverageWarnings?: string[];
};

export type MonitorSourceResponse = {
  status: MonitorSourceStatus;
  events: MonitorEvent[];
  documents?: MonitorSourceDocument[];
  documentExcerpts?: OfficialSourceDocument[];
  nextCursor?: string;
  sourceCheckpoint?: string;
  warning?: string;
  error?: string;
  retryAfterMs?: number;
  readProgress?: { enumerated: number; pending: number; unavailable: number };
};

export type MonitorSourceState = {
  status?: MonitorSourceStatus | 'unsupported';
  cursor?: string;
  sourceCheckpoint?: string;
  baselineAt?: string;
  interestRevision?: string;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  warning?: string;
  error?: string;
};

export type EvaluatedMonitorEvent = MonitorEvent & {
  sourceId: string;
  eventId: string;
  matchedTerms: string[];
  observedAt: string;
};

export type SourceEvaluation = {
  state: MonitorSourceState;
  observations: EvaluatedMonitorEvent[];
  occurrences: Array<EvaluatedMonitorEvent & { coverageWarnings: string[] }>;
  baselineEstablished: boolean;
  documents?: MonitorSourceDocument[];
};

export type MonitorSource = {
  id: string;
  collect(input: { state?: MonitorSourceState; cursor?: string; now: string; queryFromDay?: string; queryThroughDay?: string; signal?: AbortSignal }): Promise<MonitorSourceResponse>;
};

export type MonitorStore = {
  getSourceState(tenantId: string, sourceId: string): Promise<MonitorSourceState | undefined>;
  getKnownEventIds(tenantId: string, eventIds: string[]): Promise<Set<string>>;
  commitSourceEvaluation(tenantId: string, sourceId: string, evaluation: SourceEvaluation): Promise<void>;
};

export async function mapLimit<T, R>(items: T[], limit: number, callback: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const output: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      output[index] = await callback(items[index], index);
    }
  }));
  return output;
}

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const requiredId = (value: unknown, label: string) => {
  const text = String(value ?? '').trim();
  if (!text || text.length > 500) throw new Error(`Identificador ${label} inválido.`);
  return text;
};

export function normalizeMatchText(value: string): string {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/gu, ' ').trim();
}

export function matchExpressions(expressions: readonly string[], parts: readonly unknown[]): string[] {
  const texts = parts.filter((part): part is string => typeof part === 'string' && !!part).map(normalizeMatchText);
  const matches = new Map<string, string>();
  for (const expression of expressions) {
    if (typeof expression !== 'string') continue;
    const normalized = normalizeMatchText(expression.trim());
    const found = normalized === 'sus'
      ? texts.some(text => /(?<![\p{L}\p{N}_])sus(?![\p{L}\p{N}_])/u.test(text))
      : !!normalized && texts.some(text => text.includes(normalized));
    if (found && !matches.has(normalized)) matches.set(normalized, expression);
  }
  return [...matches.values()];
}

export function occurrenceIdFor(input: { sourceId: string; subjectId: string; sourceEventId: string }): string {
  return hash([
    'legislative-occurrence-v1',
    requiredId(input.sourceId, 'da fonte'),
    requiredId(input.subjectId, 'da proposição'),
    requiredId(input.sourceEventId, 'do evento oficial'),
  ]);
}

export function expressionId(expression: string): string {
  const normalized = normalizeMatchText(expression.trim());
  if (!normalized) throw new Error('Expressão vazia.');
  return hash(['legislative-expression-v1', normalized]);
}

export function deliveryIdFor(recipientUid: string, eventId: string): string {
  return hash(['legislative-delivery-v1', requiredId(recipientUid, 'do destinatário'), requiredId(eventId, 'da ocorrência')]);
}

export function interestRevision(expressions: readonly string[], stateUfs: readonly string[] = []): string {
  const terms = [...new Set(expressions.map(term => normalizeMatchText(String(term).trim())).filter(Boolean))].sort();
  const ufs = [...new Set(stateUfs.map(uf => String(uf).trim().toUpperCase()).filter(Boolean))].sort();
  return hash(['legislative-interest-v1', terms, ufs]);
}

const saoPauloDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

function isAfterBaseline(event: MonitorEvent, priorState?: MonitorSourceState): boolean {
  const baselineAt = Date.parse(priorState?.baselineAt || '');
  if (!Number.isFinite(baselineAt)) return false;
  // Availability can lag publication. Persisted occurrence IDs handle repeated collection.
  const checkpointAt = baselineAt;
  if (Date.parse(event.occurredAt || '') > checkpointAt) return true;
  if (!event.occurredOn || !/^\d{4}-\d{2}-\d{2}$/.test(event.occurredOn)) return false;
  const checkpointDay = saoPauloDay.format(checkpointAt);
  return event.occurredOn > checkpointDay ||
    (event.occurredOn === checkpointDay && Date.parse(event.publishedAfter || '') >= checkpointAt);
}

export function evaluateSourceResponse(input: {
  sourceId: string;
  priorState?: MonitorSourceState;
  expressions: readonly string[];
  interestRevision: string;
  result: MonitorSourceResponse;
  knownEventIds: ReadonlySet<string>;
  now: string;
}): SourceEvaluation {
  const { sourceId, priorState, expressions, interestRevision: revision, result, knownEventIds, now } = input;
  const baselineMatches = !!priorState?.baselineAt && priorState.interestRevision === revision;
  const baselineEstablished = result.status !== 'error' && !baselineMatches;
  const canPublish = result.status !== 'error' && baselineMatches;
  const deduplicated = new Map<string, EvaluatedMonitorEvent>();

  for (const event of result.status === 'error' ? [] : result.events) {
    const eventId = occurrenceIdFor({ sourceId, subjectId: event.subjectId, sourceEventId: event.sourceEventId });
    const matchedTerms = matchExpressions(expressions, [event.title, event.summary, event.body, event.content]);
    const previous = deduplicated.get(eventId);
    if (previous) {
      const merged = new Map(previous.matchedTerms.map(term => [normalizeMatchText(term), term]));
      for (const term of matchedTerms) if (!merged.has(normalizeMatchText(term))) merged.set(normalizeMatchText(term), term);
      previous.matchedTerms = [...merged.values()];
    } else {
      deduplicated.set(eventId, { ...event, sourceId, eventId, matchedTerms, observedAt: now });
    }
  }

  const observations = [...deduplicated.values()];
  const warning = result.status === 'partial' ? (result.warning || 'Cobertura parcial da fonte.') : undefined;
  const occurrences = canPublish
    ? observations
        .filter(event => event.matchedTerms.length > 0 && !knownEventIds.has(event.eventId) && isAfterBaseline(event, priorState))
        .map(event => ({
          ...event,
          coverageWarnings: [...new Set([...(event.coverageWarnings || []), ...(warning ? [warning] : [])])],
        }))
    : [];

  const state: MonitorSourceState = {
    ...priorState,
    status: result.status,
    lastAttemptAt: now,
    ...(result.status === 'error'
      ? { error: result.error || 'Fonte indisponível.', warning: undefined }
      : result.status === 'partial'
        ? { warning, error: undefined }
        : { lastSuccessAt: now, warning: undefined, error: undefined }),
    ...(result.status !== 'error'
      ? {
          ...(result.status === 'ok' && result.nextCursor !== undefined ? { cursor: result.nextCursor } : {}),
          ...(result.sourceCheckpoint !== undefined ? { sourceCheckpoint: result.sourceCheckpoint } : {}),
          ...(!baselineMatches ? { baselineAt: now, interestRevision: revision } : {}),
        }
      : {}),
  };
  return { state, observations, occurrences, baselineEstablished, ...(result.documents?.length && result.status !== 'error' ? { documents: result.documents } : {}) };
}

export async function collectTenantSources(input: {
  tenantId: string;
  expressions: readonly string[];
  interestRevision: string;
  sources: readonly MonitorSource[];
  store: MonitorStore;
  now: string;
}): Promise<{
  tenantId: string;
  status: 'ok' | 'partial';
  sources: Record<string, { status: MonitorSourceStatus; observations: number; occurrences: number; warning?: string }>;
}> {
  const reports = await mapLimit([...input.sources], 3, async source => {
    try {
      const priorState = await input.store.getSourceState(input.tenantId, source.id);
      let result: MonitorSourceResponse;
      try {
        result = await source.collect({ state: priorState, cursor: priorState?.cursor, now: input.now });
      } catch {
        result = { status: 'error', events: [], error: 'A fonte não respondeu.' };
      }
      const candidateIds = result.status === 'error'
        ? []
        : result.events.map(event => occurrenceIdFor({ sourceId: source.id, subjectId: event.subjectId, sourceEventId: event.sourceEventId }));
      const knownEventIds = await input.store.getKnownEventIds(input.tenantId, candidateIds);
      const evaluation = evaluateSourceResponse({
        sourceId: source.id,
        priorState,
        expressions: input.expressions,
        interestRevision: input.interestRevision,
        result,
        knownEventIds,
        now: input.now,
      });
      await input.store.commitSourceEvaluation(input.tenantId, source.id, evaluation);
      return [source.id, {
        status: result.status,
        observations: evaluation.observations.length,
        occurrences: evaluation.occurrences.length,
        ...(result.status === 'partial' ? { warning: result.warning || 'Cobertura parcial da fonte.' } : {}),
      }] as const;
    } catch {
      return [source.id, { status: 'error', observations: 0, occurrences: 0, warning: 'Falha ao persistir o resultado da fonte.' }] as const;
    }
  });
  const sourceReports = Object.fromEntries(reports);
  return {
    tenantId: input.tenantId,
    status: Object.values(sourceReports).every(source => source.status === 'ok') ? 'ok' : 'partial',
    sources: sourceReports,
  };
}
