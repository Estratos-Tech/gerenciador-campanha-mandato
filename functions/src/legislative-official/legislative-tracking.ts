import { createHash } from 'node:crypto';
import { capturePublicSourcePayload } from '../amendments-core';
import { readSourceBytes } from './legislative-monitor-recovery';
import type { LegislativeHouse, LegislativeEvidence, LegislativeProposition, LegislativeMovement, LegislativeSearchResult, LegislativeTrackingResult } from './legislative-tracking-types';

const CAMARA = 'https://dadosabertos.camara.leg.br/api/v2';
const SENADO = 'https://legis.senado.leg.br/dadosabertos';
const MAX_ROWS = 200, MAX_MOVEMENTS = 2000;
class TrackingError extends Error {
  constructor(readonly code: 'invalid-argument' | 'unavailable' | 'not-found', message: string) { super(message); }
}
class TransientReadError extends TrackingError {
  constructor(message: string, readonly waitMs = 0) { super('unavailable', message); }
}
const unavailable = () => new TrackingError('unavailable', 'Não foi possível ler os dados oficiais desta proposição. Tente novamente ou consulte a fonte.');
const invalid = () => new TrackingError('invalid-argument', 'Informe a casa legislativa e filtros válidos: tipo, número, ano ou palavra-chave.');
const clean = (value: unknown, limit = 12000): string => typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
const limitedText = (value: unknown, warnings: Set<string>, limit = 12000) => {
  const text = clean(value, 4_000_000);
  if (text.length > limit) warnings.add('Há texto exibido parcialmente por limite de tamanho; confira a íntegra na fonte oficial.');
  return text.slice(0, limit);
};
const idOf = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d{0,17}$/.test(value) ? value : undefined;
const houseOf = (data: any): LegislativeHouse => { if (!data || !['camara', 'senado'].includes(data.house)) throw invalid(); return data.house; };
function officialDate(value: unknown, warnings: Set<string>, required = false): string | undefined {
  // O Senado publica datas civis com espaço; trocar só o separador não atribui fuso.
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) value = value.replace(' ', 'T');
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value.slice(0,10)).toISOString().slice(0,10) !== value.slice(0,10)) {
    if (required || value != null) warnings.add('Há data ausente ou inválida na fonte; não foi criada uma data substituta.');
    return undefined;
  }
  if (value.includes('T') && !/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) warnings.add('Horários sem fuso foram mantidos como informados pela fonte, sem conversão.');
  return value;
}
async function capture(url: string, fetcher: typeof fetch, deadline: number, now?: string): Promise<LegislativeEvidence & { data: any }> {
  const attempts = url.startsWith(CAMARA + '/') ? 3 : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) { try {
    const remaining = deadline - Date.now(); if (remaining <= 0) throw unavailable();
    const response = await fetcher(url, { method: 'GET', headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(Math.min(20000, remaining)) });
    if (!response.ok || !/application\/(?:[\w.+-]*\+)?json/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      if (response.status === 404) throw new TrackingError('not-found', 'A proposição não foi localizada nesta casa legislativa.');
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        const retry = response.headers.get('retry-after') || '';
        const waitMs = /^\d+$/.test(retry) ? Number(retry) * 1000 : Number.isFinite(Date.parse(retry)) ? Math.max(0, Date.parse(retry) - Date.now()) : 0;
        throw new TransientReadError('Falha na leitura oficial (HTTP ' + response.status + ').', Math.min(waitMs, 7 * 86400000));
      }
      throw unavailable();
    }
    const bytes = await readSourceBytes(response, 4_000_000);
    capturePublicSourcePayload(url, bytes.toString('utf8'), response);
    return { data: JSON.parse(bytes.toString('utf8')), sourceUrl: url, capturedAt: now || new Date().toISOString(), contentSha256: createHash('sha256').update(bytes).digest('hex') };
  } catch (error) {
    const cause = error instanceof TrackingError ? error : ['TypeError', 'TimeoutError'].includes((error as Error)?.name)
      ? new TransientReadError('A conexão com a fonte oficial falhou ou excedeu o prazo.') : unavailable();
    if (!(cause instanceof TransientReadError) || attempt === attempts) throw cause;
    const waitMs = Math.max(cause.waitMs, attempt * 1000);
    if (Date.now() + waitMs >= deadline) throw new TrackingError('unavailable', cause.message + ' Aguarde ' + Math.ceil(waitMs / 1000) + ' segundos antes de consultar novamente.');
    await new Promise(resolve => setTimeout(resolve, waitMs));
  } }
  throw unavailable();
}
function proposition(row: any, house: LegislativeHouse, evidence: LegislativeEvidence, warnings: Set<string>): LegislativeProposition | undefined {
  const id = idOf(row?.id); if (!id) { warnings.add('Registro sem identificador oficial válido foi omitido.'); return; }
  const title = house === 'camara' ? [clean(row.siglaTipo, 12), row.numero != null ? String(row.numero) : '', Number(row.ano) > 0 ? `/${row.ano}` : ''].join(' ').replace(' /', '/') : clean(row.identificacao, 160);
  const authors = house === 'senado' ? (Array.isArray(row.documento?.autoria) ? row.documento.autoria.map((author: any) => clean(author?.autor, 200)).filter(Boolean) : [clean(row.documento?.resumoAutoria, 1000)].filter(Boolean)) : [];
  if (authors.length > 100) warnings.add('A autoria exibida foi limitada a 100 nomes; confira a lista oficial.');
  return { ...evidence, id, house, title: title || `${house === 'camara' ? 'Proposição' : 'Processo'} ${id}`,
    summary: limitedText(row.conteudo?.ementa || row.documento?.ementa || row.ementaDetalhada || row.ementa, warnings), authors: [...new Set<string>(authors)].slice(0, 100),
    url: house === 'camara' ? `https://www.camara.leg.br/propostas-legislativas/${id}` : idOf(row.codigoMateria) ? `https://www25.senado.leg.br/web/atividade/materias/-/materia/${idOf(row.codigoMateria)}` : `${SENADO}/processo/${id}`,
    status: clean(house === 'camara' ? row.statusProposicao?.descricaoSituacao : row.situacaoAtual) || undefined,
    lastMovement: house === 'camara' ? clean(row.statusProposicao?.descricaoTramitacao) || undefined : undefined,
    organ: clean(house === 'camara' ? row.statusProposicao?.siglaOrgao : Array.isArray(row.autuacoes) ? [...new Set(row.autuacoes.map((item: any) => clean(item.nomeEnteControleAtual)).filter(Boolean))].join(' · ') : '') || undefined,
    presentedOn: officialDate(row.dataApresentacao || row.documento?.dataApresentacao, warnings),
  };
}
export async function searchLegislativePropositions(data: any, fetcher: typeof fetch = fetch, now?: string): Promise<LegislativeSearchResult> {
  const house = houseOf(data), page = data.page ?? 1;
  const type = data.type == null || data.type === '' ? '' : typeof data.type === 'string' && /^[A-Za-z]{1,8}$/.test(data.type) ? data.type.toUpperCase() : null;
  const number = data.number == null || data.number === '' ? '' : /^(?:\d{1,9})$/.test(String(data.number)) && Number(data.number) > 0 ? String(Number(data.number)) : undefined;
  const year = data.year == null || data.year === '' ? '' : /^(18|19|20)\d{2}$/.test(String(data.year)) && Number(data.year) <= Number((now || new Date().toISOString()).slice(0,4)) ? String(data.year) : null;
  const query = data.query == null ? '' : typeof data.query === 'string' && data.query.length <= 160 && !/\p{Cc}/u.test(data.query) ? data.query.trim() : null;
  if (type === null || number === undefined || year === null || query === null || (!number && !year && !query) || !Number.isSafeInteger(page) || page < 1 || page > 10000 || (house === 'senado' && page !== 1)) throw invalid();
  const url = new URL(house === 'camara' ? `${CAMARA}/proposicoes` : `${SENADO}/processo`);
  if (type) url.searchParams.set(house === 'camara' ? 'siglaTipo' : 'sigla', type);
  if (number) url.searchParams.set('numero', number);
  if (year) url.searchParams.set('ano', year);
  if (query) url.searchParams.set(house === 'camara' ? 'keywords' : 'termo', query);
  if (house === 'camara') { url.searchParams.set('pagina', String(page)); url.searchParams.set('itens', '50'); url.searchParams.set('ordem', 'DESC'); url.searchParams.set('ordenarPor', 'id'); }
  const captured = await capture(url.href, fetcher, Date.now() + 30000, now), warnings = new Set<string>();
  const { data: raw, ...evidence } = captured;
  const rawRows = house === 'camara' ? raw?.dados : raw;
  if (!Array.isArray(rawRows)) throw unavailable();
  if (rawRows.length > MAX_ROWS) warnings.add(`A lista excedeu ${MAX_ROWS} registros; refine os filtros para consultar o restante.`);
  const mapped = rawRows.slice(0, MAX_ROWS).map(row => proposition(row, house, evidence, warnings)).filter(Boolean) as LegislativeProposition[];
  const rows = [...new Map(mapped.map(row => [row.id, row])).values()];
  let nextPage: number | undefined;
  if (house === 'senado') warnings.add('A API de processos do Senado não documenta paginação nem total; esta lista não certifica cobertura integral.');
  else if (!Array.isArray(raw.links)) warnings.add('A resposta não informou os links de paginação; a continuidade não pôde ser confirmada.');
  else {
    const next = raw.links.find((link: any) => link?.rel === 'next');
    if (next) {
      try {
        const candidate = new URL(next.href, url);
        if (candidate.origin !== url.origin || candidate.pathname !== url.pathname || candidate.username || candidate.password || Number(candidate.searchParams.get('pagina')) !== page + 1) throw Error();
        nextPage = page + 1;
      } catch { warnings.add('A paginação retornada pela fonte não pôde ser validada; consulte a origem ou refine a busca.'); }
    }
  }
  return { ...evidence, house, rows, page, ...(nextPage ? { nextPage } : {}), status: warnings.size ? 'partial' : 'ok', warnings: [...warnings] };
}
export async function readLegislativeProposition(data: any, fetcher: typeof fetch = fetch, now?: string): Promise<LegislativeTrackingResult> {
  const house = houseOf(data), id = idOf(data.id); if (!id) throw invalid();
  const deadline = Date.now() + 30000, warnings = new Set<string>();
  const captured = await capture(house === 'camara' ? `${CAMARA}/proposicoes/${id}` : `${SENADO}/processo/${id}`, fetcher, deadline, now);
  const raw = house === 'camara' ? captured.data?.dados : captured.data;
  if (idOf(raw?.id) !== id) throw unavailable();
  const { data: _data, ...metadata } = captured;
  const item = proposition(raw, house, metadata, warnings)!;
  const evidence: LegislativeEvidence[] = [metadata], movements = new Map<string, LegislativeMovement>();
  let encountered = 0;
  const add = (row: any, kind: LegislativeMovement['kind'], sourceUrl: string) => {
    encountered++; if (encountered > MAX_MOVEMENTS) { warnings.add(`A resposta excedeu ${MAX_MOVEMENTS} movimentações; consulte a origem para o restante.`); return; }
    const officialId = row?.sequencia != null && /^\d{1,18}$/.test(String(row.sequencia)) ? String(row.sequencia) : idOf(row?.id);
    if (!officialId) { warnings.add('Movimentação sem identificador oficial foi omitida; não comprova ausência de tramitação.'); return; }
    const key = `${house}:${id}:${kind}:${officialId}`;
    const org = house === 'camara' ? clean(row.siglaOrgao) : clean(row.colegiado?.sigla || row.enteAdministrativo?.sigla || row.enteDestino?.sigla || row.colegiadoDestino?.sigla);
    const description = kind === 'transfer' ? [clean(row.enteOrigem?.sigla || row.enteOrigem?.nome), clean(row.enteDestino?.sigla || row.enteDestino?.nome || row.colegiadoDestino?.sigla)].filter(Boolean).join(' → ') : [limitedText(row.descricaoTramitacao || row.descricao, warnings), limitedText(row.despacho, warnings)].filter(Boolean).join(' — ');
    if (!description) warnings.add('Há movimentação sem descrição na fonte.');
    const result: LegislativeMovement = { id: key, officialId, kind, description: description || 'Descrição não informada pela fonte.',
      date: officialDate(row.dataHora || row.data || row.dataEnvio, warnings, true),
      ...(kind === 'transfer' ? { receivedAt: officialDate(row.dataRecebimento, warnings) } : {}),
      organ: org || undefined, situation: clean(row.descricaoSituacao) || undefined, sourceUrl };
    const previous = movements.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(result)) warnings.add('Identificador de movimentação repetido com dados divergentes; confira a fonte oficial.');
    if (!previous) movements.set(key, result);
  };
  if (house === 'camara') {
    const [history, authors] = await Promise.allSettled([
      capture(`${CAMARA}/proposicoes/${id}/tramitacoes`, fetcher, deadline, now),
      capture(`${CAMARA}/proposicoes/${id}/autores`, fetcher, deadline, now),
    ]);
    if (history.status === 'fulfilled') {
      const { data: body, ...source } = history.value; evidence.push(source);
      if (!Array.isArray(body?.dados)) warnings.add('As tramitações estão indisponíveis ou em formato não reconhecido.');
      else body.dados.forEach((row: any) => add(row, 'legislative', source.sourceUrl));
      if (Array.isArray(body?.links) && body.links.some((link: any) => link?.rel === 'next')) warnings.add('A fonte sinalizou continuação de tramitações sem paginação documentada; a leitura permanece parcial.');
    } else warnings.add('Falha ao consultar as tramitações; não foi confirmada ausência de movimentos. ' + (history.reason instanceof TrackingError ? history.reason.message : ''));
    if (authors.status === 'fulfilled') {
      const { data: body, ...source } = authors.value; evidence.push(source);
      if (Array.isArray(body?.dados)) {
        if (body.dados.some((author: any) => !clean(author?.nome))) warnings.add('Há registro de autoria sem nome válido na fonte.');
        if (body.dados.length > 100) warnings.add('A autoria exibida foi limitada a 100 nomes; confira a lista oficial.');
        item.authors = [...new Set<string>(body.dados.map((author: any) => clean(author?.nome, 200)).filter(Boolean))].slice(0,100);
      }
      else warnings.add('Não foi possível confirmar a lista de autores.');
    } else warnings.add('Não foi possível consultar os autores da proposição. ' + (authors.reason instanceof TrackingError ? authors.reason.message : ''));
  } else {
    if (!Array.isArray(raw.autuacoes)) warnings.add('As autuações não foram disponibilizadas; a tramitação permanece parcial.');
    else for (const autuacao of raw.autuacoes) {
      if (!Array.isArray(autuacao?.informesLegislativos)) warnings.add('Uma autuação não disponibilizou a lista de informes legislativos.');
      else autuacao.informesLegislativos.forEach((row: any) => add(row, 'legislative', metadata.sourceUrl));
      if (Array.isArray(autuacao?.movimentacoes)) autuacao.movimentacoes.forEach((row: any) => add(row, 'transfer', metadata.sourceUrl));
    }
  }
  return { proposition: item, movements: [...movements.values()].sort((a,b) => (b.date || '').localeCompare(a.date || '') || a.id.localeCompare(b.id)),
    evidence, checkedAt: now || new Date().toISOString(), status: warnings.size ? 'partial' : 'ok', warnings: [...warnings] };
}
