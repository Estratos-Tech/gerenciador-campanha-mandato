import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { mapLimit, type MonitorEvent, type MonitorSourceResponse, type MonitorSourceState } from './legislative-monitor-core';
import { collectionWindowEnd, readSourceBytes } from './legislative-monitor-recovery';

type CollectionInput = { state?: MonitorSourceState; cursor?: string; now: string; queryThroughDay?: string };

type FetchLike = typeof fetch;
type SenadorProcess = Record<string, any>;
type Candidate = { id: string; presentation?: SenadorProcess; update?: SenadorProcess; checkpointRevision?: string };
type BatchCheckpoint = { since: string; through: string; pending: Array<{ id: string; kind: string; revision: string }>; completed: Array<{ id: string; revision: string }> };
type DocumentResult = {
  text: string;
  evidence?: NonNullable<MonitorEvent['evidence']>;
  warning?: string;
};

const API = 'https://legis.senado.leg.br/dadosabertos';
const DOCUMENT_HOST = 'legis.senado.gov.br';
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RESPONSE_BYTES = 15_000_000;
const MAX_PROCESSES = 100;
const MAX_DOCUMENT_TEXT_CHARS = 2_000_000;
const MAX_INLINE_EVIDENCE_BYTES = 350_000;
const LIST_LIMITATION = 'A OpenAPI oficial (https://legis.senado.leg.br/dadosabertos/v3/api-docs) não documenta paginação nem total na operação https://legis.senado.leg.br/dadosabertos/processo; a lista não comprova cobertura completa.';
const AGENDA_LIMITATION = 'Neste adaptador, comissões aparecem nos informes dos processos; agendas e pautas são coletadas por fontes independentes. Endpoint de informes https://legis.senado.leg.br/dadosabertos/processo/{id}.';
const TIME_LIMITATION = 'A API retorna horários de informes e atualizações sem fuso; horários sem offset são interpretados como horário de São Paulo (UTC−03:00).';
const DATE_PRECISION_LIMITATION = 'Apresentações trazem data sem hora; não é possível ordenar com segurança uma nova apresentação no mesmo dia do checkpoint.';

const clean = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

function readBatchCheckpoint(value?: string): BatchCheckpoint | undefined {
  if (!value?.trim().startsWith('{')) return undefined;
  try {
    if (value.length > 500_000) throw new Error();
    const data = JSON.parse(value);
    const validEntry = (entry: any) => entry && /^\d{1,18}$/.test(entry.id) && typeof entry.revision === 'string' && entry.revision.length <= 64;
    if (!Number.isFinite(Date.parse(data.since)) || !Number.isFinite(Date.parse(data.through)) ||
        !Array.isArray(data.pending) || !Array.isArray(data.completed) ||
        !data.pending.every((entry: any) => validEntry(entry) && ['p', 'u', 'pu'].includes(entry.kind)) || !data.completed.every(validEntry)) throw new Error();
    return data;
  } catch { throw new Error('Checkpoint de retomada do Senado inválido.'); }
}

function checkpointTime(input: CollectionInput): string | undefined {
  return readBatchCheckpoint(input.state?.sourceCheckpoint)?.since || input.state?.sourceCheckpoint || input.state?.lastAttemptAt || input.state?.lastSuccessAt || input.state?.baselineAt;
}

function candidateRevision(candidate: Candidate): string {
  return parseSourceDate(candidate.update?.dataUltimaAtualizacao) || sourceDay(candidate.presentation?.dataApresentacao) || candidate.checkpointRevision || '';
}

function dateInSaoPaulo(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function presentationWindow(input: CollectionInput): { start: string; end: string; warning?: string } {
  const through = new Date(collectionWindowEnd(input));
  const end = dateInSaoPaulo(through);
  const checkpoint = checkpointTime(input);
  const startBase = checkpoint ? new Date(checkpoint) : new Date(through.getTime() - 24 * 60 * 60 * 1000);
  if (!Number.isFinite(startBase.getTime())) throw new Error('Checkpoint do Senado inválido.');
  startBase.setUTCDate(startBase.getUTCDate() - 1);
  let start = dateInSaoPaulo(startBase);
  const earliest = new Date(`${end}T12:00:00Z`);
  earliest.setUTCDate(earliest.getUTCDate() - 364);
  const earliestDate = earliest.toISOString().slice(0, 10);
  let warning: string | undefined;
  if (start < earliestDate) {
    start = earliestDate;
    warning = 'O período de apresentação foi limitado a 365 dias, limite documentado da consulta.';
  }
  return { start, end, ...(warning ? { warning } : {}) };
}

function parseSourceDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim();
  if (/^\d{4}-\d\d-\d\d$/.test(raw)) return undefined;
  const naive = raw.match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)$/);
  const normalized = naive ? naive[1] + 'T' + naive[2] + '-03:00' : raw;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function sourceDay(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().match(/^(\d{4}-\d\d-\d\d)(?:$|[T ])/)?.[1];
}

function processRows(value: unknown): SenadorProcess[] {
  if (Array.isArray(value)) return value.filter(item => !!item && typeof item === 'object');
  if (!value || typeof value !== 'object') throw new Error('Formato de listagem do Senado inesperado.');
  const root = value as Record<string, unknown>;
  for (const key of ['processos', 'dados']) {
    if (Array.isArray(root[key])) return (root[key] as unknown[]).filter(item => !!item && typeof item === 'object') as SenadorProcess[];
  }
  throw new Error('Formato de listagem do Senado inesperado.');
}

async function readResponse(url: string | URL, fetcher: FetchLike, accept: string) {
  const response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await readSourceBytes(response, MAX_RESPONSE_BYTES);
  return { response, bytes };
}

async function readJson(url: string | URL, fetcher: FetchLike): Promise<unknown> {
  const { bytes } = await readResponse(url, fetcher, 'application/json');
  return JSON.parse(bytes.toString('utf8'));
}

function safeDocumentUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== DOCUMENT_HOST || url.username || url.password ||
      !/^\/sdleg-getter\/dadosabertos\/documento\/[a-f\d-]{36}$/i.test(url.pathname) || url.search || url.hash) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

async function readDocument(value: unknown, fetcher: FetchLike, capturedAt: string): Promise<DocumentResult> {
  const url = safeDocumentUrl(value);
  if (!url) return { text: '', warning: value ? 'URL do inteiro teor fora da rota oficial de documentos do Senado.' : 'Inteiro teor não informado no detalhe oficial.' };
  let evidence: NonNullable<MonitorEvent['evidence']> | undefined;
  try {
    const { response, bytes } = await readResponse(url, fetcher, 'application/pdf,text/html;q=0.9,text/plain;q=0.8');
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    evidence = {
      sourceUrl: url.href,
      contentSha256: createHash('sha256').update(bytes).digest('hex'),
      capturedAt,
      contentType,
    };
    const warnings: string[] = [];
    if (bytes.byteLength <= MAX_INLINE_EVIDENCE_BYTES) evidence.rawContentBase64 = bytes.toString('base64');
    else warnings.push('Documento acima do limite de evidência bruta inline; URL e hash oficiais foram preservados.');
    let extracted: string;
    if (/pdf/i.test(contentType) || bytes.subarray(0, 5).toString('ascii') === '%PDF-') {
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: new Uint8Array(bytes) });
      try {
        extracted = (await parser.getText()).pages.map(page => page.text).join('\n').trim();
      } finally {
        await parser.destroy();
      }
    } else if (/html|xml/i.test(contentType)) {
      const $ = load(bytes.toString('utf8'));
      $('script, style, noscript').remove();
      extracted = $('body').text().replace(/\s+/g, ' ').trim();
    } else if (/text\//i.test(contentType)) {
      extracted = bytes.toString('utf8').trim();
    } else {
      return { text: '', evidence, warning: [...warnings, 'O inteiro teor foi obtido, mas o formato não tem extração de texto comprovada.'].join(' ') };
    }
    if (extracted.length > MAX_DOCUMENT_TEXT_CHARS) {
      return { text: '', evidence, warning: [...warnings, 'O inteiro teor oficial excede o limite de 2.000.000 caracteres; leitura integral pendente.'].join(' ') };
    }
    if (!extracted) warnings.push('O inteiro teor oficial não retornou texto extraível.');
    return { text: extracted, evidence, ...(warnings.length ? { warning: warnings.join(' ') } : {}) };
  } catch {
    return { text: '', ...(evidence ? { evidence } : {}), warning: 'Falha ao obter ou extrair o inteiro teor oficial do Senado.' };
  }
}

function movementRows(detail: SenadorProcess): SenadorProcess[] {
  if (!Array.isArray(detail.autuacoes)) return [];
  return detail.autuacoes.flatMap((autuacao: SenadorProcess) =>
    Array.isArray(autuacao?.informesLegislativos) ? autuacao.informesLegislativos : []);
}

function addUnique(values: string[], value: string): void {
  if (value && !values.includes(value)) values.push(value);
}

export async function collectSenadoSource(input: CollectionInput, fetcher: FetchLike = fetch): Promise<MonitorSourceResponse> {
  const warnings = [LIST_LIMITATION, AGENDA_LIMITATION, TIME_LIMITATION];
  const candidates = new Map<string, Candidate>();
  let successfulLists = 0;
  let retryableFailure = false;
  let resume: BatchCheckpoint | undefined;
  let updateCheckpoint: string;
  let updateCheckpointAt: number;
  let queryEndTime: string;
  let window: ReturnType<typeof presentationWindow>;
  try {
    resume = readBatchCheckpoint(input.state?.sourceCheckpoint);
    updateCheckpoint = checkpointTime(input) || input.now;
    updateCheckpointAt = Date.parse(updateCheckpoint);
    queryEndTime = new Date(collectionWindowEnd(input)).toISOString();
    window = presentationWindow(input);
    if (window.warning) addUnique(warnings, window.warning);
    if (input.queryThroughDay && input.queryThroughDay < dateInSaoPaulo(new Date(input.now))) {
      addUnique(warnings, 'A lista de atualizações usa numdias=30 relativo ao dia da coleta; a consulta histórica não comprova todas as atualizações do período. Detalhes e documentos refletem a leitura atual da fonte.');
    }
  } catch (error) {
    return { status: 'error', events: [], error: error instanceof Error ? error.message : 'Janela de coleta inválida.' };
  }

  const listings: Array<{ kind: 'presentation' | 'update'; url: URL }> = [
    { kind: 'presentation', url: new URL(`${API}/processo`) },
    { kind: 'update', url: new URL(`${API}/processo`) },
  ];
  listings[0].url.searchParams.set('dataInicioApresentacao', window.start);
  listings[0].url.searchParams.set('dataFimApresentacao', window.end);
  listings[1].url.searchParams.set('numdias', '30');

  for (const listing of listings) {
    try {
      const rows = processRows(await readJson(listing.url, fetcher));
      successfulLists += 1;
      for (const row of rows) {
        const id = String(row.id ?? '').trim();
        if (!/^\d{1,18}$/.test(id)) {
          addUnique(warnings, 'A listagem continha processo sem identificador oficial numérico válido.');
          retryableFailure = true;
          continue;
        }
        if (listing.kind === 'update') {
          const updatedAt = parseSourceDate(row.dataUltimaAtualizacao);
          if (updatedAt && Number.isFinite(updateCheckpointAt) && Date.parse(updatedAt) <= updateCheckpointAt) continue;
          if (input.queryThroughDay && updatedAt && Date.parse(updatedAt) > Date.parse(queryEndTime)) continue;
          if (input.queryThroughDay && !updatedAt) {
            retryableFailure = true;
            addUnique(warnings, `Processo ${id} sem dataUltimaAtualizacao legível; não é possível situar a atualização até ${window.end}.`);
            continue;
          }
          if (!updatedAt) addUnique(warnings, `Processo ${id} sem dataUltimaAtualizacao legível na lista de processos atualizados; a atualização não pôde ser filtrada incrementalmente.`);
        }
        const candidate = candidates.get(id) || { id };
        if (listing.kind === 'presentation') candidate.presentation = row;
        else candidate.update = row;
        candidates.set(id, candidate);
      }
    } catch {
      retryableFailure = true;
      addUnique(warnings, `Falha na consulta oficial de ${listing.kind === 'presentation' ? 'apresentações' : 'processos atualizados'}.`);
    }
  }
  if (!successfulLists) return { status: 'error', events: [], error: 'As consultas de processos do Senado falharam.' };
  for (const pending of resume?.pending || []) {
    const candidate = candidates.get(pending.id) || { id: pending.id };
    if (pending.kind.includes('p')) candidate.presentation ||= { id: pending.id };
    if (pending.kind.includes('u')) candidate.update ||= { id: pending.id };
    candidate.checkpointRevision = pending.revision;
    candidates.set(pending.id, candidate);
  }
  const completed = new Map((resume?.completed || []).map(entry => [entry.id, entry.revision]));
  const remaining = [...candidates.values()].filter(candidate => completed.get(candidate.id) !== candidateRevision(candidate));
  const previousAttempt = checkpointTime(input);
  const previousAttemptAt = previousAttempt ? Date.parse(previousAttempt) : Number.NaN;
  const nowAt = Date.parse(input.now);
  if (Number.isFinite(previousAttemptAt) && Number.isFinite(nowAt) && nowAt - previousAttemptAt > 30 * 24 * 60 * 60 * 1000) {
    addUnique(warnings, 'A consulta https://legis.senado.leg.br/dadosabertos/processo?numdias=30 cobre no máximo 30 dias; uma interrupção maior pode deixar atividade fora da janela da API.');
  }
  if (remaining.length > MAX_PROCESSES) {
    addUnique(warnings, `A consulta excedeu o limite local de ${MAX_PROCESSES} processos; o restante será retomado por checkpoint.`);
  }
  const selected = remaining.slice(0, MAX_PROCESSES);
  const checkpoint = input.state?.baselineAt;
  const checkpointAt = Date.parse(checkpoint || input.now);
  const capturedAt = Number.isFinite(Date.parse(input.now)) ? new Date(input.now).toISOString() : new Date().toISOString();
  const events: MonitorEvent[] = [];

  const results = await mapLimit(selected, 4, async candidate => {
    let complete = true;
    const detailUrl = `${API}/processo/${encodeURIComponent(candidate.id)}`;
    try {
      const detail = await readJson(detailUrl, fetcher) as SenadorProcess;
      if (!detail || String(detail.id ?? '') !== candidate.id) throw new Error('Identificador divergente.');
      const title = clean(detail.identificacao) || `${clean(detail.sigla)} ${clean(detail.numero)}/${clean(detail.ano)}`.trim() || `Processo ${candidate.id}`;
      const summary = clean(detail.conteudo?.ementa || detail.documento?.ementa || candidate.presentation?.ementa || candidate.update?.ementa);
      const documentUrl = detail.documento?.url || candidate.presentation?.urlDocumento || candidate.update?.urlDocumento;
      const document = await readDocument(documentUrl, fetcher, capturedAt);
      if (document.warning && !document.text) { retryableFailure = true; complete = false; }
      const body = [summary, document.text].filter(Boolean).join('\n\n');
      const rawPresentationDate = detail.documento?.dataApresentacao || candidate.presentation?.dataApresentacao;
      const proposalDate = parseSourceDate(rawPresentationDate);
      const proposalDay = sourceDay(rawPresentationDate);
      const presentationHasTime = typeof rawPresentationDate === 'string' && /[T ]\d\d:\d\d/.test(rawPresentationDate);
      const proposalWarnings = [
        ...(document.warning ? [document.warning] : []),
        ...(proposalDay && !presentationHasTime ? [DATE_PRECISION_LIMITATION] : []),
      ];
      if (proposalDay && !presentationHasTime) addUnique(warnings, DATE_PRECISION_LIMITATION);
      const proposal: MonitorEvent | undefined = candidate.presentation ? {
        sourceEventId: `proposal:${candidate.id}`,
        subjectId: candidate.id,
        kind: 'proposal',
        title,
        url: detailUrl,
        summary,
        body,
        ...(proposalDate ? { occurredAt: proposalDate } : {}),
        ...(proposalDay ? { occurredOn: proposalDay } : {}),
        rawPayload: { sourceUrl: detailUrl, presentation: candidate.presentation, detail },
        ...(document.evidence ? { evidence: document.evidence } : {}),
        ...(proposalWarnings.length ? { coverageWarnings: proposalWarnings } : {}),
      } : undefined;
      const movementMap = new Map<string, SenadorProcess>();
      for (const report of movementRows(detail)) {
        const reportId = String(report?.id ?? '').trim();
        if (/^\d{1,18}$/.test(reportId)) movementMap.set(reportId, report);
        else addUnique(warnings, `Informe de tramitação sem ID oficial em ${candidate.id}; esse informe foi ignorado.`);
      }
      const movementEvents: MonitorEvent[] = [];
      for (const [reportId, report] of movementMap) {
        const occurredAt = parseSourceDate(report.data);
        const occurrenceTime = occurredAt ? Date.parse(occurredAt) : Number.NaN;
        if (input.queryThroughDay && ((Number.isFinite(occurrenceTime) && occurrenceTime > Date.parse(queryEndTime)) || (sourceDay(report.data) || '') > window.end)) continue;
        if (Number.isFinite(checkpointAt) && Number.isFinite(occurrenceTime) && occurrenceTime <= checkpointAt) continue;
        const committee = clean(report.colegiado?.nome);
        const committeeCode = clean(report.colegiado?.sigla);
        const description = clean(report.descricao);
        const movementSummary = [committeeCode, committee, description].filter(Boolean).join(' — ');
        const movementDocumentEvidence = document.evidence ? {
          ...document.evidence,
          ...(!candidate.presentation && movementEvents.length === 0 ? {} : { rawContentBase64: undefined }),
        } : undefined;
        movementEvents.push({
          sourceEventId: `movement:${reportId}`,
          subjectId: candidate.id,
          kind: 'movement',
          title,
          url: detailUrl,
          summary: movementSummary || description || summary,
          body,
          ...(occurredAt ? { occurredAt } : {}),
          ...(sourceDay(report.data) ? { occurredOn: sourceDay(report.data) } : {}),
          rawPayload: { sourceUrl: detailUrl, processId: candidate.id, informe: report, ...(movementDocumentEvidence ? { documentEvidence: movementDocumentEvidence } : {}) },
          ...(movementDocumentEvidence ? { evidence: movementDocumentEvidence } : {}),
          ...(document.warning ? { coverageWarnings: [document.warning] } : {}),
        });
      }
      const output = [proposal, ...movementEvents].filter((event): event is MonitorEvent => !!event);
      if (document.warning) addUnique(warnings, `Inteiro teor de ${title}: ${document.warning}`);
      if (candidate.presentation && !proposalDate && !proposalDay) {
        complete = false;
        retryableFailure = true;
        addUnique(warnings, `Data de apresentação ausente ou ilegível em ${title}.`);
      }
      if (candidate.update && movementRows(detail).length === 0) {
        complete = false;
        retryableFailure = true;
        addUnique(warnings, `Nenhum informe de tramitação veio no detalhe de ${title}; não é possível confirmar ausência de atividade.`);
      }
      if (complete) completed.set(candidate.id, candidateRevision(candidate));
      return output;
    } catch {
      retryableFailure = true;
      addUnique(warnings, `Falha ao obter ou validar o detalhe oficial do processo ${candidate.id}.`);
      return [];
    }
  });
  for (const batch of results) events.push(...batch);

  const distinctWarnings = [...new Set(warnings)];
  const warning = [
    ...distinctWarnings.slice(0, 12),
    ...(distinctWarnings.length > 12 ? [`${distinctWarnings.length - 12} avisos de cobertura adicionais omitidos.`] : []),
  ].join(' ');
  const priorCheckpoint = checkpointTime(input);
  const parsedPriorCheckpoint = priorCheckpoint ? Date.parse(priorCheckpoint) : Number.NaN;
  const retryCheckpoint = Number.isFinite(parsedPriorCheckpoint)
    ? new Date(parsedPriorCheckpoint).toISOString()
    : new Date(Date.parse(input.now) - 24 * 60 * 60 * 1000).toISOString();
  let sourceCheckpoint = retryableFailure ? retryCheckpoint : resume?.through || queryEndTime;
  if (resume || candidates.size > MAX_PROCESSES) {
    const pending = [...candidates.values()].filter(candidate => completed.get(candidate.id) !== candidateRevision(candidate));
    if (pending.length || retryableFailure) {
      sourceCheckpoint = JSON.stringify({ since: retryCheckpoint, through: resume?.through || queryEndTime,
        pending: pending.map(candidate => ({ id: candidate.id, kind: `${candidate.presentation ? 'p' : ''}${candidate.update ? 'u' : ''}`, revision: candidateRevision(candidate) })),
        completed: [...completed].map(([id, revision]) => ({ id, revision })),
      });
      if (sourceCheckpoint.length > 500_000) throw new Error('Retomada do Senado excede o limite do checkpoint.');
    }
  }
  return {
    status: 'partial',
    events,
    sourceCheckpoint,
    warning,
  };
}
