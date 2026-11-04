import { json, normalize } from './amendments-core';

type RawProgram = Record<string, any>;
export type ProgramStatus = 'open' | 'closing' | 'upcoming' | 'expired' | 'unknown';
export type TransferProgram = {
  id: string;
  sourceId: string;
  code: string;
  name: string;
  year: number;
  ministry: string;
  executor: string;
  budgetAction: string;
  actionCode: string;
  instrument: string;
  eligibilities: string[];
  states: string[];
  qualification: string;
  callForProjects: boolean;
  rps: string[];
  rpEvidence: string;
  matchedAmendments: string[];
  windowKind: 'voluntary' | 'amendment' | 'specific' | 'unspecified';
  windowLabel: string;
  startDate: string;
  endDate: string;
  status: ProgramStatus;
  daysToDeadline: number | null;
  sourceUrl: string;
};

const base = 'https://api-publica.transferegov.gestao.gov.br/discricionarias';
const sourceUrl = `${base}/docs`;
const dayMs = 86400000;
const cache = new Map<string, { until: number; rows: TransferProgram[] }>();
const pending = new Map<string, Promise<TransferProgram[]>>();

function text(value: unknown, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function isoDate(value: unknown) {
  const result = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : '';
}

function dateNumber(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const result = Date.UTC(year, month - 1, day);
  return Number.isFinite(result) ? result : null;
}

export function saoPauloToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function programWindowStatus(startDate: string, endDate: string, today = saoPauloToday()) {
  const todayValue = dateNumber(today)!;
  const start = dateNumber(startDate);
  const end = dateNumber(endDate);
  const daysToDeadline = end === null ? null : Math.ceil((end - todayValue) / dayMs);
  if (end !== null && daysToDeadline! < 0) return { status: 'expired' as const, daysToDeadline };
  if (start !== null && start > todayValue) return { status: 'upcoming' as const, daysToDeadline };
  if (end !== null && daysToDeadline! <= 30) return { status: 'closing' as const, daysToDeadline };
  if (start !== null || end !== null) return { status: 'open' as const, daysToDeadline };
  return { status: 'unknown' as const, daysToDeadline: null };
}

function rpClassification(raw: RawProgram, kind: TransferProgram['windowKind']) {
  const evidence = [raw.nome_programa, raw.descricao, raw.observacao, raw.qualificacao_proposta]
    .map(value => text(value, 2000))
    .join(' ');
  const explicit = [...evidence.matchAll(/\bRP\s*([268])\b/gi)].map(match => `RP${match[1]}`);
  const normalized = normalize(evidence);
  if (/comissao/.test(normalized)) explicit.push('RP8');
  if (/individual/.test(normalized)) explicit.push('RP6');
  if (explicit.length) return { rps: [...new Set(explicit)].sort(), rpEvidence: 'Classificação publicada no texto do programa.' };
  if (kind === 'voluntary' && String(raw.emenda || '') !== '1') {
    return { rps: ['RP2'], rpEvidence: 'Inferido de proposta voluntária/discricionária; confira a classificação orçamentária na fonte.' };
  }
  if (kind === 'amendment' || String(raw.emenda || '') === '1') {
    return { rps: ['RP6', 'RP8'], rpEvidence: 'A fonte identifica emenda parlamentar, mas não distingue individual de comissão neste registro.' };
  }
  return { rps: [], rpEvidence: 'Resultado Primário não informado pela fonte.' };
}

function actionCode(value: unknown) {
  const raw = text(value, 120).toUpperCase();
  const suffix = raw.match(/([0-9A-Z]{4})$/)?.[1] || '';
  return suffix && !/^0+$/.test(suffix) ? suffix : raw;
}

function windows(raw: RawProgram) {
  const result: { kind: TransferProgram['windowKind']; label: string; start: string; end: string }[] = [];
  const add = (kind: TransferProgram['windowKind'], label: string, start: unknown, end: unknown) => {
    const first = isoDate(start), last = isoDate(end);
    if (first || last) result.push({ kind, label, start: first, end: last });
  };
  add('voluntary', 'Propostas voluntárias', raw.dt_prog_ini_receb_prop, raw.dt_prog_fim_receb_prop);
  add('amendment', 'Propostas de emenda parlamentar', raw.dt_prog_ini_emenda_par, raw.dt_prog_fim_emenda_par);
  add('specific', 'Beneficiário específico', raw.dt_prog_ini_benef_esp, raw.dt_prog_fim_benef_esp);
  return result.length ? result : [{ kind: 'unspecified' as const, label: 'Prazo não informado', start: '', end: '' }];
}

export function normalizeTransferPrograms(rawRows: RawProgram[], today = saoPauloToday()): TransferProgram[] {
  const grouped = new Map<string, TransferProgram & { eligibilitySet: Set<string>; stateSet: Set<string> }>();
  for (const raw of rawRows) {
    const sourceId = text(raw.id_programa, 40);
    const code = text(raw.cod_programa, 80);
    if (!sourceId || !code) continue;
    const instrument = text(raw.modalidade_programa_agrupada || raw.modalidade_programa, 160) || 'Instrumento não informado';
    for (const window of windows(raw)) {
      const key = [sourceId, instrument, window.kind, window.start, window.end].join(':');
      const classification = rpClassification(raw, window.kind);
      const timing = programWindowStatus(window.start, window.end, today);
      let row = grouped.get(key);
      if (!row) {
        row = {
          id: key,
          sourceId,
          code,
          name: text(raw.nome_programa, 500) || 'Programa sem nome informado',
          year: Number(raw.ano_programa) || Number(code.match(/\d{4}/)?.[0]) || 0,
          ministry: text(raw.desc_orgao_sup_programa, 200),
          executor: text(raw.orgao_executor, 200),
          budgetAction: text(raw.acao_orcamentaria, 120),
          actionCode: actionCode(raw.acao_orcamentaria),
          instrument,
          eligibilities: [],
          states: [],
          qualification: text(raw.qualificacao_proposta, 300),
          callForProjects: normalize(raw.chamamento_projeto) === 'sim',
          ...classification,
          matchedAmendments: [],
          windowKind: window.kind,
          windowLabel: window.label,
          startDate: window.start,
          endDate: window.end,
          ...timing,
          sourceUrl,
          eligibilitySet: new Set<string>(),
          stateSet: new Set<string>(),
        };
        grouped.set(key, row);
      }
      const eligibility = text(raw.natureza_juridica_programa, 240);
      const state = text(raw.uf_programa, 2).toUpperCase();
      if (eligibility) row.eligibilitySet.add(eligibility);
      if (/^[A-Z]{2}$/.test(state)) row.stateSet.add(state);
      for (const rp of classification.rps) if (!row.rps.includes(rp)) row.rps.push(rp);
    }
  }
  return [...grouped.values()].map(({ eligibilitySet, stateSet, ...row }) => ({
    ...row,
    rps: [...new Set(row.rps)].sort(),
    eligibilities: [...eligibilitySet].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    states: [...stateSet].sort(),
  }));
}

async function fetchRows(year: number, uf: string) {
  const read = (page: number) => json(`${base}/todos-programas?${new URLSearchParams({
    ano_programa: String(year),
    uf_programa: uf,
    sit_programa: 'DISPONIBILIZADO',
    pagina: String(page),
    tamanho_da_pagina: '200',
  })}`);
  const first = await read(1);
  if (!Array.isArray(first.data) || !Number.isInteger(first.total_pages) || first.total_pages < 0 || first.total_pages > 100) {
    throw new Error('Catálogo de programas do Transferegov retornou paginação inesperada.');
  }
  const rows = [...first.data];
  for (let start = 2; start <= first.total_pages; start += 5) {
    const batch = await Promise.all(Array.from({ length: Math.min(5, first.total_pages - start + 1) }, (_, index) => read(start + index)));
    for (const page of batch) {
      if (!Array.isArray(page.data) || page.total_pages !== first.total_pages || page.total_items !== first.total_items) {
        throw new Error('Catálogo de programas mudou durante a leitura. Tente novamente.');
      }
      rows.push(...page.data);
    }
  }
  if (rows.length !== first.total_items) throw new Error('Catálogo de programas incompleto. Tente novamente.');
  return rows;
}

export async function transferPrograms(year: number, uf: string) {
  const state = uf.toUpperCase();
  if (!Number.isInteger(year) || year < 2009 || year > new Date().getFullYear() + 1 || !/^[A-Z]{2}$/.test(state)) {
    throw new Error('Ano ou UF inválida para consultar programas.');
  }
  const key = `${year}:${state}`;
  const old = cache.get(key);
  if (old && old.until > Date.now()) return old.rows;
  const running = pending.get(key);
  if (running) return running;
  const work = fetchRows(year, state).then(rows => {
    const normalized = normalizeTransferPrograms(rows);
    if (cache.size > 10) cache.clear();
    cache.set(key, { until: Date.now() + 300000, rows: normalized });
    return normalized;
  });
  pending.set(key, work);
  try { return await work; } finally { pending.delete(key); }
}

export function programChanges(previous: TransferProgram[] | null, current: TransferProgram[]) {
  if (previous === null) return [];
  const before = new Map(previous.map(row => [row.id, row]));
  return current.filter(row => {
    if (!['open', 'closing'].includes(row.status)) return false;
    const old = before.get(row.id);
    return !old || old.status !== row.status || old.startDate !== row.startDate || old.endDate !== row.endDate || old.rps.join() !== row.rps.join();
  });
}

export function filterTransferPrograms(rows: TransferProgram[], filters: Record<string, unknown>) {
  const search = normalize(filters.search);
  const status = text(filters.status, 20);
  const rp = text(filters.rp, 10).toUpperCase();
  const instrument = normalize(filters.instrument);
  const eligibility = normalize(filters.eligibility);
  const filtered = rows.filter(row => {
    if (status === 'attention' && !['open', 'closing'].includes(row.status)) return false;
    if (status && status !== 'attention' && row.status !== status) return false;
    if (rp && !row.rps.includes(rp)) return false;
    if (instrument && !normalize(row.instrument).includes(instrument)) return false;
    if (eligibility && !row.eligibilities.some(value => normalize(value).includes(eligibility))) return false;
    if (search && !normalize([row.code, row.name, row.ministry, row.budgetAction, row.actionCode].join(' ')).includes(search)) return false;
    return true;
  });
  const order: Record<ProgramStatus, number> = { closing: 0, open: 1, upcoming: 2, unknown: 3, expired: 4 };
  return filtered.sort((a, b) => order[a.status] - order[b.status] || (a.endDate || '9999').localeCompare(b.endDate || '9999') || a.name.localeCompare(b.name, 'pt-BR'));
}

export function matchTransferPrograms(rows: TransferProgram[], amendments: { amendment: string; actionCode?: string; rp?: string }[]) {
  const byAction = new Map<string, { amendment: string; rp?: string }[]>();
  for (const amendment of amendments) {
    const action = text(amendment.actionCode, 4).toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(action)) continue;
    const list = byAction.get(action) || [];
    if (!list.some(row => row.amendment === amendment.amendment)) list.push({ amendment: amendment.amendment, rp: amendment.rp });
    byAction.set(action, list);
  }
  return rows.map(row => {
    const matches = byAction.get(row.actionCode) || [];
    const matchedRps = matches.map(match => match.rp || '').filter(Boolean);
    return {
      ...row,
      matchedAmendments: matches.map(match => match.amendment).sort(),
      rps: matchedRps.length ? [...new Set(matchedRps)].sort() : row.rps,
      rpEvidence: matchedRps.length ? 'Classificação cruzada com item orçamentário da emenda indicada no SIOP.' : row.rpEvidence,
    };
  });
}

export async function searchTransferPrograms(year: number, uf: string, filters: Record<string, unknown> = {}) {
  const page = Number(filters.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Error('Página inválida.');
  const all = await transferPrograms(year, uf);
  const rows = filterTransferPrograms(all, filters);
  const pageSize = 20;
  return {
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
    page,
    total: rows.length,
    hasMore: page * pageSize < rows.length,
    checkedAt: new Date().toISOString(),
    coverage: `Programas disponibilizados em ${year} para ${uf}, conforme a API pública do Transferegov. A classificação de RP informa quando foi publicada ou inferida.`,
    sourceUrl,
  };
}
