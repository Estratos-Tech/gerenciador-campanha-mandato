import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import type { MonitorEvent, MonitorSource, MonitorSourceResponse } from './legislative-monitor-core';
import { boundedSourceFetch, openSourceRecovery, readSourceBytes, type SourceRecovery } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type FetchLike = typeof fetch;
type Row = Record<string, unknown>;
type Capture = { url: string; contentType: string; bytes: Buffer; text: string; sha256: string };
type Limits = { maxItems?: number };

const CATALOG_URL = 'https://ww4.al.rs.gov.br/legislativo/pesquisa';
const EMENTAS_URL = `${CATALOG_URL}/ementas`;
const MAX_BYTES = 5_000_000;
const MAX_CATALOG = 5_000;
const MAX_ITEMS = 100;
const MAX_TEXT = 2_000_000;
const clean = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
const object = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value);

function officialDay(value: unknown): string | undefined {
  const raw = clean(value);
  const match = raw.match(/^(?:(\d{2})\/(\d{2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2}))(?=$|[ T])/);
  if (!match) return undefined;
  const day = match[4] ? `${match[4]}-${match[5]}-${match[6]}` : `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day ? day : undefined;
}

async function capture(url: string, fetcher: FetchLike, init: RequestInit): Promise<Capture> {
  const response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get('content-type') || '';
  if (!Number.isSafeInteger(Number(response.headers.get('content-length'))) && response.headers.has('content-length')) {
    throw new Error('Tamanho de resposta inválido.');
  }
  if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('Resposta acima do limite.');
  const bytes = await readSourceBytes(response, MAX_BYTES);
  if (bytes.length > MAX_BYTES) throw new Error('Resposta acima do limite.');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return { url, contentType, bytes, text, sha256: sha256(bytes) };
}

function catalog(capture: Capture): { rows: Row[]; total: number } {
  if (!/text\/html/i.test(capture.contentType)) throw new Error('HTML oficial esperado.');
  const $ = load(capture.text);
  const settingsText = $('script[data-drupal-selector="drupal-settings-json"]').first().text();
  if (!settingsText) throw new Error('Configuração Drupal ausente.');
  const settings: unknown = JSON.parse(settingsText);
  if (!object(settings) || !object(settings.alergs_opine_proposicoes)) throw new Error('Catálogo oficial ausente.');
  const block = settings.alergs_opine_proposicoes;
  if (!Array.isArray(block.proposicoes) || !Number.isSafeInteger(block.totalProposicoes) || Number(block.totalProposicoes) < 0) {
    throw new Error('Formato do catálogo oficial inválido.');
  }
  return { rows: block.proposicoes.filter(object), total: Number(block.totalProposicoes) };
}

function identity(row: Row): { id: string; type: string; number: string; year: string; title: string } | undefined {
  const id = clean(row.proposicaoId);
  const type = clean(row.siglaTipoProposicao);
  const number = String(row.nroProposicao ?? '').trim();
  const year = String(row.anoProposicao ?? '').trim();
  if (!/^[\w-]{1,100}$/.test(id) || !/^[A-Z0-9]{1,12}$/.test(type) || !/^\d{1,8}$/.test(number) || !/^\d{4}$/.test(year)) return undefined;
  return { id, type, number, year, title: `${type} ${number}/${year}` };
}

function situationRows(row: Row): Row[] {
  if (Array.isArray(row.situacoesPorPeriodo) && row.situacoesPorPeriodo.length) return row.situacoesPorPeriodo.filter(object);
  const status = clean(row.descricao);
  const date = clean(row.dthSituacaoProposicao);
  return status && date ? [{ situacao: status, data: date, identity: 'derived-current-situation' }] : [];
}

function latestActivity(row: Row): string | undefined {
  const dates = [officialDay(row.dthProtocolo), officialDay(row.dthSituacaoProposicao), ...situationRows(row).map(item => officialDay(item.data))]
    .filter((date): date is string => !!date);
  return dates.sort().at(-1);
}

function evidence(item: Capture, capturedAt: string) {
  return { sourceUrl: item.url, contentSha256: item.sha256, capturedAt, contentType: item.contentType };
}

function ementaRequestRows(rows: Row[]): Row[] {
  return rows.map(row => ({
    siglaTipoProposicao: row.siglaTipoProposicao,
    nroProposicao: row.nroProposicao,
    anoProposicao: row.anoProposicao,
    proposicaoId: row.proposicaoId,
  }));
}

/** RS publishes a fixed Drupal catalog; its visible 20-item pager only slices that local payload. */
export async function collectRsSource(
  input: Input,
  fetcher: FetchLike = fetch,
  limits: Limits = {},
): Promise<MonitorSourceResponse> {
  if (!Number.isFinite(Date.parse(input.now))) return { status: 'error', events: [], error: 'Relógio de coleta RS inválido.' };
  let recovery: SourceRecovery & { revisions?: Record<string, string> };
  try { recovery = openSourceRecovery('assembleia-rs', input); }
  catch (error) { return { status: 'error', events: [], error: (error as Error).message }; }
  fetcher = boundedSourceFetch(fetcher, 3, 90_000);
  recovery.revisions ||= {};

  const warnings = new Set([
    'Cobertura RS parcial: o portal publica catálogo limitado a 5.000 proposições e sua paginação de 20 itens é local; não foi comprovada janela oficial incremental alternativa.',
    'Matérias fora do catálogo publicado podem não ser descobertas; o pager visual não demonstra acesso a elas.',
    'A lista fornece situações com data, não um histórico integral de tramitações; identidades de situação são derivadas porque o catálogo não publica ID por evento.',
    'Ementa é consultada pelo endpoint oficial do portal; texto integral e arquivos não são coletados nesta versão.',
  ]);

  const requestedLimit = limits.maxItems;
  const itemLimit = Number.isSafeInteger(requestedLimit) && (requestedLimit as number) > 0
    ? Math.min(requestedLimit as number, MAX_ITEMS) : MAX_ITEMS;
  if (requestedLimit !== undefined && requestedLimit !== itemLimit) warnings.add(`Limite por coleta aplicado: ${itemLimit} proposições.`);

  let listing: Capture;
  let listed: { rows: Row[]; total: number };
  try {
    listing = await capture(CATALOG_URL, fetcher, { method: 'GET', headers: { Accept: 'text/html' } });
    listed = catalog(listing);
    if (listed.total > 0 && !listed.rows.length) throw new Error('Catálogo vazio com total positivo.');
  } catch {
    return { status: 'error', events: [], error: 'Pesquisa pública RS indisponível, inválida ou sem catálogo verificável.' };
  }

  const catalogRows = listed.rows;
  if (listed.total >= MAX_CATALOG || listed.rows.length >= MAX_CATALOG) warnings.add('O catálogo atingiu o teto observável de 5.000 registros; cobertura histórica/total não confirmada.');
  if (listed.rows.length !== listed.total) warnings.add(`O HTML contém ${listed.rows.length} linhas para ${listed.total} registros declarados.`);
  if (listed.rows.length > MAX_CATALOG || listed.total > MAX_CATALOG) warnings.add('Catálogo acima do teto anteriormente observado de 5.000; contrato deve ser revisto.');

  const ranked = catalogRows
    .map(row => ({ row, identity: identity(row), day: latestActivity(row) }))
    .filter((item): item is { row: Row; identity: NonNullable<ReturnType<typeof identity>>; day: string } => {
      if (!item.identity) { warnings.add('Registro sem ID ou número oficial válido ignorado.'); return false; }
      if (!item.day) { warnings.add('Registro sem data oficial válida não entrou no recorte recente.'); return false; }
      return true;
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.identity.id.localeCompare(b.identity.id));
  const pendingIds = new Set(recovery.pending.map(task => task.id));
  for (const item of ranked) {
    const fingerprint = sha256(JSON.stringify(item.row));
    const key = `${item.identity.id}:${fingerprint}`;
    if (recovery.revisions[item.identity.id] === fingerprint || pendingIds.has(key)) continue;
    recovery.pending.push({ id: key, seed: { row: item.row, fingerprint, listingSha256: listing.sha256, capturedAt: input.now }, progress: {} });
    pendingIds.add(key);
  }
  const tasks = recovery.pending.splice(0, itemLimit);
  const selected = tasks.map(task => ({ row: task.seed.row as Row, identity: identity(task.seed.row)!, task }));
  if (recovery.pending.length) warnings.add(`${recovery.pending.length} proposições aguardam o próximo lote, sem descarte.`);

  let ementasCapture: Capture | undefined;
  const ementas = new Map<string, string>();
  if (selected.length) {
    try {
      ementasCapture = await capture(EMENTAS_URL, fetcher, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposicoes: ementaRequestRows(selected.map(item => item.row)) }),
      });
      if (!/application\/json/i.test(ementasCapture.contentType)) throw new Error('JSON de ementas esperado.');
      const payload: unknown = JSON.parse(ementasCapture.text);
      if (!object(payload) || !Array.isArray(payload.ementas)) throw new Error('Formato de ementas inválido.');
      const expected = new Map(selected.map(item => [item.identity.id, item.identity]));
      for (const value of payload.ementas) {
        if (!object(value)) { warnings.add('Resposta de ementa com registro inválido ignorada.'); continue; }
        const item = identity(value);
        const content = clean(value.ementa);
        if (!item || !expected.has(item.id) || !content || item.type !== expected.get(item.id)?.type ||
            item.number !== expected.get(item.id)?.number || item.year !== expected.get(item.id)?.year) {
          warnings.add('Resposta de ementa sem correspondência exata com a proposição solicitada foi ignorada.');
          continue;
        }
        if (content.length > MAX_TEXT) { warnings.add('Ementa acima do orçamento permanece pendente, sem truncamento.'); continue; }
        ementas.set(item.id, content);
      }
      if (ementas.size < selected.length) warnings.add('Ementa oficial ausente para uma ou mais proposições selecionadas.');
    } catch {
      warnings.add('Endpoint oficial de ementas indisponível ou inválido; proposições preservadas sem ementa.');
    }
  }

  const events: MonitorEvent[] = [];
  const duplicateSituations = new Set<string>();
  for (const item of selected) {
    const { row, identity: id } = item;
    const summary = ementas.get(id.id);
    const protocolDay = officialDay(row.dthProtocolo);
    if (summary) recovery.revisions[id.id] = item.task.seed.fingerprint;
    else recovery.pending.push(item.task);
    const listingEvidence = { sourceUrl: CATALOG_URL, contentType: listing.contentType, contentSha256: item.task.seed.listingSha256, capturedAt: item.task.seed.capturedAt };
    const proposalEvidence = ementasCapture ? evidence(ementasCapture, input.now) : listingEvidence;
    const payload = {
      listingSourceUrl: CATALOG_URL,
      listingSha256: item.task.seed.listingSha256,
      ementasSourceUrl: ementasCapture?.url,
      ementasSha256: ementasCapture?.sha256,
      proposition: {
        proposicaoId: id.id,
        siglaTipoProposicao: id.type,
        nroProposicao: row.nroProposicao,
        anoProposicao: row.anoProposicao,
        dthProtocolo: clean(row.dthProtocolo),
        descricao: clean(row.descricao),
      },
      ...(summary ? { ementa: summary } : {}),
    };
    events.push({
      sourceEventId: `proposal:${id.id}`,
      subjectId: id.id,
      kind: 'proposal',
      title: id.title,
      url: `${CATALOG_URL.replace('/legislativo/pesquisa', '')}/proposicao/${id.type}/${id.number}/${id.year}`,
      ...(summary ? { summary } : {}),
      ...(protocolDay ? { occurredOn: protocolDay } : {}),
      evidence: proposalEvidence,
      rawPayload: payload,
    });

    const statuses = situationRows(row);
    for (const statusRow of statuses) {
      const status = clean(statusRow.situacao);
      const date = officialDay(statusRow.data);
      if (!status || !date) {
        warnings.add('Situação sem descrição ou data oficial válida não foi emitida como tramitação.');
        continue;
      }
      const statusKey = JSON.stringify([id.id, date, status.toLocaleLowerCase('pt-BR')]);
      if (duplicateSituations.has(statusKey)) {
        warnings.add('Situações repetidas com a mesma data e descrição são indistinguíveis e foram deduplicadas.');
        continue;
      }
      duplicateSituations.add(statusKey);
      const derivedId = sha256(statusKey);
      events.push({
        sourceEventId: `movement:derived:${derivedId}`,
        subjectId: id.id,
        kind: 'movement',
        title: `${id.title} — situação`,
        url: `${CATALOG_URL.replace('/legislativo/pesquisa', '')}/proposicao/${id.type}/${id.number}/${id.year}`,
        ...(summary ? { summary } : {}),
        content: status,
        occurredOn: date,
        evidence: listingEvidence,
        rawPayload: {
          ...payload,
          movement: { date: clean(statusRow.data), situation: status, identity: statusRow.identity === 'derived-current-situation' ? 'derived-current-situation' : 'derived-date-situation' },
        },
      });
    }
  }

  recovery.listingComplete = true;
  // Revisions prevent a stable catalog from restarting at its first hundred rows.
  // Keep this JSON even when the queue is empty, so changed rows remain discoverable.
  const checkpoint = JSON.stringify(recovery);
  if (Buffer.byteLength(checkpoint, 'utf8') > 50_000_000) throw new Error('Checkpoint RS acima do orçamento; progresso anterior preservado.');
  return { status: 'partial', events, sourceCheckpoint: checkpoint, warning: [...warnings].join(' ') };
}

export const rsMonitorSource: MonitorSource = { id: 'assembleia-rs', collect: collectRsSource };
