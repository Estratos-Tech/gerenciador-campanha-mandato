'use client';
import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import { AmendmentDocumentView } from './amendment-document-view';
import { AmendmentDossierView, Dossier } from './amendment-dossier-view';
import {formatPaymentDate} from '@/lib/amendment-payment-date';
import { CollectiveAmendmentsView } from './amendments-collective-view';
import { AmendmentVotesPanel } from './amendment-votes-panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {Accordion,AccordionContent,AccordionItem,AccordionTrigger} from '@/components/ui/accordion';
import { Skeleton } from '@/components/ui/skeleton';
import { LoaderCircle } from 'lucide-react';
import { DEFAULT_PAGE_SIZE, ListPagination } from '@/components/list-pagination';
import { amendmentSourceStatus } from '@/lib/amendment-status';
import {AmendmentConflictsPanel, AmendmentConflict} from './amendment-conflicts-panel';
import {ProgramNotification,TransferProgram,TransferProgramsView} from './transfer-programs-view';
type Row={id:string;source:string;amendment:string;beneficiary:string;status:string;date:string;amount:number|null;detail:string;payment:boolean;year?:number;rp?:string;budgetUnit?:string;actionCode?:string;documentCode?:string};
type Essential={rp:string|null;year:number;amendment:string;budgetUnits:string[];beneficiaries:string[];commitments:string[];liquidations:string[];payments:string[];totalPaid:number|null;clientAttributedPaid:number|null;clientAttributionStatus:string};
type Unified={lastPaymentDate?:string|null;paymentDates?:string[];paymentDateStatus?:string;paymentDateMessage?:string;paymentDateCheckedAt?:string;id:string;amendment:string;rows:Row[];paymentStatus:string;budgetSituation?:{title:string;description:string};reallocations?:{requestId:string;date:string;destinations:string[]}[];paid:number|null;committed:number|null;settled:number|null;essential:Essential;conflicts:AmendmentConflict[]};
type FinancialFact={factId:string;key:string;year:number;managementUnit:string;management:string;documentType:string;documentNumber:string;documentCode:string;phase:'COMMITMENT'|'LIQUIDATION'|'PAYMENT'|'OTHER';sources:string[];sourceRecords:{source:string;sourceRecordId:string;amount:number|null}[];amount:number|null;amountConflict:boolean};
type Coverage={source:string;status:string;message:string};
type SearchResult={rows:Unified[];page:number;hasMore:boolean;total:number;partial:boolean;sources:Coverage[];conflictCount:number;conflicts:AmendmentConflict[];cacheStatus:'miss'|'fresh'|'stale'|'partial'|'refreshing';stale:boolean;cacheAgeMs:number|null;generatedAt:number|null;lastAttemptAt:number|null;lastSuccessAt:number|null;nextScheduledRefreshAt:number|null;contentHash:string|null;schemaVersion:number;message?:string};
const currency=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const savedCredentialMask='••••••••••••';
type SectorKey='investsus-fns';
type SectorDraft={token:string;endpoint:string;authMode:'bearer'|'api-key';headerName:string;clear:boolean};
type Settings={portalKeyStored?:boolean;siopTokenStored?:boolean;siopLoginStored?:boolean;sectorAccess?:Record<SectorKey,{tokenStored:boolean;endpoint:string;authMode:'bearer'|'api-key';headerName:string}>;version?:string};
type State={programsUf:string;programMonitor:{status:string;count:number;message:string;checkedAt?:string;successAt?:string}|null;settings:Settings|null;sources:{source:string;status:string;message:string;checkedAt?:string;successAt?:string;rows?:Row[]}[];notifications:{id:string;title:string;read:boolean;createdAt:string;row:Row}[];programNotifications:ProgramNotification[]};
const labels:Record<string,string>={coletivas:'Emendas coletivas — vínculos oficiais','siop-historico':'SIOP — histórico e situação',transferegov:'Transferegov — transferências especiais',parcerias:'Transferegov — gestão de parcerias',obrasgov:'Obrasgov — projetos e execução física','investsus-fns':'InvestSUS / FNS',fnas:'FNAS',fnde:'FNDE',estruturasuas:'EstruturaSUAS (legado)','simec-fnde':'SIMEC / FNDE (legado)',transparencia:'Portal da Transparência',siop:'SIOP — orçamento impositivo'};
const links:Record<string,string>={transferegov:'https://api-publica.transferegov.gestao.gov.br/especiais/docs',parcerias:'https://api-publica.transferegov.gestao.gov.br/parcerias/docs',obrasgov:'https://api-publica.obrasgov.gestao.gov.br/obras/docs','investsus-fns':'https://investsus-geral-api.saude.gov.br/swagger-ui.html',fnas:'https://paineis.mds.gov.br/public/extensions/RFF/RFF.html',fnde:'https://www.gov.br/fnde/pt-br/acesso-a-informacao/dados-abertos',estruturasuas:'https://fnas.mds.gov.br/emendas-e-pleitos/','simec-fnde':'https://www.gov.br/fnde/pt-br/assuntos/sistemas/simec',transparencia:'https://portaldatransparencia.gov.br/emendas',siop:'https://www1.siop.planejamento.gov.br/siopdoc/doku.php/api:impositivo'};
function isDeadlineError(error:unknown){const value=error as {code?:unknown;message?:unknown}|null;return String(value?.code||'').endsWith('/deadline-exceeded')||/deadline-exceeded/i.test(String(value?.message||''));}
function SourceStatus({row}:{row:Row}) {const status=amendmentSourceStatus(row);return <span><span className="text-muted-foreground">{status.label}: </span><strong>{status.value}</strong></span>;}
const sourcePurpose:Record<string,{title:string;description:string}>={
  transparencia:{title:'Pagamentos e execução',description:'Portal da Transparência. Mostra os valores de execução e os documentos publicados para esta emenda.'},
  siop:{title:'Orçamento e destinações',description:'SIOP. Uma emenda pode ter vários itens de orçamento e beneficiários. Esses registros são partes da mesma emenda e não comprovam pagamento.'},
  transferegov:{title:'Planos de transferência especial',description:'Transferegov. Uma emenda pode financiar mais de um plano. O valor do plano não é um valor pago.'},
  parcerias:{title:'Propostas e instrumentos de parcerias',description:'Transferegov. A distribuição do recurso vincula oficialmente a emenda à proposta; proposta e instrumento são etapas diferentes.'},
  obrasgov:{title:'Projetos e execução física',description:'Obrasgov. Projetos só aparecem quando a UG e a NE coincidem com um empenho da emenda. O percentual publicado se refere ao projeto.'},
  'investsus-fns':{title:'Saúde — InvestSUS / FNS',description:'Recursos de saúde consultados por exercício e CNPJ indicado no SIOP. Somente um código de emenda idêntico estabelece vínculo.'},
  fnas:{title:'Assistência social — FNAS',description:'Sem contrato oficial de API de emendas confirmado. O painel público de repasses não é consultado automaticamente.'},
  fnde:{title:'Educação — FNDE',description:'Sem contrato oficial de API de emendas confirmado. Nenhum registro educacional é consultado automaticamente.'},
  estruturasuas:{title:'Assistência social — EstruturaSUAS',description:'Consulta à API institucional configurada. A resposta precisa publicar o código completo da emenda.'},
  'simec-fnde':{title:'Educação — SIMEC / FNDE',description:'Consulta à API institucional configurada. A resposta precisa publicar o código completo da emenda.'},
};
function paymentSummary(row:Unified) {
  if(row.paymentStatus==='Recursos remanejados'&&row.reallocations?.length)return {title:'Recursos remanejados',note:'Dotação zerada no SIOP. Há pedido de saneamento aprovado com destino a outra emenda.',color:'text-amber-700'};
  if(row.paymentStatus==='Pagamento registrado')return {title:'Há pagamento registrado',note:row.paid===0?'Há pagamento de restos a pagar; o valor pago do exercício abaixo é zero. Veja os detalhes.':'Pode ser parcial. Veja os valores e documentos nos detalhes.',color:'text-emerald-700'};
  if(row.budgetSituation)return {title:row.budgetSituation.title,note:row.budgetSituation.description,color:'text-amber-700'};
  if(row.paymentStatus==='Sem pagamento registrado na fonte')return {title:'Sem pagamento registrado',note:'O Portal informa zero pago no exercício e em restos a pagar nesta consulta.',color:'text-amber-700'};
  return {title:'Motivo não informado pela fonte',note:'Pagamento não confirmado nesta consulta. As fontes não forneceram uma situação que explique essa ausência.',color:'text-muted-foreground'};
}
function essentialOf(row:Unified,extra:Row[]=[]):Essential{
  const all=[...(row.rows||[]),...extra],base=row.essential||{rp:null,year:Number(row.amendment.slice(0,4)),amendment:row.amendment,budgetUnits:[],beneficiaries:[],commitments:[],liquidations:[],payments:[],totalPaid:row.paid,clientAttributedPaid:null,clientAttributionStatus:'Vínculo não recalculado'};
  return {...base,
    budgetUnits:[...new Set([...base.budgetUnits,...all.map(r=>r.budgetUnit||'').filter(Boolean)])],
    beneficiaries:[...new Set([...base.beneficiaries,...all.map(r=>r.beneficiary||'').filter(Boolean)])],
    commitments:[...new Set([...base.commitments,...all.map(r=>r.documentCode||'').filter(d=>/NE\d{6}$/i.test(d))])],
    liquidations:[...new Set([...(base.liquidations||[]),...all.filter(r=>/liquida/i.test(r.status)).map(r=>r.documentCode||'').filter(Boolean)])],
    payments:[...new Set([...base.payments,...all.map(r=>r.documentCode||'').filter(d=>/OB\d{6}$/i.test(d))])],
  };
}
function DetailSources({details,tenantId}:{tenantId:string;details:{row:Unified;rows:Row[];sources:Coverage[]}}){
  const rows=[...details.rows.map(r=>({...r,detail:[...new Set([details.row.rows.find(x=>x.source===r.source&&x.id===r.id)?.detail,r.detail].filter(Boolean))].join(' ')})),...details.row.rows.filter(x=>!details.rows.some(y=>y.source===x.source&&y.id===x.id))];
  return <div className="space-y-3">{['transparencia','siop','transferegov','parcerias','obrasgov',...details.sources.filter(s=>['investsus-fns','fnas','fnde','estruturasuas','simec-fnde'].includes(s.source)).map(s=>s.source),...rows.filter(r=>['estruturasuas','simec-fnde'].includes(r.source)).map(r=>r.source)].filter((source,index,all)=>all.indexOf(source)===index).map(source=>{
    const records=rows.filter(r=>r.source===source),coverage=details.sources.find(s=>s.source===source),purpose=sourcePurpose[source];
    return <details key={source} className="rounded-xl border p-4" open={source==='transparencia'}><summary className="cursor-pointer font-semibold">{purpose.title}<span className="ml-2 text-xs font-normal text-muted-foreground">{records.length ? `${records.length} registros de detalhe` : 'Sem registros exibidos'}</span></summary>
      <p className="my-3 text-sm text-muted-foreground">{purpose.description}</p>
      {coverage&&coverage.status!=='ok'&&<p className="text-sm text-amber-700">Não foi possível atualizar esta fonte: {coverage.message}. Os dados já obtidos na pesquisa permanecem visíveis.</p>}
      {!records.length&&<p className="text-sm">Nenhum registro desta fonte foi obtido para esta emenda. Isso não comprova ausência de pagamento.</p>}
      {records.map(r=><div key={`${r.source}:${r.id}`} className="mt-3 border-t pt-3 space-y-1 text-sm"><p><SourceStatus row={r}/>{r.date&&<span> · {r.date}</span>}</p>{r.beneficiary&&<p><span className="text-muted-foreground">Referência informada pela fonte: </span>{r.beneficiary}</p>}<p>{r.detail}</p>{(r.rp||r.budgetUnit)&&<p><strong>{r.rp||'RP não informado'}</strong> · Exercício {r.year} · Unidade orçamentária: {r.budgetUnit||'Não informada'}</p>}{r.documentCode&&source==='transparencia'&&<AmendmentDocumentView tenantId={tenantId} amendment={r.amendment} document={r.documentCode}/>}{r.amount!==null&&<p>{source==='siop'?'Valor orçamentário informado':source==='transferegov'?'Valor previsto neste registro':'Valor informado neste registro'}: {currency(r.amount)}</p>}</div>)}
      <a className="mt-3 inline-block text-xs underline" href={links[source]} target="_blank" rel="noreferrer">Sobre os dados do {labels[source]||source}</a>
    </details>;
  })}</div>;
}
export function AmendmentResultCard({row,disabled,onOpen}:{row:Unified;disabled:boolean;onOpen:()=>void}){
  const essential=essentialOf(row),summary=paymentSummary(row),beneficiaries=essential.beneficiaries;
  return <article role="button" tabIndex={disabled?-1:0} aria-label={`Ver detalhes da emenda ${row.amendment}`} onClick={()=>{if(!disabled)onOpen();}} onKeyDown={event=>{if(!disabled&&(event.key==='Enter'||event.key===' ')){event.preventDefault();onOpen();}}} className="cursor-pointer rounded-xl border bg-card p-4 shadow-sm outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><strong className="break-all text-base">{row.amendment}</strong>{essential.rp&&<span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{essential.rp}</span>}</div><Button variant="outline" size="sm" disabled={disabled} onClick={event=>{event.stopPropagation();onOpen();}}>Ver detalhes</Button></div>
    <p className="mt-3 text-sm"><span className="text-muted-foreground">Beneficiário: </span>{beneficiaries.length>1?`${beneficiaries.length} beneficiários`:beneficiaries[0]||'Não informado'}</p>
    <div className="mt-3 grid gap-3 border-t pt-3 sm:grid-cols-3"><p className={`text-sm font-semibold ${summary.color}`}>{summary.title}</p><p className="text-sm"><span className="block text-xs text-muted-foreground">Pago aos beneficiários</span><strong>{currency(row.paid)}</strong></p><p className="text-sm"><span className="block text-xs text-muted-foreground">Último pagamento</span><strong>{formatPaymentDate(row.lastPaymentDate||null)}</strong></p></div>
  </article>;
}
function AmendmentTableSkeleton(){return <div className="space-y-3" role="status" aria-label="Carregando emendas"><Skeleton className="h-24 w-full rounded-xl"/><div className="overflow-hidden rounded-xl border"><Skeleton className="h-12 w-full rounded-none"/>{Array.from({length:5},(_,index)=><div key={index} className="grid grid-cols-4 gap-4 border-t p-4"><Skeleton className="h-10"/><Skeleton className="h-10"/><Skeleton className="h-10"/><Skeleton className="h-10"/></div>)}</div><span className="sr-only">Consultando emendas individuais…</span></div>}
function DetailSkeleton(){return <div className="space-y-4" role="status" aria-label="Carregando detalhes da emenda"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({length:8},(_,index)=><Skeleton key={index} className="h-20 w-full"/>)}</div><Skeleton className="h-28 w-full"/><Skeleton className="h-40 w-full"/><span className="sr-only">Carregando documentos e destinações…</span></div>}
export function AmendmentsView({tenantId,defaultName,defaultAuthorCode=''}:{tenantId:string;defaultName:string;defaultAuthorCode?:string}) {
  const [state,setState]=useState<State|null>(null),[portalKey,setPortalKey]=useState(''),[siopToken,setSiopToken]=useState('');
  const [context,setContext]=useState<{name:string;terms:{id:number;start:string;end:string}[];years:number[];sourceUrl:string}|null>(null);
  const [voteSelection,setVoteSelection]=useState<{amendment:string;year:number}|null>(null);
  const [details,setDetails]=useState<{row:Unified;rows:Row[];financialFacts:FinancialFact[];sources:Coverage[];dossier?:Dossier;provenance?:{connectorRunId:string;payloadHash:string;source:string;url:string;rawId:string}[]}|null>(null);
  const detailsRequest=useRef(0);
  const programPeriodRequest=useRef(0);
  const programPeriod=useRef({start:'',end:''});
  const programMonitorSuccess=useRef('');
  const [programs,setPrograms]=useState<TransferProgram[]>([]);
  const [filter,setFilter]=useState({name:defaultName,year:new Date().getFullYear(),authorCode:defaultAuthorCode,all:false,source:'transferegov',page:1,onlyPaid:false});
  const activeFilter=useRef('');activeFilter.current=JSON.stringify({...filter,page:0});
  const [results,setResults]=useState<SearchResult|null>(null);
  const [consultedAt,setConsultedAt]=useState('');
  const [amendmentType,setAmendmentType]=useState('all'),[refreshVersion,setRefreshVersion]=useState(0);
  const [movementPage,setMovementPage]=useState(1);
  const [collectiveConflicts,setCollectiveConflicts]=useState<AmendmentConflict[]>([]);
  const [credentialSource,setCredentialSource]=useState<'transparencia'|'siop'|'transferegov'|'parcerias'|'obrasgov'|'investsus-fns'>('transparencia');
  const [siopMethod,setSiopMethod]=useState<'login'|'token'>('login');
  const [busy,setBusy]=useState(''),[configurationBusy,setConfigurationBusy]=useState<'save'|'sync'|''>(''),[error,setError]=useState('');
  const [siopCpf,setSiopCpf]=useState(''),[siopPassword,setSiopPassword]=useState(''),[clearSiopLogin,setClearSiopLogin]=useState(false);
  const [clearPortal,setClearPortal]=useState(false),[clearSiop,setClearSiop]=useState(false);
  const emptySector=():SectorDraft=>({token:'',endpoint:'',authMode:'bearer',headerName:'x-api-key',clear:false});
  const sectorFromSettings=(settings:Settings|null):Record<SectorKey,SectorDraft>=>Object.fromEntries((['investsus-fns'] as SectorKey[]).map(source=>[source,{...emptySector(),endpoint:settings?.sectorAccess?.[source]?.endpoint||'',authMode:settings?.sectorAccess?.[source]?.authMode||'bearer',headerName:settings?.sectorAccess?.[source]?.headerName||'x-api-key'}])) as Record<SectorKey,SectorDraft>;
  const [sectorDraft,setSectorDraft]=useState<Record<SectorKey,SectorDraft>>({'investsus-fns':emptySector()});
  function updateSector(source:SectorKey,patch:Partial<SectorDraft>){setSectorDraft(old=>({...old,[source]:{...old[source],...patch}}));}
  async function call(action:string,extra:Record<string,unknown>={}){
    const configurationAction=action==='save'||action==='sync';
    if(configurationAction)setConfigurationBusy(action);else setBusy(action);setError('');
    try{
      const response=await httpsCallable<unknown,State>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:action,clientRequestId:crypto.randomUUID(),...extra});
      setState(response.data);
      programMonitorSuccess.current=response.data.programMonitor?.successAt||programMonitorSuccess.current;
      if(action==='state'||action==='save')setSectorDraft(sectorFromSettings(response.data.settings));
      if(action==='save'){setPortalKey('');setSiopToken('');setSiopCpf('');setSiopPassword('');setClearSiopLogin(false);setClearPortal(false);setClearSiop(false);}
      return true;
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar.');return false;}finally{if(configurationAction)setConfigurationBusy('');else setBusy('');}
  }
  async function refreshProgramAlerts(periodStart:string,periodEnd:string,quiet=false){
    programPeriod.current={start:periodStart,end:periodEnd};
    const request=++programPeriodRequest.current;if(!quiet){setBusy('programAlerts');setError('');}
    const invoke=()=>httpsCallable<unknown,{programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]}>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'programAlerts',clientRequestId:crypto.randomUUID(),periodStart,periodEnd});
    try{let response;try{response=await invoke();}catch(error){if(!isDeadlineError(error))throw error;response=await invoke();}if(request===programPeriodRequest.current){setPrograms(response.data.programs);setState(current=>current?{...current,programsUf:response.data.programsUf,programNotifications:response.data.programNotifications}:current);}}
    catch(e){if(!quiet&&request===programPeriodRequest.current)setError(isDeadlineError(e)?'A atualização dos programas excedeu o tempo da fonte oficial. O snapshot anterior foi preservado; tente novamente.':e instanceof Error?e.message:'Não foi possível atualizar os alertas de programas.');}
    finally{if(!quiet&&request===programPeriodRequest.current)setBusy('');}
  }
  async function showDetails(row:Unified){
    const requestedFilter=activeFilter.current,request=++detailsRequest.current;
    setBusy('details');setError('');setDetails({row,rows:[],financialFacts:[],sources:[]});setVoteSelection(null);
    try{const r=await httpsCallable<unknown,{rows:Row[];financialFacts?:FinancialFact[];sources:Coverage[]}>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'unifiedDetails',clientRequestId:crypto.randomUUID(),filter,amendment:row.amendment});if(activeFilter.current===requestedFilter&&detailsRequest.current===request)setDetails({row,...r.data,financialFacts:r.data.financialFacts||[]});}
    catch(e){if(detailsRequest.current===request)setError(e instanceof Error?e.message:'Falha ao abrir documentos.');}finally{if(detailsRequest.current===request)setBusy('');}
  }
  async function search(page=1,year=filter.year){
    detailsRequest.current++;
    const requestedFilter=activeFilter.current;
    setBusy('search');setError('');setResults(null);setDetails(null);
    try {const r=await httpsCallable<unknown,SearchResult>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'unifiedSearch',clientRequestId:crypto.randomUUID(),filter:{year,page,onlyPaid:filter.onlyPaid}});if(activeFilter.current===requestedFilter){setResults(r.data);setConsultedAt(new Date().toLocaleString('pt-BR'));setFilter(f=>({...f,page}));}}
    catch(e){setError(e instanceof Error?e.message:'Falha na pesquisa.');}finally{setBusy('');}
  }
  useEffect(()=>{let active=true;setBusy('state');setError('');void (async()=>{
    const request=async(amendmentsAction:string,extra:Record<string,unknown>={})=>{const invoke=()=>httpsCallable<unknown,any>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction,clientRequestId:crypto.randomUUID(),...extra});try{return await invoke();}catch(error){if(amendmentsAction!=='programAlerts'||!isDeadlineError(error))throw error;return invoke();}};
    const [stateResult,programResult,contextResult]=await Promise.allSettled([request('state'),request('programAlerts'),request('context')]);
    if(!active)return;
    if(stateResult.status==='fulfilled'){
      const data=stateResult.value.data as State;setState(data);programMonitorSuccess.current=data.programMonitor?.successAt||'';setSectorDraft(sectorFromSettings(data.settings));
    }
    if(programResult.status==='fulfilled'){
      const data=programResult.value.data as {programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]};setPrograms(data.programs);setState(current=>current?{...current,programsUf:data.programsUf,programNotifications:data.programNotifications}:current);
    }
    if(contextResult.status==='fulfilled'){
      const data=contextResult.value.data as {name:string;terms:{id:number;start:string;end:string}[];years:number[];sourceUrl:string};setContext(data);const year=data.years[0];if(year)setFilter(current=>({...current,name:data.name,year}));
    }
    const failure=[stateResult,programResult,contextResult].find(result=>result.status==='rejected');
    if(failure?.status==='rejected')setError(failure.reason instanceof Error?failure.reason.message:'Não foi possível carregar todos os dados de emendas.');
    setBusy('');
  })();return()=>{active=false;};},[tenantId]);
  useEffect(()=>{if(context&&context.years.includes(filter.year))void search();},[context,filter.year,filter.onlyPaid]);
  useEffect(()=>{let active=true,loading=false;const timer=setInterval(async()=>{if(document.hidden||loading)return;loading=true;try{const r=await httpsCallable<unknown,State>(functions,'createPerson')({tenantId,action:'amendments',amendmentsAction:'state',clientRequestId:crypto.randomUUID()});if(active){const previous=programMonitorSuccess.current,next=r.data.programMonitor?.successAt||'';programMonitorSuccess.current=next||previous;setState(r.data);if(previous&&next&&previous!==next)void refreshProgramAlerts(programPeriod.current.start,programPeriod.current.end,true);}}catch{}finally{loading=false;}},60000);return()=>{active=false;clearInterval(timer);};},[tenantId]);

  useEffect(()=>{detailsRequest.current++;setResults(null);setDetails(null);setVoteSelection(null);},[filter.name,filter.year,filter.authorCode,filter.all,filter.source]);
  useEffect(()=>{detailsRequest.current++;setDetails(null);setVoteSelection(null);},[amendmentType]);
  const allConflicts=[...new Map([...(results?.conflicts||[]),...collectiveConflicts].map(conflict=>[conflict.id,conflict])).values()];
  const movementTotal=state?.notifications.length||0,movementPages=Math.max(1,Math.ceil(movementTotal/DEFAULT_PAGE_SIZE)),safeMovementPage=Math.min(movementPage,movementPages);
  const movementNotifications=(state?.notifications||[]).slice((safeMovementPage-1)*DEFAULT_PAGE_SIZE,safeMovementPage*DEFAULT_PAGE_SIZE);
  return <section className="space-y-5">
    <div><p className="eyebrow">Consulta de recursos públicos</p><h1 className="text-3xl font-black">Emendas</h1><p className="mt-2 text-sm text-muted-foreground">Consulte as emendas e a execução publicadas nas fontes oficiais, por exercício. Confira a origem, a data de atualização e a cobertura de cada consulta.</p></div>
    {error&&<p role="alert" className="rounded-xl border border-destructive p-4 text-destructive">{error}</p>}
    <article className="rounded-2xl border bg-card p-5 space-y-4"><h2 className="font-bold">Emendas de {context?.name||defaultName}</h2><p className="text-sm text-muted-foreground">Escolha o exercício e o tipo. Em “Todas”, as individuais aparecem primeiro, seguidas pelas emendas de bancada, comissão e relator vinculadas ao parlamentar.</p>
      {context&&<details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Ver mandatos e anos disponíveis</summary><p className="mt-2 text-sm">{context.terms.map(t=>`${t.id}ª legislatura: ${t.start.split('-').reverse().join('/')} a ${t.end.split('-').reverse().join('/')}`).join(' · ')}</p><a href={context.sourceUrl} className="text-xs underline" target="_blank" rel="noreferrer">Conferir histórico oficial</a></details>}
      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl"><label className="block">Ano do mandato<select className="block w-full rounded border bg-background p-2" disabled={!context?.years.length||!!busy} value={context?.years.includes(filter.year)?filter.year:''} onChange={e=>setFilter({...filter,year:Number(e.target.value),page:1})}><option value="" disabled>Selecione um ano disponível</option>{context?.years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
      <label className="block">Tipo de emenda<select className="block w-full rounded border bg-background p-2" disabled={!!busy} value={amendmentType} onChange={e=>setAmendmentType(e.target.value)}><option value="all">Todas</option><option value="RP3">Comissão — RP3</option><option value="RP5">Relator — RP5</option><option value="RP6">Individuais — RP6</option><option value="RP7">Bancada — RP7</option><option value="RP8">Comissão mista permanente — RP8</option></select></label></div>
      <label className="block max-w-sm text-sm font-medium">Pagamentos<select className="mt-1 block w-full rounded border bg-background p-2" value={filter.onlyPaid?'paid':'all'} onChange={e=>setFilter(f=>({...f,onlyPaid:e.target.value==='paid',page:1}))}><option value="all">Todas as emendas</option><option value="paid">Somente com pagamentos registrados</option></select></label>
      <p className="text-xs text-muted-foreground">Pagamentos mais recentes primeiro. A data é a do documento oficial de pagamento mais recente; estornos e cancelamentos não contam como novos pagamentos.</p>
      {context&&!context.years.length&&<p>Nenhum exercício publicado da LOA coincide com o histórico parlamentar disponível.</p>}
      <Button disabled={!!busy||!!configurationBusy||!context?.years.includes(filter.year)} onClick={()=>void (async()=>{if(await call('sync')){await search();setRefreshVersion(v=>v+1);}})()}>{configurationBusy==='sync'&&<LoaderCircle className="animate-spin"/>}{configurationBusy==='sync'?'Atualizando…':'Atualizar emendas'}</Button>
      <Accordion>
      <AccordionItem value="amendment-results" className="rounded-xl border px-4">
      <AccordionTrigger className="text-base">Resultados das emendas</AccordionTrigger>
      <AccordionContent className="space-y-4">
      <AmendmentConflictsPanel conflicts={allConflicts}/>
      {(amendmentType==='all'||amendmentType==='RP6')&&<section aria-label="Emendas individuais" className="space-y-4"><h3 className="text-xl font-bold">Individuais</h3>
      {busy==='search'&&<AmendmentTableSkeleton/>}
      {results&&<>
        <div className="rounded-xl bg-muted/50 p-4"><p className="text-2xl font-bold">{results.cacheStatus==='miss'?'Coleta ainda não disponível':`${results.total} ${results.total===1?'emenda individual':'emendas individuais'} em ${filter.year}`}</p><p className="mt-1 text-sm text-muted-foreground">Valores publicados são destinados aos beneficiários; documentos e planos não são somados nem comprovam crédito em conta. Itens de orçamento e documentos estão nos detalhes.</p><p className="mt-2 text-xs text-muted-foreground">{results.generatedAt?`Atualizado em ${new Date(results.generatedAt).toLocaleString('pt-BR')}. `:'Sem coleta concluída. '}{results.lastSuccessAt?`Última coleta completa em ${new Date(results.lastSuccessAt).toLocaleString('pt-BR')}. `:''}{results.cacheAgeMs!==null?`Idade do cache: ${Math.floor(results.cacheAgeMs/60000)} min. `:''}Consulta local em {consultedAt}.</p></div>
        {(results.partial||results.stale||results.cacheStatus==='refreshing')&&<p role="status" className="rounded-xl border border-amber-300 p-3 text-sm text-amber-700">{results.cacheStatus==='miss'?results.message:results.cacheStatus==='refreshing'?'Atualização em andamento; resultado anterior preservado.':results.stale?'Cache vencido; resultado anterior preservado.': 'Cobertura parcial; fontes indisponíveis não significam ausência de dados.'}</p>}
        {results.sources.filter(s=>s.status!=='ok').map(s=><p key={s.source} className="text-sm text-amber-700">{labels[s.source]}: {s.message}</p>)}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{results.rows.map(row=><AmendmentResultCard key={row.id} row={row} disabled={!!busy} onOpen={()=>void showDetails(row)}/>)}</div>
        <p className="text-xs text-muted-foreground">“Pagamento não informado” não significa “não paga”. Um pagamento registrado pode ser parcial ou de restos a pagar; não confirma o crédito na conta do beneficiário. Os valores das três fontes não são somados.</p>
        {!results.rows.length&&results.cacheStatus!=='miss'&&<p>Nenhuma emenda no último snapshot. Fontes pendentes podem conter outros registros.</p>}
        <ListPagination page={results.page} pageSize={20} total={results.total} label="emendas individuais" disabled={!!busy} onPageChange={page=>void search(page)}/>
      </>}
      </section>}
      {context?.years.includes(filter.year)&&<CollectiveAmendmentsView key={`${tenantId}:${filter.year}`} tenantId={tenantId} year={filter.year} name={context.name} type={amendmentType} onlyPaid={filter.onlyPaid} refreshVersion={refreshVersion} onConflicts={setCollectiveConflicts}/>}
      </AccordionContent>
      </AccordionItem>
      </Accordion>
    </article>
    <TransferProgramsView tenantId={tenantId} uf={state?.programsUf||''} monitor={state?.programMonitor||null} programs={programs} notifications={state?.programNotifications||[]} loading={busy==='programAlerts'} markingRead={busy==='readProgram'} onRead={id=>{void call('readProgram',{id});}} onPeriodChange={(start,end)=>{void refreshProgramAlerts(start,end);}}/>
    <article className="rounded-2xl border bg-card px-5"><Accordion><AccordionItem value="movement-alerts" className="border-0"><AccordionTrigger className="py-5 text-base">Alertas de movimentação<span className="ml-2 text-sm font-normal text-muted-foreground">{movementTotal}</span></AccordionTrigger><AccordionContent className="pb-5"><p className="text-sm text-muted-foreground">Novidades e alterações nas emendas monitoradas. A primeira consulta forma a linha de base e não gera alertas retroativos.</p>{busy==='state'&&!state?<div className="space-y-3 py-4" role="status">{Array.from({length:4},(_,index)=><div key={index} className="space-y-2 rounded-xl border bg-card p-4"><Skeleton className="h-5 w-1/2"/><Skeleton className="h-4 w-3/4"/></div>)}<span className="sr-only">Carregando alertas de movimentação…</span></div>:<>{!movementTotal&&<p className="py-4 text-sm">Nenhuma novidade desde a consulta inicial.</p>}<div className="mt-3 space-y-2">{movementNotifications.map(n=><div key={n.id} className="rounded-xl border bg-card p-4 transition-[background-color,box-shadow] duration-150 hover:bg-muted/40 hover:shadow-sm"><strong>{n.title}{n.read?' · lido':''}</strong><p className="text-sm">{labels[n.row.source]} · {n.row.amendment} · {n.row.beneficiary}</p><p className="text-sm"><SourceStatus row={n.row}/></p><p className="text-xs">Detectado em {new Date(n.createdAt).toLocaleString('pt-BR')}</p>{!n.read&&<Button size="sm" variant="ghost" disabled={!!busy} onClick={()=>call('read',{id:n.id})}>{busy==='read'&&<LoaderCircle className="animate-spin"/>}Marcar como lido</Button>}</div>)}</div><ListPagination page={safeMovementPage} total={movementTotal} label="alertas" disabled={!!busy} onPageChange={setMovementPage}/></>}</AccordionContent></AccordionItem></Accordion></article>
    <Dialog open={!!details} onOpenChange={open=>{if(!open){detailsRequest.current++;setDetails(null);setVoteSelection(null);}}}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">
      {details&&<><DialogHeader><DialogTitle>Emenda {details.row.amendment}</DialogTitle><DialogDescription>Informações reunidas por código oficial. Consulte a cobertura e os documentos de cada fonte.</DialogDescription></DialogHeader>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className={`font-semibold ${paymentSummary(details.row).color}`}>{paymentSummary(details.row).title}</p>
      <p className="text-sm text-muted-foreground">{paymentSummary(details.row).note}</p>
      
      <div className="grid gap-3 md:grid-cols-3">{[{title:'Empenhado',value:details.row.committed,note:'Valor comprometido no orçamento.'},{title:'Liquidado',value:details.row.settled,note:'Despesa verificada para pagamento.'},{title:`Pago em ${filter.year}`,value:details.row.paid,note:'Valor de pagamento registrado no exercício.'}].map(v=><div key={v.title} className="rounded-xl bg-muted/50 p-4"><p className="text-sm">{v.title}</p><p className="my-1 text-xl font-bold">{currency(v.value)}</p><p className="text-xs text-muted-foreground">{v.note}</p></div>)}</div>
      {(()=>{const e=essentialOf(details.row,details.rows);return <section className="rounded-xl border p-4 space-y-3"><h3 className="font-bold">Dados essenciais da emenda</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><p><span className="block text-xs text-muted-foreground">Qual RP?</span><strong>{e.rp||'Não informado'}</strong></p><p><span className="block text-xs text-muted-foreground">Exercício</span><strong>{e.year}</strong></p><p><span className="block text-xs text-muted-foreground">Emenda</span><strong>{e.amendment}</strong></p><p><span className="block text-xs text-muted-foreground">Unidade orçamentária</span><strong>{e.budgetUnits.join(', ')||'Não informada'}</strong></p><p className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Beneficiário</span><strong>{e.beneficiaries.join(', ')||'Não informado'}</strong></p><p><span className="block text-xs text-muted-foreground">Nº Empenho</span><strong>{e.commitments.join(', ')||'Não publicado nesta consulta'}</strong></p><p><span className="block text-xs text-muted-foreground">Nº Liquidação</span><strong>{e.liquidations.join(', ')||'Não publicada nesta consulta'}</strong></p><p><span className="block text-xs text-muted-foreground">Nº Pagamento</span><strong>{e.payments.join(', ')||'Não publicado nesta consulta'}</strong></p>{e.clientAttributedPaid!==null&&e.clientAttributedPaid!==e.totalPaid&&<p className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Valor atribuído a {context?.name||defaultName}</span><strong>{currency(e.clientAttributedPaid)}</strong><span className="block text-xs text-muted-foreground">{e.clientAttributionStatus}</span></p>}</div></section>;})()}
      {details.row.reallocations?.length&&<div className="rounded-xl border p-4 text-sm space-y-2"><p className="font-semibold">Remanejamento confirmado no SIOP</p><p>A dotação atual, o valor indicado a beneficiários e o empenhado estão zerados no SIOP. O histórico registra:</p>{details.row.reallocations.map(r=><p key={r.requestId}>Pedido {r.requestId} · Saneamento aprovado em {r.date.split('-').reverse().join('/')} · Destino: {r.destinations.join(', ')}.</p>)}<p className="text-muted-foreground">A aprovação é do pedido de remanejamento; não comprova pagamento na emenda de destino.</p></div>}
      {!!details.financialFacts.length&&<section className="rounded-xl border p-4 space-y-3"><div><h3 className="font-bold">Documentos financeiros reconciliados</h3><p className="text-sm text-muted-foreground">Cada documento aparece uma única vez pela chave exercício + UG + gestão + tipo + número. As fontes de evidência permanecem identificadas.</p></div>{details.financialFacts.map(f=><div key={f.factId} className="border-t pt-3 text-sm"><p className="font-semibold">{f.phase==='COMMITMENT'?'Empenho':f.phase==='LIQUIDATION'?'Liquidação':f.phase==='PAYMENT'?'Pagamento':'Documento'} · {f.documentCode}</p><p>UG {f.managementUnit} · Gestão {f.management} · Exercício {f.year}</p><p className="text-muted-foreground">Fontes: {f.sources.map(s=>labels[s]||s).join(' · ')}</p>{f.amountConflict?<p className="text-amber-700">As fontes publicaram valores diferentes; nenhum total foi escolhido automaticamente.</p>:f.amount!==null&&<p>Valor do documento: {currency(f.amount)}</p>}<details className="mt-2"><summary className="cursor-pointer underline">Ver registros de origem</summary>{f.sourceRecords.map(r=><p key={`${r.source}:${r.sourceRecordId}`} className="break-all text-xs">{labels[r.source]||r.source} · {r.sourceRecordId} · {currency(r.amount)}</p>)}</details></div>)}</section>}
      <p className="text-xs text-muted-foreground">Valores do Portal da Transparência obtidos na pesquisa. São etapas da execução da mesma emenda: não devem ser somados. “Não informado” indica falta de um valor consolidado confirmado, não valor zero. Restos a pagar aparecem nos registros abaixo.</p>
      {busy==='details'?<DetailSkeleton/>:<><div className="rounded-xl border p-4"><h3 className="font-bold">Datas dos pagamentos oficiais</h3><p className="mt-1">Último pagamento: <strong>{formatPaymentDate(details.row.lastPaymentDate)}</strong></p><p className="mt-1 text-sm">{details.row.paymentDates?.length?details.row.paymentDates.map(formatPaymentDate).join(' · '):'Nenhuma data de pagamento confirmada nesta consulta.'}</p><p className="mt-2 text-xs text-muted-foreground">{details.row.paymentDateMessage||'Documentos de pagamento do Portal da Transparência. Não inclui datas de empenho, liquidação, consulta ou estorno.'}</p></div><DetailSources details={details} tenantId={tenantId}/></>}
      {details.dossier&&<AmendmentDossierView dossier={details.dossier} provenance={details.provenance} tenantId={tenantId} year={filter.year} amendment={details.row.amendment}/>}
      <Button variant="outline" onClick={()=>setVoteSelection({amendment:details.row.amendment,year:filter.year})}>Consultar vínculo com votações</Button>
      {voteSelection&&<AmendmentVotesPanel tenantId={tenantId} {...voteSelection} onClose={()=>setVoteSelection(null)}/>}
      </>}
      </DialogContent>
    </Dialog>
    <details className="rounded-2xl border bg-card p-5 space-y-4"><summary className="cursor-pointer font-bold">Configurações de acesso</summary>
      <div className="grid gap-4 md:grid-cols-3">
        <p className="text-sm md:col-span-3">Parlamentar: <strong>{context?.name||defaultName}</strong>. A identidade e o código do autor são conferidos no servidor a partir do cadastro deste cliente.</p>
        <label className="text-sm">Fonte para configurar<select className="block w-full rounded border bg-background p-2" value={credentialSource} onChange={e=>setCredentialSource(e.target.value as typeof credentialSource)}><option value="transparencia">Portal da Transparência</option><option value="siop">SIOP</option><option value="transferegov">Transferegov — especiais</option><option value="parcerias">Transferegov — parcerias</option><option value="obrasgov">Obrasgov</option><option value="investsus-fns">InvestSUS / FNS</option></select></label>
        <p className="text-xs text-muted-foreground md:col-span-3">FNAS e FNDE ainda não oferecem contrato de API de emendas confirmado para este produto. Seus painéis oficiais podem ser consultados pelos links na cobertura da emenda.</p>
        {credentialSource==='transparencia'&&<label className="text-sm md:col-span-2">Chave do Portal da Transparência<Input type="password" autoComplete="new-password" value={portalKey} onChange={e=>setPortalKey(e.target.value)} placeholder={state?.settings?.portalKeyStored?savedCredentialMask:'Informe a chave'}/><a className="underline" href="https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email" target="_blank" rel="noreferrer">Obter chave oficial</a><span className="block"><input type="checkbox" checked={clearPortal} onChange={e=>setClearPortal(e.target.checked)}/> Remover chave salva</span></label>}
        {credentialSource==='siop'&&<div className="space-y-2 text-sm md:col-span-2"><label className="block">Forma de acesso SIOP<select className="block w-full rounded border bg-background p-2" value={siopMethod} onChange={e=>setSiopMethod(e.target.value as typeof siopMethod)}><option value="login">CPF e senha</option><option value="token">Token manual</option></select></label>{siopMethod==='login'?<><p>{state?.settings?.siopLoginStored?'CPF e senha salvos — os pontos representam os dados protegidos. Deixe os campos sem editar para manter.':'Informe o acesso autorizado ao SIOP.'}</p><label className="block">CPF SIOP<Input type="password" autoComplete="off" inputMode="numeric" value={siopCpf} onChange={e=>setSiopCpf(e.target.value)} placeholder={state?.settings?.siopLoginStored?savedCredentialMask:'Informe o CPF autorizado'}/></label><label className="block">Senha SIOP<Input type="password" autoComplete="new-password" value={siopPassword} onChange={e=>setSiopPassword(e.target.value)} placeholder={state?.settings?.siopLoginStored?savedCredentialMask:'Informe a senha'}/></label><p className="text-xs text-muted-foreground">O servidor obtém um novo token a cada consulta. CPF e senha salvos têm preferência sobre o token manual.</p><label><input type="checkbox" checked={clearSiopLogin} onChange={e=>setClearSiopLogin(e.target.checked)}/> Remover CPF e senha salvos</label></>:<label className="block">Token SIOP manual<Input type="password" autoComplete="new-password" value={siopToken} onChange={e=>setSiopToken(e.target.value)} placeholder={state?.settings?.siopTokenStored?savedCredentialMask:'Informe o token autorizado'}/><span className="block text-xs text-muted-foreground">Se houver CPF e senha salvos, remova-os para usar o token.</span><span className="block"><input type="checkbox" checked={clearSiopLogin} onChange={e=>setClearSiopLogin(e.target.checked)}/> Remover CPF e senha salvos</span><span className="block"><input type="checkbox" checked={clearSiop} onChange={e=>setClearSiop(e.target.checked)}/> Remover token salvo</span></label>}</div>}
        {['transferegov','parcerias','obrasgov'].includes(credentialSource)&&<p className="text-sm md:col-span-2">Esta fonte usa uma API pública e não exige credenciais para a consulta disponível.</p>}
        {credentialSource==='investsus-fns'&&(()=>{const source=credentialSource,draft=sectorDraft[source],saved=state?.settings?.sectorAccess?.[source];return <div className="space-y-2 text-sm md:col-span-2"><p>Informe um token de acesso SCPA autorizado para a API oficial do InvestSUS. Não informe a senha do Gov.br.</p><label className="block">Token de acesso<Input type="password" autoComplete="new-password" value={draft.token} onChange={e=>updateSector(source,{token:e.target.value})} placeholder={saved?.tokenStored?savedCredentialMask:'Informe o token autorizado'}/></label><label className="block"><input type="checkbox" checked={draft.clear} onChange={e=>updateSector(source,{clear:e.target.checked})}/> Remover acesso salvo desta fonte</label><p className="text-xs text-muted-foreground">A consulta exige CNPJ de beneficiário publicado no SIOP e vínculo exato com o código da emenda.</p></div>;})()}
      </div>
      <p className="text-xs text-muted-foreground">Credenciais criptografadas no servidor, separadas por cliente. As APIs públicas do Transferegov e do Obrasgov não exigem chave. Emendas coletivas podem exigir identificação adicional do apoiador.</p>
      <p className="text-xs text-muted-foreground">Depois de salvar os acessos, o sistema monitora automaticamente, a cada hora, todos os anos disponíveis dos mandatos deste parlamentar.</p>
      <div className="flex flex-wrap gap-3"><Button disabled={!!configurationBusy} onClick={()=>call('save',{version:state?.settings?.version||'',values:{portalKey,siopToken,siopCpf,siopPassword,sectorAccess:sectorDraft,clear_siopLogin:clearSiopLogin,clear_portalKey:clearPortal,clear_siopToken:clearSiop}})}>{configurationBusy==='save'&&<LoaderCircle className="animate-spin"/>}Salvar configuração</Button><Button variant="outline" disabled={!!configurationBusy||!state?.settings} onClick={()=>void (async()=>{await call('sync');await refreshProgramAlerts(programPeriod.current.start,programPeriod.current.end);})()}>{configurationBusy==='sync'&&<LoaderCircle className="animate-spin"/>}{configurationBusy==='sync'?'Consultando as fontes…':'Consultar agora'}</Button></div>
      <p className="text-xs text-muted-foreground">A baseline de programas independe destas configurações: ao abrir o painel, a plataforma consulta automaticamente todos os programas da UF que estiverem abertos, inclusive os próximos do prazo. Programas futuros e encerrados não entram na baseline. Alertas são gerados nas consultas seguintes, somente para novidades ou alterações. As fontes podem publicar dados com atraso.</p>
    </details>
  </section>;
}
