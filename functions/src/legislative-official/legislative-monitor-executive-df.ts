import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { extractDfPdfPageSections } from './legislative-monitor-df-pdf-layout';
import { mapLimit, normalizeMatchText, UNCONFIRMED_ISSUER_WARNING, type MonitorEvent, type MonitorSource, type MonitorSourceResponse, type OfficialSourceDocument } from './legislative-monitor-core';
import { boundedSourceFetch, collectionWindowEnd, finishSourceRecovery, openSourceRecovery, readSourceBytes, type SourceRecovery } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type ListingRow = { _source?: Record<string, any>; _metadata?: Record<string, any> };
type DfDaily = { day: string; page: number; total?: number; firstPageIds: string[]; ids: string[]; hashes: string[]; complete: boolean };
type DfRecovery = SourceRecovery & { scanDay?: string; dayIds?: string[]; dayHashes?: string[]; daily?: DfDaily };
type Limits = { pageSize?: number; maxListPages?: number; maxItems?: number; maxRequests?: number };

const PORTAL = 'https://www.sinj.df.gov.br';
const DATATABLE = `${PORTAL}/sinj/ashx/Datatable/ResultadoDePesquisaDiarioDatatable.ashx`;
const ISSUE_TEXT = `${PORTAL}/sinj/TextoArquivoDiario.aspx`;
const MAX_JSON = 5_000_000;
const MAX_HTML = 11_000_000;
const MAX_PDF = 64_000_000;
const MAX_ACT_TEXT = 500_000;
const MAX_VERIFIED_MULTIPAGE_ACT_TEXT = 1_500_000;
const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const normalizeExcerptText = (value: string) => normalizeMatchText(value).replace(/[º°]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const validDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const dayText = (value: unknown): string | undefined => {
  const match = typeof value === 'string' && value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return undefined;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  return validDay(date) ? date : undefined;
};
const saoPauloDay = (value: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
function nextDay(value: string): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

const columns = ['', '_score', 'nm_tipo_fonte', 'nr_diario', 'secao_diario', 'dt_assinatura', '', 'function'];
function listingBody(day: string, start: number, size: number, echo: number): URLSearchParams {
  const [year, month, date] = day.split('-');
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries({ ch_tipo_fonte: '1', tipo_pesquisa: 'diario', nm_tipo_fonte: 'DODF', op_dt_assinatura: 'igual' })) form.append(key, value);
  form.append('dt_assinatura', `${date}/${month}/${year}`);
  form.append('dt_assinatura', '');
  form.append('bbusca', 'sinj_diario');
  form.append('sEcho', String(echo));
  form.append('iColumns', String(columns.length));
  form.append('sColumns', columns.join(','));
  form.append('iDisplayStart', String(start));
  form.append('iDisplayLength', String(size));
  form.append('sSearch', '');
  form.append('bRegex', 'false');
  form.append('iSortCol_0', '1');
  form.append('sSortDir_0', 'desc');
  form.append('iSortingCols', '1');
  columns.forEach((column, index) => {
    form.append(`mDataProp_${index}`, column);
    form.append(`sSearch_${index}`, '');
    form.append(`bRegex_${index}`, 'false');
    form.append(`bSearchable_${index}`, 'true');
    form.append(`bSortable_${index}`, index > 0 && index < 7 ? 'true' : 'false');
  });
  return form;
}

async function bytes(response: Response, max: number, contentType: RegExp): Promise<Buffer> {
  if (!response.ok) throw new Error(`SINJ HTTP ${response.status}.`);
  if (!contentType.test(response.headers.get('content-type') || '')) throw new Error('SINJ respondeu em formato inesperado.');
  return readSourceBytes(response, max);
}

function listingRow(raw: ListingRow, date: string): { id: string; docId: string; fileId: string; issueNumber: string; issueDate: string; edition: string; row: Record<string, any> } {
  const row = raw?._source;
  const metadata = raw?._metadata || row?._metadata;
  const issueDate = dayText(row?.dt_assinatura);
  const issueNumber = String(row?.nr_diario ?? '').trim();
  const file = Array.isArray(row?.arquivos) && row.arquivos.length === 1 ? row.arquivos[0]?.arquivo_diario : undefined;
  const fileId = clean(file?.id_file);
  const docId = String(metadata?.id_doc ?? '');
  if (!row || clean(row.nm_tipo_fonte).toLocaleUpperCase('pt-BR') !== 'DODF' || issueDate !== date || !/^\d+$/.test(issueNumber) || !/^\d{1,20}$/.test(docId) || !UUID.test(fileId) || clean(file?.filename).length > 240) {
    throw new Error('Registro DODF sem data, identificação oficial ou arquivo único verificável.');
  }
  return { id: fileId, docId, fileId, issueNumber, issueDate, edition: clean(row.nm_tipo_edicao), row };
}

function pageSections(html: string): { pages: SourcePage[]; preamble?: string; warning?: string } {
  const $ = load(html);
  const container = $('#div_texto');
  if (!container.length) return { pages: [], warning: 'Texto oficial da edição sem a área #div_texto.' };
  container.find('script,style,noscript').remove();
  container.find('br').replaceWith('\n');
  container.find('p,div,tr,li,h1,h2,h3,h4,h5,h6,td').append('\n');
  const text = container.text().replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const marks = [...text.matchAll(/\f\s*PÁGINA\s*(\d{1,4})\s*/giu)];
  if (!marks.length) return { pages: [], warning: 'Edição sem marcadores impressos de página; segmentação não comprovada.' };
  const pages = marks.map((mark, index) => ({
    number: Number(mark[1]),
    text: text.slice((mark.index || 0) + mark[0].length, marks[index + 1]?.index ?? text.length),
  }));
  if (pages.some((page, index) => !Number.isSafeInteger(page.number) || (page.number ?? 0) < 1 || (index > 0 && page.number !== pages[index - 1].number! + 1))) {
    return { pages, warning: 'Marcadores de página ausentes, repetidos ou não contíguos; cobertura da edição é parcial.' };
  }
  const preamble = text.slice(0, marks[0].index || 0);
  return { pages, preamble, ...(preamble.trim() || pages[0].number !== 1 ? { warning: 'Texto anterior ao primeiro marcador não tem página comprovada; apenas contexto institucional é aproveitado e a edição permanece parcial.' } : {}) };
}

async function pdfPageSections(pdf: Buffer): Promise<{ pages: SourcePage[]; warning?: string }> {
  return extractDfPdfPageSections(pdf);
}

const ACT_PREFIX = /^(PORTARIA(?:\s+CONJUNTA)?|DECRETO(?:\s+LEGISLATIVO)?|LEI(?:\s+COMPLEMENTAR)?|RESOLUÇÃO(?:\s+NORMATIVA)?|INSTRUÇÃO(?:\s+NORMATIVA)?|ORDEM\s+DE\s+SERVIÇO|EDITAL|AVISO|EXTRATO|ATO|DECISÃO|DESPACHO|RETIFICAÇÃO|CONTRATO|CONVÊNIO|TERMO(?:\s+DE\s+[A-ZÀ-Ü]+)?|DELIBERAÇÃO|COMUNICADO|CIRCULAR|APOSTILA|REGIMENTO|CHAMAMENTO\s+PÚBLICO)\b/i;
const OTHER_POWER = /^(?:PODER\s+(?:LEGISLATIVO|JUDICIÁRIO|JUDICIARIO)(?:\b|\s)|CÂMARA\s+LEGISLATIVA(?:\s+DO\s+(?:DISTRITO\s+FEDERAL|DF))?\b|TRIBUNAL\s+DE\s+(?:CONTAS\s+DO\s+DISTRITO\s+FEDERAL|JUSTIÇA\s+DO\s+DISTRITO\s+FEDERAL)(?:\b|\s)|MINISTÉRIO\s+PÚBLICO(?:\s+DO\s+DISTRITO\s+FEDERAL\s+E\s+TERRITÓRIOS)?\b|DEFENSORIA\s+PÚBLICA(?:\s+DO\s+DISTRITO\s+FEDERAL)?\b)/i;
const EXEC_POWER = /^(?:PODER\s+EXECUTIVO|GOVERNO\s+DO\s+DISTRITO\s+FEDERAL|GOVERNO\s+DO\s+DF)$/i;
const ORG_HEADING = /^(?:SECRETARIA(?:\s+DE\s+ESTADO)?\s+DE\s+.+|GABINETE\s+DO\s+GOVERNADOR(?:\s+DO\s+DISTRITO\s+FEDERAL)?|CASA\s+CIVIL(?:\s+DO\s+DISTRITO\s+FEDERAL)?|CONTROLADORIA-GERAL\s+DO\s+DISTRITO\s+FEDERAL|PROCURADORIA-GERAL\s+DO\s+DISTRITO\s+FEDERAL|POLÍCIA\s+(?:CIVIL|MILITAR)\s+DO\s+DISTRITO\s+FEDERAL|CORPO\s+DE\s+BOMBEIROS\s+MILITAR\s+DO\s+DISTRITO\s+FEDERAL|DEPARTAMENTO\s+DE\s+TRÂNSITO\s+DO\s+DISTRITO\s+FEDERAL|DETRAN-DF|AGÊNCIA\s+DE\s+FISCALIZAÇÃO\s+DO\s+DISTRITO\s+FEDERAL|FUNDAÇÃO\s+.+\s+DO\s+DISTRITO\s+FEDERAL|AUTARQUIA\s+.+\s+DO\s+DISTRITO\s+FEDERAL)$/i;
const UNKNOWN_ORG_HEADING = /^(?:COMPANHIA|INSTITUTO|FUNDAÇÃO|FUNDACAO|AGÊNCIA|AGENCIA|AUTARQUIA|DEPARTAMENTO|CONSELHO|EMPRESA|HOSPITAL|UNIVERSIDADE|CENTRAL|INSTITUIÇÃO|INSTITUICAO|ORGANIZAÇÃO|ORGANIZACAO)\b/;
const SECTION_HEADING = /^(?:SEÇÃO\s+(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\b|SUMÁRIO|ÍNDICE)$/i;
// Formal institutional names confirmed in SINJ Decrees 44.407/2023 and 48.539/2026.
const VERIFIED_ORG_NAMES = new Set(['FUNDAÇÃO HEMOCENTRO DE BRASÍLIA', 'UNIVERSIDADE DO DISTRITO FEDERAL PROFESSOR JORGE AMAURY MAIA NUNES']);
/*
 * Exact heading evidence: ADASA (Lei 4.285, 26/12/2008), IPREV/DF (Decreto 46.977,
 * 17/03/2025), CDCA/DF (Resolução 111, 17/03/2025), CONAM/DF (Decreto 38.001,
 * 07/02/2017), SEPAn/DF (Decreto 46.233, 04/09/2024; vínculo à Casa Civil alterado
 * pelo Decreto 47.586, 19/08/2025). Scoped units: DLF/PMDF (Decreto 41.167,
 * 01/09/2020, estrutura atualizada pelo Decreto 48.835, 25/06/2026); Secretaria
 * Executiva de Administração e Logística/SEEC (DODF 66, 10/04/2026); Cidades/SEGOV
 * (Portaria 60, 08/02/2022; Decreto 49.015, 24/07/2026).
 * https://dflegis.df.gov.br/ato.php?p=lei-4285-de-26-de-dezembro-de-2008
 * https://www.sinj.df.gov.br/sinj/Norma/dbfc0aee4ec8432791fca086e1ab8566/Decreto_46977_17_03_2025.html
 * https://www.sinj.df.gov.br/sinj/Diario/5f44668e-fc4b-345e-b00e-acc1d701772f/DODF%20067%2008-04-2025%20INTEGRA.pdf
 * https://www.sinj.df.gov.br/sinj/Norma/4fbc344e69214169ad552d3ce978dca1/Decreto_38001_07_02_2017.html
 * https://dflegis.df.gov.br/ato.php?p=decreto-46233-de-04-de-setembro-de-2024
 * https://www.sinj.df.gov.br/sinj/Norma/5238fc68bc634e36b474d7ff0aeb6ed8/Decreto_41167_01_09_2020.html
 * https://www.sinj.df.gov.br/sinj/Diario/df1f2d2d-0377-332f-a663-6b0b771da7f7/DODF%20066%2010-04-2026%20INTEGRA.pdf
 * https://www.sinj.df.gov.br/sinj/Norma/2078f79cbd1e488281cde22e4071c5c6/Portaria_60_08_02_2022.html
 * https://www.sinj.df.gov.br/sinj/Norma/9ddf9b6029584db594421c1c2b93e87d/Decreto_49015_24_07_2026.html
 */
// Exact SINJ aliases. Unit headings require their parent in the observed source context.
const VERIFIED_ORG_ALIASES = new Map<string, { canonical: string; parent?: string }>([
  ['AGÊNCIA REGULADORA DE ÁGUAS, ENERGIA E SANEAMENTO BÁSICO', { canonical: 'AGÊNCIA REGULADORA DE ÁGUAS, ENERGIA E SANEAMENTO BÁSICO DO DISTRITO FEDERAL' }],
  ['CONSELHO DOS DIREITOS DA CRIANÇA E DO ADOLESCENTE', { canonical: 'CONSELHO DOS DIREITOS DA CRIANÇA E DO ADOLESCENTE DO DISTRITO FEDERAL' }],
  ['CONSELHO DO MEIO AMBIENTE DO DISTRITO FEDERAL', { canonical: 'CONSELHO DO MEIO AMBIENTE DO DISTRITO FEDERAL' }],
  ['INSTITUTO DE PREVIDÊNCIA DOS SERVIDORES', { canonical: 'INSTITUTO DE PREVIDÊNCIA DOS SERVIDORES DO DISTRITO FEDERAL' }],
  ['SECRETARIA EXTRAORDINÁRIA DE PROTEÇÃO ANIMAL', { canonical: 'SECRETARIA EXTRAORDINÁRIA DE PROTEÇÃO ANIMAL DO DISTRITO FEDERAL' }],
  ['DEPARTAMENTO DE LOGÍSTICA E FINANÇAS', { canonical: 'POLÍCIA MILITAR DO DISTRITO FEDERAL / DEPARTAMENTO DE LOGÍSTICA E FINANÇAS', parent: 'POLÍCIA MILITAR DO DISTRITO FEDERAL' }],
  ['SECRETARIA EXECUTIVA DE ADMINISTRAÇÃO E LOGÍSTICA', { canonical: 'SECRETARIA DE ESTADO DE ECONOMIA DO DISTRITO FEDERAL / SECRETARIA EXECUTIVA DE ADMINISTRAÇÃO E LOGÍSTICA', parent: 'SECRETARIA DE ESTADO DE ECONOMIA' }],
  ['SECRETARIA EXECUTIVA DAS CIDADES', { canonical: 'SECRETARIA DE ESTADO DE GOVERNO DO DISTRITO FEDERAL / SECRETARIA EXECUTIVA DAS CIDADES', parent: 'SECRETARIA DE ESTADO DE GOVERNO' }],
]);
const verifiedOrgAlias = (line: string, parent?: string) => {
  const alias = VERIFIED_ORG_ALIASES.get(line);
  if (!alias || (alias.parent && normalizeMatchText(parent || '') !== normalizeMatchText(alias.parent))) return undefined;
  return alias.canonical;
};
const canonicalOrganHeading = (line: string, parent?: string) => verifiedOrgAlias(line, parent) || line;
const isOrganHeading = (line: string, parent?: string) => ORG_HEADING.test(line) || VERIFIED_ORG_NAMES.has(line) || !!verifiedOrgAlias(line, parent);
const isVerifiedExecutiveRootHeading = (line: string) => VERIFIED_ORG_NAMES.has(line) ||
  VERIFIED_ORG_ALIASES.has(line) && !VERIFIED_ORG_ALIASES.get(line)?.parent ||
  /^(?:SECRETARIA\s+DE\s+ESTADO\s+DE\s+.+\s+DO\s+DISTRITO\s+FEDERAL|GABINETE\s+DO\s+GOVERNADOR(?:\s+DO\s+DISTRITO\s+FEDERAL)?|CASA\s+CIVIL(?:\s+DO\s+DISTRITO\s+FEDERAL)?|CONTROLADORIA-GERAL\s+DO\s+DISTRITO\s+FEDERAL|PROCURADORIA-GERAL\s+DO\s+DISTRITO\s+FEDERAL|POLÍCIA\s+(?:CIVIL|MILITAR)\s+DO\s+DISTRITO\s+FEDERAL|CORPO\s+DE\s+BOMBEIROS\s+MILITAR\s+DO\s+DISTRITO\s+FEDERAL|DEPARTAMENTO\s+DE\s+TRÂNSITO\s+DO\s+DISTRITO\s+FEDERAL|AGÊNCIA\s+DE\s+FISCALIZAÇÃO\s+DO\s+DISTRITO\s+FEDERAL|FUNDAÇÃO\s+.+\s+DO\s+DISTRITO\s+FEDERAL)$/i.test(line);

type SourcePage = { number?: number; physicalNumber?: number; markerValues?: number[]; text: string };
type Segment = { title: string; text: string; pageStart: number; pageEnd: number; printedPageStart?: number; printedPageEnd?: number; physicalPageStart?: number; physicalPageEnd?: number; ordinal: number; organ?: string; power?: 'executive' | 'other'; issuerConfirmation?: 'unconfirmed' };
type UnattachedText = { page: number; printedPage?: number; physicalPage?: number; text: string };
type SegmentContext = { power?: 'executive' | 'other'; organ?: string };
type Segmentation = { acts: Segment[]; unconfirmedSegments: Segment[]; dateUnconfirmedSegments: Segment[]; oversized: Segment[]; excluded: Segment[]; executiveWithoutOrgan: Segment[]; otherPowerSegments: Segment[]; unknownPowerSegments: Segment[]; unattached: UnattachedText[]; warnings: string[]; context: SegmentContext };
function actTitle(line: string): string | undefined {
  const datedTitle = line.match(/^(.{1,190}?,?\s+DE\s+\d{1,2}\s+DE\s+[A-ZÇÃÕÉÍÓÚ]+\s+DE\s+\d{4})(?=\s|$)/)?.[1];
  const title = datedTitle && ACT_PREFIX.test(datedTitle) ? datedTitle : line;
  const prefix = line.match(ACT_PREFIX)?.[0];
  const mixedDatedTitle = prefix && /^\s+N[º°.]?\s*\d[\d./-]*,?\s+DE\s+\d{1,2}\s+DE\s+[A-ZÇÃÕÉÍÓÚ]+\s+DE\s+\d{4}\.?$/i.test(line.slice(prefix.length));
  return ACT_PREFIX.test(title) && title.length <= 240 && (!/[a-z]/.test(title.replace(/\bn[º°]/g, 'Nº')) || mixedDatedTitle) ? title : undefined;
}
function pdfStructuralOrganization(line: string): 'root' | 'unit' | undefined {
  if (line.length > 180 || line !== line.toLocaleUpperCase('pt-BR') || actTitle(line) || /^(?:CENTRAL\b|CONSELHO MANTIDO\b|SECRETARIA EXECUTIVA\s*$)/i.test(line)) return undefined;
  const prefixes = [...line.matchAll(/\b(?:COMPANHIA|INSTITUTO|FUNDAÇÃO|FUNDACAO|AGÊNCIA|AGENCIA|AUTARQUIA|CONSELHO|EMPRESA|HOSPITAL|UNIVERSIDADE|SECRETARIA EXECUTIVA|SECRETARIA-EXECUTIVA|SUBSECRETARIA|DEPARTAMENTO|DIRETORIA|COORDENAÇÃO|COORDENACAO|GERÊNCIA|GERENCIA|UNIDADE|ADMINISTRAÇÃO REGIONAL|ADMINISTRACAO REGIONAL|SUPERINTENDÊNCIA|SUPERINTENDENCIA|ESCOLA DE GOVERNO)\b/giu)];
  if (prefixes.length !== 1) return undefined;
  if (/^(?:COMPANHIA|INSTITUTO|FUNDAÇÃO|FUNDACAO|AGÊNCIA|AGENCIA|AUTARQUIA|CONSELHO|EMPRESA|HOSPITAL|UNIVERSIDADE)\b/i.test(line)) return 'root';
  if (/^(?:SECRETARIA EXECUTIVA|SECRETARIA-EXECUTIVA|SUBSECRETARIA|DEPARTAMENTO|DIRETORIA|COORDENAÇÃO|COORDENACAO|GERÊNCIA|GERENCIA|UNIDADE|ADMINISTRAÇÃO REGIONAL|ADMINISTRACAO REGIONAL|SUPERINTENDÊNCIA|SUPERINTENDENCIA|ESCOLA DE GOVERNO)\b/i.test(line)) return 'unit';
  return undefined;
}

function segmentActs(pages: SourcePage[], preamble = '', seed?: SegmentContext, pdfLayout = false): Segmentation {
  const acts: Segment[] = [];
  const unconfirmedSegments: Segment[] = [];
  const dateUnconfirmedSegments: Segment[] = [];
  const oversized: Segment[] = [];
  const excluded: Segment[] = [];
  const executiveWithoutOrgan: Segment[] = [];
  const otherPowerSegments: Segment[] = [];
  const unknownPowerSegments: Segment[] = [];
  const warnings = new Set<string>();
  const unattachedByPage = new Map<number, string[]>();
  const ordinals = new Map<string, number>();
  let power = seed?.power;
  let organ = seed?.organ;
  const segmentLocation = (segment: Segment) => segment.printedPageStart !== undefined
    ? `página impressa ${segment.printedPageStart}`
    : `página física ${segment.physicalPageStart ?? segment.pageStart}`;
  const pageLocation = (page: SourcePage) => page.number !== undefined
    ? `página impressa ${page.number}`
    : `página física ${page.physicalNumber ?? 'sem índice físico'}`;
  let current: Segment | undefined;
  let priorPage: SourcePage | undefined;
  // Unnumbered material supplies only explicit institutional context, never an act or a page.
  for (const rawLine of preamble.split('\n')) {
    const line = clean(rawLine);
    if (line !== line.toLocaleUpperCase('pt-BR')) continue;
    if (EXEC_POWER.test(line)) { power = 'executive'; organ = undefined; }
    else if (OTHER_POWER.test(line)) { power = 'other'; organ = undefined; }
    else if (power === 'executive' && isOrganHeading(line, organ) && line.length <= 180) organ = canonicalOrganHeading(line, organ);
    else if (UNKNOWN_ORG_HEADING.test(line) || /^SECRETARIA\b/.test(line)) organ = undefined;
  }
  const finish = () => {
    if (!current) return;
    current.text = clean(current.text);
    // An issuing role in the opening sentence is evidence of authorship, unlike a topical mention.
    const opening = current.text.slice(current.title.length).trim();
    const issuer = opening.match(/^(?:O|A)\s+SECRET[ÁA]RI[OA](?:-EXECUTIV[OA])?,?\s+D[AO]\s+(SECRETARIA\s+DE\s+ESTADO\s+D[EAO]S?\s+[A-ZÀ-Ü ,]+?\s+DO\s+DISTRITO\s+FEDERAL)(?:,|\s+no uso)/i)?.[1]
      || opening.match(/^(?:O|A)\s+(GOVERNADOR(?:A)?\s+DO\s+DISTRITO\s+FEDERAL)(?=,|\s+(?:no uso|decreta|faço saber))/i)?.[1];
    const verifiedOpeningIssuer = issuer && (isVerifiedExecutiveRootHeading(clean(issuer).toLocaleUpperCase('pt-BR')) || /^(?:GOVERNADOR|GOVERNADORA) DO DISTRITO FEDERAL$/i.test(issuer));
    if (!current.organ && verifiedOpeningIssuer) current.organ = clean(issuer).toLocaleUpperCase('pt-BR');
    const effectivePower = power || (verifiedOpeningIssuer ? 'executive' : undefined);
    current.power = effectivePower;
    if (effectivePower === 'executive' && current.organ && current.text.length <= MAX_ACT_TEXT && officialDay(current.title)) acts.push(current);
    else if (effectivePower === 'executive' && current.organ && current.text.length <= MAX_ACT_TEXT) dateUnconfirmedSegments.push(current);
    else if (effectivePower === 'executive' && current.organ) {
      oversized.push(current);
      warnings.add(`Bloqueio SINJ: item ${current.ordinal} na ${segmentLocation(current)} excede o teto de texto; aguarda conferência dos limites oficiais.`);
    } else if (effectivePower === 'executive') {
      executiveWithoutOrgan.push(current);
      excluded.push(current);
      if (current.text.length <= MAX_ACT_TEXT && officialDay(current.title)) { current.issuerConfirmation = 'unconfirmed'; unconfirmedSegments.push(current); }
      else warnings.add(`Bloqueio SINJ: item ${current.ordinal} na ${segmentLocation(current)} sem órgão emissor verificável ou data oficial e acima do teto de texto.`);
    } else if (effectivePower === 'other') {
      otherPowerSegments.push(current);
      excluded.push(current);
    } else {
      unknownPowerSegments.push(current);
      excluded.push(current);
      if (current.text.length <= MAX_ACT_TEXT && officialDay(current.title)) { current.issuerConfirmation = 'unconfirmed'; unconfirmedSegments.push(current); }
      else warnings.add(`Bloqueio SINJ: item ${current.ordinal} na ${segmentLocation(current)} sem Poder identificável, data oficial ou acima do teto de texto.`);
    }
    current = undefined;
  };
  for (const page of pages) {
    const pageIndex = page.number ?? page.physicalNumber;
    if (!Number.isSafeInteger(pageIndex)) continue;
    const printedMarkerIsUnique = (candidate: SourcePage) => candidate.number !== undefined &&
      (candidate.markerValues === undefined || (candidate.markerValues.length === 1 && candidate.markerValues[0] === candidate.number));
    if (!priorPage) {
      if (!printedMarkerIsUnique(page)) { power = undefined; organ = undefined; }
    } else if (!printedMarkerIsUnique(priorPage) || !printedMarkerIsUnique(page) || page.number !== priorPage.number! + 1) {
      finish();
      organ = undefined;
      const physicalContinuation = priorPage.physicalNumber !== undefined && page.physicalNumber !== undefined && page.physicalNumber === priorPage.physicalNumber + 1;
      if (!physicalContinuation) power = undefined;
      warnings.add(`Órgão SINJ invalidado na ${pageLocation(page)}; marcador impresso ausente, ambíguo ou não consecutivo${physicalContinuation ? ', com Poder mantido pela sequência física contígua' : '; Poder requer nova identificação estrutural'}.`);
    }
    priorPage = page;
    for (const rawLine of page.text.split('\n')) {
      const line = clean(rawLine);
      if (!line) continue;
      if (SECTION_HEADING.test(line)) { finish(); organ = undefined; continue; }
      if (EXEC_POWER.test(line)) { finish(); power = 'executive'; organ = undefined; continue; }
      if (OTHER_POWER.test(line) && line.length <= 180 && line === line.toLocaleUpperCase('pt-BR')) { finish(); power = 'other'; organ = undefined; continue; }
      const organLine = line.replace(/^(SECRETARIA(?: DE ESTADO)?) D[AO]S? /, '$1 DE ');
      if (power === undefined && line === line.toLocaleUpperCase('pt-BR') && line.length <= 180 && isVerifiedExecutiveRootHeading(organLine)) {
        finish(); power = 'executive'; organ = canonicalOrganHeading(organLine).toLocaleUpperCase('pt-BR'); continue;
      }
      if (power === 'executive' && isOrganHeading(organLine, organ) && line.length <= 180 && line === line.toLocaleUpperCase('pt-BR')) {
        finish(); organ = canonicalOrganHeading(line, organ).toLocaleUpperCase('pt-BR'); continue;
      }
      if (pdfLayout && power === 'executive') {
        const structuralType = pdfStructuralOrganization(line);
        if (structuralType === 'root') { finish(); organ = line; continue; }
        if (structuralType === 'unit') {
          finish();
          if (organ) organ = `${organ} / ${line}`;
          else warnings.add(`Cabeçalho de unidade na ${pageLocation(page)} sem órgão superior explícito; atos seguintes não herdam emissor.`);
          continue;
        }
      }
      if (power === 'executive' && (UNKNOWN_ORG_HEADING.test(line) || /^SECRETARIA\b/.test(line)) && line.length <= 180 && !/[a-z]/.test(line.replace(/\bn[º°]/g, 'Nº'))) {
        finish(); organ = undefined;
        warnings.add(`Cabeçalho de órgão não catalogado na ${pageLocation(page)}; atos seguintes não herdam o órgão anterior.`);
        continue;
      }
      // SINJ plain text can concatenate a dated title with its opening paragraph.
      const title = actTitle(line);
      if (title) {
        finish();
        const anchorPage = page.number === undefined ? `physical:${page.physicalNumber}` : `printed:${page.number}`;
        const anchorKey = `${anchorPage}\u0000${normalizeMatchText(title)}`;
        const ordinal = (ordinals.get(anchorKey) || 0) + 1;
        ordinals.set(anchorKey, ordinal);
        current = {
          title, text: line, pageStart: pageIndex!, pageEnd: pageIndex!, printedPageStart: page.number,
          printedPageEnd: page.number, physicalPageStart: page.physicalNumber, physicalPageEnd: page.physicalNumber,
          ordinal, organ, power,
        };
        continue;
      }
      if (power === 'executive' && ACT_PREFIX.test(line) && line === line.toLocaleUpperCase('pt-BR')) {
        finish(); warnings.add(`Possível início de ato sem título separável na ${pageLocation(page)}; edição permanece pendente.`); continue;
      }
      if (current) {
        current.text += `\n${line}`;
        current.pageEnd = pageIndex!;
        current.printedPageEnd = page.number;
        current.physicalPageEnd = page.physicalNumber;
      } else if (power !== 'other') {
        const lines = unattachedByPage.get(pageIndex!) || [];
        lines.push(line);
        unattachedByPage.set(pageIndex!, lines);
      }
    }
  }
  finish();
  const unattached: UnattachedText[] = [];
  for (const [page, lines] of unattachedByPage) {
    const sourcePage = pages.find(candidate => (candidate.number ?? candidate.physicalNumber) === page);
    warnings.add(`${lines.length} linha(s) sem título de ato ou cabeçalho institucional na ${sourcePage ? pageLocation(sourcePage) : `página ${page}`}; conteúdo não classificado.`);
    unattached.push({ page, printedPage: sourcePage?.number, physicalPage: sourcePage?.physicalNumber, text: clean(lines.join('\n')) });
  }
  return { acts, unconfirmedSegments, dateUnconfirmedSegments, oversized, excluded, executiveWithoutOrgan, otherPowerSegments, unknownPowerSegments, unattached, warnings: [...warnings], context: { power, organ } };
}

function verifiedPdfSegments(candidate: Segment, pages: SourcePage[]): Segment[] | undefined {
  if (!candidate.organ || candidate.printedPageStart === undefined || candidate.pageEnd <= candidate.pageStart || candidate.text.length > MAX_VERIFIED_MULTIPAGE_ACT_TEXT) return undefined;
  const range = pages.filter(page => page.number !== undefined && page.number >= candidate.pageStart && page.number <= candidate.pageEnd);
  if (candidate.physicalPageStart !== undefined && pages.some(page => page.number === undefined && page.physicalNumber !== undefined && page.physicalNumber >= candidate.physicalPageStart! && page.physicalNumber <= (candidate.physicalPageEnd ?? -1))) return undefined;
  if (range.length !== candidate.pageEnd - candidate.pageStart + 1 || range.some((page, index) => page.number !== candidate.pageStart + index)) return undefined;
  const result = segmentActs(range, '', { power: 'executive', organ: candidate.organ }, true);
  const reconstructed = [...result.acts, ...result.oversized].sort((left, right) => left.pageStart - right.pageStart || left.ordinal - right.ordinal);
  const titleCount = range.reduce((count, page) => count + page.text.split('\n').filter(line => !!actTitle(clean(line))).length, 0);
  const candidatePrefix = normalizeMatchText(candidate.title.match(ACT_PREFIX)?.[0] || '');
  const candidateAnchor = actTitleAnchor(candidate.title);
  const candidateMatched = reconstructed.some(segment => {
    if (segment.pageStart !== candidate.pageStart) return false;
    const anchor = actTitleAnchor(segment.title);
    const exact = anchor.prefix === candidateAnchor.prefix && anchor.identifier === candidateAnchor.identifier && anchor.date === candidateAnchor.date;
    const corroborated = Boolean((anchor.identifier && candidateAnchor.identifier && anchor.identifier === candidateAnchor.identifier)
      || (anchor.date && candidateAnchor.date && anchor.date === candidateAnchor.date));
    const uniquePdfTitle = titleCount === 1 && reconstructed.length === 1 && anchor.prefix === candidatePrefix && corroborated;
    return exact || uniquePdfTitle;
  });
  const unverifiedStructure = result.executiveWithoutOrgan.length > 0 || result.unknownPowerSegments.length > 0 || result.warnings.some(warning => !warning.includes('excede o teto de texto'));
  if (!candidateMatched || titleCount !== reconstructed.length + result.excluded.length || unverifiedStructure || !reconstructed.length) return undefined;
  if (reconstructed.some(segment => !segment.organ || (segment.text.length > MAX_ACT_TEXT && (segment.pageEnd <= segment.pageStart || segment.text.length > MAX_VERIFIED_MULTIPAGE_ACT_TEXT)))) return undefined;
  const coveredPages = new Set<number>();
  for (const segment of reconstructed) for (let page = segment.pageStart; page <= segment.pageEnd; page++) coveredPages.add(page);
  if (range.some(page => page.number === undefined || !coveredPages.has(page.number))) return undefined;
  return reconstructed;
}

const segmentPageIdentity = (segment: Segment) => segment.printedPageStart !== undefined
  ? `printed:${segment.printedPageStart}`
  : segment.physicalPageStart !== undefined ? `physical:${segment.physicalPageStart}` : `unknown:${segment.pageStart}`;
const segmentIdentityKey = (segment: Segment) => `${segmentPageIdentity(segment)}\u0000${segment.organ || ''}\u0000${normalizeMatchText(segment.title)}\u0000${segment.ordinal}`;
const actTitleAnchor = (title: string) => {
  const prefix = normalizeMatchText(title.match(ACT_PREFIX)?.[0] || '');
  const identifier = title.match(/\bN[º°.]?\s*([\d./-]+)/i)?.[1] || '';
  const date = title.match(/\bDE\s+(\d{1,2})\s+DE\s+([A-ZÇÃÕÉÍÓÚ]+)\s+DE\s+(\d{4})/i);
  return {
    prefix,
    identifier: identifier.replace(/\D/g, ''),
    date: date ? `${date[1].padStart(2, '0')}|${normalizeMatchText(date[2])}|${date[3]}` : '',
  };
};
const sameSegmentAnchor = (left: Segment, right: Segment) => {
  if (segmentPageIdentity(left) !== segmentPageIdentity(right)) return false;
  if (left.organ && right.organ && normalizeMatchText(left.organ) !== normalizeMatchText(right.organ)) return false;
  if (normalizeMatchText(left.title) === normalizeMatchText(right.title)) return true;
  const a = actTitleAnchor(left.title), b = actTitleAnchor(right.title);
  return a.prefix === b.prefix && ((!!a.identifier && a.identifier === b.identifier) || (!!a.date && a.date === b.date));
};

function officialDay(value: string): string | undefined {
  const match = value.match(/\bDE\s+(\d{1,2})\s+DE\s+([A-ZÇÃÕÉÍÓÚ]+)\s+DE\s+(\d{4})/i);
  if (!match) return undefined;
  const months: Record<string, string> = { JANEIRO: '01', FEVEREIRO: '02', MARÇO: '03', MARCO: '03', ABRIL: '04', MAIO: '05', JUNHO: '06', JULHO: '07', AGOSTO: '08', SETEMBRO: '09', OUTUBRO: '10', NOVEMBRO: '11', DEZEMBRO: '12' };
  const day = `${match[3]}-${months[match[2].toLocaleUpperCase('pt-BR')]}-${match[1].padStart(2, '0')}`;
  return validDay(day) ? day : undefined;
}

function excerptPages(segment: Pick<Segment, 'pageStart' | 'pageEnd' | 'printedPageStart' | 'printedPageEnd' | 'physicalPageStart' | 'physicalPageEnd'>, pages: SourcePage[]) {
  const printed = segment.printedPageStart !== undefined && segment.printedPageEnd !== undefined;
  const physical = !printed && segment.physicalPageStart !== undefined && segment.physicalPageEnd !== undefined;
  if (!printed && !physical) return undefined;
  const start = printed ? segment.printedPageStart! : segment.physicalPageStart!;
  const end = printed ? segment.printedPageEnd! : segment.physicalPageEnd!;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return undefined;
  const locatedPages = pages.filter(page => {
    const number = printed ? page.number : page.physicalNumber;
    return number !== undefined && number >= start && number <= end;
  });
  const numbers = locatedPages.map(page => printed ? page.number! : page.physicalNumber!);
  const expected = Array.from({ length: end - start + 1 }, (_, index) => start + index);
  if (numbers.length !== expected.length || numbers.some((number, index) => number !== expected[index])) return undefined;
  if (printed && locatedPages.some(page => page.markerValues && (page.markerValues.length !== 1 || page.markerValues[0] !== page.number))) return undefined;
  return { pageKind: printed ? 'printed' as const : 'physical' as const, pages: numbers };
}

function documentExcerpt(
  segment: Pick<Segment, 'title' | 'text' | 'ordinal' | 'organ' | 'power' | 'printedPageStart' | 'printedPageEnd' | 'physicalPageStart' | 'physicalPageEnd' | 'pageStart' | 'pageEnd'>,
  issue: ReturnType<typeof listingRow>,
  pages: SourcePage[],
  sourceBytes: Buffer,
  url: string,
  capturedAt: string,
  reason: 'date' | 'boundary' | 'issuer',
): OfficialSourceDocument | undefined {
  if (!validDay(issue.issueDate) || !segment.text.trim() || segment.text.length > MAX_VERIFIED_MULTIPAGE_ACT_TEXT || !validUrl(url, issue.fileId)) return undefined;
  const locator = excerptPages(segment, pages);
  if (!locator) return undefined;
  const titleAnchor = actTitleAnchor(segment.title);
  const stableAnchor = titleAnchor.prefix && (titleAnchor.identifier || titleAnchor.date)
    ? JSON.stringify(titleAnchor)
    : normalizeMatchText(segment.title) || 'trecho sem titulo separavel';
  const identity = sha(JSON.stringify({ fileId: issue.fileId, pageKind: locator.pageKind, pages: locator.pages, anchor: stableAnchor, ordinal: segment.ordinal }));
  const warnings = ['Trecho de documento oficial; não representa ato individual validado.'];
  if (reason === 'date' || !officialDay(segment.title)) warnings.push('Data do ato não confirmada; a data de publicação do DODF não foi usada como data do ato.');
  if (reason === 'boundary' || segment.text.length > MAX_ACT_TEXT) warnings.push('Fronteira do ato não confirmada; o texto é exibido somente como trecho documental.');
  if (reason === 'issuer' || (!segment.organ && segment.power !== 'other')) warnings.push('Órgão ou Poder emissor não confirmado.');
  if (locator.pageKind === 'physical') warnings.push('Localizador indica página física do PDF; não é numeração impressa da edição.');
  const issuedEdition = `DODF nº ${issue.issueNumber}${issue.edition ? ` (${issue.edition})` : ''}`;
  const pageNumbers = locator.pages.length === 1 ? String(locator.pages[0]) : `${locator.pages[0]}–${locator.pages.at(-1)}`;
  const pageLabel = `${locator.pages.length === 1 ? 'página' : 'páginas'} ${locator.pageKind === 'printed' ? (locator.pages.length === 1 ? 'impressa' : 'impressas') : (locator.pages.length === 1 ? 'física' : 'físicas')} ${pageNumbers}`;
  return {
    sourceDocumentId: `derived:df-document:${identity}`,
    title: `Trecho de documento oficial — ${issuedEdition}, ${pageLabel}`,
    publishedOn: issue.issueDate,
    url,
    text: segment.text,
    contentSha256: sha(sourceBytes),
    pages: locator.pages,
    pageKind: locator.pageKind,
    capturedAt: new Date(capturedAt).toISOString(),
    ...(!segment.organ || !segment.power ? { issuerConfirmation: 'unconfirmed' as const } : {}),
    warnings,
  };
}

function validUrl(value: string, fileId: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === PORTAL && /^\/sinj\/(?:TextoArquivoDiario|BaixarArquivoDiario)\.aspx$/.test(url.pathname) && url.searchParams.get('id_file') === fileId;
  } catch { return false; }
}

function segmentExcerptKey(segment: Pick<Segment, 'title' | 'ordinal' | 'printedPageStart' | 'physicalPageStart'>): string {
  const page = segment.printedPageStart !== undefined ? `printed:${segment.printedPageStart}` : `physical:${segment.physicalPageStart ?? ''}`;
  return `${page}\u0000${normalizeMatchText(segment.title)}\u0000${segment.ordinal}`;
}

function eventFrom(segment: Segment, issue: ReturnType<typeof listingRow>, html: Buffer, url: string, capturedAt: string, storeIssueHtml: boolean, pdfSource?: { bytes: Buffer; url: string }): MonitorEvent {
  const body = segment.text;
  const actHash = sha(body);
  const locator = segment.printedPageStart !== undefined
    ? { page: segment.printedPageStart }
    : { physicalPage: segment.physicalPageStart };
  const identity = sha(JSON.stringify({ fileId: issue.fileId, ...locator, anchor: segment.title, ordinal: segment.ordinal }));
  const id = `derived:df:${identity}`;
  const evidenceBytes = Buffer.from(body, 'utf8');
  const issueHash = sha(html);
  const evidenceSource = pdfSource?.bytes || html;
  const evidenceSourceUrl = pdfSource?.url || url;
  return {
    sourceEventId: id,
    subjectId: id,
    kind: 'publication',
    ...(segment.issuerConfirmation ? { issuerConfirmation: segment.issuerConfirmation, coverageWarnings: [UNCONFIRMED_ISSUER_WARNING] } : {}),
    title: segment.title,
    url,
    body,
    occurredOn: issue.issueDate,
    rawPayload: {
      official: { portal: PORTAL, editionDocumentId: issue.docId, fileId: issue.fileId, issueNumber: issue.issueNumber, issueDate: issue.issueDate, edition: issue.edition },
      derivedIdentity: {
        method: segment.printedPageStart !== undefined ? 'edition-page-anchor-ordinal-sha256' : 'edition-physical-page-anchor-ordinal-sha256',
        ...locator,
        ...(segment.printedPageEnd !== undefined ? { pageEnd: segment.printedPageEnd } : {}),
        ...(segment.physicalPageStart !== undefined ? { physicalPage: segment.physicalPageStart, physicalPageEnd: segment.physicalPageEnd } : {}),
        organ: segment.organ, ordinal: segment.ordinal, hash: identity, textSha256: actHash,
      },
      issueSource: {
        url, htmlSha256: issueHash, byteLength: html.length, originalStoredOnFirstAct: true, htmlStoredOnThisEvent: storeIssueHtml && !pdfSource,
        ...(pdfSource ? { pdfSource: { url: pdfSource.url, contentSha256: sha(pdfSource.bytes), byteLength: pdfSource.bytes.length, storedOnThisEvent: storeIssueHtml } } : {}),
      },
      actDate: officialDay(segment.title),
    },
    evidence: {
      sourceUrl: evidenceSourceUrl,
      capturedAt,
      contentSha256: storeIssueHtml ? sha(evidenceSource) : sha(evidenceBytes),
      contentType: storeIssueHtml ? (pdfSource ? 'application/pdf' : 'text/html; charset=utf-8') : 'text/plain; charset=utf-8',
      rawContentBase64: (storeIssueHtml ? evidenceSource : evidenceBytes).toString('base64'),
    },
  };
}

/** Reads DODF editions from the SINJ interface; act IDs are derived from verified edition text. */
export async function collectExecutiveDfSource(input: Input, fetcher: typeof fetch = fetch, limits: Limits = {}): Promise<MonitorSourceResponse> {
  if (!Number.isFinite(Date.parse(input.now))) return { status: 'error', events: [], error: 'Relógio da coleta SINJ inválido.' };
  let recoveryInput = input;
  let preserveCompletedQueryWindow = false;
  if (input.queryFromDay && input.queryThroughDay && input.state?.sourceCheckpoint?.trim().startsWith('{')) {
    try {
      const checkpoint = JSON.parse(input.state.sourceCheckpoint) as DfRecovery;
      if (checkpoint.source === 'executivo-df' && checkpoint.listingComplete && checkpoint.from === input.queryFromDay &&
          checkpoint.through === input.queryThroughDay && checkpoint.pending.length > 0) {
        const resumeDay = checkpoint.through;
        const resumed = { ...checkpoint, listingComplete: false, scanDay: resumeDay, page: 0, dayIds: [], dayHashes: [] };
        delete resumed.expectedTotal;
        delete resumed.expectedPages;
        recoveryInput = { ...input, state: { ...input.state, sourceCheckpoint: JSON.stringify(resumed) } };
        preserveCompletedQueryWindow = true;
      }
    } catch { /* openSourceRecovery performs full checkpoint validation below. */ }
  }
  let recovery: DfRecovery;
  try { recovery = openSourceRecovery('executivo-df', recoveryInput) as DfRecovery; }
  catch { return { status: 'error', events: [], error: 'Checkpoint SINJ inválido; progresso anterior preservado.' }; }
  if (preserveCompletedQueryWindow) recovery.listingComplete = true;
  const warnings = new Set<string>([
    'SINJ/DODF: o portal oferece busca oficial por edição, sem API pública de atos individualizados; identificadores de atos são derivados do texto segmentado.',
    'A data de assinatura do DODF informa apenas o dia; edições Extra na data da linha de base ficam retidas, pois não foi validada hora oficial.',
  ]);
  const events: MonitorEvent[] = [];
  const request = boundedSourceFetch(fetcher, limits.maxRequests || 120, 120_000);
  const pageSize = Math.max(1, Math.min(100, Number.isSafeInteger(limits.pageSize) ? limits.pageSize! : 100));
  const maxListPages = Math.max(1, Math.min(20, Number.isSafeInteger(limits.maxListPages) ? limits.maxListPages! : 3));
  const maxItems = Math.max(1, Math.min(5, Number.isSafeInteger(limits.maxItems) ? limits.maxItems! : 2));
  const today = saoPauloDay(collectionWindowEnd(input));
  const baselineAt = input.state?.baselineAt;
  if (baselineAt && !Number.isFinite(Date.parse(baselineAt))) return { status: 'error', events: [], error: 'Linha de base SINJ inválida; progresso preservado.' };
  const baselineDay = baselineAt ? saoPauloDay(baselineAt) : today;
  if (today < recovery.from) return { status: 'error', events: [], error: 'Data corrente SINJ anterior à linha de base; progresso preservado.' };
  recovery.through = today;
  let scanDay = validDay(recovery.scanDay) ? recovery.scanDay : recovery.from;
  if (scanDay > recovery.through && !recovery.listingComplete) {
    scanDay = recovery.from;
    recovery.page = 0;
    recovery.dayIds = [];
    recovery.dayHashes = [];
    delete recovery.expectedTotal;
    delete recovery.expectedPages;
  }
  if (scanDay < recovery.from || scanDay > recovery.through || !Array.isArray(recovery.dayIds || []) || !Array.isArray(recovery.dayHashes || []) ||
      (recovery.dayIds || []).some(id => typeof id !== 'string' || id.length > 200) || (recovery.dayHashes || []).some(hash => !/^[a-f\d]{64}$/.test(hash))) {
    return { status: 'error', events: [], error: 'Retomada SINJ inconsistente; progresso anterior preservado.' };
  }
  recovery.scanDay = scanDay;
  recovery.dayIds ||= [];
  recovery.dayHashes ||= [];
  const known = new Set(recovery.seen);
  const queued = new Set(recovery.pending.map(task => task.id));
  const resolveRows = (rows: ListingRow[], date: string) => rows.map((rawRow) => {
    try { return { issue: listingRow(rawRow, date), invalid: false as const }; }
    catch {
      const docId = String(rawRow?._metadata?.id_doc ?? rawRow?._source?._metadata?.id_doc ?? '');
      const id = /^\d{1,20}$/.test(docId) ? `pending:${docId}` : `pending:${sha(JSON.stringify([date, rawRow])).slice(0, 32)}`;
      return { issue: { id, docId, fileId: '', issueNumber: '', issueDate: date, edition: clean(rawRow?._source?.nm_tipo_edicao), row: rawRow?._source || {} }, invalid: true as const };
    }
  });
  const enqueueRows = (listed: ReturnType<typeof resolveRows>) => {
    const ids = listed.map(item => item.issue.id);
    for (const { issue, invalid } of listed) {
      if (!known.has(issue.id) && !queued.has(issue.id)) {
        recovery.pending.push({ id: issue.id, seed: { docId: issue.docId, fileId: issue.fileId, issueNumber: issue.issueNumber, issueDate: issue.issueDate, edition: issue.edition, row: issue.row }, progress: invalid ? { validationPending: true } : {} });
        queued.add(issue.id);
      }
      if (invalid) warnings.add('Linha do catálogo SINJ com arquivo ou identidade ambígua; edição foi retida para retomada, sem ser contada como ausente.');
      known.add(issue.id);
    }
    return ids;
  };
  const readIndexPage = async (date: string, page: number, echo: number) => {
    const offset = page * pageSize;
    const form = listingBody(date, offset, pageSize, echo);
    const response = await request(DATATABLE, { method: 'POST', redirect: 'error', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: form.toString() });
    const raw = await bytes(response, MAX_JSON, /application\/json/i.test(response.headers.get('content-type') || '') ? /application\/json/i : /$a/);
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) as Record<string, any>;
    const total = Number(data.iTotalDisplayRecords);
    if (!Array.isArray(data.aaData) || !Number.isSafeInteger(total) || total < 0 || Number(data.offset) !== offset || Number(data.sEcho) !== echo) throw new Error('Paginação ou total informado pelo SINJ inválido.');
    if (data.aaData.length !== Math.min(pageSize, Math.max(0, total - offset))) throw new Error('Quantidade de linhas DODF divergente do total oficial.');
    return { rows: data.aaData as ListingRow[], total };
  };
  const sameIds = (left: string[], right: string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
  const dailyRequired = scanDay < today || recovery.pending.length >= 2_000;
  let daily: DfDaily = recovery.daily?.day === today ? recovery.daily : { day: today, page: 0, firstPageIds: [], ids: [], hashes: [], complete: !dailyRequired };
  if (!Number.isSafeInteger(daily.page) || daily.page < 0 || !Array.isArray(daily.firstPageIds) || !Array.isArray(daily.ids) || !Array.isArray(daily.hashes) ||
      [...daily.firstPageIds, ...daily.ids].some(id => typeof id !== 'string' || id.length > 200) || daily.hashes.some(hash => !/^[a-f\d]{64}$/.test(hash))) {
    return { status: 'error', events: [], error: 'Retomada da consulta diária SINJ inválida; progresso preservado.' };
  }
  let dailyFailed = false;
  try {
    if (!dailyRequired) daily.complete = true;
    else {
    const first = await readIndexPage(today, 0, 1);
    const firstRows = resolveRows(first.rows, today);
    const firstIds = firstRows.map(item => item.issue.id);
    const hadProgress = daily.total !== undefined;
    const changed = hadProgress && (daily.total !== first.total || !sameIds(daily.firstPageIds, firstIds));
    if (changed) {
      daily = { day: today, page: 0, total: first.total, firstPageIds: [], ids: [], hashes: [], complete: false };
      warnings.add('A página ou total DODF de hoje mudou; a paginação diária foi reiniciada sem apagar as edições já enfileiradas.');
    }
    const hash = sha(JSON.stringify(firstIds));
    enqueueRows(firstRows);
    if (!hadProgress || changed) { daily.ids = [...firstIds]; daily.hashes = firstIds.length ? [hash] : []; }
    daily.total = first.total;
    daily.firstPageIds = firstIds;
    if (first.total <= pageSize) { daily.complete = true; daily.page = 0; }
    else {
      daily.complete = false;
      if (daily.page < 1) daily.page = 1;
      if (!changed && hadProgress && daily.page * pageSize < 10_000) {
        const continuation = await readIndexPage(today, daily.page, 2);
        if (continuation.total !== first.total) {
          daily = { day: today, page: 0, total: continuation.total, firstPageIds: [], ids: [...firstIds], hashes: firstIds.length ? [hash] : [], complete: false };
          daily.firstPageIds = firstIds;
          warnings.add('O total do catálogo DODF mudou durante a paginação diária; a página continua pendente para reconciliação.');
        } else {
          const pageRows = resolveRows(continuation.rows, today);
          const pageIds = pageRows.map(item => item.issue.id);
          const pageHash = sha(JSON.stringify(pageIds));
          if (new Set(pageIds).size !== pageIds.length || pageIds.some(id => daily.ids.includes(id)) || daily.hashes.includes(pageHash)) {
            daily = { day: today, page: 0, total: first.total, firstPageIds: firstIds, ids: [...firstIds], hashes: firstIds.length ? [hash] : [], complete: false };
            warnings.add('Sobreposição na paginação diária DODF; página não foi tratada como concluída.');
          } else {
            enqueueRows(pageRows);
            daily.ids.push(...pageIds);
            if (pageIds.length) daily.hashes.push(pageHash);
            if ((daily.page + 1) * pageSize >= first.total) { daily.complete = true; daily.page = 0; }
            else daily.page++;
          }
        }
      }
      if (first.total > 10_000) warnings.add('O catálogo SINJ de hoje excede dez mil linhas; a página além do limite oficial permanece pendente.');
    }
    }
  } catch (error) {
    dailyFailed = true;
    warnings.add(error instanceof Error ? error.message : 'Falha ao consultar o catálogo SINJ de hoje.');
  }
  recovery.daily = daily;
  let listingFailed = false;
  let pagesRead = 0;
  while (scanDay <= recovery.through && pagesRead < maxListPages && recovery.pending.length < 2_000) {
    try {
      const data = await readIndexPage(scanDay, recovery.page, pagesRead + 1);
      const offset = recovery.page * pageSize;
      if (recovery.expectedTotal !== undefined && recovery.expectedTotal !== data.total) {
        recovery.page = 0; recovery.dayIds = []; recovery.dayHashes = []; recovery.expectedTotal = data.total; recovery.expectedPages = Math.ceil(data.total / pageSize);
        warnings.add('O total do DODF mudou durante a paginação; enumeração reiniciada sem descartar documentos já descobertos.');
        pagesRead++;
        continue;
      }
      const listed = resolveRows(data.rows, scanDay);
      const ids = listed.map(item => item.issue.id);
      const pageHash = sha(JSON.stringify(ids));
      if ((ids.length && recovery.dayHashes.includes(pageHash)) || new Set(ids).size !== ids.length || ids.some(id => recovery.dayIds!.includes(id))) throw new Error('Página SINJ repetida ou com sobreposição; offset não avançou.');
      recovery.dayHashes.push(pageHash);
      recovery.dayIds.push(...ids);
      enqueueRows(listed);
      pagesRead++;
      recovery.expectedTotal = data.total;
      recovery.expectedPages = Math.ceil(data.total / pageSize);
      if (offset + data.rows.length >= data.total) {
        if (recovery.dayIds.length !== data.total) throw new Error('Identidades de edições não correspondem ao total publicado pelo SINJ.');
        scanDay = nextDay(scanDay);
        recovery.scanDay = scanDay;
        recovery.page = 0;
        recovery.dayIds = [];
        recovery.dayHashes = [];
        delete recovery.expectedTotal;
        delete recovery.expectedPages;
        recovery.listingComplete = scanDay > recovery.through;
      } else {
        recovery.page++;
      }
    } catch (error) {
      listingFailed = true;
      warnings.add(error instanceof Error ? error.message : 'Falha ao consultar o catálogo SINJ.');
      break;
    }
  }
  if (scanDay <= recovery.through) warnings.add(`Catálogo SINJ pendente em ${scanDay}, página ${recovery.page + 1}; a retomada continua no próximo ciclo.`);

  const due = recovery.pending.filter(task => {
    const retryAt = Date.parse(String(task.progress.retryAfter || ''));
    return !Number.isFinite(retryAt) || retryAt <= Date.parse(input.now);
  });
  const todayTasks = due.filter(task => task.seed.issueDate === today);
  const tasks = [...todayTasks.slice(0, maxItems), ...due.filter(task => task.seed.issueDate !== today).slice(0, Math.max(0, maxItems - todayTasks.length))];
  const activeTasks = new Set(tasks.map(task => task.id));
  recovery.pending = recovery.pending.filter(task => !activeTasks.has(task.id));
  const collectedExcerpts: OfficialSourceDocument[] = [];
  const outcomes = await mapLimit(tasks, 3, async task => {
    try {
      const issue = listingRow({ _source: task.seed.row, _metadata: { id_doc: task.seed.docId } }, task.seed.issueDate);
      if (/extra/i.test(issue.edition) && issue.issueDate === baselineDay) {
        warnings.add('Edição Extra da linha de base sem hora oficial permanece retida; a data civil não comprova publicação posterior.');
        return { task, retained: true, events: [] as MonitorEvent[], documentExcerpts: [] as OfficialSourceDocument[], warning: undefined };
      }
      const url = new URL(ISSUE_TEXT);
      url.searchParams.set('id_file', issue.fileId);
      const response = await request(url, { redirect: 'error', headers: { Accept: 'text/html' } });
      const sourceBytes = await bytes(response, MAX_HTML, /text\/html/i);
      const html = new TextDecoder('utf-8', { fatal: true }).decode(sourceBytes);
      let parsed = pageSections(html);
      let pdfSource: { bytes: Buffer; url: string } | undefined;
      let loadedPdfPages: SourcePage[] | undefined;
      let usedPdfAsPrimary = false;
      let pdfPageWarning: string | undefined;
      const pdfWarnings: string[] = [];
      if (!parsed.pages.length) {
        const pdfUrl = new URL('/sinj/BaixarArquivoDiario.aspx', PORTAL);
        pdfUrl.searchParams.set('id_file', issue.fileId);
        try {
          const pdfResponse = await request(pdfUrl, { redirect: 'error', headers: { Accept: 'application/pdf' } });
          const pdfBytes = await bytes(pdfResponse, MAX_PDF, /application\/pdf/i);
          parsed = await pdfPageSections(pdfBytes);
          loadedPdfPages = parsed.pages;
          pdfPageWarning = parsed.warning;
          if (!parsed.pages.length) throw new Error(parsed.warning || 'PDF oficial sem limites de página impressa comprováveis.');
          pdfSource = { bytes: pdfBytes, url: pdfUrl.href };
          usedPdfAsPrimary = true;
        } catch (error) {
          throw new Error(`${parsed.warning || 'Texto SINJ sem páginas identificáveis.'} PDF oficial indisponível ou sem limites comprovados: ${error instanceof Error ? error.message : 'falha de leitura'}`);
        }
      }
      let segmented = segmentActs(parsed.pages, parsed.preamble, undefined, usedPdfAsPrimary);
      const originalActs = segmented.acts;
      const pdfRecovered: Segment[] = [];
      const pdfUnconfirmed: Segment[] = [];
      let pdfSegmented: Segmentation | undefined;
      let coverageCounts = {
        excludedOtherPower: segmented.otherPowerSegments.length,
        blockedNoIssuer: segmented.executiveWithoutOrgan.length - segmented.unconfirmedSegments.filter(segment => segment.power === 'executive').length,
        blockedUnknownPower: segmented.unknownPowerSegments.length - segmented.unconfirmedSegments.filter(segment => segment.power === undefined).length,
        blockedTextBoundary: segmented.oversized.length,
      };
      if (!pdfSource && (segmented.oversized.length > 0 || segmented.executiveWithoutOrgan.length > 0 || segmented.unknownPowerSegments.length > 0)) {
        const pdfUrl = new URL('/sinj/BaixarArquivoDiario.aspx', PORTAL);
        pdfUrl.searchParams.set('id_file', issue.fileId);
        try {
          const pdfResponse = await request(pdfUrl, { redirect: 'error', headers: { Accept: 'application/pdf' } });
          const pdfBytes = await bytes(pdfResponse, MAX_PDF, /application\/pdf/i);
          const pdfParsed = await pdfPageSections(pdfBytes);
          loadedPdfPages = pdfParsed.pages;
          if (!pdfParsed.pages.length) throw new Error(pdfParsed.warning || 'PDF oficial sem marcadores impressos utilizáveis.');
          pdfSource = { bytes: pdfBytes, url: pdfUrl.href };
          pdfPageWarning = pdfParsed.warning;
          pdfSegmented = segmentActs(pdfParsed.pages, parsed.preamble, undefined, true);
          coverageCounts = {
            excludedOtherPower: pdfSegmented.otherPowerSegments.length,
            blockedNoIssuer: pdfSegmented.executiveWithoutOrgan.length - pdfSegmented.unconfirmedSegments.filter(segment => segment.power === 'executive').length,
            blockedUnknownPower: pdfSegmented.unknownPowerSegments.length - pdfSegmented.unconfirmedSegments.filter(segment => segment.power === undefined).length,
            blockedTextBoundary: 0,
          };
          pdfUnconfirmed.push(...pdfSegmented.unconfirmedSegments);
          pdfRecovered.push(...pdfSegmented.acts.filter(act =>
            !segmented.oversized.some(candidate => sameSegmentAnchor(candidate, act))));
          const resolvedHtmlOverflow = new Set<string>();
          for (const candidate of segmented.oversized) {
            const segments = verifiedPdfSegments(candidate, pdfParsed.pages);
            if (!segments) {
              pdfWarnings.push(`PDF oficial não confirmou um limite completo de atos e páginas para o trecho iniciado na página ${candidate.pageStart}; ele continua pendente.`);
              continue;
            }
            pdfRecovered.push(...segments);
            resolvedHtmlOverflow.add(`${candidate.pageStart}:${candidate.ordinal}`);
          }
          for (const candidate of pdfSegmented.oversized) {
            const segments = verifiedPdfSegments(candidate, pdfParsed.pages);
            if (segments) pdfRecovered.push(...segments);
            else pdfWarnings.push(`PDF oficial não confirmou a fronteira do ato extenso iniciado na página ${candidate.pageStart}; ele continua pendente.`);
          }
          const unresolvedHtmlNoOrg = segmented.executiveWithoutOrgan.filter(candidate =>
            !segmented.unconfirmedSegments.some(unconfirmed => sameSegmentAnchor(candidate, unconfirmed)) &&
            !pdfRecovered.some(recovered => sameSegmentAnchor(candidate, recovered)) &&
            !pdfUnconfirmed.some(recovered => sameSegmentAnchor(candidate, recovered)));
          const unresolvedPdfNoOrg = pdfSegmented!.executiveWithoutOrgan.filter(candidate =>
            !pdfSegmented!.unconfirmedSegments.some(unconfirmed => sameSegmentAnchor(candidate, unconfirmed)) &&
            !pdfRecovered.some(recovered => sameSegmentAnchor(candidate, recovered)) &&
            !pdfUnconfirmed.some(recovered => sameSegmentAnchor(candidate, recovered)));
          const unresolvedPdfOversized = pdfSegmented!.oversized.filter(candidate =>
            !pdfRecovered.some(recovered => sameSegmentAnchor(candidate, recovered)));
          const unresolvedHtmlOverflow = segmented.oversized.filter(candidate =>
            !resolvedHtmlOverflow.has(`${candidate.pageStart}:${candidate.ordinal}`));
          coverageCounts.blockedNoIssuer = unresolvedPdfNoOrg.length;
          coverageCounts.blockedTextBoundary = new Set([...unresolvedHtmlOverflow, ...unresolvedPdfOversized].map(segmentIdentityKey)).size;
          const sameWarningLocation = (candidate: Segment, kind: 'printed' | 'physical', page: number) =>
            kind === 'printed' ? candidate.printedPageStart === page : candidate.physicalPageStart === page;
          segmented.warnings = segmented.warnings.filter(warning => {
            const noOrg = warning.match(/^Bloqueio SINJ: item \d+ na página (impressa|física) (\d+) sem órgão emissor verificável/);
            if (noOrg) return unresolvedHtmlNoOrg.some(candidate => sameWarningLocation(candidate, noOrg[1] === 'impressa' ? 'printed' : 'physical', Number(noOrg[2])));
            const overflow = warning.match(/^Bloqueio SINJ: item \d+ na página (impressa|física) (\d+) excede o teto de texto/);
            if (overflow) return resolvedHtmlOverflow.size < segmented.oversized.length;
            if (/^Cabeçalho de órgão não catalogado na página/.test(warning)) return unresolvedHtmlNoOrg.length > 0;
            return true;
          });
          for (const warning of pdfSegmented!.warnings) {
            const noOrg = warning.match(/^Bloqueio SINJ: item \d+ na página (impressa|física) (\d+) sem órgão emissor verificável/);
            if (noOrg && !unresolvedPdfNoOrg.some(candidate => sameWarningLocation(candidate, noOrg[1] === 'impressa' ? 'printed' : 'physical', Number(noOrg[2])))) continue;
            if (/^Cabeçalho de órgão não catalogado na página/.test(warning) && !unresolvedPdfNoOrg.length) continue;
            if (/^Bloqueio SINJ: item \d+ na página (?:impressa|física) \d+ excede o teto de texto/.test(warning) && !unresolvedPdfOversized.length) continue;
            pdfWarnings.push(warning);
          }
          if (unresolvedPdfNoOrg.length) pdfWarnings.push(`${unresolvedPdfNoOrg.length} título(s) executivo(s) no PDF continuam sem órgão superior verificável.`);
          if (pdfPageWarning) pdfWarnings.push(pdfPageWarning);
        } catch (error) {
          pdfWarnings.push(`PDF oficial não pôde reconciliar a edição: ${error instanceof Error ? error.message : 'falha de leitura'}`);
        }
      }
      const sourceUrl = url.href;
      const uniquePdfRecovered = pdfRecovered.filter((segment, index, all) =>
        all.findIndex(candidate => segmentIdentityKey(candidate) === segmentIdentityKey(segment)) === index);
      const uniquePdfUnconfirmed = pdfUnconfirmed.filter((segment, index, all) =>
        all.findIndex(candidate => segmentIdentityKey(candidate) === segmentIdentityKey(segment)) === index &&
        !uniquePdfRecovered.some(recovered => sameSegmentAnchor(segment, recovered)));
      const pdfEvents = [...uniquePdfRecovered, ...uniquePdfUnconfirmed];
      const htmlOnly = [...originalActs, ...segmented.unconfirmedSegments].filter(segment =>
        !pdfEvents.some(recovered => sameSegmentAnchor(segment, recovered)));
      const resultEvents = usedPdfAsPrimary
        ? [...segmented.acts, ...segmented.unconfirmedSegments].map((act, index) => eventFrom(act, issue, sourceBytes, sourceUrl, input.now, index === 0, pdfSource))
        : [
          ...htmlOnly.map((act, index) => ({ page: act.pageStart, event: eventFrom(act, issue, sourceBytes, sourceUrl, input.now, index === 0) })),
          ...pdfEvents.map((act, index) => ({ page: act.pageStart, event: eventFrom(act, issue, sourceBytes, sourceUrl, input.now, index === 0, pdfSource) })),
        ].sort((left, right) => left.page - right.page).map(item => item.event);
      const eventSegments = [...segmented.acts, ...segmented.unconfirmedSegments, ...pdfEvents];
      const explicitOtherPowerSegments = [segmented, ...(pdfSegmented ? [pdfSegmented] : [])].flatMap(source => source.otherPowerSegments);
      const overlapsExplicitOtherPower = (segment: Segment) => explicitOtherPowerSegments.some(other =>
        segment.pageEnd > segment.pageStart && other.pageStart <= segment.pageEnd && segment.pageStart <= other.pageEnd &&
        // A heading closes the current segment. Sharing its final page alone does not mix the texts.
        (other.pageStart < segment.pageEnd || normalizeExcerptText(segment.text).includes(normalizeExcerptText(other.title)) ||
          segment.text.split('\n').some(line => OTHER_POWER.test(clean(line)) && line === line.toLocaleUpperCase('pt-BR'))));
      const representedSegmentKeys = new Set<string>();
      const excerptById = new Map<string, OfficialSourceDocument>();
      const excerptOriginById = new Map<string, 'html' | 'pdf'>();
      const addExcerpt = (excerpt: OfficialSourceDocument, origin: 'html' | 'pdf') => {
        const sameTextVariant = [...excerptById.values()].some(existing => existing.pageKind === excerpt.pageKind &&
          existing.pages.join(',') === excerpt.pages.join(',') && normalizeExcerptText(existing.text) === normalizeExcerptText(excerpt.text) &&
          excerptOriginById.get(existing.sourceDocumentId) !== origin);
        if (sameTextVariant || excerptById.has(excerpt.sourceDocumentId)) return;
        excerptById.set(excerpt.sourceDocumentId, excerpt);
        excerptOriginById.set(excerpt.sourceDocumentId, origin);
      };
      const excerptSegment = (segment: Segment, sourcePages: SourcePage[], sourceBytes: Buffer, sourceUrlForExcerpt: string, origin: 'html' | 'pdf', reason: 'date' | 'boundary' | 'issuer') => {
        if (eventSegments.some(eventSegment => sameSegmentAnchor(segment, eventSegment)) || overlapsExplicitOtherPower(segment)) return;
        const excerpt = documentExcerpt(segment, issue, sourcePages, sourceBytes, sourceUrlForExcerpt, input.now, reason);
        if (!excerpt) return;
        representedSegmentKeys.add(segmentExcerptKey(segment));
        addExcerpt(excerpt, origin);
      };
      const excerptFromSegmentation = (source: Segmentation, sourcePages: SourcePage[], sourceBytes: Buffer, sourceUrlForExcerpt: string, origin: 'html' | 'pdf') => {
        for (const segment of source.dateUnconfirmedSegments) excerptSegment(segment, sourcePages, sourceBytes, sourceUrlForExcerpt, origin, 'date');
        for (const segment of source.oversized) excerptSegment(segment, sourcePages, sourceBytes, sourceUrlForExcerpt, origin, 'boundary');
        for (const segment of source.executiveWithoutOrgan) {
          if (!source.unconfirmedSegments.some(event => sameSegmentAnchor(segment, event))) excerptSegment(segment, sourcePages, sourceBytes, sourceUrlForExcerpt, origin, 'issuer');
        }
        for (const segment of source.unknownPowerSegments) {
          if (!source.unconfirmedSegments.some(event => sameSegmentAnchor(segment, event))) excerptSegment(segment, sourcePages, sourceBytes, sourceUrlForExcerpt, origin, 'issuer');
        }
      };
      const activeSourceUrl = usedPdfAsPrimary && pdfSource ? pdfSource.url : sourceUrl;
      const activeSourceBytes = usedPdfAsPrimary && pdfSource ? pdfSource.bytes : sourceBytes;
      const activeOrigin = usedPdfAsPrimary ? 'pdf' : 'html';
      excerptFromSegmentation(segmented, parsed.pages, activeSourceBytes, activeSourceUrl, activeOrigin);
      if (pdfSegmented && pdfSource && loadedPdfPages) excerptFromSegmentation(pdfSegmented, loadedPdfPages, pdfSource.bytes, pdfSource.url, 'pdf');
      const excerptUnattached = (source: Segmentation, sourcePages: SourcePage[], sourceBytes: Buffer, sourceUrlForExcerpt: string, origin: 'html' | 'pdf') => {
        for (const unclassified of source.unattached) {
          const page = unclassified.printedPage ?? unclassified.physicalPage;
          const pageKind = unclassified.printedPage !== undefined ? 'printed' : 'physical';
          if (page === undefined || !unclassified.text.trim()) continue;
          const normalizedUnclassified = normalizeExcerptText(unclassified.text);
          const hasSamePageExcerpt = [...excerptById.values()].some(existing => existing.pageKind === pageKind && existing.pages.includes(page) &&
            normalizeExcerptText(existing.text) === normalizedUnclassified && excerptOriginById.get(existing.sourceDocumentId) !== origin);
          if (hasSamePageExcerpt) continue;
          const synthetic: Segment = {
            title: 'TRECHO NÃO CLASSIFICADO', text: unclassified.text, pageStart: unclassified.page, pageEnd: unclassified.page,
            ...(unclassified.printedPage !== undefined ? { printedPageStart: page, printedPageEnd: page } : {}),
            ...(unclassified.physicalPage !== undefined ? { physicalPageStart: page, physicalPageEnd: page } : {}),
            ordinal: 1, power: source.context.power,
          };
          const excerpt = documentExcerpt(synthetic, issue, sourcePages, sourceBytes, sourceUrlForExcerpt, input.now, 'boundary');
          if (excerpt) {
            const key = `unattached:${pageKind}:${page}`;
            representedSegmentKeys.add(key);
            addExcerpt(excerpt, origin);
          }
        }
      };
      excerptUnattached(segmented, parsed.pages, activeSourceBytes, activeSourceUrl, activeOrigin);
      if (pdfSegmented && pdfSource && !usedPdfAsPrimary && loadedPdfPages) excerptUnattached(pdfSegmented, loadedPdfPages, pdfSource.bytes, pdfSource.url, 'pdf');
      const documentExcerpts = [...excerptById.values()];
      const blockedSegments = (source: Segmentation) => ({
        noIssuer: source.executiveWithoutOrgan.filter(segment => !source.unconfirmedSegments.some(event => sameSegmentAnchor(segment, event))),
        unknownPower: source.unknownPowerSegments.filter(segment => !source.unconfirmedSegments.some(event => sameSegmentAnchor(segment, event))),
        boundary: source.oversized.filter(segment => !eventSegments.some(eventSegment => sameSegmentAnchor(segment, eventSegment))),
        date: source.dateUnconfirmedSegments,
      });
      const segmentSources = [blockedSegments(segmented), ...(pdfSegmented ? [blockedSegments(pdfSegmented)] : [])];
      const uniqueSegments = (segments: Segment[]) => [...new Map(segments.map(segment => [segmentExcerptKey(segment), segment])).values()];
      const remainingCount = (segments: Segment[]) => uniqueSegments(segments).filter(segment => !representedSegmentKeys.has(segmentExcerptKey(segment))).length;
      coverageCounts.blockedNoIssuer = remainingCount(segmentSources.flatMap(source => source.noIssuer));
      coverageCounts.blockedUnknownPower = remainingCount(segmentSources.flatMap(source => source.unknownPower));
      coverageCounts.blockedTextBoundary = remainingCount(segmentSources.flatMap(source => source.boundary));
      const blockedDateCount = remainingCount(segmentSources.flatMap(source => source.date));
      const pageWarning = pdfSource ? pdfPageWarning : parsed.warning;
      const unconfirmedCount = resultEvents.filter(event => event.issuerConfirmation === 'unconfirmed').length;
      const unconfirmedWarning = unconfirmedCount ? `${unconfirmedCount} ato(s) no grupo Órgão ainda não confirmado. ${UNCONFIRMED_ISSUER_WARNING}` : undefined;
      const excerptWarning = documentExcerpts.length ? `${documentExcerpts.length} trecho(s) de documento oficial incluído(s) separadamente; não são atos individuais validados.` : undefined;
      const allSourceSegmentations = [segmented, ...(pdfSegmented ? [pdfSegmented] : [])];
      const allUnattached = allSourceSegmentations.flatMap(source => source.unattached);
      const representedUnattached = allUnattached.every(item => {
        const page = item.printedPage ?? item.physicalPage;
        const kind = item.printedPage !== undefined ? 'printed' : 'physical';
        return page !== undefined && representedSegmentKeys.has(`unattached:${kind}:${page}`);
      });
      const excerptableWarnings = (warning: string) => {
        const location = warning.match(/na página (?:impressa|física) (\d+)/i);
        if (location) {
          const page = Number(location[1]);
          const pageCandidates = segmentSources.flatMap(source => [...source.noIssuer, ...source.unknownPower, ...source.boundary, ...source.date]).filter(segment => segment.printedPageStart === page || segment.physicalPageStart === page);
          if (pageCandidates.length && pageCandidates.every(segment => representedSegmentKeys.has(segmentExcerptKey(segment)))) return true;
          if (/sem título de ato ou cabeçalho institucional/i.test(warning)) return representedUnattached;
        }
        if (/sem título de ato ou cabeçalho institucional/i.test(warning)) return representedUnattached;
        if (/PDF oficial não pôde reconciliar|PDF oficial não confirmou (?:um limite|a fronteira)/i.test(warning)) {
          const unresolved = segmentSources.flatMap(source => [...source.noIssuer, ...source.unknownPower, ...source.boundary, ...source.date]);
          return unresolved.length > 0 && unresolved.every(segment => representedSegmentKeys.has(segmentExcerptKey(segment)));
        }
        return false;
      };
      const filteredSegmentationWarnings = allSourceSegmentations.flatMap(source => source.warnings).filter(warning => !excerptableWarnings(warning));
      const filteredPdfWarnings = pdfWarnings.filter(warning => !excerptableWarnings(warning));
      const partialWarnings = [...new Set([pageWarning, ...filteredSegmentationWarnings, ...filteredPdfWarnings, unconfirmedWarning, excerptWarning].filter((item): item is string => !!item))];
      const diagnostic = `DODF ${issue.issueDate} nº ${issue.issueNumber} ${issue.edition || 'sem tipo'}: processados=${resultEvents.length}; trechos_documentais=${documentExcerpts.length}; data_ato_incerta=${blockedDateCount}; não_confirmados=${unconfirmedCount}; excluídos_outro_poder=${coverageCounts.excludedOtherPower}; bloqueados_sem_emissor=${coverageCounts.blockedNoIssuer}; bloqueados_poder_incerto=${coverageCounts.blockedUnknownPower}; bloqueados_fronteira_texto=${coverageCounts.blockedTextBoundary}.`;
      for (const warning of partialWarnings) warnings.add(`DODF ${issue.issueDate} nº ${issue.issueNumber}: ${warning}`);
      const issuerOnlyWarning = (warning: string) => Boolean(unconfirmedCount) &&
        (warning === unconfirmedWarning || /^Cabeçalho de órgão não catalogado na página/.test(warning) ||
          (coverageCounts.blockedTextBoundary === 0 && /^PDF oficial não pôde reconciliar a edição:/.test(warning)));
      const pdfLocatorMetadataOnly = (warning: string | undefined) => {
        if (!warning) return false;
        const messages = warning.split(/(?=Página física \d+ do PDF tem |Marcador impresso \d+ na página física )/).map(message => message.trim()).filter(Boolean);
        return messages.length > 0 && messages.every(message =>
          /^Página física \d+ do PDF tem (?:marcador impresso ausente|marcadores impressos ambíguos \([\d,]+\)|marcador impresso inválido \(\d+\)); conteúdo identificado usa somente localizador físico e a edição permanece parcial\.$/.test(message) ||
          /^Marcador impresso \d+ na página física \d+ não sucede \d+, observado na página física \d+; edição permanece parcial\.$/.test(message));
      };
      const unreadablePdfPages = (loadedPdfPages || []).filter(page => !page.text.trim()).length;
      const allRecoverableTextRepresented = representedUnattached && !unreadablePdfPages && !blockedDateCount &&
        coverageCounts.blockedNoIssuer === 0 && coverageCounts.blockedUnknownPower === 0 && coverageCounts.blockedTextBoundary === 0;
      const locatorMetadataWarning = (warning: string) => allRecoverableTextRepresented && (
        (warning === pageWarning && pdfLocatorMetadataOnly(pageWarning)) ||
        /^Órgão SINJ invalidado na .+; marcador impresso ausente, ambíguo ou não consecutivo, com Poder mantido pela sequência física contígua\.$/.test(warning) ||
        /^Cabeçalho de unidade na página (?:impressa|física) \d+ sem órgão superior explícito; atos seguintes não herdam emissor\.$/.test(warning) ||
        /^\d+ título\(s\) executivo\(s\) no PDF continuam sem órgão superior verificável\.$/.test(warning));
      const retryRequired = !allRecoverableTextRepresented || partialWarnings.some(warning => warning !== excerptWarning && !issuerOnlyWarning(warning) && !locatorMetadataWarning(warning));
      const allIdentifiedActsAreOutOfScope = !resultEvents.length && coverageCounts.excludedOtherPower > 0 &&
        coverageCounts.blockedNoIssuer === 0 && coverageCounts.blockedUnknownPower === 0 && coverageCounts.blockedTextBoundary === 0 && !retryRequired;
      if (!resultEvents.length && !documentExcerpts.length && !allIdentifiedActsAreOutOfScope) {
        throw new Error([diagnostic, 'Nenhum ato executivo com conteúdo, fonte e localizador verificáveis foi identificado; edição retida.', ...partialWarnings].filter(Boolean).join(' '));
      }
      return { task, retained: retryRequired, events: resultEvents, documentExcerpts, warning: [diagnostic, ...partialWarnings].join(' ') };
    } catch (error) {
      return { task, retained: true, events: [] as MonitorEvent[], documentExcerpts: [] as OfficialSourceDocument[], warning: error instanceof Error ? error.message : 'Falha ao ler edição SINJ.' };
    }
  });
  const retained = new Map(recovery.pending.map(task => [task.id, task]));
  for (const outcome of outcomes) {
    if (outcome.retained) {
      outcome.task.progress.retryAfter = new Date(Date.parse(input.now) + 60 * 60 * 1000).toISOString();
      retained.delete(outcome.task.id);
      retained.set(outcome.task.id, outcome.task);
    } else retained.delete(outcome.task.id);
    events.push(...outcome.events);
    collectedExcerpts.push(...outcome.documentExcerpts);
    if (outcome.warning) warnings.add(outcome.warning);
  }
  recovery.pending = [...retained.values()];
  recovery.seen = [...known];
  recovery.listingComplete = scanDay > recovery.through && !listingFailed && !dailyFailed && (!dailyRequired || daily.complete);
  if (recovery.pending.length) warnings.add(`${recovery.pending.length} edição(ões) SINJ aguardam leitura ou data mais precisa; não foram tratadas como ausência.`);
  if (listingFailed && !events.length && recovery.pending.length === 0) {
    return { status: 'error', events: [], error: [...warnings].at(-1) || 'Catálogo SINJ indisponível.' };
  }
  const sourceCheckpoint = recovery.listingComplete && recovery.pending.length === 0 ? '' : finishSourceRecovery(recovery);
  const uniqueExcerpts = [...new Map(collectedExcerpts.map(excerpt => [excerpt.sourceDocumentId, excerpt])).values()];
  return { status: 'partial', events, ...(uniqueExcerpts.length ? { documentExcerpts: uniqueExcerpts } : {}), sourceCheckpoint, warning: [...warnings].join(' ') };
}

export const dfExecutiveMonitorSource: MonitorSource = { id: 'executivo-df', collect: collectExecutiveDfSource };
