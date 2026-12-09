/** C04-A1 v1 presentation contract. No remote calls or authority are inferred here. */
export type ExecutionAlertSeverity = 'critical' | 'deadline' | 'attention';
export type ExecutionAlertType = 'official_blocker' | 'financial_conflict' | 'official_deadline' | 'official_pending';
export type ExecutionAlertFilter = 'all' | ExecutionAlertSeverity;
export type Coverage = 'confirmed' | 'partial' | 'unavailable';
export type AlertValue = { amountCents: number | null; coverage: Coverage; basis: string; financialFactId: string | null };
export type ExecutionAlert = {
  id: string; occurrenceKey: string; episode: number; revision: number; ruleId: string; ruleVersion: 1;
  type: ExecutionAlertType; priority: ExecutionAlertSeverity; state: 'open' | 'resolved'; origin: 'baseline' | 'change';
  year: number; amendment: string | null; cnpj: string | null; source: string; officialRecordId: string;
  title: string; beneficiary: string; officialText: string; interpretation: string; treatment: string | null;
  evidence: { sourceUrl: string | null; sourcePublishedAt: string | null; checkedAt: string; snapshotId: string; evidenceRef: string };
  deadline: null | { date: string; precision: 'date' | 'instant'; timezone: 'America/Sao_Paulo'; daysRemaining: number; overdue: boolean };
  value: AlertValue; firstDetectedAt: string; lastObservedAt: string; resolvedAt: string | null;
  read: boolean; eventRef: null | {kind: 'amendments' | 'programs'; id: string};
};
export type AlertFilters = { priorities?: ExecutionAlertSeverity[]; types?: ExecutionAlertType[]; states?: ('open'|'resolved')[]; sources?: string[]; read?: 'all'|'read'|'unread'; amendment?: string; cnpj?: string; query?: string };
export type AlertRequest = { contractVersion: 1; tenantId: string; years: number[]; filters?: AlertFilters; limit?: number; cursor?: string };
export type AlertMetric = { count: number; amendments: number; amountCents: number|null; knownAmountCents: number|null; coverage: Coverage; excluded: number };
export type AlertSourceStatus = { source: string; coverage: Coverage|'unsupported'; lastAttemptAt: string; lastSuccessAt: string|null; stale: boolean; reason: string|null };
export type AlertSummary = { counts: Record<ExecutionAlertFilter,number>; amendments: number; retained: AlertMetric; deadline: AlertMetric; resolved: AlertMetric };
export type ExecutionAlertPage = {
  contractVersion: 1; ruleVersion: 1; scope: { tenantId: string; identityKey: string; years: number[] };
  snapshot: { id: string; generatedAt: string; sources: AlertSourceStatus[] }; evaluatedAt: string;
  capabilities: { synthetic: true; navigation: false; types: ExecutionAlertType[] };
  items: ExecutionAlert[]; summary: AlertSummary; nextCursor: string|null;
};
export interface ExecutionAlertSource {
  page(request: AlertRequest): Promise<unknown>;
  markRead(event: NonNullable<ExecutionAlert['eventRef']>): Promise<void>;
}
const types: ExecutionAlertType[] = ['official_blocker','financial_conflict','official_deadline','official_pending'];
const priorities: ExecutionAlertSeverity[] = ['critical','deadline','attention'];
const dateValue = (date: string) => Number.isFinite(Date.parse(date));
const calendarDate = (date: string) => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));
export function alertPriority(type: ExecutionAlertType, due: string|null, evaluatedAt: string) {
  if (!dateValue(evaluatedAt)) throw new Error('INVALID_DATE');
  let deadline: ExecutionAlert['deadline'] = null;
  if (due !== null) {
    const precision = /^\d{4}-\d{2}-\d{2}$/.test(due) ? 'date' : 'instant';
    if (!dateValue(due) || precision === 'date' && new Date(due).toISOString().slice(0,10)!==due || precision==='instant' && !/(Z|[+-]\d{2}:\d{2})$/.test(due)) throw new Error('INVALID_DATE');
    const difference = precision === 'date' ? Date.parse(due)-Date.parse(calendarDate(evaluatedAt)) : Date.parse(due)-Date.parse(evaluatedAt);
    deadline = {date:due,precision,timezone:'America/Sao_Paulo',daysRemaining:Math.ceil(difference/86400000),overdue:difference<0};
  }
  const priority: ExecutionAlertSeverity = type==='official_blocker'||type==='financial_conflict' ? 'critical' : type==='official_deadline' && deadline ? deadline.overdue||deadline.daysRemaining<=7 ? 'critical' : deadline.daysRemaining<=30 ? 'deadline' : 'attention' : 'attention';
  return {priority,deadline};
}
const fold = (text:string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
export function validateAlertRequest(request: AlertRequest, tenantId: string, years: number[]) {
  if (request.tenantId!==tenantId) throw new Error('permission-denied');
  if (request.contractVersion!==1) throw new Error('CONTRACT_UNSUPPORTED');
  const f=request.filters??{};
  if (!Array.isArray(request.years)||!request.years.length||request.years.length>5||new Set(request.years).size!==request.years.length||request.years.some(y=>!Number.isInteger(y)||!years.includes(y))||request.limit!==undefined&&(!Number.isInteger(request.limit)||request.limit<1||request.limit>50)||request.cursor!==undefined&&typeof request.cursor!=='string') throw new Error('INVALID_FILTER');
  const selections: [unknown, readonly string[]][] = [[f.types,types],[f.priorities,priorities],[f.states,['open','resolved']]];
  if (selections.some(([value,allowed])=>value!==undefined&&(!Array.isArray(value)||!value.length||value.some(v=>!allowed.includes(v))))) throw new Error('INVALID_FILTER');
  if (f.sources!==undefined&&(!Array.isArray(f.sources)||!f.sources.length||f.sources.some(s=>!['SIOP','Transferegov','FNS'].includes(s)))||f.read!==undefined&&!['all','read','unread'].includes(f.read)||f.query!==undefined&&(typeof f.query!=='string'||f.query.length>120)||f.amendment!==undefined&&!/^\d{10,20}$/.test(f.amendment)||f.cnpj!==undefined&&!/^\d{14}$/.test(f.cnpj)) throw new Error('INVALID_FILTER');
}
export function filterExecutionAlerts(items: ExecutionAlert[], request: AlertRequest) {
  const f=request.filters??{}, states=f.states??['open'];
  return items.filter(a=>request.years.includes(a.year)&&states.includes(a.state)&&(!f.priorities||f.priorities.includes(a.priority))&&(!f.types||f.types.includes(a.type))&&(!f.sources||f.sources.includes(a.source))&&(!f.read||f.read==='all'||a.read===(f.read==='read'))&&(!f.amendment||a.amendment===f.amendment)&&(!f.cnpj||a.cnpj===f.cnpj)&&(!f.query||fold([a.amendment,a.beneficiary,a.title,a.officialText,a.officialRecordId].join(' ')).includes(fold(f.query.trim()))));
}
export function sortExecutionAlerts(items: ExecutionAlert[]) {
  return [...items].sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||Number(!!b.deadline?.overdue)-Number(!!a.deadline?.overdue)||(a.deadline?.daysRemaining??Infinity)-(b.deadline?.daysRemaining??Infinity)||a.firstDetectedAt.localeCompare(b.firstDetectedAt)||a.id.localeCompare(b.id));
}
function metric(items: ExecutionAlert[], complete: boolean): AlertMetric {
  const facts=new Map<string,number>(), rejected=new Set<string>(); let excluded=0;
  for (const a of items) {
    const v=a.value, id=v.financialFactId;
    if (v.coverage!=='confirmed'||!Number.isSafeInteger(v.amountCents)||id===null) {excluded++; if(id) rejected.add(id); continue;}
    if (facts.has(id)&&facts.get(id)!==v.amountCents) {rejected.add(id);excluded++;}
    else facts.set(id,v.amountCents!);
  }
  for (const id of rejected) facts.delete(id);
  let sum=0; for (const amount of facts.values()) sum+=amount;
  if (!Number.isSafeInteger(sum)) {excluded+=facts.size;facts.clear();sum=0;}
  const confirmed=complete&&excluded===0;
  const known=items.length===0 ? complete?0:null : facts.size?sum:null;
  return {count:items.length,amendments:new Set(items.map(a=>a.amendment).filter(Boolean)).size,amountCents:confirmed?known:null,knownAmountCents:known,coverage:confirmed?'confirmed':known===null?'unavailable':'partial',excluded};
}
export function summarizeExecutionAlerts(items: ExecutionAlert[], request: AlertRequest, evaluatedAt: string, complete: boolean): AlertSummary {
  const selected=filterExecutionAlerts(items,request);
  const resolved=filterExecutionAlerts(items,{...request,filters:{...request.filters,states:['resolved']}}).filter(a=>a.resolvedAt&&calendarDate(a.resolvedAt).slice(0,7)===calendarDate(evaluatedAt).slice(0,7));
  return {counts:{all:selected.length,critical:selected.filter(a=>a.priority==='critical').length,deadline:selected.filter(a=>a.priority==='deadline').length,attention:selected.filter(a=>a.priority==='attention').length},amendments:new Set(selected.map(a=>a.amendment).filter(Boolean)).size,
    retained:metric(selected.filter(a=>a.state==='open'&&a.type==='official_blocker'),complete),
    deadline:metric(selected.filter(a=>a.state==='open'&&a.type==='official_deadline'&&a.deadline&&(a.deadline.overdue||a.deadline.daysRemaining<=30)),complete),resolved:metric(resolved,complete)};
}
export function validExecutionAlertPage(value: unknown, request: AlertRequest, identityKey: string): value is ExecutionAlertPage {
  try {
    if (!value||typeof value!=='object') return false;
    const v=value as ExecutionAlertPage;
    const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
    const amount=(n:number|null)=>n===null||Number.isSafeInteger(n);
    const coverage=(c:string)=>['confirmed','partial','unavailable'].includes(c);
    const validMetric=(m:AlertMetric)=>!!m&&count(m.count)&&count(m.amendments)&&count(m.excluded)&&coverage(m.coverage)&&amount(m.amountCents)&&amount(m.knownAmountCents)&&(m.coverage==='confirmed'||m.amountCents===null);
    const validItem=(a:ExecutionAlert)=>!!a&&typeof a.id==='string'&&!!a.id&&typeof a.occurrenceKey==='string'&&count(a.episode)&&a.episode>0&&count(a.revision)&&a.ruleVersion===1&&request.years.includes(a.year)&&types.includes(a.type)&&priorities.includes(a.priority)&&['open','resolved'].includes(a.state)&&['change','baseline'].includes(a.origin)&&[a.title,a.beneficiary,a.officialText,a.interpretation,a.source,a.officialRecordId].every(s=>typeof s==='string')&&(a.amendment===null||/^\d{10,20}$/.test(a.amendment))&&(a.cnpj===null||/^\d{14}$/.test(a.cnpj))&&!!a.evidence&&dateValue(a.evidence.checkedAt)&&(a.evidence.sourcePublishedAt===null||dateValue(a.evidence.sourcePublishedAt))&&typeof a.evidence.evidenceRef==='string'&&!!a.value&&amount(a.value.amountCents)&&coverage(a.value.coverage)&&(a.value.financialFactId===null||typeof a.value.financialFactId==='string')&&typeof a.read==='boolean'&&(a.eventRef===null?a.read&&a.origin==='baseline':['amendments','programs'].includes(a.eventRef.kind)&&/^[a-f0-9]{64}$/.test(a.eventRef.id))&&dateValue(a.firstDetectedAt)&&dateValue(a.lastObservedAt)&&(a.state==='resolved'?!!a.resolvedAt&&dateValue(a.resolvedAt):a.resolvedAt===null)&&(a.deadline===null||dateValue(a.deadline.date)&&['date','instant'].includes(a.deadline.precision)&&Number.isInteger(a.deadline.daysRemaining)&&typeof a.deadline.overdue==='boolean'&&a.deadline.timezone==='America/Sao_Paulo');
    return v.contractVersion===1&&v.ruleVersion===1&&v.scope?.tenantId===request.tenantId&&v.scope?.identityKey===identityKey&&Array.isArray(v.scope.years)&&[...v.scope.years].sort().join()=== [...request.years].sort().join()&&typeof v.snapshot?.id==='string'&&!!v.snapshot.id&&dateValue(v.evaluatedAt)&&dateValue(v.snapshot.generatedAt)&&Array.isArray(v.snapshot.sources)&&v.snapshot.sources.length>0&&v.snapshot.sources.every(s=>s&&['confirmed','partial','unavailable','unsupported'].includes(s.coverage)&&dateValue(s.lastAttemptAt)&&(s.lastSuccessAt===null||dateValue(s.lastSuccessAt)))&&v.capabilities?.synthetic===true&&v.capabilities.navigation===false&&Array.isArray(v.capabilities.types)&&v.capabilities.types.every(t=>types.includes(t))&&Array.isArray(v.items)&&v.items.length<=(request.limit??20)&&new Set(v.items.map(a=>a.id)).size===v.items.length&&v.items.every(validItem)&&filterExecutionAlerts(v.items,request).length===v.items.length&&!!v.summary&&['all','critical','deadline','attention'].every(k=>count(v.summary.counts?.[k as ExecutionAlertFilter]))&&v.summary.counts.all>=v.items.length&&v.summary.counts.all===v.summary.counts.critical+v.summary.counts.deadline+v.summary.counts.attention&&[v.summary.retained,v.summary.deadline,v.summary.resolved].every(validMetric)&&(v.nextCursor===null||typeof v.nextCursor==='string');
  } catch { return false; }
}
