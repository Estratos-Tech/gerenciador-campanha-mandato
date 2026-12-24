import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { mapLimit, normalizeMatchText, type MonitorEvent, type MonitorSourceResponse, type MonitorSourceState } from './legislative-monitor-core';
import { collectionWindowEnd, readSourceBytes } from './legislative-monitor-recovery';

type CollectionInput = { state?: MonitorSourceState; cursor?: string; now: string; queryThroughDay?: string };
type FetchLike = typeof fetch;
type SourceRow = Record<string, any>;
type SourceWindow = { start: string; end: string; through: string; warning?: string };
type DocumentText = {
  text: string;
  evidence?: NonNullable<MonitorEvent['evidence']>;
  warning?: string;
  retryable?: boolean;
};

const CAMARA_API = 'https://dadosabertos.camara.leg.br/api/v2';
const SENADO_API = 'https://legis.senado.leg.br/dadosabertos';
const SENADO_DOCUMENT_HOST = 'legis.senado.leg.br';
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RESPONSE_BYTES = 15_000_000;
const MAX_CAMARA_PAGES = 50;
const CAMARA_PAGE_SIZE = 100;
const MAX_SENADO_MEETINGS = 250;
const MAX_SENADO_DOCUMENTS = 80;
const MAX_DOCUMENT_TEXT_CHARS = 2_000_000;
const MAX_INLINE_EVIDENCE_BYTES = 350_000;
const LOOKBACK_DAYS = 60;
const LOOKAHEAD_DAYS = 30;
const SENADO_PAGINATION_LIMITATION = 'A operação oficial de agenda de comissões do Senado não documenta paginação nem total; a resposta do período não comprova cobertura completa.';
const SENADO_TRANSCRIPT_LIMITATION = 'Notas taquigráficas não são consultadas nesta fonte; a atividade se limita aos itens e resultados publicados na agenda/detalhe da reunião.';
const SENADO_TIME_LIMITATION = 'Horários sem fuso na agenda do Senado são interpretados como horário de São Paulo (UTC−03:00).';
const CAMARA_REVISION_LIMITATION = 'A lista de eventos da Câmara não informa timestamp de alteração; revisões retroativas da pauta podem não ser ordenadas pelo checkpoint.';

const clean = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

function officialDay(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function shiftDay(day: string, amount: number): string {
  const value = new Date(`${day}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function collectionWindow(input: CollectionInput): SourceWindow {
  const through = new Date(collectionWindowEnd(input)).toISOString();
  const boundary = new Date(through);
  const today = officialDay(boundary);
  const checkpoint = input.state?.sourceCheckpoint || input.state?.lastSuccessAt || input.state?.baselineAt;
  const parsedCheckpoint = checkpoint ? new Date(checkpoint) : new Date(boundary.getTime() - 24 * 60 * 60 * 1000);
  if (!Number.isFinite(parsedCheckpoint.getTime())) throw new Error('Checkpoint da coleta inválido.');
  let start = shiftDay(officialDay(parsedCheckpoint), -1);
  const oldest = shiftDay(today, -LOOKBACK_DAYS);
  let warning: string | undefined;
  if (start < oldest) {
    start = oldest;
    warning = `A janela foi limitada aos últimos ${LOOKBACK_DAYS} dias; o período anterior não foi consultado.`;
  }
  return { start, end: input.queryThroughDay ? today : shiftDay(today, LOOKAHEAD_DAYS), through, ...(warning ? { warning } : {}) };
}

function retryCheckpoint(input: CollectionInput): string {
  const previous = input.state?.sourceCheckpoint || input.state?.lastSuccessAt || input.state?.baselineAt;
  const parsed = previous ? Date.parse(previous) : Number.NaN;
  return Number.isFinite(parsed)
    ? new Date(parsed).toISOString()
    : new Date(Date.parse(input.now) - 24 * 60 * 60 * 1000).toISOString();
}

function sourceDate(raw: unknown): Pick<MonitorEvent, 'occurredAt' | 'occurredOn'> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  const value = raw.trim();
  const dateOnly = value.match(/^(\d{4}-\d\d-\d\d)$/);
  if (dateOnly) return { occurredOn: dateOnly[1] };
  const localDateTime = value.match(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)$/);
  const normalized = localDateTime ? `${localDateTime[1]}T${localDateTime[2]}-03:00` : value;
  const timestamp = Date.parse(normalized);
  if (!Number.isFinite(timestamp)) return {};
  const occurredAt = new Date(timestamp).toISOString();
  return { occurredAt, occurredOn: localDateTime?.[1] || officialDay(new Date(timestamp)) };
}

function firstSourceDate(...values: unknown[]): Pick<MonitorEvent, 'occurredAt' | 'occurredOn'> {
  for (const value of values) {
    const parsed = sourceDate(value);
    if (parsed.occurredAt || parsed.occurredOn) return parsed;
  }
  return {};
}

function withoutMeetingParts(meeting: SourceRow): SourceRow {
  const value = { ...meeting };
  delete value.partes;
  return value;
}

function evidenceMetadata(evidence: NonNullable<MonitorEvent['evidence']> | undefined) {
  if (!evidence) return undefined;
  const { rawContentBase64: _rawContentBase64, ...metadata } = evidence;
  return metadata;
}

function revisionTag(parts: unknown[]): string {
  return createHash('sha256').update(parts.map(value => typeof value === 'string' ? value : JSON.stringify(value ?? null)).join('\n')).digest('hex').slice(0, 16);
}

async function readResponse(url: string | URL, fetcher: FetchLike, accept = 'application/json') {
  const response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await readSourceBytes(response, MAX_RESPONSE_BYTES);
  return { response, bytes };
}

async function readJson(url: string | URL, fetcher: FetchLike): Promise<SourceRow> {
  const { bytes } = await readResponse(url, fetcher);
  const value: unknown = JSON.parse(bytes.toString('utf8'));
  if (!value || typeof value !== 'object') throw new Error('Resposta JSON inesperada.');
  return value as SourceRow;
}

function nextPage(value: SourceRow): string | undefined {
  if (typeof value?.next === 'string' && value.next) return value.next;
  const link = Array.isArray(value?.links) ? value.links.find((item: SourceRow) => item?.rel === 'next') : undefined;
  return typeof link?.href === 'string' && link.href ? link.href : undefined;
}

function trustedCamaraListPage(raw: string, current: URL): URL {
  const next = new URL(raw, current);
  if (next.protocol !== 'https:' || next.hostname !== 'dadosabertos.camara.leg.br' ||
    next.pathname !== '/api/v2/eventos' || next.username || next.password || next.hash) {
    throw new Error('Paginação da Câmara fora do endpoint oficial de eventos.');
  }
  return next;
}

function normalizeRows(value: unknown): SourceRow[] {
  if (Array.isArray(value)) return value.filter(item => !!item && typeof item === 'object') as SourceRow[];
  if (value && typeof value === 'object') return [value as SourceRow];
  return [];
}

function committeeTypeCodes(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('Formato da referência de tipos de órgão da Câmara inesperado.');
  return unique(value.flatMap((row: SourceRow) => {
    const code = String(row?.cod ?? '').trim();
    const name = normalizeMatchText(clean(row?.nome));
    return /^\d{1,10}$/.test(code) && /comissao|subcomissao/.test(name) ? [code] : [];
  })).sort((left, right) => Number(left) - Number(right));
}

function eventOfficialId(value: unknown): string | undefined {
  const id = String(value ?? '').trim();
  return /^\d{1,18}$/.test(id) ? id : undefined;
}

function camaraMeetingEvent(event: SourceRow, organ: SourceRow): MonitorEvent | undefined {
  const id = eventOfficialId(event?.id);
  const organId = eventOfficialId(organ?.id);
  if (!id || !organId) return undefined;
  const url = `${CAMARA_API}/eventos/${encodeURIComponent(id)}`;
  const title = clean(event.descricaoTipo) || 'Reunião de comissão';
  const description = clean(event.descricao);
  const committee = [clean(organ.sigla), clean(organ.nome)].filter(Boolean).join(' — ');
  const timing = sourceDate(event.dataHoraInicio);
  return {
    sourceEventId: `meeting:${id}:${revisionTag([event.dataHoraInicio, event.dataHoraFim, event.situacao, title, description, committee])}`,
    subjectId: `committee:${organId}`,
    kind: 'movement',
    title,
    url,
    summary: [committee, description, clean(event.situacao)].filter(Boolean).join(' — '),
    body: [description, committee].filter(Boolean).join('\n'),
    ...timing,
    rawPayload: { sourceUrl: url, meeting: event, committee: organ },
  };
}

function camaraAgendaEvent(event: SourceRow, organ: SourceRow, item: SourceRow): MonitorEvent | undefined {
  const meetingId = eventOfficialId(event?.id);
  if (!meetingId) return undefined;
  const proposal = item.proposicao_ || item.proposicao || {};
  const proposalId = eventOfficialId(proposal.id);
  const itemId = eventOfficialId(item.id ?? item.codigo ?? proposal.id ?? item.ordem);
  if (!itemId) return undefined;
  const title = clean(item.titulo) || clean(item.nome) ||
    [clean(proposal.siglaTipo), clean(proposal.numero), clean(proposal.ano)].filter(Boolean).join(' ') ||
    `Item ${itemId} da pauta`;
  const summary = [
    clean(item.topico), clean(item.regime), clean(item.situacaoItem),
    clean(item.resultado?.descricao), clean(item.resultado?.texto),
  ].filter(Boolean).join(' — ');
  const body = unique([
    clean(item.descricao), clean(item.textoParecer), clean(item.ementa), clean(proposal.ementa), summary,
  ]).join('\n');
  const url = `${CAMARA_API}/eventos/${encodeURIComponent(meetingId)}/pauta`;
  const committeeId = eventOfficialId(organ?.id);
  const identity = `agenda:${meetingId}:item:${itemId}`;
  const timing = firstSourceDate(item.dataResultado, item.dataHora, event.dataHoraInicio);
  return {
    sourceEventId: `${identity}:${revisionTag([title, summary, body])}`,
    subjectId: proposalId || `committee:${committeeId || meetingId}`,
    kind: 'movement',
    title,
    url,
    summary,
    body,
    ...timing,
    rawPayload: { sourceUrl: url, meeting: event, committee: organ, agendaItem: item },
  };
}

function isDeliberative(event: SourceRow): boolean {
  const description = normalizeMatchText(`${clean(event.descricaoTipo)} ${clean(event.descricao)}`);
  return /deliberat|votacao|apreciacao/.test(description);
}

function boundedWarning(values: string[]): string | undefined {
  const uniqueValues = unique(values);
  if (!uniqueValues.length) return undefined;
  return [
    ...uniqueValues.slice(0, 12),
    ...(uniqueValues.length > 12 ? [`${uniqueValues.length - 12} avisos adicionais de cobertura omitidos.`] : []),
  ].join(' ');
}

export async function collectCamaraCommitteeSource(input: CollectionInput, fetcher: FetchLike = fetch): Promise<MonitorSourceResponse> {
  let window: SourceWindow;
  try {
    window = collectionWindow(input);
  } catch (error) {
    return { status: 'error', events: [], error: error instanceof Error ? error.message : 'Janela da Câmara inválida.' };
  }

  const warnings: string[] = [CAMARA_REVISION_LIMITATION];
  if (window.warning) warnings.push(window.warning);
  let retryableFailure = !!window.warning;
  let types: SourceRow;
  try {
    types = await readJson(`${CAMARA_API}/referencias/tiposOrgao`, fetcher);
  } catch {
    return { status: 'error', events: [], error: 'Referência de órgãos da Câmara indisponível.' };
  }
  let typeCodes: string[];
  try {
    typeCodes = committeeTypeCodes(types.dados);
  } catch (error) {
    return { status: 'error', events: [], error: error instanceof Error ? error.message : 'Referência de órgãos inválida.' };
  }
  if (!typeCodes.length) return { status: 'error', events: [], error: 'A referência oficial da Câmara não retornou tipos de comissão.' };

  const query = new URLSearchParams({
    codTipoOrgao: typeCodes.join(','),
    dataInicio: window.start,
    dataFim: window.end,
    itens: String(CAMARA_PAGE_SIZE),
    ordem: 'DESC',
    ordenarPor: 'id',
  });
  let pageUrl = `${CAMARA_API}/eventos?${query}`;
  const eventsById = new Map<string, { event: SourceRow; organ: SourceRow }>();
  let pages = 0;
  let listReadable = false;

  while (pageUrl && pages < MAX_CAMARA_PAGES) {
    let current: URL;
    let page: SourceRow;
    try {
      current = new URL(pageUrl);
      if (current.protocol !== 'https:' || current.hostname !== 'dadosabertos.camara.leg.br' ||
        current.pathname !== '/api/v2/eventos' || current.username || current.password || current.hash) {
        throw new Error('URL da lista fora do endpoint oficial.');
      }
      page = await readJson(current, fetcher);
    } catch {
      retryableFailure = true;
      warnings.push(listReadable
        ? 'A paginação dos eventos da Câmara foi interrompida; os eventos já lidos foram preservados.'
        : 'A lista oficial de eventos de comissão da Câmara está indisponível.');
      break;
    }
    if (!Array.isArray(page.dados)) {
      retryableFailure = true;
      warnings.push('Formato da lista de eventos da Câmara inesperado.');
      break;
    }
    listReadable = true;
    pages += 1;
    for (const event of page.dados as SourceRow[]) {
      const id = eventOfficialId(event?.id);
      const organs = normalizeRows(event?.orgaos);
      const organ = organs.find(row => typeCodes.includes(String(row?.codTipoOrgao ?? '').trim()));
      if (!id || !organ || !eventOfficialId(organ.id)) {
        retryableFailure = true;
        warnings.push('Evento sem identificador ou vínculo oficial de comissão; o registro foi ignorado.');
        continue;
      }
      eventsById.set(id, { event, organ });
    }
    const next = nextPage(page);
    if (!next) {
      if (page.dados.length >= CAMARA_PAGE_SIZE) {
        warnings.push('A resposta da Câmara atingiu o limite de itens por página sem link seguinte; a paginação pode estar incompleta.');
      }
      pageUrl = '';
    } else {
      try {
        pageUrl = trustedCamaraListPage(next, current).href;
      } catch {
        retryableFailure = true;
        warnings.push('Link de continuação da Câmara fora do endpoint oficial; a paginação foi interrompida.');
        pageUrl = '';
      }
    }
  }
  if (pageUrl) warnings.push(`Paginação da Câmara excedeu o limite local de ${MAX_CAMARA_PAGES} páginas.`);
  if (!listReadable) return { status: 'error', events: [], error: 'Lista de eventos da Câmara indisponível ou inválida.' };

  const meetingRows = [...eventsById.values()];
  const eventResults = await mapLimit(meetingRows, 5, async ({ event, organ }) => {
    const outputs: MonitorEvent[] = [];
    const meeting = camaraMeetingEvent(event, organ);
    if (meeting) outputs.push(meeting);
    else {
      retryableFailure = true;
      warnings.push('Evento sem horário oficial legível; a reunião foi preservada sem data normalizada.');
    }
    if (meeting && !meeting.occurredAt && !meeting.occurredOn) {
      retryableFailure = true;
      warnings.push('Evento sem horário oficial legível; a reunião foi preservada sem data normalizada.');
    }
    if (!isDeliberative(event)) return outputs;
    const meetingId = eventOfficialId(event.id);
    if (!meetingId) return outputs;
    const pautaUrl = `${CAMARA_API}/eventos/${encodeURIComponent(meetingId)}/pauta`;
    try {
      const pauta = await readJson(pautaUrl, fetcher);
      if (!Array.isArray(pauta.dados)) throw new Error('Formato de pauta inesperado.');
      if (pauta.dados.length >= 15) warnings.push(`A pauta da reunião ${meetingId} atingiu 15 itens, limite padrão observado; a completude não foi comprovada.`);
      for (const item of pauta.dados as SourceRow[]) {
        const normalized = camaraAgendaEvent(event, organ, item);
        if (normalized) outputs.push(normalized);
        else {
          retryableFailure = true;
          warnings.push(`Item de pauta sem identificador oficial na reunião ${meetingId}; o item foi ignorado.`);
        }
      }
    } catch {
      retryableFailure = true;
      warnings.push(`Pauta deliberativa indisponível para a reunião ${meetingId}; o registro da reunião foi preservado.`);
    }
    return outputs;
  });
  const events = eventResults.flat();
  const warning = boundedWarning(warnings);
  return {
    status: warning ? 'partial' : 'ok',
    events,
    ...(retryableFailure ? { sourceCheckpoint: retryCheckpoint(input) } : { sourceCheckpoint: window.through }),
    ...(warning ? { warning } : {}),
  };
}

function safeSenadoAgendaDocument(value: unknown): URL | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== SENADO_DOCUMENT_HOST || url.username || url.password ||
      !/^\/sdleg-getter\/documento\/download\/[a-f\d-]{36}$/i.test(url.pathname) || url.search || url.hash) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

async function readSenadoAgendaDocument(value: unknown, fetcher: FetchLike, capturedAt: string): Promise<DocumentText> {
  const url = safeSenadoAgendaDocument(value);
  if (!url) return { text: '', warning: 'URL do documento da reunião fora da rota oficial de documentos do Senado.', retryable: true };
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
      return { text: '', evidence, warning: [...warnings, 'Documento oficial da reunião obtido, mas o formato não tem extração textual comprovada.'].join(' '), retryable: true };
    }
    if (extracted.length > MAX_DOCUMENT_TEXT_CHARS) {
      return { text: '', evidence, warning: [...warnings, 'Texto do documento oficial excede o limite de 2.000.000 caracteres; leitura integral pendente.'].join(' '), retryable: true };
    }
    if (!extracted) warnings.push('Documento oficial sem texto extraível.');
    return { text: extracted, evidence, ...(warnings.length ? { warning: warnings.join(' ') } : {}), ...(!extracted ? { retryable: true } : {}) };
  } catch {
    return { text: '', ...(evidence ? { evidence } : {}), warning: 'Falha ao obter ou extrair documento oficial da reunião do Senado.', retryable: true };
  }
}

function senateMeetingEvent(meeting: SourceRow): MonitorEvent | undefined {
  const id = eventOfficialId(meeting?.codigo);
  if (!id) return undefined;
  const committee = meeting.colegiadoCriador || {};
  const committeeId = eventOfficialId(committee.codigo);
  const title = clean(meeting.titulo) || clean(meeting.descricao) || 'Reunião de comissão';
  const sigla = clean(committee.sigla);
  const name = clean(committee.nome);
  const description = clean(meeting.descricao);
  const status = clean(meeting.situacao);
  const timing = sourceDate(meeting.dataInicio);
  const url = `${SENADO_API}/comissao/reuniao/${encodeURIComponent(id)}?v=2`;
  return {
    sourceEventId: `meeting:${id}:${revisionTag([meeting.dataInicio, meeting.confirmada, meeting.realizada, status, title, sigla, name])}`,
    subjectId: committeeId ? `committee:${committeeId}` : `meeting:${id}`,
    kind: 'movement',
    title,
    url,
    summary: [sigla, name, description, status].filter(Boolean).join(' — '),
    body: [description, name, status].filter(Boolean).join('\n'),
    ...timing,
    rawPayload: { sourceUrl: url, meeting: withoutMeetingParts(meeting) },
  };
}

type SenadoAgendaItem = { meeting: SourceRow; committee: SourceRow; item: SourceRow; url: string };

function committeeAgendaDocument(item: SourceRow, committee: SourceRow): SourceRow | undefined {
  const documents = normalizeRows(item.doma?.textos).filter(row => clean(row.urlDownload));
  const committeeCode = String(committee.codigo ?? '').trim();
  const committeeDocuments = committeeCode
    ? documents.filter(row => String(row.codigoColegiado ?? '').trim() === committeeCode)
    : [];
  const genericDocuments = documents.filter(row => !String(row.codigoColegiado ?? '').trim());
  const candidates = committeeDocuments.length ? committeeDocuments : genericDocuments;
  candidates.sort((left, right) => String(right.dataAtualizacao || '').localeCompare(String(left.dataAtualizacao || '')));
  if (candidates[0]) return candidates[0];
  const nested = item.doma?.textos;
  if (nested && !Array.isArray(nested) && typeof nested === 'object' && clean(nested.urlDownload)) return nested;
  const fallbackUrl = item.urlDownload || item.urlDocumento;
  return fallbackUrl ? { urlDownload: fallbackUrl } : undefined;
}

async function senateAgendaItemEvent(
  entry: SenadoAgendaItem,
  fetcher: FetchLike,
  capturedAt: string,
  includeDocument = true,
): Promise<{ event?: MonitorEvent; warning?: string; retryable?: boolean }> {
  const { meeting, committee, item, url } = entry;
  const meetingId = eventOfficialId(meeting.codigo);
  const itemId = eventOfficialId(item.codigo);
  if (!meetingId || !itemId) return { warning: 'Item da agenda do Senado sem identificador oficial válido; o item foi ignorado.' };
  const title = clean(item.nomeFormatadoComOrdem) || clean(item.nome) || clean(item.descricao) || `Item ${itemId}`;
  const result = clean(item.resultado?.texto) || clean(item.resultado?.descricao) || clean(item.descricaoResultado) || clean(item.siglaResultado);
  const summary = [clean(item.tipo), clean(item.ordem), result].filter(Boolean).join(' — ');
  const doma = item.doma || {};
  const documentMetadata = committeeAgendaDocument(item, committee);
  const rawDocumentUrl = documentMetadata?.urlDownload;
  let document: DocumentText | undefined;
  let warning: string | undefined = !documentMetadata && normalizeRows(doma.textos).some(row => clean(row.urlDownload))
    ? 'A pauta lista documentos vinculados a outros colegiados, sem documento atribuível à comissão desta reunião.'
    : undefined;
  if (rawDocumentUrl && includeDocument) {
    document = await readSenadoAgendaDocument(rawDocumentUrl, fetcher, capturedAt);
    warning = document.warning;
  }
  const baseBody = unique([
    clean(item.descricao), clean(doma.ementa), clean(item.ementa), clean(item.cabecalhoParecer),
    clean(documentMetadata?.identificacao), clean(documentMetadata?.descricao), summary,
  ]).join('\n');
  const body = unique([baseBody, document?.text || '']).join('\n');
  const hasResult = !!(item.dataResultado || item.resultado || item.descricaoResultado || item.siglaResultado);
  const timing = hasResult
    ? firstSourceDate(item.dataResultado, item.dataHoraEstadoAtual, meeting.versao, item.dataInicio, meeting.dataInicio)
    : firstSourceDate(meeting.versao, meeting.dataInicio);
  const revision = revisionTag([
    title, summary, baseBody, documentMetadata?.idDoma, documentMetadata?.dataAtualizacao, documentMetadata?.urlDownload,
  ]);
  const event: MonitorEvent = {
    sourceEventId: `agenda:${meetingId}:item:${itemId}:${revision}`,
    subjectId: eventOfficialId(doma.idProcesso) || itemId,
    kind: 'movement',
    title,
    url,
    summary,
    body,
    ...timing,
    rawPayload: {
      sourceUrl: url,
      meeting: withoutMeetingParts(meeting),
      committee,
      agendaItem: item,
      ...(document?.evidence ? { documentEvidence: evidenceMetadata(document.evidence) } : {}),
    },
    ...(document?.evidence ? { evidence: document.evidence } : {}),
    ...(warning ? { coverageWarnings: [warning] } : {}),
  };
  return {
    event,
    ...(warning ? { warning: `Documento da pauta ${meetingId}/${itemId}: ${warning}` } : {}),
    ...(document?.retryable ? { retryable: true } : {}),
  };
}

export async function collectSenadoCommitteeSource(input: CollectionInput, fetcher: FetchLike = fetch): Promise<MonitorSourceResponse> {
  let window: SourceWindow;
  try {
    window = collectionWindow(input);
  } catch (error) {
    return { status: 'error', events: [], error: error instanceof Error ? error.message : 'Janela do Senado inválida.' };
  }
  const start = window.start.replaceAll('-', '');
  const end = window.end.replaceAll('-', '');
  const agendaUrl = `${SENADO_API}/comissao/agenda/${start}/${end}`;
  let payload: SourceRow;
  try {
    payload = await readJson(agendaUrl, fetcher);
  } catch {
    return { status: 'error', events: [], error: 'Agenda oficial de comissões do Senado indisponível.' };
  }
  const agenda = payload?.AgendaReuniao?.reunioes;
  if (!agenda || typeof agenda !== 'object' || Array.isArray(agenda)) {
    return { status: 'error', events: [], error: 'Formato da agenda oficial de comissões do Senado inesperado.' };
  }
  const rawMeetings = agenda.reuniao;
  const meetings = rawMeetings === undefined ? [] : normalizeRows(rawMeetings);
  const warnings = [SENADO_PAGINATION_LIMITATION, SENADO_TRANSCRIPT_LIMITATION, SENADO_TIME_LIMITATION];
  if (window.warning) warnings.push(window.warning);
  if (rawMeetings === undefined) warnings.push('A resposta não contém a coleção reuniao; a consulta foi legível, mas o formato vazio não pôde ser confirmado.');
  let retryableFailure = !!window.warning;
  if (meetings.length > MAX_SENADO_MEETINGS) {
    meetings.length = MAX_SENADO_MEETINGS;
    retryableFailure = true;
    warnings.push(`A agenda excedeu o limite local de ${MAX_SENADO_MEETINGS} reuniões; parte da resposta foi omitida.`);
  }

  const events: MonitorEvent[] = [];
  const agendaItems: SenadoAgendaItem[] = [];
  for (const meeting of meetings) {
    const meetingId = eventOfficialId(meeting.codigo);
    if (!meetingId) {
      retryableFailure = true;
      warnings.push('Reunião do Senado sem identificador oficial numérico válido; a reunião foi ignorada.');
      continue;
    }
    const normalizedMeeting = senateMeetingEvent(meeting);
    if (normalizedMeeting) events.push(normalizedMeeting);
    else {
      retryableFailure = true;
      warnings.push(`Reunião ${meetingId} sem dados de evento normalizáveis.`);
    }
    if (normalizedMeeting && !normalizedMeeting.occurredAt && !normalizedMeeting.occurredOn) {
      retryableFailure = true;
      warnings.push(`Reunião ${meetingId} sem data/hora oficial legível.`);
    }
    const parts = normalizeRows(meeting.partes);
    if (!parts.length && meeting.partes === undefined) {
      const detailUrl = `${SENADO_API}/comissao/reuniao/${encodeURIComponent(meetingId)}?v=2`;
      try {
        const detailPayload = await readJson(detailUrl, fetcher);
        const detail = detailPayload?.DetalheReuniao?.reuniao;
        if (!detail || String(detail.codigo ?? '') !== meetingId) throw new Error('Identificador divergente.');
        meeting.partes = detail.partes;
      } catch {
        retryableFailure = true;
        warnings.push(`Partes da reunião ${meetingId} não vieram na agenda e o detalhe oficial falhou.`);
        continue;
      }
    }
    const resolvedParts = normalizeRows(meeting.partes);
    if (meeting.partes === undefined) continue;
    for (const part of resolvedParts) {
      const committee = meeting.colegiadoCriador || {};
      for (const item of normalizeRows(part.itens)) {
        agendaItems.push({
          meeting,
          committee,
          item,
          url: `${SENADO_API}/comissao/reuniao/${encodeURIComponent(meetingId)}?v=2`,
        });
      }
    }
  }

  const documentEntries = agendaItems.filter(entry => committeeAgendaDocument(entry.item, entry.committee)?.urlDownload);
  const candidates = documentEntries.filter(entry => !!safeSenadoAgendaDocument(committeeAgendaDocument(entry.item, entry.committee)?.urlDownload));
  if (candidates.length > MAX_SENADO_DOCUMENTS) {
    warnings.push(`A coleta excedeu o limite local de ${MAX_SENADO_DOCUMENTS} documentos de pauta; documentos restantes não foram consultados.`);
  }
  const hour = Math.floor(Date.parse(input.now) / 3_600_000);
  const documentBatches = Math.ceil(candidates.length / MAX_SENADO_DOCUMENTS);
  const firstDocument = documentBatches > 1 ? (hour % documentBatches) * MAX_SENADO_DOCUMENTS : 0;
  const selectedDocumentUrls = new Set(Array.from({ length: Math.min(MAX_SENADO_DOCUMENTS, candidates.length) },
    (_, index) => candidates[(firstDocument + index) % candidates.length]));
  const capturedAt = Number.isFinite(Date.parse(input.now)) ? new Date(input.now).toISOString() : new Date().toISOString();
  const normalizedItems = await mapLimit(agendaItems, 3, async entry => {
    const rawDocumentUrl = committeeAgendaDocument(entry.item, entry.committee)?.urlDownload;
    const hasDocument = !!rawDocumentUrl;
    const safeDocument = !!safeSenadoAgendaDocument(rawDocumentUrl);
    if (hasDocument && safeDocument && !selectedDocumentUrls.has(entry)) {
      const result = await senateAgendaItemEvent(entry, fetcher, capturedAt, false);
      const event = result.event ? { ...result.event, coverageWarnings: unique([...(result.event.coverageWarnings || []), 'Documento omitido pelo limite local da coleta.']) } : undefined;
      return { event, warning: 'Documento omitido pelo limite local da coleta.' };
    }
    return senateAgendaItemEvent(entry, fetcher, capturedAt);
  });
  for (const item of normalizedItems) {
    if (item.event) events.push(item.event);
    if (item.retryable) retryableFailure = true;
    if (item.warning) {
      warnings.push(item.warning);
    }
  }
  const warning = boundedWarning(warnings);
  return {
    status: 'partial',
    events,
    sourceCheckpoint: retryableFailure ? retryCheckpoint(input) : window.through,
    ...(warning ? { warning } : {}),
  };
}
