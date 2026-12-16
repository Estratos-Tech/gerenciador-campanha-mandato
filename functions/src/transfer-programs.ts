import { json, normalize } from './amendments-core';

type RawProgram = Record<string, any>;
export type ProgramStatus = 'open' | 'closing' | 'upcoming' | 'expired' | 'unknown';
export type ProgramMatch = {
  kind: 'explicit' | 'candidate';
  amendment: string;
  rp?: string;
  requester?: string;
  proponentName?: string;
  proponentCnpj?: string;
  amount?: number | null;
};
export type TransferProgram = {
  id: string;
  sourceId: string;
  code: string;
  name: string;
  year: number;
  publicationDate: string;
  ministryCode: string;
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
  matches: ProgramMatch[];
  windowKind: 'voluntary' | 'amendment' | 'specific' | 'unspecified';
  windowLabel: string;
  startDate: string;
  endDate: string;
  status: ProgramStatus;
  daysToDeadline: number | null;
  sourceUrl: string;
};

export type TransferProgramDetails = {
  sourceId: string;
  code: string;
  year: number;
  name: string;
  description: string;
  observation: string;
  selectionCriteria: string;
  ministryCode: string;
  ministry: string;
  executor: string;
  budgetAction: string;
  actionCode: string;
  situation: string;
  availabilityDate: string;
  availabilityYear: number | null;
  publicationDate: string;
  instruments: string[];
  eligibilities: string[];
  states: string[];
  qualification: string;
  callForProjects: boolean;
  amendmentProgram: boolean;
  subtypeId: string;
  subtypeModality: string;
  subtypeName: string;
  subtypeDescription: string;
  temporaryCalamityProject: boolean;
  proposalCount: number;
  windows: Array<{
    kind: TransferProgram['windowKind'];
    label: string;
    startDate: string;
    endDate: string;
    status: ProgramStatus;
    daysToDeadline: number | null;
    sourceExpiration: string;
  }>;
  sourceUrl: string;
  apiDocumentationUrl: string;
};

type ProgramSnapshotAttempt={scope:string;source:string;year:number;uf:string;message:string;checkedAt:unknown};

/** A failed v2 attempt never publishes its scope or discards the last readable baseline. */
export function failedProgramSnapshot(before:Record<string,any>|undefined,attempt:ProgramSnapshotAttempt){
  const valid=before&&typeof before.scope==='string'&&Array.isArray(before.rows);
  const attempted={attemptedStatus:'error',attemptedMessage:attempt.message,attemptedAt:attempt.checkedAt,attemptedYear:attempt.year,attemptedUf:attempt.uf,attemptedScope:attempt.scope};
  return valid
    ? {...before,...attempted}
    : {source:attempt.source,status:'error',message:attempt.message,checkedAt:attempt.checkedAt,...attempted};
}

/** Only a snapshot produced by the same connector scope can be compared for alerts. */
export function previousProgramBaseline(before:Record<string,any>|undefined,target:{scope:string;year:number;uf:string}){
  return before?.scope===target.scope&&before?.year===target.year&&before?.uf===target.uf&&Array.isArray(before.rows)
    ? before.rows as TransferProgram[]
    : null;
}

const base = 'https://api-publica.transferegov.gestao.gov.br/discricionarias';
const sourceDocsUrl = `${base}/docs`;
const dayMs = 86400000;
const cache = new Map<string, { until: number; rows: TransferProgram[] }>();
const pending = new Map<string, Promise<TransferProgram[]>>();

function text(value: unknown, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

const sourceEncodingRepairs: Array<[RegExp,string]> = [
  [/usu[�?]rios/gi,'usuários'],[/[�?]lcool/gi,'álcool'],
  [/A\?\?es/g,'Ações'],[/a\?\?es/g,'ações'],[/A\?\?o/g,'Ação'],[/a\?\?o/g,'ação'],
  [/Sustent\?vel/g,'Sustentável'],[/sustent\?vel/g,'sustentável'],[/sustent\?veis/g,'sustentáveis'],
  [/aquisi\?\?o/g,'aquisição'],[/m\?quinas/g,'máquinas'],[/produ\?\?o/g,'produção'],[/implanta\?\?o/g,'implantação'],
  [/pavimenta\?\?o/g,'pavimentação'],[/integra\?\?o/g,'integração'],[/Exist\?ncia/g,'Existência'],[/exist\?ncia/g,'existência'],
  [/dota\?\?o/g,'dotação'],[/or\?ament\?ria/g,'orçamentária'],[/or\?ament\?rio/g,'orçamentário'],[/disponibiliza\?\?o/g,'disponibilização'],
  [/\?rg\?os/g,'órgãos'],[/princ\?pios/g,'princípios'],[/efici\?ncia/g,'eficiência'],[/efic\?cia/g,'eficácia'],
  [/respons\?veis/g,'responsáveis'],[/apoio \? produ/g,'apoio à produ'],[/destinadas \? integra/g,'destinadas à integra'],[/atendimento \?s/g,'atendimento às'],
];

export function repairSourceText(value: unknown, max = 4000) {
  let result=text(value,max);
  if(/[ÃÂ]/.test(result)){
    const decoded=Buffer.from(result,'latin1').toString('utf8');
    if(!decoded.includes('�'))result=decoded;
  }
  for(const [pattern,replacement] of sourceEncodingRepairs)result=result.replace(pattern,replacement);
  result=result.replace(/\?\?es\b/g,'ções').replace(/\?\?o\b/g,'ção');
  return result;
}

function programSourceUrl(sourceId:string,code:string) {
  return `${base}/todos-programas?${new URLSearchParams({id_programa:sourceId,cod_programa:code,pagina:'1',tamanho_da_pagina:'200'})}`;
}

export function repairTransferProgramText(program:TransferProgram):TransferProgram {
  return {...program,
    name:repairSourceText(program.name,500),ministry:repairSourceText(program.ministry,200),executor:repairSourceText(program.executor,200),
    budgetAction:repairSourceText(program.budgetAction,120),instrument:repairSourceText(program.instrument,160),qualification:repairSourceText(program.qualification,300),
    eligibilities:(program.eligibilities || []).map(value=>repairSourceText(value,240)),rpEvidence:repairSourceText(program.rpEvidence,1000),
    matches:(program.matches||[]).map(match=>({...match,requester:match.requester?repairSourceText(match.requester,200):undefined,proponentName:match.proponentName?repairSourceText(match.proponentName,300):undefined})),
    sourceUrl:programSourceUrl(program.sourceId,program.code),
  };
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
  const explicit = [...evidence.matchAll(/\bRP\s*([2678])\b/gi)].map(match => `RP${match[1]}`);
  const normalized = normalize(evidence);
  if (/comissao/.test(normalized)) explicit.push('RP8');
  if (/individual/.test(normalized)) explicit.push('RP6');
  if (/bancada/.test(normalized)) explicit.push('RP7');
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
          name: repairSourceText(raw.nome_programa, 500) || 'Programa sem nome informado',
          year: Number(raw.ano_programa) || Number(code.match(/\d{4}/)?.[0]) || 0,
          publicationDate: isoDate(raw.data_publicacao),
          ministryCode: text(raw.cod_orgao_sup_programa, 20),
          ministry: repairSourceText(raw.desc_orgao_sup_programa, 200),
          executor: repairSourceText(raw.orgao_executor, 200),
          budgetAction: repairSourceText(raw.acao_orcamentaria, 120),
          actionCode: actionCode(raw.acao_orcamentaria),
          instrument,
          eligibilities: [],
          states: [],
          qualification: repairSourceText(raw.qualificacao_proposta, 300),
          callForProjects: normalize(raw.chamamento_projeto) === 'sim',
          ...classification,
          matchedAmendments: [],
          matches: [],
          windowKind: window.kind,
          windowLabel: window.label,
          startDate: window.start,
          endDate: window.end,
          ...timing,
          // Keep persisted baseline rows compact. The exact program URL is
          // derived by repairTransferProgramText when rows are returned.
          sourceUrl: sourceDocsUrl,
          eligibilitySet: new Set<string>(),
          stateSet: new Set<string>(),
        };
        grouped.set(key, row);
      }
      const eligibility = repairSourceText(raw.natureza_juridica_programa, 240);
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

async function fetchProgramPages(params:Record<string,string>) {
  const read = (page: number) => json(`${base}/todos-programas?${new URLSearchParams({...params,pagina:String(page)})}`);
  const first = await read(1);
  if (!Array.isArray(first.data) || !Number.isInteger(first.total_pages) || first.total_pages < 0 || first.total_pages > 1000) {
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
  return rows as RawProgram[];
}

async function fetchRows(year: number, uf: string) {
  const params:Record<string,string>={
    ano_programa: String(year),
    sit_programa: 'DISPONIBILIZADO',
    tamanho_da_pagina: '200',
  };
  if(uf)params.uf_programa=uf;
  return fetchProgramPages(params);
}

export async function transferProgramDetails(sourceId:string,code:string):Promise<TransferProgramDetails> {
  if(!/^\d{1,20}$/.test(sourceId)||!/^\d{8,20}$/.test(code))throw new Error('Programa inválido.');
  const fetched=await fetchProgramPages({id_programa:sourceId,cod_programa:code,tamanho_da_pagina:'200'});
  const rawRows=fetched.filter(row=>String(row.id_programa)===sourceId&&String(row.cod_programa)===code);
  if(!rawRows.length)throw new Error('Programa não encontrado na fonte oficial.');
  const first=rawRows[0],normalized=normalizeTransferPrograms(rawRows),proposalIds=new Set<string>();
  for(const row of rawRows)for(const proposal of Array.isArray(row.programas_propostas)?row.programas_propostas:[])if(proposal?.id_proposta)proposalIds.add(String(proposal.id_proposta));
  const sourceExpiration=(kind:TransferProgram['windowKind'])=>repairSourceText(kind==='voluntary'?first.expiracao_prog_prop_voluntaria:kind==='amendment'?first.expiracao_prog_emenda_par:kind==='specific'?first.expiracao_prog_benef_esp:'',120);
  return {
    sourceId,code,year:Number(first.ano_programa)||0,name:repairSourceText(first.nome_programa,500),description:repairSourceText(first.descricao,4000),observation:repairSourceText(first.observacao,4000),selectionCriteria:repairSourceText(first.criterios_de_selecao,4000),
    ministryCode:text(first.cod_orgao_sup_programa,20),ministry:repairSourceText(first.desc_orgao_sup_programa,200),executor:repairSourceText(first.orgao_executor,200),budgetAction:repairSourceText(first.acao_orcamentaria,120),actionCode:actionCode(first.acao_orcamentaria),situation:repairSourceText(first.sit_programa,120),
    availabilityDate:isoDate(first.data_disponibilizacao),availabilityYear:Number(first.ano_disponibilizacao)||null,publicationDate:isoDate(first.data_publicacao),
    instruments:[...new Set(rawRows.flatMap(row=>[repairSourceText(row.modalidade_programa_agrupada||row.modalidade_programa,160),repairSourceText(row.modalidade_programa,160)]).filter(Boolean))],
    eligibilities:[...new Set(rawRows.map(row=>repairSourceText(row.natureza_juridica_programa,240)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')),
    states:[...new Set(rawRows.map(row=>text(row.uf_programa,2).toUpperCase()).filter(value=>/^[A-Z]{2}$/.test(value)))].sort(),qualification:repairSourceText(first.qualificacao_proposta,500),callForProjects:normalize(first.chamamento_projeto)==='sim',amendmentProgram:String(first.emenda||'')==='1',
    subtypeId:text(first.id_subtipo_programa,40),subtypeModality:repairSourceText(first.modalidade_subtipo_programa,200),subtypeName:repairSourceText(first.nome_subtipo_programa,300),subtypeDescription:repairSourceText(first.descricao_subtipo_programa,2000),temporaryCalamityProject:normalize(first.ind_projeto_estruturante_calamidade_temp)==='sim',proposalCount:proposalIds.size,
    windows:normalized.map(row=>({kind:row.windowKind,label:row.windowLabel,startDate:row.startDate,endDate:row.endDate,status:row.status,daysToDeadline:row.daysToDeadline,sourceExpiration:sourceExpiration(row.windowKind)})),
    sourceUrl:programSourceUrl(sourceId,code),apiDocumentationUrl:sourceDocsUrl,
  };
}

export async function transferPrograms(year: number, uf: string) {
  const state = uf.toUpperCase();
  if (!Number.isInteger(year) || year < 2009 || year > new Date().getFullYear() + 1 || (state!==''&&!/^[A-Z]{2}$/.test(state))) {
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
    const old = before.get(row.id);
    const explicit=(value:TransferProgram|undefined)=>(value?.matches||[]).filter(match=>match.kind==='explicit').map(match=>[match.amendment,match.proponentCnpj||'',match.requester||'']).sort().join('|');
    return !old || old.status !== row.status || old.startDate !== row.startDate || old.endDate !== row.endDate || old.rps.join() !== row.rps.join() || explicit(old)!==explicit(row);
  });
}

export function openProgramBaseline(rows: TransferProgram[]) {
  return rows.filter(row => row.status === 'open' || row.status === 'closing' || row.matches.some(match => match.kind === 'explicit'));
}

export function openProgramBaselineChanges(previous: TransferProgram[] | null, catalog: TransferProgram[]) {
  const baseline=openProgramBaseline(catalog);
  if(previous===null)return {baseline,changes:[] as TransferProgram[]};
  const previousIds=new Set(previous.map(row=>row.id));
  const comparable=catalog.filter(row=>row.status==='open'||row.status==='closing'||row.matches.some(match=>match.kind==='explicit')||previousIds.has(row.id));
  return {baseline,changes:programChanges(previous,comparable)};
}

export function containsTransferProgram(rows:unknown,sourceId:string,code:string){
  return Array.isArray(rows)&&rows.some((row:TransferProgram)=>String(row?.sourceId)===sourceId&&String(row?.code)===code);
}

export function programsInPeriod(rows: TransferProgram[], start: string, end: string) {
  return rows.filter(row => {
    if (!start && !end) return true;
    const first = String(row.startDate || row.endDate || '');
    const last = String(row.endDate || row.startDate || '');
    return Boolean(first && last && (!start || last >= start) && (!end || first <= end));
  }).sort((a,b)=>(b.publicationDate||'').localeCompare(a.publicationDate||'')||a.name.localeCompare(b.name,'pt-BR'));
}

export function filterTransferPrograms(rows: TransferProgram[], filters: Record<string, unknown>) {
  const search = normalize(filters.search);
  const list=(value:unknown,max:number,normalizer:(value:string)=>string=(value)=>value)=>[...new Set((Array.isArray(value)?value:value?[value]:[]).map(item=>normalizer(text(item,max))).filter(Boolean))];
  const statuses = list(filters.statuses??filters.status,20);
  const expandedStatuses=[...new Set(statuses.flatMap(status=>status==='attention'?['open','closing']:[status]))];
  const rps = list(filters.rps??filters.rp,10,value=>value.toUpperCase());
  const instruments = list(filters.instruments??filters.instrument,160,normalize);
  const eligibilities = list(filters.eligibilities??filters.eligibility,240,normalize);
  const ministries = list(filters.ministries,200,normalize);
  const states = list(filters.states,2,value=>value.toUpperCase()).filter(value=>/^[A-Z]{2}$/.test(value));
  const filtered = rows.filter(row => {
    if (expandedStatuses.length&&!expandedStatuses.includes(row.status)) return false;
    if (rps.length&&!rps.some(rp=>row.rps.includes(rp))) return false;
    if (instruments.length&&!instruments.some(value=>normalize(row.instrument).includes(value))) return false;
    if (eligibilities.length&&!row.eligibilities.some(value => eligibilities.some(selected=>normalize(value).includes(selected)))) return false;
    if (ministries.length&&!ministries.includes(normalize(row.ministry))) return false;
    if (states.length&&!row.states.some(value=>states.includes(value))) return false;
    if (search && !normalize([row.code, row.name, row.ministry, row.budgetAction, row.actionCode].join(' ')).includes(search)) return false;
    return true;
  });
  const order: Record<ProgramStatus, number> = { closing: 0, open: 1, upcoming: 2, unknown: 3, expired: 4 };
  return filtered.sort((a, b) => (b.publicationDate||'').localeCompare(a.publicationDate||'') || order[a.status] - order[b.status] || (a.endDate || '9999').localeCompare(b.endDate || '9999') || a.name.localeCompare(b.name, 'pt-BR'));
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
    const candidates: ProgramMatch[] = matches.map(match => ({kind:'candidate',amendment:match.amendment,rp:match.rp}));
    return {
      ...row,
      matchedAmendments: matches.map(match => match.amendment).sort(),
      matches: [...row.matches.filter(match=>match.kind==='explicit'),...candidates],
      rpEvidence: matches.length ? `${row.rpEvidence} Há emenda indicada com a mesma ação orçamentária; confirme o vínculo na fonte oficial.` : row.rpEvidence,
    };
  });
}

function officialAmendmentNumber(value: unknown, year: number) {
  const digits=String(value||'').replace(/\D/g,'');
  return /^\d{8}$/.test(digits)?`${year}${digits}`:digits;
}

type SupportedProgramPage={data:RawProgram[];total_pages:number;total_items:number;page_number?:number};

export async function collectSupportedProgramRows(read:(page:number)=>Promise<SupportedProgramPage>) {
  const first=await read(1);
  if(!Array.isArray(first.data)||!Number.isInteger(first.total_pages)||first.total_pages<0||first.total_pages>100||!Number.isInteger(first.total_items)||first.total_items<0)throw new Error('Vínculos de programas do Transferegov retornaram paginação inesperada.');
  if(first.page_number!==undefined&&first.page_number!==1)throw new Error('Vínculos de programas do Transferegov retornaram página divergente.');
  const rows:RawProgram[]=[];
  const ids=new Set<string>();
  const append=(payload:SupportedProgramPage,page:number)=>{
    if(!Array.isArray(payload.data)||payload.total_pages!==first.total_pages||payload.total_items!==first.total_items||payload.page_number!==undefined&&payload.page_number!==page)throw new Error('Paginação de vínculos de programas mudou durante a leitura.');
    for(const item of payload.data){
      const id=text(item.id_apoiadores_emendas_programas,80);
      if(!id)throw new Error('Vínculo de programa sem identificador oficial.');
      if(ids.has(id))throw new Error('Vínculo de programa repetido entre páginas.');
      ids.add(id);rows.push(item);
    }
  };
  append(first,1);
  for(let page=2;page<=first.total_pages;page++)append(await read(page),page);
  if(rows.length!==first.total_items)throw new Error('Catálogo de vínculos de programas truncado.');
  return rows;
}

async function supportedProgramRows(_year:number, requester:string) {
  const clean=text(requester,200);
  if(!clean)return [] as RawProgram[];
  return collectSupportedProgramRows(page=>json(`${base}/apoiadores-emendas-programas?${new URLSearchParams({nome_parlamentar_apoiadores_emendas:clean,pagina:String(page),tamanho_da_pagina:'200'})}`));
}

/** Adds only records where Transferegov explicitly published program + amendment + requester. */
export function mergeExplicitProgramMatches(rows:TransferProgram[],supported:RawProgram[],year:number,requester:string) {
  const requesterKey=normalize(requester).replace(/^(?:dr|dra|doutor|doutora)/,'');
  const byProgram=new Map<string,ProgramMatch[]>();
  for(const item of supported){
    const publishedName=item.nome_parlamentar_apoiadores_emendas||item.parlamentar_solicitante_apoiadores_emendas;
    const publishedRequester=normalize(publishedName).replace(/^(?:dr|dra|doutor|doutora)/,'');
    if(!requesterKey||publishedRequester!==requesterKey)continue;
    const sourceId=text(item.id_programa,40),amendment=officialAmendmentNumber(item.numero_emenda_apoiadores_emendas,year);
    if(!sourceId||!/^\d{12}$/.test(amendment))continue;
    const rawAmount=item.valor_repasse_proposta_apoiadores_emendas;
    const parsedAmount=rawAmount===undefined?undefined:rawAmount===null||String(rawAmount).trim()===''?null:Number.isFinite(Number(rawAmount))?Number(rawAmount):null;
    const match:ProgramMatch={kind:'explicit',amendment,requester:text(publishedName,200)||undefined,proponentName:text(item.nome_proponente_apoiadores_emendas,300)||undefined,proponentCnpj:text(item.cnpj_proponente_apoiadores_emendas,20)||undefined,...(parsedAmount===undefined?{}:{amount:parsedAmount})};
    const list=byProgram.get(sourceId)||[];
    if(!list.some(existing=>existing.amendment===match.amendment&&existing.proponentCnpj===match.proponentCnpj))list.push(match);
    byProgram.set(sourceId,list);
  }
  return rows.map(row=>{
    const explicit=byProgram.get(row.sourceId)||[];
    if(!explicit.length)return row;
    const candidates=row.matches.filter(match=>match.kind==='candidate');
    return {...row,matches:[...explicit,...candidates],matchedAmendments:[...new Set(explicit.map(match=>match.amendment))].sort(),rpEvidence:`${row.rpEvidence} Vínculo explícito programa-emenda publicado pelo Transferegov.`};
  });
}

export async function addExplicitProgramMatches(rows:TransferProgram[],year:number,requester:string) {
  return mergeExplicitProgramMatches(rows,await supportedProgramRows(year,requester),year,requester);
}

function mergePrograms(rows:TransferProgram[]){
  const merged=new Map<string,TransferProgram>();
  for(const row of rows){const old=merged.get(row.id);if(!old){merged.set(row.id,row);continue;}merged.set(row.id,{...old,states:[...new Set([...old.states,...row.states])].sort(),eligibilities:[...new Set([...old.eligibilities,...row.eligibilities])].sort((a,b)=>a.localeCompare(b,'pt-BR')),rps:[...new Set([...old.rps,...row.rps])].sort()});}
  return [...merged.values()];
}

export async function searchTransferPrograms(year: number, uf: string|string[], filters: Record<string, unknown> = {}) {
  const page = Number(filters.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Error('Página inválida.');
  const states=Array.isArray(uf)?uf:[uf];
  const collected:TransferProgram[]=[];
  for(let start=0;start<states.length;start+=5)collected.push(...(await Promise.all(states.slice(start,start+5).map(state=>transferPrograms(year,state)))).flat());
  const all=mergePrograms(collected);
  const rows = filterTransferPrograms(all, filters);
  const pageSize = 20;
  const facets={
    states:[...new Set(all.flatMap(row=>row.states))].sort(),
    ministries:[...new Set(all.map(row=>row.ministry).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')),
    instruments:[...new Set(all.map(row=>row.instrument).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')),
    eligibilities:[...new Set(all.flatMap(row=>row.eligibilities))].sort((a,b)=>a.localeCompare(b,'pt-BR')),
    rps:[...new Set(all.flatMap(row=>row.rps))].sort(),
  };
  return {
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
    page,
    total: rows.length,
    hasMore: page * pageSize < rows.length,
    checkedAt: new Date().toISOString(),
    facets,
    coverage: `Programas disponibilizados em ${year} para ${states.length===1?states[0]:'as UFs selecionadas'}, conforme a API pública do Transferegov. A classificação de RP informa quando foi publicada ou inferida.`,
    sourceUrl:sourceDocsUrl,
  };
}
