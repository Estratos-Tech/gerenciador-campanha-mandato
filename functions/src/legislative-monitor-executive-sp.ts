import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { mapLimit, normalizeMatchText, type MonitorEvent, type MonitorSource, type MonitorSourceResponse } from './legislative-monitor-core';
import { boundedSourceFetch, finishSourceRecovery, openSourceRecovery, readSourceBytes, type SourceRecovery } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type DailyProgress = { day: string; page: number; total?: number; pages?: number; firstPageIds: string[]; hashes: string[]; ids: string[]; complete: boolean };
type JournalProgress = { id: string; page: number; total?: number; pages?: number; hashes: string[]; ids?: string[]; complete: boolean; from?: string; through?: string; ranges?: Array<{ from: string; through: string }>; windowIds?: string[]; daily?: DailyProgress };
type Recovery = SourceRecovery & { journals?: JournalProgress[]; lastBatchPriority?: 'today' | 'historical' };
type Limits = { pageSize?: number; maxItems?: number; maxListPages?: number };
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
const saoPauloDay = (value: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const day = (value: unknown): string | undefined => {
  const date = typeof value === 'string' ? value.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : undefined;
};
function nextDay(value: string): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

// Official state directory snapshot, 26/11/2026. Unknown issuers remain pending;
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
function classifyExecutiveScope(detail: Record<string, any>): IssuerScope {
  const groups = [detail.firstLevelSectionName, detail.secondLevelSectionName, detail.section];
  if (groups.some(value => /ministerio publico|procuradoria.geral de justica|tribunal|assembleia legislativa|defensoria publica|poder judiciario/.test(normalizeMatchText(clean(value))))) return 'out-of-scope';
  if (detail.journalId === JUCESP) return 'in-scope';
  if (detail.journalId !== EXECUTIVO && detail.journalId !== EMPRESARIAL) return 'unknown';
  if (groups.some(value => /^(?:atos da jucesp|jucesp)$/i.test(clean(value))) || groups.some(companyIssuer)) return 'in-scope';
  return groups.some(value => {
    const name = normalizeMatchText(clean(value));
    const portfolio = name.replace(/^secretaria (?:(?:estadual|de estado) )?(?:de|da|do|das|dos) /, '').replace(/^secretaria extraordinaria (?:de|da|do|das|dos) /, '');
    return departmentNames.includes(portfolio) || institutionAliases.some(alias => name === alias || name.endsWith(` - ${alias}`) || name.startsWith(`${alias} - `));
  }) ? 'in-scope' : 'unknown';
}

async function capture(url: URL, fetcher: typeof fetch) {
  if (url.origin !== API) throw new Error('Origem oficial inválida.');
  const response = await fetcher(url, { redirect: 'error', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!/application\/json/i.test(response.headers.get('content-type') || '')) throw new Error('JSON oficial esperado.');
  const bytes = await readSourceBytes(response, 12_000_000);
  return { bytes, data: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Record<string, any> };
}

/** Public DOE-SP API used by its own portal. Every full-body request has a retained task. */
export async function collectExecutiveSpSource(input: Input, fetcher: typeof fetch = fetch, limits: Limits = {}): Promise<MonitorSourceResponse> {
  let excluded: Map<string, string>;
  try { excluded = readExcludedMarkers(input.state?.sourceCheckpoint); }
  catch (error) { return { status: 'error', events: [], error: (error as Error).message }; }
  let recovery: Recovery;
  try { recovery = openSourceRecovery('executivo-sp', input); }
  catch (error) { return { status: 'error', events: [], error: (error as Error).message }; }
  recovery.seen = [...excluded.values()];
  const today = saoPauloDay(input.now);
  recovery.through = today;
  const warnings = new Set<string>([
    'Piloto Executivo SP: associação de todos os atos às edições regulares e suplementares ainda não comprovada; data civil não confirma hora de publicação.',
  ]);
  const events: MonitorEvent[] = [];
  const request = boundedSourceFetch(fetcher, 400, 120_000);
  const pageSize = Math.max(1, Math.min(100, limits.pageSize || 100));
  const maxItems = Math.max(1, Math.min(350, limits.maxItems || 350));
  const maxListPages = Math.max(1, Math.min(3, limits.maxListPages || 3));
  // openSourceRecovery starts the next window while preserving failed documents.
  if (!recovery.journals || recovery.journals.every(journal => journal.complete && (!journal.daily || journal.daily.day !== today || journal.daily.total === undefined || journal.daily.complete))) {
    recovery.journals = JOURNALS.map(id => ({ id, page: 1, hashes: [], ids: [], complete: false }));
  }
  if (recovery.journals.length !== JOURNALS.length || recovery.journals.some((journal, index) => journal.id !== JOURNALS[index] || !Number.isSafeInteger(journal.page) || journal.page < 1 || !Array.isArray(journal.hashes) || (journal.ids !== undefined && (!Array.isArray(journal.ids) || !journal.ids.every(uuid))))) {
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
    const { data } = await capture(url, request);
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
  for (const journal of recovery.journals) {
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
    if (!Number.isSafeInteger(daily.page) || daily.page < 1 || !Array.isArray(daily.firstPageIds) || !daily.firstPageIds.every(uuid) || new Set(daily.firstPageIds).size !== daily.firstPageIds.length || !Array.isArray(daily.ids) || !daily.ids.every(uuid) || new Set(daily.ids).size !== daily.ids.length || daily.firstPageIds.some(id => !daily.ids.includes(id)) || !Array.isArray(daily.hashes) || !daily.hashes.every(hash => /^[a-f\d]{64}$/i.test(hash)) || (daily.total !== undefined && (!Number.isSafeInteger(daily.total) || daily.total < 0)) || (daily.pages !== undefined && (!Number.isSafeInteger(daily.pages) || daily.pages < 0)) || (daily.complete && (daily.total === undefined || daily.pages === undefined || daily.ids.length !== daily.total))) return { status: 'error', events: [], error: 'Retomada diária SP inválida; progresso preservado.' };
    let dailyFailed = false;
    try {
        const first = await readPage(journal, today, today, 1);
        const firstRows = first.items as Record<string, any>[];
        if (!firstRows.every(row => uuid(row.id) && day(row.date) === today && clean(row.title))) throw new Error('Identidade ou data ausente na página diária SP.');
        if (new Set(firstRows.map(row => row.id)).size !== firstRows.length) throw new Error('Página diária SP repetida; catálogo permanece pendente.');
        const firstIds = firstRows.map(row => row.id);
        const changed = daily.total !== undefined && (daily.total !== first.totalItems || daily.pages !== first.totalPages || firstIds.length !== daily.firstPageIds.length || firstIds.some((id, index) => id !== daily.firstPageIds[index]));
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
            } else daily.page++;
          }
          if (first.totalItems > 10_000) warnings.add('O caderno DOE-SP de hoje excede dez mil itens; a paginação além do limite permanece pendente.');
        }
      } catch (error) {
        dailyFailed = true;
        daily.complete = false;
        warnings.add(error instanceof Error ? error.message : 'Falha ao consultar a listagem diária DOE-SP.');
      }
    journal.daily = daily;
    for (let pageCount = 0; pageCount < maxListPages; pageCount++) {
    if (journal.complete || recovery.pending.filter(due).length > 600) continue;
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
    } catch (error) { warnings.add((error as Error).message); break; }
    }
    if (journal.complete && journal.daily?.day === today && journal.daily.total !== undefined) journal.daily.complete = true;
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
  await mapLimit(batch, 6, async task => {
    try {
      const url = new URL(`/v2/publications/${task.id}`, API);
      const { bytes, data } = await capture(url, request);
      if (data.id !== task.id || data.journalId !== task.seed.journalId || day(data.date) !== day(task.seed.date) || !clean(data.title) || clean(data.title) !== clean(task.seed.title) || typeof data.content !== 'string' || !Array.isArray(data.attachments)) throw new Error('Corpo com identidade ou metadados divergentes.');
      const scope = classifyExecutiveScope(data);
      if (scope === 'out-of-scope') {
        if (!uuid(task.id) || !uuid(task.seed.journalId)) throw new Error('Identidade da exclusão DOE-SP inválida; ato retido para revisão.');
        const marker = excludedMarker(task.id, task.seed.journalId, sha(bytes), input.now);
        if (marker.length > 200) throw new Error('Evidência da exclusão DOE-SP excede o limite; ato retido para revisão.');
        if (!excluded.has(task.id)) excludedThisRun++;
        excluded.set(task.id, marker);
        return;
      }
      if (scope === 'unknown') throw new Error('Classificação institucional do emissor não comprovada; ato retido para revisão.');
      const $ = load(data.content); $('script,style').remove();
      $('br').replaceWith('\n'); $('p,div,tr,li,h1,h2,h3').append('\n');
      const htmlBody = $.root().text().replace(/\s+/g, ' ').trim();
      const parts = [htmlBody];
      const documents: Array<{ id: string; url: string; contentType: string | null; contentSha256: string; rawContentBase64: string }> = [];
      const coverageWarnings: string[] = [];
      let attachmentFailed = false;
      if (data.attachments.length > 20 || !data.attachments.every((attachment: Record<string, any>) => uuid(attachment.id))) throw new Error('Identidade ou quantidade de anexos inválida; ato retido.');
      for (const attachment of data.attachments) {
        const attachmentUrl = new URL(`/v2/publications/attachment/downloadattachment/${attachment.id}`, API);
        let contentType: string | null = null;
        try {
          const response = await request(attachmentUrl, { redirect: 'error', headers: { Accept: 'application/pdf' }, signal: AbortSignal.timeout(20_000) });
          contentType = response.headers.get('content-type');
          if (!response.ok) {
            await response.body?.cancel();
            throw new Error(`Anexo oficial HTTP ${response.status}.`);
          }
          if (!/(?:application\/pdf|application\/x-pdf|application\/octet-stream|binary\/octet-stream)/i.test(contentType || '')) {
            await response.body?.cancel();
            throw new Error('MIME do anexo oficial não é PDF ou binário genérico.');
          }
          const binary = await readSourceBytes(response, 10_000_000);
          if (binary.subarray(0, 5).toString() !== '%PDF-') throw new Error('Assinatura binária do anexo não é PDF.');
          const { PDFParse } = await import('pdf-parse');
          const parser = new PDFParse({ data: new Uint8Array(binary) });
          let extracted: string;
          try { extracted = (await parser.getText()).pages.map(page => page.text).join('\n').trim(); }
          finally { await parser.destroy(); }
          if (!extracted) throw new Error('Anexo oficial sem texto extraível.');
          parts.push(extracted);
          documents.push({ id: attachment.id, url: attachmentUrl.href, contentType, contentSha256: sha(binary), rawContentBase64: binary.toString('base64') });
          if (Buffer.byteLength(JSON.stringify(documents)) > 10_000_000) throw new Error('Evidências de anexos acima do orçamento; não serão truncadas.');
        } catch (error) {
          attachmentFailed = true;
          const warning = `Anexo oficial ${attachment.id} pendente; o inteiro teor permanece parcial.`;
          coverageWarnings.push(warning);
          warnings.add(error instanceof Error ? error.message : warning);
        }
      }
      if (attachmentFailed && !htmlBody) throw new Error('HTML do ato sem texto confirmável; ocorrência parcial não foi criada.');
      const body = parts.filter(Boolean).join('\n');
      if (!body || body.length > 2_000_000) throw new Error('Texto integral vazio ou acima do orçamento; não será truncado.');
      const slug = clean(data.slug);
      if (!/^[a-z0-9/_-]+$/i.test(slug) || slug.split('/').some(part => !part || part === '..')) throw new Error('URL pública do ato inválida.');
      const evidenceBytes = documents.length || attachmentFailed ? Buffer.from(JSON.stringify({ article: data, documents, coverageWarnings })) : bytes;
      if (evidenceBytes.byteLength > 12_000_000) throw new Error('Evidência integral acima do orçamento; ato retido.');
      events.push({
        sourceEventId: `publication:${task.id}`, subjectId: task.id, kind: 'publication', title: clean(data.title), body,
        url: `https://doe.sp.gov.br/${slug}`, occurredOn: day(data.date),
        ...(coverageWarnings.length ? { coverageWarnings } : {}),
        rawPayload: { listing: task.seed, article: data, documents: documents.map(({ id, url, contentSha256 }) => ({ id, url, contentSha256 })), issuerDirectory: { urls: [COMPANY_DIRECTORY, ...['secretarias', 'autarquias', 'fundacoes'].map(kind => `https://www.sp.gov.br/sp/institucional/estrutura/${kind}`)], checkedOn: '2026-11-26' } },
        evidence: { sourceUrl: url.href, capturedAt: input.now, contentSha256: sha(evidenceBytes), contentType: 'application/json', rawContentBase64: evidenceBytes.toString('base64') },
      });
      if (attachmentFailed) {
        task.progress.retryAfter = new Date(Date.parse(input.now) + 60 * 60 * 1000).toISOString();
        recovery.pending.push(task);
      }
    } catch (error) {
      task.progress.retryAfter = new Date(Date.parse(input.now) + 60 * 60 * 1000).toISOString();
      recovery.pending.push(task);
      warnings.add((error as Error).message);
    }
  });
  recovery.seen = [...excluded.values()];
  recovery.listingComplete = recovery.journals.every(journal => journal.complete && (!journal.daily || journal.daily.day !== today || journal.daily.total === undefined || journal.daily.complete));
  if (!recovery.listingComplete) warnings.add('Há páginas do catálogo pendentes; a próxima execução retoma a posição de cada caderno.');
  if (recovery.pending.length) warnings.add(`${recovery.pending.length} atos aguardam leitura ou classificação; falha não foi tratada como ausência.`);
  if (excludedThisRun) {
    const label = excludedThisRun === 1 ? '1 ato foi excluído' : `${excludedThisRun} atos foram excluídos`;
    warnings.add(`${label} do recorte por metadados oficiais explícitos de outro Poder; ID, captura e hash SHA-256 foram preservados no checkpoint.`);
  }
  return { status: 'partial', events, sourceCheckpoint: finishSourceRecovery(recovery, excluded.size > 0), warning: [...warnings].join(' ') };
}
