import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { mapLimit, normalizeMatchText, UNCONFIRMED_ISSUER_WARNING, type MonitorEvent, type MonitorSource, type MonitorSourceResponse } from './legislative-monitor-core';
import { boundedSourceFetch, collectionWindowEnd, finishSourceRecovery, openSourceRecovery, SourceReadBudgetError, type SourceRecovery } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type DailyProgress = { day: string; page: number; total?: number; pages?: number; firstPageIds: string[]; hashes: string[]; ids: string[]; complete: boolean; retryAfter?: string };
type JournalProgress = { id: string; page: number; total?: number; pages?: number; hashes: string[]; ids?: string[]; complete: boolean; from?: string; through?: string; ranges?: Array<{ from: string; through: string }>; windowIds?: string[]; daily?: DailyProgress; retryAfter?: string };
type Recovery = SourceRecovery & { journals?: JournalProgress[]; lastBatchPriority?: 'today' | 'historical' };
type Limits = { pageSize?: number; maxItems?: number; maxListPages?: number; maxDetailBytes?: number; maxAttachmentBytes?: number; maxEventBodyCharacters?: number; maxAttachmentEvidenceBytes?: number; maxEventEvidenceBytes?: number; enableOcr?: boolean; maxOcrPages?: number; includeRawEvidence?: boolean };
type IssuerScope = 'in-scope' | 'out-of-scope' | 'unknown';
const API = 'https://do-api-web-search.doe.sp.gov.br';
const EXECUTIVO = 'ca96256b-6ca1-407f-866e-567ef9430123';
const EMPRESARIAL = '8e1f4298-811b-4e36-0df1-08db6b8c9f7b';
const JUCESP = 'fe4c14dc-e256-4834-b19f-8fd84d664171';
const JOURNALS = [EXECUTIVO, EMPRESARIAL, JUCESP];
const EXCLUDED_PREFIX = 'excluded-other-power-v1';
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const clean = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
class OfficialSourceHttpError extends Error {
  constructor(status: number, readonly retryAt?: string) { super(`HTTP ${status}`); }
}
class InvalidOfficialJsonError extends Error {
  constructor(readonly contentSha256: string, readonly contentType?: string | null, readonly declaredContentLength?: number) { super('JSON oficial inválido.'); this.name = 'InvalidOfficialJsonError'; }
}
class SourceResponseError extends Error {
  constructor(message: string, readonly contentType?: string | null, readonly declaredContentLength?: number) { super(message); this.name = 'SourceResponseError'; }
}
class SourceBodyLimitError extends Error {
  constructor(readonly maxBytes: number, readonly observedBytes: number, readonly declaredContentLength?: number) {
    super('Resposta acima do limite.');
    this.name = 'SourceBodyLimitError';
  }
}
class EventBodyLimitError extends Error {
  constructor(readonly maxCharacters: number, readonly observedCharacters: number) {
    super('Texto integral acima do orçamento; não será truncado.');
    this.name = 'EventBodyLimitError';
  }
}
class SourceEvidenceLimitError extends Error {
  constructor(readonly scope: 'attachment-bundle' | 'event', readonly maxBytes: number, readonly observedBytes: number) {
    super(scope === 'attachment-bundle' ? 'Evidências de anexos acima do orçamento; não serão truncadas.' : 'Evidência integral acima do orçamento; ato retido.');
    this.name = 'SourceEvidenceLimitError';
  }
}
function contentLengthOf(response: Response) {
  const header = response.headers.get('content-length');
  if (header === null || !header.trim()) return undefined;
  const value = Number(header);
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
function safeErrorName(error: unknown) {
  const name = error instanceof Error ? error.name : 'NonError';
  return /^[A-Za-z][A-Za-z0-9_.]{0,63}$/.test(name) ? name : 'UnknownError';
}
async function readSourceBuffer(response: Response, maxBytes: number) {
  const declaredContentLength = contentLengthOf(response);
  if (declaredContentLength !== undefined && declaredContentLength > maxBytes) {
    try { await response.body?.cancel(); } catch { /* Keep the size failure. */ }
    throw new SourceBodyLimitError(maxBytes, 0, declaredContentLength);
  }
  if (!response.body) return { bytes: Buffer.alloc(0), declaredContentLength };
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let observedBytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      observedBytes += value.byteLength;
      if (observedBytes > maxBytes) throw new SourceBodyLimitError(maxBytes, observedBytes, declaredContentLength);
      chunks.push(Buffer.from(value));
    }
    return { bytes: Buffer.concat(chunks, observedBytes), declaredContentLength };
  } catch (error) {
    try { await reader.cancel(error); } catch { /* Keep the original failure. */ }
    throw error;
  } finally {
    reader.releaseLock();
  }
}
function retryAtFromHeader(value: string | null, now: string) {
  const header = value?.trim();
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return new Date(Date.parse(now) + seconds * 1000).toISOString();
  const timestamp = Date.parse(header);
  return Number.isFinite(timestamp) && timestamp >= Date.parse(now) ? new Date(timestamp).toISOString() : undefined;
}
function retryAtFor(error: unknown, now: string) {
  return error instanceof OfficialSourceHttpError && error.retryAt
    ? error.retryAt
    : new Date(Date.parse(now) + 60 * 60 * 1000).toISOString();
}
function parseExcludedMarker(value: string) {
  const match = value.match(/^excluded-other-power-v1:([a-f0-9-]{36}):([a-f0-9-]{36}):([a-f\d]{64}):(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)$/i);
  if (!match || !uuid(match[1]) || !uuid(match[2]) || !Number.isFinite(Date.parse(match[4]))) return undefined;
  return { id: match[1], journalId: match[2] };
}
function readExcludedMarkers(value?: string) {
  const markers = new Map<string, string>();
  if (!value?.trim().startsWith('{')) return markers;
  let saved: { seen?: unknown[] };
  try { saved = JSON.parse(value); }
  catch { return markers; }
  if (!Array.isArray(saved.seen)) return markers;
  for (const item of saved.seen) {
    if (typeof item !== 'string' || !item.startsWith(`${EXCLUDED_PREFIX}:`)) continue;
    const record = parseExcludedMarker(item);
    if (!record) throw new Error('Evidência de exclusão DOE-SP inválida; checkpoint preservado.');
    markers.set(record.id, item);
  }
  return markers;
}
function excludedMarker(id: string, journalId: string, bodyHash: string, capturedAt: string) {
  return `${EXCLUDED_PREFIX}:${id}:${journalId}:${bodyHash}:${new Date(capturedAt).toISOString()}`;
}
function failureCode(error: unknown, kind: 'detail' | 'attachment') {
  const message = error instanceof Error ? error.message : '';
  const errorName = error instanceof Error ? error.name : '';
  if (error instanceof SourceReadBudgetError) return `${kind}-execution-budget`;
  if (/classificação institucional do emissor não comprovada/i.test(message)) return 'issuer-unverified';
  if (kind === 'attachment' && /password/i.test(errorName)) return 'attachment-password-protected';
  if (kind === 'attachment' && /Anexo PDF OCR pendente/i.test(message)) return 'attachment-ocr-pending';
  if (kind === 'attachment' && /InvalidPDFException/.test(errorName)) return 'attachment-invalid-pdf';
  if (kind === 'attachment' && /FormatError/.test(errorName)) return 'attachment-malformed-pdf';
  if (kind === 'attachment' && /UnknownErrorException/.test(errorName)) return 'attachment-parser-unknown-error';
  if (kind === 'attachment' && /PDF sem camada de texto; todas as páginas contêm imagem/i.test(message)) return 'attachment-image-only-no-text';
  if (kind === 'attachment' && /PDF sem camada de texto; parte das páginas contém imagem/i.test(message)) return 'attachment-mixed-images-no-text';
  if (kind === 'attachment' && /PDF sem camada de texto nem imagem raster/i.test(message)) return 'attachment-no-text-no-images';
  if (kind === 'attachment' && /inventário de imagem do PDF falhou/i.test(message)) return 'attachment-image-inspection-failed';
  if (/HTTP 429\b/i.test(message)) return `${kind}-http-429`;
  const status = message.match(/HTTP (\d{3})\b/i)?.[1];
  if (status && status.startsWith('5')) return `${kind}-http-5xx`;
  if (status && status.startsWith('4')) return `${kind}-http-4xx`;
  if (/Resposta acima do limite/i.test(message)) return kind === 'attachment' ? 'attachment-file-over-10mb' : 'detail-source-over-12mb';
  if (/Evidências de anexos acima do orçamento/i.test(message)) return 'attachment-bundle-over-10mb';
  if (/Evidência integral acima do orçamento/i.test(message)) return 'detail-evidence-over-12mb';
  if (kind === 'detail' && /URL pública do ato inválida/i.test(message)) return 'detail-url-invalid';
  if (kind === 'detail' && /identidade ou quantidade de anexos inválida/i.test(message)) return 'detail-attachments-invalid';
  if (kind === 'detail' && /JSON oficial inválido|JSON oficial esperado/i.test(message)) return 'detail-json-invalid';
  if (kind === 'detail' && /Texto integral vazio/i.test(message)) return 'detail-text-empty';
  if (kind === 'detail' && /Texto integral acima do orçamento/i.test(message)) return 'detail-text-over-2m-characters';
  if (kind === 'detail' && /HTML do ato sem texto confirmável/i.test(message)) return 'detail-html-empty';
  if (kind === 'detail' && /Evidência integral acima do orçamento/i.test(message)) return 'detail-evidence-over-budget';
  if (/acima do orçamento|excede o orçamento|acima do limite|acima do teto/i.test(message)) return `${kind}-over-budget`;
  if (kind === 'attachment' && /mime/i.test(message)) return 'attachment-mime-invalid';
  if (kind === 'attachment' && /assinatura binária/i.test(message)) return 'attachment-signature-invalid';
  if (kind === 'attachment' && /sem texto extraível/i.test(message)) return 'attachment-empty-extraction';
  if (/identidade|metadados divergentes/i.test(message)) return 'detail-identity-mismatch';
  if (kind === 'attachment') return 'attachment-read-failed';
  if (/HTTP|timeout|fetch failed|network/i.test(message)) return 'detail-unavailable';
  return 'detail-invalid-response';
}
function recordFailure(task: SourceRecovery['pending'][number], error: unknown, kind: 'detail' | 'attachment', evidence?: Record<string, unknown>) {
  const code = failureCode(error, kind);
  task.progress.lastFailure = code;
  task.progress.failureCount = (Number.isSafeInteger(task.progress.failureCount) ? task.progress.failureCount : 0) + 1;
  const prior = Array.isArray(task.progress.failureCodes) ? task.progress.failureCodes.filter((value: unknown) => typeof value === 'string') : [];
  task.progress.failureCodes = [...new Set([...prior, code])].slice(-8);
  if (error instanceof OfficialSourceHttpError && error.retryAt) task.progress.retryAfter = error.retryAt;
  if (evidence) {
    if (kind === 'detail') task.progress.detailEvidence = { ...evidence, code };
    else {
      const previous = Array.isArray(task.progress.attachmentFailures) ? task.progress.attachmentFailures : [];
      task.progress.attachmentFailures = [...previous, { ...evidence, code }].slice(-20);
    }
  }
}
const saoPauloDay = (value: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const day = (value: unknown): string | undefined => {
  const date = typeof value === 'string' ? value.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : undefined;
};
function nextDay(value: string): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}
function publicArticleUrl(value: unknown) {
  const slug = typeof value === 'string' ? value.trim() : '';
  if (!slug) return undefined;
  const segments = slug.split('/');
  const encoded: string[] = [];
  for (const segment of segments) {
    let decoded: string;
    try { decoded = decodeURIComponent(segment); }
    catch { return undefined; }
    if (!decoded || decoded === '.' || decoded === '..' || /[\\/?#\u0000-\u001f\u007f]/.test(decoded)) return undefined;
    encoded.push(encodeURIComponent(decoded));
  }
  return `https://doe.sp.gov.br/${encoded.join('/')}`;
}

// Official state directory pages checked 01/12/2026. Unknown issuers are shown separately;
// absence from this list is never used as proof that an issuer is private.
const COMPANY_DIRECTORY = 'https://www.sp.gov.br/sp/institucional/estrutura/empresas';
const departmentNames = [
  'Administração Penitenciária', 'Agricultura e Abastecimento', 'Casa Civil', 'Casa Militar e Defesa Civil',
  'Ciência, Tecnologia e Inovação', 'Comunicação', 'Controladoria Geral do Estado', 'Cultura, Economia e Indústria Criativas',
  'Desenvolvimento Econômico', 'Desenvolvimento Social', 'Desenvolvimento Urbano e Habitação', 'Direitos da Pessoa com Deficiência',
  'Educação', 'Esportes', 'Fazenda e Planejamento', 'Gestão e Governo Digital', 'Governo e Relações Institucionais',
  'Justiça e Cidadania', 'Meio Ambiente, Infraestrutura e Logística', 'Parcerias em Investimentos', 'Políticas para a Mulher',
  'Procuradoria Geral do Estado', 'Projetos Estratégicos', 'Saúde', 'Segurança Pública', 'Transportes Metropolitanos', 'Turismo e Viagens',
].map(normalizeMatchText);
const institutionAliases = [
  'AGEM', 'AGEMCAMP', 'AGEMVALE', 'ARSESP', 'ARTESP', 'CBPM', 'Centro Paula Souza', 'DER', 'Detran.SP', 'FAMEMA', 'FAMERP',
  'HC Botucatu', 'HC FAMEMA', 'HC USP-RP', 'HC USP-SP', 'IAMSPE', 'IMESC', 'IPEM-SP', 'IPEN', 'JUCESP', 'SP Águas', 'SPPREV',
  'UNESP', 'UNICAMP', 'USP', 'FAPESP', 'FDE', 'FUNAP', 'Fundação Casa', 'Fundação Florestal', 'Fundação Itesp',
  'Fundação Padre Anchieta', 'Fundação Procon-SP', 'FURP', 'Memorial da América Latina', 'Oncocentro', 'Pró-Sangue', 'SEADE', 'PREVCOM', 'UNIVESP',
  'Universidade de São Paulo', 'Universidade Estadual de Campinas', 'Universidade Estadual Paulista',
  'Gabinete do Governador', 'Atos do Governador', 'Governador do Estado',
].map(normalizeMatchText);
const companyNames = [
  'CDHU', 'Companhia de Desenvolvimento Habitacional e Urbano', 'CETESB', 'Companhia Ambiental do Estado de São Paulo',
  'Companhia Docas de São Sebastião', 'CPP', 'Companhia Paulista de Parcerias', 'CPSEC', 'Companhia Paulista de Securitização',
  'CPTM', 'Companhia Paulista de Trens Metropolitanos', 'Desenvolve SP', 'Agência de Fomento do Estado de São Paulo',
  'IPT', 'Instituto de Pesquisas Tecnológicas', 'Metrô', 'Companhia do Metropolitano de São Paulo',
  'Prodesp', 'Companhia de Processamento de Dados do Estado de São Paulo',
].map(normalizeMatchText);
function companyIssuer(value: unknown) {
  const name = normalizeMatchText(clean(value)).replace(/\s*[-–]\s*/g, ' - ');
  return companyNames.some(alias => name === alias || name.startsWith(`${alias} - `) || name.endsWith(` - ${alias}`) || name === `${alias} s.a.` || name === `${alias} s/a`);
}
function classifyExecutiveScope(detail: Record<string, any>, listingHierarchy?: unknown): IssuerScope {
  const hierarchy = clean(listingHierarchy).split(/\s*[>›/|]\s*/).filter(Boolean);
  const detailGroups = [detail.firstLevelSectionName, detail.secondLevelSectionName, detail.section];
  const groups = detailGroups.some(value => clean(value)) ? detailGroups : hierarchy;
  if (groups.some(value => /ministerio publico|procuradoria.geral de justica|tribunal|assembleia legislativa|defensoria publica|poder judiciario|prefeitura|municipio|governo federal|ministerio federal|poder executivo federal|empresa privada|sociedade privada/.test(normalizeMatchText(clean(value))))) return 'out-of-scope';
  if (detail.journalId === JUCESP) return 'in-scope';
  if (detail.journalId !== EXECUTIVO && detail.journalId !== EMPRESARIAL) return 'unknown';
  if (groups.some(value => /^(?:atos da jucesp|jucesp)$/i.test(clean(value))) || groups.some(companyIssuer)) return 'in-scope';
  return groups.some(value => {
    const name = normalizeMatchText(clean(value));
    const portfolio = name.replace(/^secretaria (?:(?:estadual|de estado) )?(?:de|da|do|das|dos) /, '').replace(/^secretaria extraordinaria (?:de|da|do|das|dos) /, '');
    return departmentNames.includes(portfolio) || institutionAliases.some(alias => name === alias || name.endsWith(` - ${alias}`) || name.startsWith(`${alias} - `));
  }) ? 'in-scope' : 'unknown';
}

async function capture(url: URL, fetcher: typeof fetch, now: string, maxBytes: number) {
  if (url.origin !== API) throw new Error('Origem oficial inválida.');
  const response = await fetcher(url, { redirect: 'error', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* Preserve the original HTTP failure. */ }
    throw new OfficialSourceHttpError(response.status, retryAtFromHeader(response.headers.get('retry-after'), now));
  }
  const contentType = response.headers.get('content-type');
  const declaredContentLength = contentLengthOf(response);
  if (!/application\/json/i.test(contentType || '')) {
    try { await response.body?.cancel(); } catch { /* Preserve the MIME diagnostic. */ }
    throw new SourceResponseError('JSON oficial esperado.', contentType, declaredContentLength);
  }
  const { bytes } = await readSourceBuffer(response, maxBytes);
  let data: Record<string, any>;
  try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Record<string, any>; }
  catch { throw new InvalidOfficialJsonError(sha(bytes), contentType, declaredContentLength); }
  return { bytes, data };
}

/** Public DOE-SP API used by its own portal. Every full-body request has a retained task. */
export async function collectExecutiveSpSource(input: Input, fetcher: typeof fetch = fetch, limits: Limits = {}): Promise<MonitorSourceResponse> {
  const collectionStartedAt = Date.now();
  let excluded: Map<string, string>;
  try { excluded = readExcludedMarkers(input.state?.sourceCheckpoint); }
  catch (error) { return { status: 'error', events: [], error: (error as Error).message }; }
  let recovery: Recovery;
  try { recovery = openSourceRecovery('executivo-sp', input); }
  catch (error) { return { status: 'error', events: [], error: (error as Error).message }; }
  recovery.seen = [...excluded.values()];
  const today = saoPauloDay(collectionWindowEnd(input));
  recovery.through = today;
  const warnings = new Set<string>([
    'Piloto Executivo SP: associação de todos os atos às edições regulares e suplementares ainda não comprovada; data civil não confirma hora de publicação.',
  ]);
  const events: MonitorEvent[] = [];
  const boundedRequest = boundedSourceFetch(fetcher, 400, 120_000);
  const request: typeof fetch = async (resource, init) => {
    try { return await boundedRequest(resource, init); }
    catch (error) {
      const method = (init?.method || (resource instanceof Request ? resource.method : 'GET')).toUpperCase();
      if (!(error instanceof TypeError) || method !== 'GET' || input.signal?.aborted) throw error;
      // Retry one connection failure within the same request/time budgets.
      // HTTP responses, including 429/Retry-After, are handled by the adapter.
      return boundedRequest(resource, init);
    }
  };
  let ocrModule: typeof import('./official-pdf-ocr') | undefined;
  let ocrSession: import('./official-pdf-ocr').OfficialPdfOcrSession | undefined;
  const getOcrSession = async () => {
    if (limits.enableOcr !== true) return undefined;
    ocrModule ??= await import('./official-pdf-ocr');
    ocrSession ??= ocrModule.createOfficialPdfOcrSession({ signal: input.signal, deadlineAt: collectionStartedAt + 120_000, maxPages: limits.maxOcrPages ?? 2, maxPagePixels: 2_000_000, maxPageTimeoutMs: 10_000 });
    return { module: ocrModule, session: ocrSession };
  };
  const maxDetailBytes = Math.max(1, Math.min(50_000_000, limits.maxDetailBytes || 12_000_000));
  const maxAttachmentBytes = Math.max(1, Math.min(100_000_000, limits.maxAttachmentBytes || 10_000_000));
  const maxAttachmentEvidenceBytes = Math.max(1, Math.min(100_000_000, limits.maxAttachmentEvidenceBytes || 10_000_000));
  const maxEventEvidenceBytes = Math.max(1, Math.min(100_000_000, limits.maxEventEvidenceBytes || 12_000_000));
  const maxEventBodyCharacters = Math.max(1, Math.min(20_000_000, limits.maxEventBodyCharacters || 2_000_000));
  const pageSize = Math.max(1, Math.min(100, limits.pageSize || 100));
  const maxItems = Math.max(1, Math.min(350, limits.maxItems || 350));
  const maxListPages = Math.max(1, Math.min(3, limits.maxListPages || 3));
  const keepCompletedCatalog = Boolean(input.queryFromDay && input.queryThroughDay && recovery.listingComplete &&
    recovery.journals?.every(journal => journal.complete && (!journal.daily || journal.daily.day !== today || (journal.daily.total !== undefined && journal.daily.complete))));
  // openSourceRecovery starts the next window while preserving failed documents.
  if (!recovery.journals || (!keepCompletedCatalog && recovery.journals.every(journal => journal.complete && (!journal.daily || journal.daily.day !== today || (journal.daily.total !== undefined && journal.daily.complete))))) {
    recovery.journals = JOURNALS.map(id => ({ id, page: 1, hashes: [], ids: [], complete: false }));
  }
  if (recovery.journals.length !== JOURNALS.length || recovery.journals.some((journal, index) => journal.id !== JOURNALS[index] || !Number.isSafeInteger(journal.page) || journal.page < 1 || !Array.isArray(journal.hashes) || (journal.retryAfter !== undefined && !Number.isFinite(Date.parse(journal.retryAfter))) || (journal.ids !== undefined && (!Array.isArray(journal.ids) || !journal.ids.every(uuid))))) {
    return { status: 'error', events: [], error: 'Retomada de cadernos SP inválida; progresso preservado.' };
  }
  if (recovery.lastBatchPriority !== undefined && recovery.lastBatchPriority !== 'today' && recovery.lastBatchPriority !== 'historical') return { status: 'error', events: [], error: 'Prioridade de retomada SP inválida; progresso preservado.' };
  const queued = new Set(recovery.pending.map(task => task.id));
  const seen = new Set([...recovery.journals.flatMap(journal => journal.ids || []), ...excluded.keys()]);
  let excludedThisRun = 0;
  const due = (task: SourceRecovery['pending'][number]) => !task.progress.retryAfter || Date.parse(task.progress.retryAfter) <= Date.parse(input.now);
  const readPage = async (journal: JournalProgress, from: string, through: string, page: number) => {
    const url = new URL('/v2/advanced-search/publications', API);
    for (const [key, value] of Object.entries({ periodStartingDate: from, FromDate: from, ToDate: through, JournalId: journal.id, PageNumber: page, PageSize: pageSize, SortField: 'Date' })) url.searchParams.set(key, String(value));
    const { data } = await capture(url, request, input.now, maxDetailBytes);
    if (!Array.isArray(data.items) || !Number.isSafeInteger(data.totalItems) || data.totalItems < 0 || !Number.isSafeInteger(data.totalPages) || data.totalPages < 0 || data.currentPage !== page || !Number.isSafeInteger(data.pageSize) || data.pageSize < 1 || data.totalPages !== Math.ceil(data.totalItems / data.pageSize) || data.hasNextPage !== (page < data.totalPages)) throw new Error('Página ou total oficial SP inconsistente.');
    if (data.items.length !== Math.min(data.pageSize, Math.max(0, data.totalItems - (page - 1) * data.pageSize))) throw new Error('Página ou total oficial SP inconsistente.');
    return data as Record<string, any>;
  };
  const enqueueRows = (journal: JournalProgress, rows: Record<string, any>[]) => {
    for (const row of rows) {
      if (!seen.has(row.id) && !queued.has(row.id)) {
        recovery.pending.push({ id: row.id, seed: { ...row, journalId: journal.id, capturedAt: input.now }, progress: {} });
        queued.add(row.id);
      }
      seen.add(row.id);
      if (!journal.ids!.includes(row.id)) journal.ids!.push(row.id);
    }
  };
  // Bounded pages from each journal avoid starving companies behind the Executivo journal.
  for (const journal of keepCompletedCatalog ? [] : recovery.journals) {
    if (!journal.ids) { journal.ids = []; journal.page = 1; journal.hashes = []; journal.complete = false; delete journal.total; delete journal.pages; }
    if (!journal.from) {
      journal.from = recovery.from; journal.through = recovery.through; journal.ranges = []; journal.windowIds = [];
      // Existing checkpoints keep global IDs, but re-enumerate the current window to validate counts.
      journal.page = 1; journal.hashes = []; delete journal.total; delete journal.pages;
    }
    if (!day(journal.from) || !day(journal.through) || journal.from < recovery.from || journal.through! > recovery.through || journal.from > journal.through! || !Array.isArray(journal.ranges) || !journal.ranges.every(range => range && day(range.from) && day(range.through) && range.from >= recovery.from && range.through <= recovery.through && range.from <= range.through) || !Array.isArray(journal.windowIds)) return { status: 'error', events: [], error: 'Intervalos do catálogo SP inválidos; progresso preservado.' };
    const latestThrough = [journal.through, ...journal.ranges.map(range => range.through)].sort().at(-1)!;
    if (latestThrough < today) {
      journal.ranges.push({ from: nextDay(latestThrough), through: today });
      journal.complete = false;
    }
    let daily = journal.daily?.day === today ? journal.daily : { day: today, page: 1, firstPageIds: [], hashes: [], ids: [], complete: false };
    if (!Number.isSafeInteger(daily.page) || daily.page < 1 || !Array.isArray(daily.firstPageIds) || !daily.firstPageIds.every(uuid) || new Set(daily.firstPageIds).size !== daily.firstPageIds.length || !Array.isArray(daily.ids) || !daily.ids.every(uuid) || new Set(daily.ids).size !== daily.ids.length || daily.firstPageIds.some(id => !daily.ids.includes(id)) || !Array.isArray(daily.hashes) || !daily.hashes.every(hash => /^[a-f\d]{64}$/i.test(hash)) || (daily.total !== undefined && (!Number.isSafeInteger(daily.total) || daily.total < 0)) || (daily.pages !== undefined && (!Number.isSafeInteger(daily.pages) || daily.pages < 0)) || (daily.retryAfter !== undefined && !Number.isFinite(Date.parse(daily.retryAfter))) || (daily.complete && (daily.total === undefined || daily.pages === undefined || daily.ids.length !== daily.total))) return { status: 'error', events: [], error: 'Retomada diária SP inválida; progresso preservado.' };
    let dailyFailed = false;
    if (daily.retryAfter && Date.parse(daily.retryAfter) > Date.parse(input.now)) {
      dailyFailed = true;
      warnings.add('A listagem diária DOE-SP aguarda o Retry-After informado pela fonte; página preservada.');
    } else {
      delete daily.retryAfter;
      try {
        const first = await readPage(journal, today, today, 1);
        const firstRows = first.items as Record<string, any>[];
        if (!firstRows.every(row => uuid(row.id) && day(row.date) === today && clean(row.title))) throw new Error('Identidade ou data ausente na página diária SP.');
        if (new Set(firstRows.map(row => row.id)).size !== firstRows.length) throw new Error('Página diária SP repetida; catálogo permanece pendente.');
        const firstIds = firstRows.map(row => row.id);
        const previousFirstPageIds = new Set(daily.firstPageIds);
        const changed = daily.total !== undefined && (daily.total !== first.totalItems || daily.pages !== first.totalPages || firstIds.length !== daily.firstPageIds.length || firstIds.some(id => !previousFirstPageIds.has(id)));
        if (changed) {
          daily = { day: today, page: 1, total: first.totalItems, pages: first.totalPages, firstPageIds: [], hashes: [], ids: [], complete: false };
          warnings.add('A primeira página ou total DOE-SP de hoje mudou; a paginação diária foi reiniciada sem apagar atos já enfileirados.');
        }
        enqueueRows(journal, firstRows);
        const firstHash = sha(JSON.stringify(firstIds));
        if (daily.total === undefined || changed) { daily.ids = [...firstIds]; daily.hashes = firstIds.length ? [firstHash] : []; daily.page = 2; }
        daily.total = first.totalItems;
        daily.pages = first.totalPages;
        daily.firstPageIds = firstIds;
        if (first.totalPages <= 1) {
          if (daily.ids.length !== first.totalItems) throw new Error('Total de identidades diárias DOE-SP divergente.');
          daily.complete = true;
          daily.page = 1;
        } else if (daily.complete && !changed) {
          if (daily.ids.length !== first.totalItems) throw new Error('Total de identidades diárias DOE-SP divergente.');
          daily.page = 1;
        } else {
          daily.complete = false;
          for (let pageCount = 1; pageCount < maxListPages && daily.page <= first.totalPages && (daily.page - 1) * pageSize < 10_000; pageCount++) {
            const page = await readPage(journal, today, today, daily.page);
            if (page.totalItems !== first.totalItems || page.totalPages !== first.totalPages) throw new Error('Total DOE-SP mudou durante a paginação diária; página continua pendente.');
            const rows = page.items as Record<string, any>[];
            if (!rows.every(row => uuid(row.id) && day(row.date) === today && clean(row.title))) throw new Error('Identidade ou data ausente na página diária SP.');
            const ids = rows.map(row => row.id);
            const hash = sha(JSON.stringify(ids));
            if (new Set(ids).size !== ids.length || ids.some(id => daily.ids.includes(id)) || (ids.length && daily.hashes.includes(hash))) throw new Error('Sobreposição na paginação diária DOE-SP; cobertura permanece pendente.');
            enqueueRows(journal, rows);
            daily.ids.push(...ids);
            if (ids.length) daily.hashes.push(hash);
            if (!page.hasNextPage) {
              if (daily.ids.length !== page.totalItems) throw new Error('Total de identidades diárias DOE-SP divergente.');
              daily.complete = true;
              daily.page = 1;
              break;
            } else daily.page++;
          }
          if (first.totalItems > 10_000) warnings.add('O caderno DOE-SP de hoje excede dez mil itens; a paginação além do limite permanece pendente.');
        }
      } catch (error) {
        dailyFailed = true;
        daily.complete = false;
        if (error instanceof OfficialSourceHttpError && error.retryAt) daily.retryAfter = error.retryAt;
        warnings.add(error instanceof Error ? error.message : 'Falha ao consultar a listagem diária DOE-SP.');
      }
    }
    journal.daily = daily;
    for (let pageCount = 0; pageCount < maxListPages; pageCount++) {
    if (journal.complete || recovery.pending.filter(due).length > 600) continue;
    if (journal.retryAfter && Date.parse(journal.retryAfter) > Date.parse(input.now)) {
      warnings.add('A listagem DOE-SP aguarda o Retry-After informado pela fonte; página preservada.');
      continue;
    }
    delete journal.retryAfter;
    try {
      const data = await readPage(journal, journal.from!, journal.through!, journal.page);
      const rows = data.items;
      // The public index returns empty pages beyond result 10,000 despite larger totals.
      if (data.totalItems > 10_000) {
        if (journal.from === journal.through) throw new Error('Dia com mais de 10 mil atos: falta partição oficial adicional; enumeração permanece pendente.');
        const first = Date.parse(journal.from!), last = Date.parse(journal.through!);
        const middle = new Date(first + Math.floor((last - first) / 86_400_000 / 2) * 86_400_000).toISOString().slice(0, 10);
        journal.ranges!.unshift({ from: new Date(Date.parse(middle) + 86_400_000).toISOString().slice(0, 10), through: journal.through! });
        journal.through = middle; journal.page = 1; journal.hashes = []; journal.windowIds = []; delete journal.total; delete journal.pages;
        continue;
      }
      if (journal.total !== undefined && (journal.total !== data.totalItems || journal.pages !== data.totalPages)) {
        journal.page = 1; journal.hashes = []; journal.windowIds = []; delete journal.total; delete journal.pages;
        throw new Error('Total alterado; catálogo será reconciliado sem descartar os atos já descobertos.');
      }
      if (!rows.every((row: Record<string, any>) => uuid(row.id) && day(row.date) && day(row.date)! >= journal.from! && day(row.date)! <= journal.through! && clean(row.title))) throw new Error('Identidade ou data ausente na página SP.');
      if (new Set(rows.map((row: Record<string, any>) => row.id)).size !== rows.length || rows.some((row: Record<string, any>) => journal.windowIds!.includes(row.id))) {
        journal.page = 1; journal.hashes = []; journal.windowIds = []; delete journal.total; delete journal.pages;
        throw new Error('Sobreposição de itens entre páginas; catálogo será reconciliado sem perder a fila.');
      }
      const hash = sha(JSON.stringify(rows.map((row: Record<string, any>) => row.id)));
      if (rows.length && journal.hashes.includes(hash)) throw new Error('Página repetida; não confirma progresso.');
      enqueueRows(journal, rows);
      journal.total = data.totalItems; journal.pages = data.totalPages; journal.hashes.push(hash);
      journal.windowIds!.push(...rows.map((row: Record<string, any>) => row.id));
      if (!data.hasNextPage) {
        if (journal.windowIds!.length !== data.totalItems) throw new Error('Total de identidades da janela SP divergente.');
        const next = journal.ranges!.shift();
        if (next) { journal.from = next.from; journal.through = next.through; journal.page = 1; journal.hashes = []; journal.windowIds = []; delete journal.total; delete journal.pages; }
        else journal.complete = true;
      } else journal.page++;
    } catch (error) {
      if (error instanceof OfficialSourceHttpError && error.retryAt) journal.retryAfter = error.retryAt;
      warnings.add((error as Error).message); break;
    }
    }
    if (dailyFailed) journal.daily.complete = false;
  }
  const dueTasks = recovery.pending.filter(due);
  const todayTasks = dueTasks.filter(task => task.seed.date?.slice(0, 10) === today);
  const historicalTasks = dueTasks.filter(task => task.seed.date?.slice(0, 10) !== today);
  let batch: typeof dueTasks;
  if (maxItems === 1 && todayTasks.length && historicalTasks.length) {
    const takeToday = recovery.lastBatchPriority !== 'today';
    batch = (takeToday ? todayTasks : historicalTasks).slice(0, 1);
    recovery.lastBatchPriority = takeToday ? 'today' : 'historical';
  } else {
    const todayLimit = historicalTasks.length && maxItems > 1 ? Math.ceil(maxItems / 2) : maxItems;
    batch = todayTasks.slice(0, todayLimit);
    batch.push(...historicalTasks.slice(0, maxItems - batch.length));
    const selected = new Set(batch.map(task => task.id));
    for (const task of [...todayTasks, ...historicalTasks]) {
      if (batch.length >= maxItems) break;
      if (!selected.has(task.id)) { batch.push(task); selected.add(task.id); }
    }
  }
  const active = new Set(batch.map(task => task.id));
  recovery.pending = recovery.pending.filter(task => !active.has(task.id));
  try { await mapLimit(batch, 6, async task => {
    let detailUrl: string | undefined;
    let detailHash: string | undefined;
    try {
      const url = new URL(`/v2/publications/${task.id}`, API);
      detailUrl = url.href;
      const { bytes, data } = await capture(url, request, input.now, maxDetailBytes);
      detailHash = sha(bytes);
      if (data.id !== task.id || data.journalId !== task.seed.journalId || day(data.date) !== day(task.seed.date) || !clean(data.title) || clean(data.title) !== clean(task.seed.title) || typeof data.content !== 'string' || !Array.isArray(data.attachments)) throw new Error('Corpo com identidade ou metadados divergentes.');
      const scope = classifyExecutiveScope(data, task.seed.hierarchy);
      if (scope === 'out-of-scope') {
        if (!uuid(task.id) || !uuid(task.seed.journalId)) throw new Error('Identidade da exclusão DOE-SP inválida; ato retido para revisão.');
        const marker = excludedMarker(task.id, task.seed.journalId, sha(bytes), input.now);
        if (marker.length > 200) throw new Error('Evidência da exclusão DOE-SP excede o limite; ato retido para revisão.');
        if (!excluded.has(task.id)) excludedThisRun++;
        excluded.set(task.id, marker);
        return;
      }
      const issuerUnconfirmed = scope === 'unknown';
      if (issuerUnconfirmed) warnings.add(UNCONFIRMED_ISSUER_WARNING);
      const $ = load(data.content); $('script,style').remove();
      $('br').replaceWith('\n'); $('p,div,tr,li,h1,h2,h3').append('\n');
      const htmlBody = $.root().text().replace(/\s+/g, ' ').trim();
      const parts = [htmlBody];
      const documents: Array<{ id: string; url: string; contentType: string | null; contentSha256: string; rawContentBase64?: string }> = [];
      const ocrPages: Array<{ attachmentId: string; pageNumber: number; confidence: number; model: string; modelSha256: string }> = [];
      let serializedDocumentBytes = 2;
      const coverageWarnings: string[] = issuerUnconfirmed ? [UNCONFIRMED_ISSUER_WARNING] : [];
      let attachmentFailed = false;
      let immediateContinuation = false;
      let authoritativeAttachmentRetry = false;
      if (data.attachments.length > 20 || !data.attachments.every((attachment: Record<string, any>) => uuid(attachment.id))) throw new Error('Identidade ou quantidade de anexos inválida; ato retido.');
      for (const attachment of data.attachments) {
        const attachmentUrl = new URL(`/v2/publications/attachment/downloadattachment/${attachment.id}`, API);
        let contentType: string | null = null;
        let byteLength: number | undefined;
        let declaredContentLength: number | undefined;
        let contentSha256: string | undefined;
        let pdfPages: number | undefined;
        let pagesWithImages: number | undefined;
        let ocrFailure: string | undefined;
        let attachmentPartialText = '';
        try {
          const response = await request(attachmentUrl, { redirect: 'error', headers: { Accept: 'application/pdf' }, signal: AbortSignal.timeout(20_000) });
          contentType = response.headers.get('content-type');
          if (!response.ok) {
            await response.body?.cancel();
            throw new OfficialSourceHttpError(response.status, retryAtFromHeader(response.headers.get('retry-after'), input.now));
          }
          if (!/(?:application\/pdf|application\/x-pdf|application\/octet-stream|binary\/octet-stream)/i.test(contentType || '')) {
            await response.body?.cancel();
            throw new Error('MIME do anexo oficial não é PDF ou binário genérico.');
          }
          const measured = await readSourceBuffer(response, maxAttachmentBytes);
          const binary = measured.bytes;
          declaredContentLength = measured.declaredContentLength;
          byteLength = binary.length;
          contentSha256 = sha(binary);
          if (binary.subarray(0, 5).toString() !== '%PDF-') throw new Error('Assinatura binária do anexo não é PDF.');
          const document = { id: attachment.id, url: attachmentUrl.href, contentType, contentSha256,
            ...(limits.includeRawEvidence !== false ? { rawContentBase64: binary.toString('base64') } : {}) };
          serializedDocumentBytes += Buffer.byteLength(JSON.stringify(document)) + (documents.length ? 1 : 0);
          documents.push(document);
          if (serializedDocumentBytes > maxAttachmentEvidenceBytes) throw new SourceEvidenceLimitError('attachment-bundle', maxAttachmentEvidenceBytes, serializedDocumentBytes);
          const openParser = async () => limits.enableOcr === true
            ? await (await import('./official-pdf-reader')).createBoundedOfficialPdfReader(binary, { signal: input.signal, deadlineAt: collectionStartedAt + 120_000 })
            : new (await import('pdf-parse')).PDFParse({ data: new Uint8Array(binary) });
          let parser = await openParser();
          let extracted: string;
          try {
            const pageTexts = (await parser.getText()).pages.map(page => clean(page.text));
            extracted = pageTexts.join('\n').trim();
            attachmentPartialText = extracted;
            const needsPageInventory = !extracted || (limits.enableOcr === true && pageTexts.some(text => !text));
            if (needsPageInventory) {
              const info = await parser.getInfo({ parsePageInfo: true });
              pdfPages = info.total;
              const textlessPages = pageTexts.flatMap((text, index) => text ? [] : [index + 1]);
              let imagePageNumbers: number[];
              try {
                const images = await parser.getImage({ partial: textlessPages, imageBuffer: false, imageDataUrl: false, imageThreshold: 0 });
                imagePageNumbers = images.pages.filter(page => page.images.length > 0).map(page => page.pageNumber);
                pagesWithImages = textlessPages.length === info.total ? imagePageNumbers.length : undefined;
              } catch {
                if (limits.enableOcr !== true || input.signal?.aborted) throw new Error('Anexo PDF válido sem texto; inventário de imagem do PDF falhou.');
                await parser.destroy();
                parser = await openParser();
                imagePageNumbers = textlessPages;
                coverageWarnings.push('Inventário de imagens indisponível; páginas sem texto foram encaminhadas à renderização OCR, sem confirmar a presença de imagens.');
              }
              if (limits.enableOcr !== true) {
                if (info.total > 0 && pagesWithImages === info.total) throw new Error('Anexo PDF sem camada de texto; todas as páginas contêm imagem.');
                if (imagePageNumbers.length > 0) throw new Error('Anexo PDF sem camada de texto; parte das páginas contém imagem.');
                throw new Error('Anexo PDF sem camada de texto nem imagem raster.');
              }
              if (!imagePageNumbers.length) {
                if (!extracted) throw new Error('Anexo PDF sem camada de texto nem imagem raster.');
                if (pageTexts.some(text => !text)) {
                  ocrFailure = 'ocr-page-text-unavailable-without-raster';
                  attachmentPartialText = extracted;
                }
              } else {
                const ocr = await getOcrSession();
                if (!ocr) throw new Error('OCR opt-in indisponível.');
                const saved = task.progress.ocrPagesByAttachment && typeof task.progress.ocrPagesByAttachment === 'object' ? task.progress.ocrPagesByAttachment[attachment.id] : undefined;
                const savedPages: Record<string, { text: string; confidence: number; model: string; modelSha256: string; empty?: true }> = {};
                if (saved?.pdfSha256 === contentSha256 && saved?.pages && typeof saved.pages === 'object' && !Array.isArray(saved.pages)) {
                  for (const [pageKey, value] of Object.entries(saved.pages)) {
                    const pageNumber = Number(pageKey);
                    const page = value as Record<string, unknown>;
                    if (/^[1-9]\d{0,3}$/.test(pageKey) && pageNumber <= info.total && typeof page.text === 'string' && (page.text.trim() || (page.text === '' && page.empty === true)) && page.text.length <= 250_000 && Number.isFinite(page.confidence) && Number(page.confidence) >= 0 && Number(page.confidence) <= 100 && page.model === ocr.module.OCR_MODEL.name && page.modelSha256 === ocr.module.OCR_MODEL.sha256) savedPages[pageKey] = { text: page.text, confidence: Number(page.confidence), model: String(page.model), modelSha256: String(page.modelSha256), ...(page.empty === true ? { empty: true } : {}) };
                  }
                }
                const nextPages: typeof savedPages = { ...savedPages };
                let sawEmptyOcr = false;
                const geometries = new Map(info.pages.map(page => [page.pageNumber, page]));
                for (const pageNumber of imagePageNumbers) {
                  if (pageTexts[pageNumber - 1]) continue;
                  const prior = nextPages[String(pageNumber)];
                  if (prior?.empty === true) { sawEmptyOcr = true; continue; }
                  if (prior && typeof prior.text === 'string' && prior.text.trim() && prior.modelSha256 === ocr.module.OCR_MODEL.sha256) {
                    pageTexts[pageNumber - 1] = prior.text;
                    ocrPages.push({ attachmentId: attachment.id, pageNumber, confidence: prior.confidence, model: prior.model, modelSha256: prior.modelSha256 });
                    continue;
                  }
                  const geometry = geometries.get(pageNumber);
                  if (!geometry) { ocrFailure = `ocr-page-${pageNumber}-geometry-missing`; break; }
                  const result = await ocr.session.recognizePage(parser, pageNumber, { width: geometry.width, height: geometry.height });
                  if (result.status !== 'recognized') { ocrFailure = `ocr-${result.status}`; break; }
                  const empty = !result.text.trim();
                  const pageResult = { text: empty ? '' : result.text, confidence: result.confidence, model: result.model, modelSha256: result.modelSha256, ...(empty ? { empty: true as const } : {}) };
                  nextPages[String(pageNumber)] = pageResult;
                  task.progress.ocrPagesByAttachment = { ...(task.progress.ocrPagesByAttachment || {}), [attachment.id]: { pdfSha256: contentSha256, pages: nextPages } };
                  if (empty) { sawEmptyOcr = true; continue; }
                  pageTexts[pageNumber - 1] = result.text;
                  ocrPages.push({ attachmentId: attachment.id, pageNumber, confidence: result.confidence, model: result.model, modelSha256: result.modelSha256 });
                }
                extracted = pageTexts.join('\n').trim();
                if (!ocrFailure && sawEmptyOcr) ocrFailure = 'ocr-empty-text';
                if (!ocrFailure && imagePageNumbers.some(pageNumber => !pageTexts[pageNumber - 1])) ocrFailure = 'ocr-page-incomplete';
                attachmentPartialText = extracted;
                if (ocrFailure) {
                  immediateContinuation = /^(?:ocr-page-budget|ocr-queue-full|ocr-deadline|ocr-aborted)$/.test(ocrFailure);
                  if (!extracted) throw new Error(`Anexo PDF OCR pendente: ${ocrFailure}.`);
                }
                if (!ocrFailure) {
                  const byAttachment = task.progress.ocrPagesByAttachment;
                  if (byAttachment && typeof byAttachment === 'object') delete byAttachment[attachment.id];
                }
              }
            }
            if (!extracted) throw new Error('Anexo PDF sem texto extraível.');
          } finally { await parser.destroy(); }
          parts.push(extracted);
          if (ocrPages.some(page => page.attachmentId === attachment.id)) coverageWarnings.push('Texto do anexo obtido por OCR local; pode conter inexatidões e não comprova texto integral.');
          if (ocrFailure) {
            attachmentFailed = true;
            const error = new Error(`Anexo PDF OCR pendente: ${ocrFailure}.`);
            recordFailure(task, error, 'attachment', { sourceUrl: attachmentUrl.href, capturedAt: input.now, contentType, contentSha256, pdfPages, pagesWithImages, ocrFailure });
            coverageWarnings.push(`OCR local do anexo oficial ${attachment.id} ficou parcial (${ocrFailure}); o inteiro teor permanece parcial.`);
            warnings.add(`OCR local do anexo oficial ${attachment.id} ficou parcial (${ocrFailure}).`);
          }
        } catch (error) {
          attachmentFailed = true;
          if (error instanceof SourceReadBudgetError) immediateContinuation = true;
          if (error instanceof OfficialSourceHttpError) authoritativeAttachmentRetry = true;
          if (attachmentPartialText) parts.push(attachmentPartialText);
          if (error instanceof SourceBodyLimitError) declaredContentLength = error.declaredContentLength;
          recordFailure(task, error, 'attachment', {
            sourceUrl: attachmentUrl.href, capturedAt: input.now, contentType,
            errorName: safeErrorName(error),
            ...(byteLength !== undefined ? { byteLength } : {}),
            ...(declaredContentLength !== undefined ? { declaredContentLength } : {}),
            ...(error instanceof SourceBodyLimitError ? { observedBytes: error.observedBytes } : {}),
            ...(error instanceof SourceEvidenceLimitError ? { observedEvidenceBytes: error.observedBytes, maxEvidenceBytes: error.maxBytes } : {}),
            ...(contentSha256 ? { contentSha256 } : {}),
            ...(pdfPages !== undefined ? { pdfPages } : {}),
            ...(pagesWithImages !== undefined ? { pagesWithImages } : {}),
            ...(ocrFailure ? { ocrFailure } : {}),
          });
          const warning = ocrFailure
            ? `OCR local do anexo oficial ${attachment.id} ficou parcial (${ocrFailure}); o inteiro teor permanece parcial.`
            : `Anexo oficial ${attachment.id} pendente; o inteiro teor permanece parcial.`;
          if (!coverageWarnings.includes(warning)) coverageWarnings.push(warning);
          warnings.add(error instanceof Error ? error.message : warning);
        }
      }
      if (attachmentFailed && !htmlBody && !parts.slice(1).some(Boolean)) {
        if (immediateContinuation && !authoritativeAttachmentRetry) delete task.progress.retryAfter;
        else if (!(task.progress.retryAfter && Date.parse(task.progress.retryAfter) > Date.parse(input.now))) task.progress.retryAfter = retryAtFor(undefined, input.now);
        recovery.pending.push(task);
        warnings.add('Ato sem texto confirmável neste lote; anexo permanece pendente sem criar ocorrência vazia.');
        return;
      }
      const body = parts.filter(Boolean).join('\n');
      if (!body) throw new Error('Texto integral vazio; ocorrência não foi criada.');
      if (body.length > maxEventBodyCharacters) throw new EventBodyLimitError(maxEventBodyCharacters, body.length);
      const articleUrl = publicArticleUrl(data.slug);
      if (!articleUrl) throw new Error('URL pública do ato inválida.');
      const evidenceBytes = documents.length || attachmentFailed ? Buffer.from(JSON.stringify({ article: data, documents, coverageWarnings, ocrPages })) : bytes;
      if (evidenceBytes.byteLength > maxEventEvidenceBytes) throw new SourceEvidenceLimitError('event', maxEventEvidenceBytes, evidenceBytes.byteLength);
      events.push({
        sourceEventId: `publication:${task.id}`, subjectId: task.id, kind: 'publication',
        ...(issuerUnconfirmed ? { issuerConfirmation: 'unconfirmed' as const } : {}),
        title: clean(data.title), body,
        url: articleUrl, occurredOn: day(data.date),
        ...(coverageWarnings.length ? { coverageWarnings } : {}),
        rawPayload: { listing: task.seed, article: data, documents: documents.map(({ id, url, contentSha256 }) => ({ id, url, contentSha256 })), ocrPages, issuerDirectory: { urls: [COMPANY_DIRECTORY, ...['secretarias', 'autarquias', 'fundacoes'].map(kind => `https://www.sp.gov.br/sp/institucional/estrutura/${kind}`)], checkedOn: '2026-12-01' } },
        evidence: { sourceUrl: url.href, capturedAt: input.now, contentSha256: sha(evidenceBytes), contentType: 'application/json',
          ...(limits.includeRawEvidence !== false ? { rawContentBase64: evidenceBytes.toString('base64') } : {}) },
      });
      if (attachmentFailed) {
        if (immediateContinuation && !authoritativeAttachmentRetry) delete task.progress.retryAfter;
        else if (!(task.progress.retryAfter && Date.parse(task.progress.retryAfter) > Date.parse(input.now))) task.progress.retryAfter = retryAtFor(undefined, input.now);
        recovery.pending.push(task);
      } else {
        delete task.progress.lastFailure;
        delete task.progress.failureCodes;
        delete task.progress.failureCount;
      }
    } catch (error) {
      if (error instanceof SourceReadBudgetError) delete task.progress.retryAfter;
      else task.progress.retryAfter = retryAtFor(error, input.now);
      const errorHash = error instanceof InvalidOfficialJsonError ? error.contentSha256 : detailHash;
      recordFailure(task, error, 'detail', detailUrl ? { sourceUrl: detailUrl, capturedAt: input.now, errorName: safeErrorName(error), ...(errorHash ? { contentSha256: errorHash } : {}), ...(error instanceof SourceResponseError || error instanceof InvalidOfficialJsonError ? { contentType: error.contentType, ...(error.declaredContentLength !== undefined ? { declaredContentLength: error.declaredContentLength } : {}) } : {}), ...(error instanceof SourceBodyLimitError ? { maxBytes: error.maxBytes, observedBytes: error.observedBytes, ...(error.declaredContentLength !== undefined ? { declaredContentLength: error.declaredContentLength } : {}) } : {}), ...(error instanceof EventBodyLimitError ? { maxBodyCharacters: error.maxCharacters, bodyCharacters: error.observedCharacters } : {}), ...(error instanceof SourceEvidenceLimitError ? { maxEvidenceBytes: error.maxBytes, observedEvidenceBytes: error.observedBytes } : {}) } : undefined);
      recovery.pending.push(task);
      warnings.add((error as Error).message);
    }
  }); } finally { await ocrSession?.close(); }
  recovery.seen = [...excluded.values()];
  recovery.listingComplete = keepCompletedCatalog || recovery.journals.every(journal => journal.complete && (!journal.daily || journal.daily.day !== today || (journal.daily.total !== undefined && journal.daily.complete)));
  if (!recovery.listingComplete) warnings.add('Há páginas do catálogo pendentes; a próxima execução retoma a posição de cada caderno.');
  if (recovery.pending.length) warnings.add(`${recovery.pending.length} atos aguardam leitura ou classificação; falha não foi tratada como ausência.`);
  if (excludedThisRun) {
    const label = excludedThisRun === 1 ? '1 ato foi excluído' : `${excludedThisRun} atos foram excluídos`;
    warnings.add(`${label} do recorte por metadados oficiais explícitos de outro Poder; ID, captura e hash SHA-256 foram preservados no checkpoint.`);
  }
  const complete = recovery.listingComplete && recovery.pending.length === 0;
  const sourceCheckpoint = complete ? '' : finishSourceRecovery(recovery, excluded.size > 0);
  return { status: 'partial', events, sourceCheckpoint, warning: [...warnings].join(' ') };
}
