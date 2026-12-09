'use client';

import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { CalendarDays, LoaderCircle, Search } from 'lucide-react';
import { ptBR } from 'date-fns/locale';
import type { DateRange } from 'react-day-picker';
import { functions } from '@/lib/firebase';
import { ListPagination, DEFAULT_PAGE_SIZE } from '@/components/list-pagination';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { readableAmendmentText } from './amendment-display-text';
import { sourcePublication } from './amendment-alert-publication';

export type ProgramMatch = { kind: 'explicit' | 'candidate'; amendment: string; rp?: string; requester?: string; proponentName?: string; proponentCnpj?: string; amount?: number | null };
export type TransferProgram = {
  id: string; sourceId: string; code: string; name: string; year: number; publicationDate?: string; ministryCode: string; ministry: string; executor: string; budgetAction: string; actionCode: string; instrument: string; eligibilities: string[]; states: string[]; qualification: string; callForProjects: boolean; rps: string[]; rpEvidence: string; matchedAmendments: string[]; matches: ProgramMatch[]; windowKind: string; windowLabel: string; startDate: string; endDate: string; status: 'open' | 'closing' | 'upcoming' | 'expired' | 'unknown'; daysToDeadline: number | null; sourceUrl: string;
};
export type ProgramNotification = { id: string; title: string; note: string; read: boolean; createdAt: string; program: TransferProgram };
type ProgramDetails = {
  sourceId: string; code: string; year: number; name: string; description: string; observation: string; selectionCriteria: string; ministryCode: string; ministry: string; executor: string; budgetAction: string; actionCode: string; situation: string; availabilityDate: string; availabilityYear: number | null; publicationDate: string; instruments: string[]; eligibilities: string[]; states: string[]; qualification: string; callForProjects: boolean; amendmentProgram: boolean; subtypeId: string; subtypeModality: string; subtypeName: string; subtypeDescription: string; temporaryCalamityProject: boolean; proposalCount: number; windows: { kind: string; label: string; startDate: string; endDate: string; status: TransferProgram['status']; daysToDeadline: number | null; sourceExpiration: string }[]; sourceUrl: string; apiDocumentationUrl: string;
};
type DetailState = { loading?: boolean; data?: ProgramDetails; error?: string };
type DeadlineFilters = { search: string; status: string; rp: string; ministry: string; windowKind: string; reading: string };

const emptyFilters: DeadlineFilters = { search: '', status: 'all', rp: 'all', ministry: 'all', windowKind: 'all', reading: 'all' };
const date = (value: string) => value ? value.split('-').reverse().join('/') : 'Não informada';
const iso = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
const rangeLabel = (range: DateRange | undefined) => range?.from ? `${range.from.toLocaleDateString('pt-BR')}${range.to ? ` até ${range.to.toLocaleDateString('pt-BR')}` : ' — selecione o fim'}` : 'Todo o período';
const statusLabel: Record<TransferProgram['status'], string> = { open: 'Aberto', closing: 'Prazo próximo', upcoming: 'Abertura futura', expired: 'Encerrado', unknown: 'Situação não informada' };
const statusStyle: Record<TransferProgram['status'], string> = { open: 'border-emerald-300 bg-emerald-50 text-emerald-800', closing: 'border-amber-300 bg-amber-50 text-amber-800', upcoming: 'border-violet-300 bg-violet-50 text-violet-800 dark:bg-violet-500/10 dark:text-violet-300', expired: 'border-red-300 bg-red-50 text-red-800', unknown: 'border-slate-300 bg-slate-50 text-slate-700' };
const windowLabels: Record<string, string> = { voluntary: 'Proposta voluntária', amendment: 'Emenda parlamentar', specific: 'Beneficiário específico' };
const currency = (amount: number | null | undefined) => amount == null ? 'Não informado' : amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const value = (text: string | number | null | undefined) => text === '' || text == null ? 'Não informado' : readableAmendmentText(String(text));
const detailKey = (program: TransferProgram) => `${program.sourceId}:${program.code}`;
const catalogCount = (message: string) => /\bentre (\d+) registros consultados/i.exec(message)?.[1] || null;

function StatusTag({ status }: { status: TransferProgram['status'] }) {
  return <span className={`program-status-badge status-${status} inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${statusStyle[status]}`}>{statusLabel[status]}</span>;
}

function RpTag({ program }: { program: TransferProgram }) {
  if (!program.rps.length) return <span title={program.rpEvidence} className="program-rp-badge is-unknown inline-flex rounded-full border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700">RP não informado</span>;
  const inferred = /inferid/i.test(program.rpEvidence);
  const ambiguous = program.rps.length > 1 && /não distingue/i.test(program.rpEvidence);
  const label = `${program.rps.join(ambiguous ? ' ou ' : ', ')}${inferred ? ' · inferido' : ''}`;
  return <span title={program.rpEvidence} className={`program-rp-badge${inferred||ambiguous?' is-inferred':''} inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${inferred || ambiguous ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-blue-300 bg-blue-50 text-blue-800'}`}>{label}</span>;
}

function DetailsSkeleton() {
  return <div className="space-y-5" role="status" aria-label="Carregando detalhes do programa">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="space-y-2"><Skeleton className="h-3 w-24"/><Skeleton className="h-5 w-full"/></div>)}</div>
    <div className="space-y-2"><Skeleton className="h-4 w-40"/><Skeleton className="h-4 w-full"/><Skeleton className="h-4 w-5/6"/><Skeleton className="h-4 w-2/3"/></div>
    <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-24 w-full"/><Skeleton className="h-24 w-full"/></div>
    <span className="sr-only">Carregando todos os detalhes na fonte oficial…</span>
  </div>;
}

function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return <div className="divide-y" role="status" aria-label="Carregando lista">{Array.from({ length: rows }, (_, index) => <div key={index} className="space-y-2 py-4"><div className="flex justify-between gap-4"><Skeleton className="h-5 w-2/3"/><Skeleton className="h-6 w-24 rounded-full"/></div><Skeleton className="h-4 w-1/2"/></div>)}<span className="sr-only">Atualizando consulta…</span></div>;
}

function ProgramDetailsContent({ program, details }: { program: TransferProgram; details: ProgramDetails }) {
  return <div className="program-details-content space-y-5 text-sm">
    <section><h4 className="font-semibold">Identificação e órgão responsável</h4><dl className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><div><dt className="text-xs text-muted-foreground">ID na fonte</dt><dd>{details.sourceId}</dd></div><div><dt className="text-xs text-muted-foreground">Código do programa</dt><dd>{details.code}</dd></div><div><dt className="text-xs text-muted-foreground">Exercício</dt><dd>{details.year}</dd></div><div><dt className="text-xs text-muted-foreground">Órgão superior</dt><dd>{value(details.ministryCode)} · {value(details.ministry)}</dd></div><div><dt className="text-xs text-muted-foreground">Órgão executor</dt><dd>{value(details.executor)}</dd></div><div><dt className="text-xs text-muted-foreground">Situação publicada</dt><dd>{value(details.situation)}</dd></div><div><dt className="text-xs text-muted-foreground">Ação orçamentária</dt><dd>{value(details.budgetAction)}{details.actionCode ? ` · código ${details.actionCode}` : ''}</dd></div><div><dt className="text-xs text-muted-foreground">Disponibilização</dt><dd>{date(details.availabilityDate)}{details.availabilityYear ? ` · exercício ${details.availabilityYear}` : ''}</dd></div><div><dt className="text-xs text-muted-foreground">Publicação</dt><dd>{date(details.publicationDate)}</dd></div></dl></section>
    <section><h4 className="font-semibold">Descrição</h4><p className="mt-2 whitespace-pre-line">{value(details.description)}</p></section>
    <section><h4 className="font-semibold">Observações da fonte</h4><p className="mt-2 whitespace-pre-line">{value(details.observation)}</p></section>
    <section><h4 className="font-semibold">Critérios de seleção</h4><p className="mt-2 whitespace-pre-line">{value(details.selectionCriteria)}</p></section>
    <section><h4 className="font-semibold">Instrumento, abrangência e elegibilidade</h4><dl className="mt-2 grid gap-3 sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">Instrumentos</dt><dd>{details.instruments.join(', ') || 'Não informados'}</dd></div><div><dt className="text-xs text-muted-foreground">UFs publicadas</dt><dd>{details.states.join(', ') || 'Não informadas'}</dd></div><div><dt className="text-xs text-muted-foreground">Naturezas jurídicas elegíveis</dt><dd>{details.eligibilities.join(', ') || 'Não informadas'}</dd></div><div><dt className="text-xs text-muted-foreground">Qualificação da proposta</dt><dd>{value(details.qualification)}</dd></div><div><dt className="text-xs text-muted-foreground">Chamamento de projeto</dt><dd>{details.callForProjects ? 'Sim' : 'Não'}</dd></div><div><dt className="text-xs text-muted-foreground">Programa de emenda</dt><dd>{details.amendmentProgram ? 'Sim' : 'Não'}</dd></div><div><dt className="text-xs text-muted-foreground">Propostas vinculadas publicadas</dt><dd>{details.proposalCount}</dd></div><div><dt className="text-xs text-muted-foreground">Projeto estruturante de calamidade temporária</dt><dd>{details.temporaryCalamityProject ? 'Sim' : 'Não'}</dd></div></dl></section>
    <section><h4 className="font-semibold">Subtipo do programa</h4><dl className="mt-2 grid gap-3 sm:grid-cols-3"><div><dt className="text-xs text-muted-foreground">ID</dt><dd>{value(details.subtypeId)}</dd></div><div><dt className="text-xs text-muted-foreground">Modalidade</dt><dd>{value(details.subtypeModality)}</dd></div><div><dt className="text-xs text-muted-foreground">Nome</dt><dd>{value(details.subtypeName)}</dd></div></dl><p className="mt-2">{value(details.subtypeDescription)}</p></section>
    <section><h4 className="font-semibold">Janelas e prazos</h4><div className="mt-2 grid gap-2">{details.windows.map((window, index) => <div key={`${window.kind}:${window.startDate}:${window.endDate}:${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3"><div><strong>{window.label}</strong><p>{date(window.startDate)} a {date(window.endDate)}{window.daysToDeadline !== null ? ` · ${Math.abs(window.daysToDeadline)} dia(s) ${window.daysToDeadline < 0 ? 'após o encerramento' : 'até o encerramento'}` : ''}</p>{window.sourceExpiration && <p className="text-xs text-muted-foreground">Situação de prazo na fonte: {window.sourceExpiration}</p>}</div><StatusTag status={window.status}/></div>)}</div></section>
    <section><h4 className="font-semibold">Classificação e vínculos com emendas</h4><p className="mt-2"><strong>{program.rps.join(', ') || 'RP não informado'}</strong> · {program.rpEvidence}</p>{!program.matches.length ? <p className="mt-2 text-muted-foreground">Nenhum vínculo nominal ou possível correspondência foi publicado para este parlamentar.</p> : program.matches.map((match, index) => <div key={`${match.kind}:${match.amendment}:${index}`} className="mt-2 rounded-lg border bg-background p-3"><strong>{match.kind === 'explicit' ? 'Vínculo oficial publicado' : 'Possível correspondência por ação orçamentária'} · {match.amendment}</strong>{match.rp && <p>{match.rp}</p>}{match.requester && <p>Solicitante: {match.requester}</p>}{match.proponentName && <p>Proponente: {match.proponentName}{match.proponentCnpj ? ` · ${match.proponentCnpj}` : ''}</p>}{match.amount != null && <p>Valor informado: {currency(match.amount)}</p>}</div>)}</section>
    <div className="flex flex-wrap gap-3"><a className="underline" href={details.sourceUrl} target="_blank" rel="noreferrer">Abrir este programa na fonte oficial</a><a className="underline" href={details.apiDocumentationUrl} target="_blank" rel="noreferrer">Documentação da API</a></div>
  </div>;
}

function ProgramCard({ program, onOpen, onPrefetch, onCancelPrefetch }: { program: TransferProgram; onOpen: () => void; onPrefetch: (immediate?:boolean) => void; onCancelPrefetch: () => void }) {
  return <button type="button" className="program-consultation-card amendments-standard-card w-full cursor-pointer rounded-xl border bg-card text-left transition-[background-color,box-shadow] duration-150 hover:bg-muted/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onPointerEnter={event=>{if(event.pointerType==='mouse'||event.pointerType==='pen')onPrefetch();}} onPointerLeave={onCancelPrefetch} onFocus={()=>onPrefetch(true)} onBlur={onCancelPrefetch} onClick={onOpen}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 space-y-1"><div className="flex flex-wrap items-center gap-2"><strong>{program.name}</strong><RpTag program={program}/></div><p className="text-sm text-muted-foreground" title={`Transferegov · ${program.code} · ${program.windowLabel}: ${date(program.startDate)} a ${date(program.endDate)}`}>Transferegov · {program.code} · {program.windowLabel}: {date(program.startDate)} a {date(program.endDate)}</p></div><StatusTag status={program.status}/></div>
  </button>;
}

function matchesProgram(program: TransferProgram, filters: DeadlineFilters, includeSearch = true) {
  const term = filters.search.trim().toLocaleLowerCase('pt-BR');
  if (includeSearch && term && ![program.name, program.code, program.ministry, program.executor, program.budgetAction, program.actionCode, program.instrument].some(item => item.toLocaleLowerCase('pt-BR').includes(term))) return false;
  if (filters.status !== 'all' && program.status !== filters.status) return false;
  if (filters.rp !== 'all' && !program.rps.includes(filters.rp)) return false;
  if (filters.ministry !== 'all' && program.ministry !== filters.ministry) return false;
  if (filters.windowKind !== 'all' && program.windowKind !== filters.windowKind) return false;
  return true;
}

export function TransferProgramsView({ tenantId, uf, monitor, programs, notifications, loading, markingRead, markingReadId, mode='all', onRead, onPeriodChange }: { tenantId: string; uf: string; monitor: { status: string; count: number; message: string; checkedAt?: string; successAt?: string } | null; programs: TransferProgram[]; notifications: ProgramNotification[]; loading: boolean; markingRead: boolean; markingReadId?: string; mode?: 'all'|'alerts'|'programs'; onRead: (id: string) => void; onPeriodChange: (start: string, end: string) => void }) {
  const readableProgram = (program: TransferProgram): TransferProgram => ({
    ...program,
    name: readableAmendmentText(program.name),
    ministry: readableAmendmentText(program.ministry),
    executor: readableAmendmentText(program.executor),
    budgetAction: readableAmendmentText(program.budgetAction),
  });
  const displayPrograms = programs.map(readableProgram);
  const displayNotifications = notifications.map(item => ({
    ...item,
    title: readableAmendmentText(item.title),
    note: readableAmendmentText(item.note),
    program: readableProgram(item.program),
  }));
  const [range, setRange] = useState<DateRange>();
  const [filters, setFilters] = useState<DeadlineFilters>(emptyFilters);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const pendingDetails = useRef(new Map<string, Promise<void>>());
  const resolvedDetails = useRef(new Map<string,ProgramDetails>());
  const openedDetails = useRef(new Set<string>());
  const detailTenant = useRef(tenantId);
  const prefetchTimer = useRef<ReturnType<typeof setTimeout>|null>(null);
  const [programPage, setProgramPage] = useState(1), [alertPage, setAlertPage] = useState(1);
  const [selectedProgram, setSelectedProgram] = useState<TransferProgram | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<ProgramNotification | null>(null);
  const start = range?.from ? iso(range.from) : '', end = range?.to ? iso(range.to) : '';
  const loadDetails = (program: TransferProgram,programNotificationId?:string,prefetch=false): Promise<void> => {
    const key = detailKey(program);
    if(!prefetch)openedDetails.current.add(key);
    const cached=resolvedDetails.current.get(key);
    if(cached){if(!prefetch)setDetails(old=>old[key]?.data?old:{...old,[key]:{data:cached}});return Promise.resolve();}
    const pending=pendingDetails.current.get(key);
    if(pending){if(!prefetch)setDetails(old=>({...old,[key]:{loading:true}}));return pending;}
    if(prefetch&&pendingDetails.current.size>=2)return Promise.resolve();
    const scope=tenantId;
    if(!prefetch)setDetails(old => ({ ...old, [key]: { loading: true } }));
    const promise=httpsCallable<unknown, ProgramDetails>(functions, 'createPerson', { timeout: 120000 })({ tenantId:scope, action: 'amendments', amendmentsAction: 'programDetails', clientRequestId: crypto.randomUUID(), sourceId: program.sourceId, code: program.code, ...(programNotificationId?{programNotificationId}:{}) })
      .then(response=>{if(detailTenant.current!==scope)return;resolvedDetails.current.set(key,response.data);if(openedDetails.current.has(key))setDetails(old=>({...old,[key]:{data:response.data}}));})
      .catch(error=>{if(detailTenant.current!==scope||!openedDetails.current.has(key))return;setDetails(old=>({...old,[key]:{error:error instanceof Error?error.message:'Não foi possível carregar os detalhes do programa.'}}));})
      .finally(()=>{if(pendingDetails.current.get(key)===promise)pendingDetails.current.delete(key);});
    pendingDetails.current.set(key,promise);
    return promise;
  };
  const cancelPrefetch=()=>{if(prefetchTimer.current!==null){clearTimeout(prefetchTimer.current);prefetchTimer.current=null;}};
  const prefetchDetails=(program:TransferProgram,notificationId?:string,immediate=false)=>{cancelPrefetch();if(immediate){void loadDetails(program,notificationId,true);return;}prefetchTimer.current=setTimeout(()=>{prefetchTimer.current=null;void loadDetails(program,notificationId,true);},180);};
  const openDetails=(program:TransferProgram,notification?:ProgramNotification)=>{cancelPrefetch();if(notification){setSelectedProgram(null);setSelectedAlert(notification);}else{setSelectedAlert(null);setSelectedProgram(program);}void loadDetails(program,notification?.id);};
  const selectRange = (next: DateRange | undefined) => { setRange(next); setProgramPage(1); setAlertPage(1); onPeriodChange(next?.from ? iso(next.from) : '', next?.to ? iso(next.to) : ''); };
  const updateFilter = (key: keyof DeadlineFilters, next: string) => { setFilters(current => ({ ...current, [key]: next })); setProgramPage(1); setAlertPage(1); };
  const periodNotifications = displayNotifications.filter(({ program }) => { if (!start && !end) return true; const first = program.startDate || program.endDate, last = program.endDate || program.startDate; return !!first && !!last && (!start || last >= start) && (!end || first <= end); });
  const filteredPrograms = displayPrograms.filter(program => matchesProgram(program, filters));
  const filteredAlerts = periodNotifications.filter(notification => { const term = filters.search.trim().toLocaleLowerCase('pt-BR'); const searchMatches = !term || [notification.title, notification.note, notification.program.name, notification.program.code, notification.program.ministry, notification.program.actionCode].some(item => item.toLocaleLowerCase('pt-BR').includes(term)); return searchMatches && matchesProgram(notification.program, filters, false) && (filters.reading === 'all' || (filters.reading === 'unread' ? !notification.read : notification.read)); });
  const programPages = Math.max(1, Math.ceil(filteredPrograms.length / DEFAULT_PAGE_SIZE)), alertPages = Math.max(1, Math.ceil(filteredAlerts.length / DEFAULT_PAGE_SIZE));
  const safeProgramPage = Math.min(programPage, programPages), safeAlertPage = Math.min(alertPage, alertPages);
  const pagePrograms = filteredPrograms.slice((safeProgramPage - 1) * DEFAULT_PAGE_SIZE, safeProgramPage * DEFAULT_PAGE_SIZE), pageAlerts = filteredAlerts.slice((safeAlertPage - 1) * DEFAULT_PAGE_SIZE, safeAlertPage * DEFAULT_PAGE_SIZE);
  const ministries = [...new Set([...displayPrograms, ...displayNotifications.map(item => item.program)].map(program => program.ministry).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const rps = [...new Set([...displayPrograms, ...displayNotifications.map(item => item.program)].flatMap(program => program.rps))].sort();
  const currentProgram = selectedProgram ? displayPrograms.find(program => detailKey(program) === detailKey(selectedProgram)) || selectedProgram : null;
  const currentAlert = selectedAlert ? displayNotifications.find(notification => notification.id === selectedAlert.id) || selectedAlert : null;
  const programDetail = currentProgram ? details[detailKey(currentProgram)] : undefined;
  const alertDetail = currentAlert ? details[detailKey(currentAlert.program)] : undefined;
  const monitoredCatalogCount = monitor ? catalogCount(monitor.message) : null;
  useEffect(() => { detailTenant.current=tenantId;cancelPrefetch();pendingDetails.current.clear();resolvedDetails.current.clear();openedDetails.current.clear();setDetails(old=>Object.keys(old).length?{}:old);setProgramPage(1); setAlertPage(1); setSelectedProgram(null); setSelectedAlert(null); return cancelPrefetch; }, [tenantId]);

  return <article className={`rounded-2xl border bg-card px-5${mode!=='all'?' embedded-program-section':''}${mode==='programs'?' program-consultation-shell':''}`}><div className="pb-5">
    {mode==='programs'?<header className="consultation-head program-consultation-head">
      <div>
        <p className="eyebrow">Consulta detalhada</p>
        <h2>Programa por programa</h2>
        <p>Programas abertos ou vinculados à atuação parlamentar publicados no Transferegov{uf?` para ${uf}`:''}.</p>
      </div>
      <span className="result-count">{loading?'Atualizando':`${filteredPrograms.length} ${filteredPrograms.length===1?'programa':'programas'} na consulta`}</span>
    </header>:<p className="text-sm text-muted-foreground">{mode==='alerts'?'Alterações de prazos e programas detectadas no monitoramento. Os filtros refinam os alertas carregados nesta página; navegue para consultar os demais.':`Programas abertos ou vinculados publicados no Transferegov${uf?` para ${uf}`:''}.`}</p>}
    {mode!=='alerts'&&monitor && <p className={`program-monitor-line${monitor.status === 'error' ? ' is-error' : ''}`}><strong>{monitor.status === 'ok'?'Transferegov atualizado':'Falha na última consulta'}</strong>{monitoredCatalogCount&&<> · {monitoredCatalogCount} registros consultados</>}{monitor.checkedAt&&<> · {new Date(monitor.checkedAt).toLocaleString('pt-BR')}</>}{monitor.status!=='ok'&&monitor.message&&<><br/><span>{monitor.message}</span></>}</p>}
    {mode!=='alerts'&&!monitor && !loading && <p className="mt-4 rounded-xl border border-amber-300 p-3 text-sm text-amber-700">A baseline automática de programas abertos ainda não foi criada. A plataforma tentará criá-la ao carregar esta seção.</p>}
    <details className="program-consultation-filters amendments-standard-card mt-4 rounded-xl border bg-muted/20 px-4"><summary className="cursor-pointer py-4 font-semibold">{mode==='programs'?'Filtros avançados de programas':'Filtros de programas e alertas'}</summary><section aria-label="Filtros de programas e prazos" className="program-filter-body space-y-4 border-t py-4"><div className="program-filter-period flex flex-wrap items-end gap-3"><div className="space-y-1"><span className="block text-sm font-medium">Período da janela do programa</span><Popover><PopoverTrigger render={<Button variant="outline" className="min-w-64 justify-start font-normal"/>}><CalendarDays className="size-4"/>{rangeLabel(range)}</PopoverTrigger><PopoverContent align="start" className="w-auto p-0"><Calendar mode="range" selected={range} onSelect={selectRange} numberOfMonths={2} locale={ptBR}/></PopoverContent></Popover></div><Button variant="outline" disabled={!range || loading} onClick={() => selectRange(undefined)}>Limpar período</Button>{loading && <span role="status" className="flex items-center gap-2 pb-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin"/>Atualizando consulta…</span>}</div><div className="program-filter-toolbar flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{mode==='alerts'?'O período considera a janela do programa e filtra apenas os alertas desta página. Os demais filtros também atuam nesta página.':'Os filtros são aplicados ao mudar cada campo; o período atualiza a consulta. O monitoramento da UF permanece igual.'}</p><Button variant="ghost" size="sm" disabled={JSON.stringify(filters) === JSON.stringify(emptyFilters)} onClick={() => { setFilters(emptyFilters); setProgramPage(1); setAlertPage(1); }}>Limpar filtros</Button></div><div className="program-filter-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label className="text-sm sm:col-span-2 lg:col-span-1"><span className="mb-1 block">Buscar</span><div className="program-filter-search relative"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground"/><Input className="pl-9" value={filters.search} onChange={event => updateFilter('search', event.target.value)} placeholder="Programa, código, órgão ou ação"/></div></label><label className="text-sm"><span className="mb-1 block">Situação do prazo</span><select className="block h-10 w-full rounded-md border bg-background px-3" value={filters.status} onChange={event => updateFilter('status', event.target.value)}><option value="all">Todas</option>{Object.entries(statusLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="text-sm"><span className="mb-1 block">Tipo de prazo</span><select className="block h-10 w-full rounded-md border bg-background px-3" value={filters.windowKind} onChange={event => updateFilter('windowKind', event.target.value)}><option value="all">Todos</option>{Object.entries(windowLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="text-sm"><span className="mb-1 block">Resultado primário</span><select className="block h-10 w-full rounded-md border bg-background px-3" value={filters.rp} onChange={event => updateFilter('rp', event.target.value)}><option value="all">Todos os RPs</option>{rps.map(rp => <option key={rp} value={rp}>{rp}</option>)}</select></label><label className="text-sm"><span className="mb-1 block">Órgão superior</span><select className="block h-10 w-full rounded-md border bg-background px-3" value={filters.ministry} onChange={event => updateFilter('ministry', event.target.value)}><option value="all">Todos os órgãos</option>{ministries.map(ministry => <option key={ministry} value={ministry}>{ministry}</option>)}</select></label>{mode!=='programs'&&<label className="text-sm"><span className="mb-1 block">Leitura dos alertas</span><select className="block h-10 w-full rounded-md border bg-background px-3" value={filters.reading} onChange={event => updateFilter('reading', event.target.value)}><option value="all">Lidos e não lidos</option><option value="unread">Não lidos</option><option value="read">Lidos</option></select></label>}</div></section></details>
    <div className="mt-5 grid gap-3">
      {mode!=='alerts'&&<details open={mode!=='all'} className="program-mode-list rounded-xl border px-4"><summary className="cursor-pointer py-4 font-semibold">Programas disponíveis no período <span className="ml-2 text-sm font-normal text-muted-foreground">{filteredPrograms.length}</span></summary><div className="border-t py-2">{loading ? <ListSkeleton/> : !filteredPrograms.length ? <p className="py-4 text-sm">Nenhum programa corresponde ao período e aos filtros selecionados.</p> : <>{pagePrograms.map(program => <ProgramCard key={program.id} program={program} onOpen={() => openDetails(program)} onPrefetch={immediate=>prefetchDetails(program,undefined,immediate)} onCancelPrefetch={cancelPrefetch}/>)}<ListPagination page={safeProgramPage} total={filteredPrograms.length} label="programas" onPageChange={setProgramPage}/></>}</div></details>}
      {mode!=='programs'&&<section aria-label="Alertas de prazos e programas" className="program-mode-list rounded-xl border px-4"><h2 className="py-4 font-semibold">Alertas de prazos e programas <span className="ml-2 text-sm font-normal text-muted-foreground">{filteredAlerts.length}{mode==='alerts'?' nesta página':''}</span></h2><div className="border-t py-2">{loading ? <ListSkeleton/> : !filteredAlerts.length ? <p className="py-4 text-sm">{mode==='alerts'?'Nenhum alerta desta página corresponde ao período e aos filtros selecionados. Consulte outras páginas ou limpe os filtros.':'Nenhum alerta corresponde ao período e aos filtros selecionados.'}</p> : <>{pageAlerts.map(notification => <article id={`programs-${notification.id}`} key={notification.id} className={`program-alert-item amendment-alert-item amendments-standard-card mb-2 rounded-2xl border bg-card p-5 last:mb-0${notification.read?' is-read':''}`} data-read={notification.read}><div className="amendment-alert-heading"><p className="text-xs font-semibold text-muted-foreground">Programa · Transferegov</p><span className={`amendment-alert-state${notification.read?' read':' unread'}`}>{notification.read?'✓ Lido':'Não lido'}</span></div><button type="button" className="w-full cursor-pointer rounded-lg py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onPointerEnter={event=>{if(event.pointerType==='mouse'||event.pointerType==='pen')prefetchDetails(notification.program,notification.id);}} onPointerLeave={cancelPrefetch} onFocus={()=>prefetchDetails(notification.program,notification.id,true)} onBlur={cancelPrefetch} onClick={() => openDetails(notification.program,notification)}><h2 className="font-bold">{notification.title}</h2><p className="amendment-alert-meta text-sm text-muted-foreground">Transferegov · {notification.program.code} · {notification.program.name} · Alerta publicado em {new Date(notification.createdAt).toLocaleString('pt-BR')} · Publicação na fonte: {sourcePublication(notification.program.publicationDate,true)}</p><p className="my-3 text-sm">{notification.note}</p><div className="flex flex-wrap items-center gap-2"><RpTag program={notification.program}/><StatusTag status={notification.program.status}/><span className="text-sm text-muted-foreground">{notification.program.windowLabel}: {date(notification.program.startDate)} a {date(notification.program.endDate)}</span></div></button><div className="amendment-alert-footer"><button type="button" className="text-sm font-semibold underline" onPointerEnter={event=>{if(event.pointerType==='mouse'||event.pointerType==='pen')prefetchDetails(notification.program,notification.id);}} onPointerLeave={cancelPrefetch} onFocus={()=>prefetchDetails(notification.program,notification.id,true)} onBlur={cancelPrefetch} onClick={() => openDetails(notification.program,notification)}>Ver detalhes</button>{!notification.read&&<Button size="sm" variant="outline" disabled={markingRead} onClick={() => onRead(notification.id)}>{markingReadId===notification.id && <LoaderCircle className="animate-spin"/>}{markingReadId===notification.id?'Marcando…':'Marcar como lido'}</Button>}</div></article>)}{mode==='all'&&<ListPagination page={safeAlertPage} total={filteredAlerts.length} label="alertas" disabled={markingRead} onPageChange={setAlertPage}/>}</>}</div></section>}
    </div>
  </div>
  <Dialog open={currentProgram !== null} onOpenChange={open => { if (!open) setSelectedProgram(null); }}><DialogContent className="program-details-dialog max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">{currentProgram && <><DialogHeader><div className="flex flex-wrap items-center gap-2"><DialogTitle>{currentProgram.name}</DialogTitle><RpTag program={currentProgram}/></div><DialogDescription>Programa {currentProgram.code} · {currentProgram.ministry} · {currentProgram.windowLabel}: {date(currentProgram.startDate)} a {date(currentProgram.endDate)}.</DialogDescription></DialogHeader><section className="rounded-xl border bg-muted/30 p-4 text-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p>{currentProgram.rpEvidence}</p><p>Instrumento: {value(currentProgram.instrument)} · Ação: {value(currentProgram.actionCode)}</p></div><StatusTag status={currentProgram.status}/></div></section>{programDetail?.loading && <DetailsSkeleton/>}{programDetail?.error && <p role="alert" className="text-destructive">{programDetail.error}</p>}{programDetail?.data && <ProgramDetailsContent program={currentProgram} details={programDetail.data}/>}</>}</DialogContent></Dialog>
  <Dialog open={currentAlert !== null} onOpenChange={open => { if (!open) setSelectedAlert(null); }}><DialogContent className="program-details-dialog max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">{currentAlert && <><DialogHeader><div className="flex flex-wrap items-center gap-2"><DialogTitle>{currentAlert.title}</DialogTitle><RpTag program={currentAlert.program}/></div><DialogDescription>Alerta publicado em {new Date(currentAlert.createdAt).toLocaleString('pt-BR')} · Publicação na fonte: {sourcePublication(currentAlert.program.publicationDate,true)} · {currentAlert.read ? 'lido' : 'não lido'}.</DialogDescription></DialogHeader><section className="rounded-xl border bg-muted/30 p-4 text-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{currentAlert.program.name}</h3><p>Programa {currentAlert.program.code} · {currentAlert.program.ministry}</p><p>{currentAlert.program.windowLabel}: {date(currentAlert.program.startDate)} a {date(currentAlert.program.endDate)}</p><p>{currentAlert.program.rpEvidence} · {currentAlert.note}</p></div><StatusTag status={currentAlert.program.status}/></div></section>{alertDetail?.loading && <DetailsSkeleton/>}{alertDetail?.error && <p role="alert" className="text-destructive">{alertDetail.error}</p>}{alertDetail?.data && <ProgramDetailsContent program={currentAlert.program} details={alertDetail.data}/>} {currentAlert.read ? <span className="inline-flex rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">✓ Lido</span> : <Button variant="outline" disabled={markingRead} onClick={() => onRead(currentAlert.id)}>{markingReadId===currentAlert.id && <LoaderCircle className="animate-spin"/>}{markingReadId===currentAlert.id?'Marcando…':'Marcar como lido'}</Button>}</>}</DialogContent></Dialog>
  </article>;
}
