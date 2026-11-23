'use client';
import {recoverRuntimeAuthenticationMessage,runtimeRecoveryNotice} from './amendment-runtime-recovery';
import { useEffect, useMemo, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions, firebaseApp, useFunctionsEmulator } from '@/lib/firebase';
import {localFnsValidationEnabled} from '@/lib/fns-local-validation.mjs';
import {FnsLocalValidationView} from './fns-local-validation-view';
import { AmendmentDocumentView } from './amendment-document-view';
import {AmendmentClientCache, amendmentCacheKey} from './amendment-client-cache';
import {AmendmentDetailList} from './amendment-detail-pagination';
import {AmendmentRawPayloads} from './amendment-raw-payloads';
import {formatCnpjInText} from '@/lib/format-cnpj';
import {formatAmendmentMoneyText} from '@/lib/format-amendment-money';
import {AmendmentDetailNavigation, DetailNavigationGroup, DetailTarget} from './amendment-detail-navigation';
import {AmendmentBreadcrumb,nextAmendmentTrail} from './amendment-breadcrumb';
import {SiopRecordIdTooltip} from './amendment-siop-record-tooltip';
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
import './amendment-report.css';
import {AmendmentReportHierarchy,AmendmentReportObservations} from './amendment-report-hierarchy';
import type {ReportObservation} from './amendment-report-projection';
import {AmendmentReportAutocomplete} from './amendment-report-autocomplete';
import {emptyReportFilters,filterAmendmentReportPage} from './amendment-report-filters';
import {AmendmentCardProgram} from './amendment-card-program';
import {AmendmentProgramFilter} from './amendment-program-filter';
import type {AmendmentProgramIdentity} from '@/lib/amendment-program';
import { DEFAULT_PAGE_SIZE, ListPagination } from '@/components/list-pagination';
import { amendmentSourceStatus } from '@/lib/amendment-status';
import {AmendmentConflictsPanel, AmendmentConflict} from './amendment-conflicts-panel';
import {AmendmentFinancialSummary,type AmendmentFinancialProjection} from './amendment-financial-summary';
import {ProgramNotification,TransferProgram,TransferProgramsView} from './transfer-programs-view';
type Row=ReportObservation&{id:string;source:string;amendment:string;beneficiary:string;status:string;date:string;amount:number|null;detail:string;payment:boolean;year?:number;rp?:string;budgetUnit?:string;actionCode?:string;documentCode?:string;budgetProgramCode?:string;budgetProgramName?:string;officialClassification?:boolean};
type Essential={rp:string|null;year:number;amendment:string;budgetUnits:string[];beneficiaries:string[];commitments:string[];liquidations:string[];payments:string[];totalPaid:number|null;clientAttributedPaid:number|null;clientAttributionStatus:string};
type Unified={programIdentities?:AmendmentProgramIdentity[];lastPaymentDate?:string|null;paymentDates?:string[];paymentDateStatus?:string;paymentDateMessage?:string;paymentDateCheckedAt?:string;id:string;amendment:string;rows:Row[];paymentStatus:string;budgetSituation?:{title:string;description:string};reallocations?:{requestId:string;date:string;destinations:string[]}[];paid:number|null;committed:number|null;settled:number|null;financial?:AmendmentFinancialProjection;essential:Essential;conflicts:AmendmentConflict[]};
type FinancialFact={factId:string;key:string;year:number;managementUnit:string;management:string;documentType:string;documentNumber:string;documentCode:string;phase:'COMMITMENT'|'LIQUIDATION'|'PAYMENT'|'OTHER';sources:string[];sourceRecords:{source:string;sourceRecordId:string;amount:number|null}[];amount:number|null;amountConflict:boolean};
type SourceFailure={code:string;reason:'not_linked'|'unauthorized'|'unavailable'|'contract'|'deferred';failureCode:string;message:string;failureId:string};
type Coverage={source:string;status:string;message:string;checkedAt?:string|null;successAt?:string|null;sourcePublishedAt?:string|null;failedTargets?:SourceFailure[];deferredTargets?:SourceFailure[];connectorRunId?:string|null;operationId?:string|null;retryAfterAt?:string|null};
type AmendmentDetails={row:Unified;rows:Row[];financial?:AmendmentFinancialProjection;financialFacts:FinancialFact[];sources:Coverage[];dossier?:Dossier;provenance?:{connectorRunId:string;payloadHash:string;source:string;url:string;rawId:string}[]};
type SearchResult={scope?:string;programFilterVersion:number;programKey:string;programCatalogAvailable:boolean;rows:Unified[];page:number;hasMore:boolean;total:number;partial:boolean;sources:Coverage[];conflictCount:number;conflicts:AmendmentConflict[];cacheStatus:'miss'|'fresh'|'stale'|'partial'|'refreshing';stale:boolean;cacheAgeMs:number|null;generatedAt:number|null;lastAttemptAt:number|null;lastSuccessAt:number|null;nextScheduledRefreshAt:number|null;contentHash:string|null;schemaVersion:number;message?:string};
type DetailDocument={key:string;code:string;fact?:FinancialFact;row?:Row};
const currency=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const sameBeneficiary=(left:string,right:string)=>{const a=left.replace(/\D/g,''),b=right.replace(/\D/g,'');return a.length===14&&b.length===14?a===b:left.trim().toLocaleLowerCase('pt-BR')===right.trim().toLocaleLowerCase('pt-BR');};
function detailDocuments(facts:FinancialFact[],rows:Row[]):DetailDocument[]{
  const documents:DetailDocument[]=facts.map(fact=>({key:fact.factId,code:fact.documentCode,fact}));
  for(const row of rows){if(!row.documentCode||documents.some(document=>document.code===row.documentCode))continue;documents.push({key:`${row.source}:${row.documentCode}`,code:row.documentCode,row});}
  return documents;
}
const savedCredentialMask='••••••••••••';
type Settings={sourceMode?:'public'|'enriched';portalKeyStored?:boolean;siopTokenStored?:boolean;siopLoginStored?:boolean;version?:string};
type State={programsUf:string;programMonitor:{status:string;count:number;message:string;checkedAt?:string;successAt?:string}|null;settings:Settings|null;sources:{source:string;status:string;message:string;checkedAt?:string;successAt?:string;rows?:Row[]}[];notifications:{id:string;title:string;read:boolean;createdAt:string;row:Row}[];programNotifications:ProgramNotification[]};
const labels:Record<string,string>={'impedimentos-publicos':'Planejamento — relatório histórico de impedimentos',coletivas:'Emendas coletivas — vínculos oficiais','siop-historico':'SIOP — histórico e situação',transferegov:'Transferegov — transferências especiais',parcerias:'Transferegov — gestão de parcerias',obrasgov:'Obrasgov — projetos e execução física','investsus-fns':'FNS — portal público',fnas:'FNAS',fnde:'FNDE',estruturasuas:'EstruturaSUAS (legado)','simec-fnde':'SIMEC / FNDE (legado)',transparencia:'Portal da Transparência',siop:'SIOP — orçamento impositivo'};
const links:Record<string,string>={transferegov:'https://api-publica.transferegov.gestao.gov.br/especiais/docs',parcerias:'https://api-publica.transferegov.gestao.gov.br/parcerias/docs',obrasgov:'https://api-publica.obrasgov.gestao.gov.br/obras/docs','investsus-fns':'https://consultafns.saude.gov.br/#/proposta',fnas:'https://paineis.mds.gov.br/public/extensions/RFF/RFF.html',fnde:'https://www.gov.br/fnde/pt-br/acesso-a-informacao/dados-abertos',estruturasuas:'https://fnas.mds.gov.br/emendas-e-pleitos/','simec-fnde':'https://www.gov.br/fnde/pt-br/assuntos/sistemas/simec',transparencia:'https://portaldatransparencia.gov.br/emendas',siop:'https://www1.siop.planejamento.gov.br/siopdoc/doku.php/api:impositivo'};
function isDeadlineError(error:unknown){const value=error as {code?:unknown;message?:unknown}|null;return String(value?.code||'').endsWith('/deadline-exceeded')||/deadline-exceeded/i.test(String(value?.message||''));}
function SourceStatus({row}:{row:Row}) {const status=amendmentSourceStatus(row);return <span><span className="text-muted-foreground">{status.label}: </span><strong>{status.value}</strong></span>;}
const sourcePurpose:Record<string,{title:string;description:string}>={
  'impedimentos-publicos':{title:'Relatório histórico de impedimentos',description:'Planejamento. Valores indicados e impedidos por beneficiário na posição datada do relatório. Não confirma a situação atual nem a causa de ausência de pagamento.'},
  transparencia:{title:'Pagamentos e execução',description:'Portal da Transparência. Mostra os valores de execução e os documentos publicados para esta emenda.'},
  siop:{title:'Orçamento e destinações',description:'SIOP. Uma emenda pode ter vários itens de orçamento e beneficiários. Esses registros são partes da mesma emenda e não comprovam pagamento.'},
  transferegov:{title:'Planos de transferência especial',description:'Transferegov. Uma emenda pode financiar mais de um plano. O valor do plano não é um valor pago.'},
  parcerias:{title:'Propostas e instrumentos de parcerias',description:'Transferegov. A distribuição do recurso vincula oficialmente a emenda à proposta; proposta e instrumento são etapas diferentes.'},
  obrasgov:{title:'Projetos e execução física',description:'Obrasgov. Projetos só aparecem quando a UG e a NE coincidem com um empenho da emenda. O percentual publicado se refere ao projeto.'},
  'investsus-fns':{title:'Saúde — FNS público',description:'Propostas FAF coletadas no portal público por exercício e município do CNPJ indicado em fonte oficial. O vínculo exige emenda completa e CNPJ idênticos. Cobertura parcial; valores agregados não confirmam pagamento da emenda.'},
  fnas:{title:'Assistência social — FNAS',description:'Sem contrato oficial de API de emendas confirmado. O painel público de repasses não é consultado automaticamente.'},
  fnde:{title:'Educação — FNDE',description:'Sem contrato oficial de API de emendas confirmado. Nenhum registro educacional é consultado automaticamente.'},
  estruturasuas:{title:'Assistência social — EstruturaSUAS',description:'Consulta à API institucional configurada. A resposta precisa publicar o código completo da emenda.'},
  'simec-fnde':{title:'Educação — SIMEC / FNDE',description:'Consulta à API institucional configurada. A resposta precisa publicar o código completo da emenda.'},
};
export function SourceCoverageNotice({coverage}:{coverage:Coverage}){
  const failures=coverage.failedTargets||[],deferred=coverage.deferredTargets||[];
  return <details className="rounded-xl border border-border p-3 text-sm text-[var(--amendment-warning)]"><summary className="cursor-pointer font-semibold">{labels[coverage.source]||coverage.source}: {coverage.message}</summary>
    {deferred.length>0&&<div className="mt-3 space-y-2"><p>{deferred.length} consulta{deferred.length===1?'':'s'} pendente{deferred.length===1?'':'s'} e retomável{deferred.length===1?'':'is'}:</p><ul className="list-disc space-y-2 pl-5">{deferred.map(item=><li key={item.failureId}><strong>Emenda {item.code}</strong> · {item.message}<span className="block font-mono text-xs text-muted-foreground">Código {item.failureCode} · continuação {item.failureId}</span></li>)}</ul></div>}
    {failures.length>0&&<div className="mt-3 space-y-2"><p>{failures.length} falha{failures.length===1?'':'s'} rastreável{failures.length===1?'':'is'} nesta tentativa:</p><ul className="list-disc space-y-2 pl-5">{failures.map(failure=><li key={failure.failureId}><strong>Emenda {failure.code}</strong> · {failure.message}<span className="block font-mono text-xs text-muted-foreground">Código {failure.failureCode} · falha {failure.failureId}</span></li>)}</ul></div>}
    <div className="mt-3 space-y-1 text-xs text-muted-foreground">{coverage.connectorRunId&&<p>Execução do conector: <span className="font-mono break-all">{coverage.connectorRunId}</span></p>}{coverage.operationId&&<p>Operação observável: <span className="font-mono break-all">{coverage.operationId}</span></p>}{coverage.retryAfterAt&&<p>Nova tentativa permitida após {new Date(coverage.retryAfterAt).toLocaleString('pt-BR')}.</p>}</div>
  </details>;
}
function paymentSummary(row:Unified) {
  if(row.paymentStatus==='Recursos remanejados'&&row.reallocations?.length)return {title:'Recursos remanejados',note:'Dotação zerada no SIOP. Há pedido de saneamento aprovado com destino a outra emenda.',color:'text-[var(--amendment-warning)]'};
  if(row.paymentStatus==='Pagamento registrado')return {title:'Há pagamento registrado',note:'O total Pago inclui o exercício e restos a pagar pagos. Veja a decomposição e os documentos nos detalhes.',color:'text-[var(--amendment-success)]'};
  if(row.budgetSituation)return {title:row.budgetSituation.title,note:row.budgetSituation.description,color:'text-[var(--amendment-warning)]'};
  if(row.paymentStatus==='Sem pagamento registrado na fonte')return {title:'Sem pagamento registrado',note:'O Portal informa zero pago no exercício e em restos a pagar nesta consulta.',color:'text-[var(--amendment-warning)]'};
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
export function commitmentNumberLabel(commitments:readonly string[],committed:number|null,loading:boolean,portalStatus?:string){
  if(commitments.length)return commitments.join(', ');
  if(loading)return 'Consultando documentos oficiais…';
  if(!portalStatus||portalStatus!=='ok')return 'Documentos do Portal indisponíveis nesta consulta.';
  if(committed!==null&&committed>0)return 'Valor empenhado informado, mas a NE não foi localizada nos documentos desta consulta.';
  return 'Não publicado nesta consulta';
}
function DetailSources({details,tenantId,onSelectBeneficiary,onSelectRecord,cache}:{tenantId:string;details:{row:Unified;rows:Row[];sources:Coverage[]};onSelectBeneficiary:(cnpj:string,name:string,documentCode:string)=>void;onSelectRecord:(source:string,id:string)=>void;cache:AmendmentClientCache}){
  const rows=[...details.rows.map(r=>({...r,detail:[...new Set([details.row.rows.find(x=>x.source===r.source&&x.id===r.id)?.detail,r.detail].filter(Boolean))].join(' ')})),...details.row.rows.filter(x=>!details.rows.some(y=>y.source===x.source&&y.id===x.id))];
  return <div className="space-y-3">{['transparencia','siop','transferegov','parcerias','impedimentos-publicos','obrasgov',...details.sources.filter(s=>['investsus-fns','fnas','fnde','estruturasuas','simec-fnde'].includes(s.source)).map(s=>s.source),...rows.filter(r=>['estruturasuas','simec-fnde'].includes(r.source)).map(r=>r.source)].filter((source,index,all)=>all.indexOf(source)===index).map(source=>{
    const records=rows.filter(r=>r.source===source),coverage=details.sources.find(s=>s.source===source),purpose=sourcePurpose[source];
    return <details key={source} className="rounded-xl border p-4" open={source==='transparencia'}><summary className="cursor-pointer font-semibold">{purpose.title}<span className="ml-2 text-xs font-normal text-muted-foreground">{records.length ? `${records.length} registros de detalhe` : 'Sem registros exibidos'}</span></summary>
      <p className="my-3 text-sm text-muted-foreground">{purpose.description}</p>
      {coverage&&coverage.status!=='ok'&&<SourceCoverageNotice coverage={coverage}/>}
      {!records.length&&<p className="text-sm">Nenhum registro desta fonte foi obtido para esta emenda. Isso não comprova ausência de pagamento.</p>}
      <AmendmentDetailList items={records} label="registros da fonte" render={r=><div key={JSON.stringify(r)} className="mt-3 border-t pt-3 space-y-1 text-sm"><p><SourceStatus row={r}/>{r.date&&<span> · {r.date}</span>}</p><p>Registro de origem: <button type="button" className="break-all text-primary underline" onClick={()=>onSelectRecord(r.source,r.id)}>{r.id}</button>{r.source==='siop'&&<SiopRecordIdTooltip id={r.id}/>}</p>{r.beneficiary&&<p><span className="text-muted-foreground">Referência informada pela fonte: </span><button type="button" className="text-left text-primary underline" onClick={()=>onSelectBeneficiary('',r.beneficiary,r.documentCode||'')}>{formatCnpjInText(r.beneficiary)}</button></p>}<p>{formatAmendmentMoneyText(r.detail)}</p>{(r.rp||r.budgetUnit)&&<p><strong>{r.rp||'RP não informado'}</strong> · Exercício {r.year} · Unidade orçamentária: {r.budgetUnit||'Não informada'}</p>}{r.documentCode&&source==='transparencia'&&<AmendmentDocumentView tenantId={tenantId} amendment={r.amendment} document={r.documentCode} onSelectBeneficiary={onSelectBeneficiary} cache={cache}/>}{r.amount!==null&&<p>{source==='siop'?'Valor orçamentário informado':source==='transferegov'?'Valor previsto neste registro':'Valor informado neste registro'}: {currency(r.amount)}</p>}</div>}/>
      <a className="mt-3 inline-block text-xs underline" href={links[source]} target="_blank" rel="noreferrer">Sobre os dados do {labels[source]||source}</a>
    </details>;
  })}</div>;
}
function FinancialFactsSection({facts,onDocument,onRecord}:{facts:FinancialFact[];onDocument:(fact:FinancialFact)=>void;onRecord:(source:string,id:string)=>void}){
  return <section className="rounded-xl border p-4 space-y-3"><div><h3 className="font-bold">Documentos financeiros reconciliados</h3><p className="text-sm text-muted-foreground">Cada documento financeiro aparece uma única vez pela combinação de exercício, unidade gestora (UG), gestão, tipo e número do próprio documento (por exemplo, o número de uma NE, NL ou OB). Esse número não é o código da emenda. As fontes de evidência permanecem identificadas.</p></div><AmendmentDetailList items={facts} label="documentos financeiros" render={fact=><div key={fact.factId} className="border-t pt-3 text-sm"><p className="font-semibold">{fact.phase==='COMMITMENT'?'Empenho':fact.phase==='LIQUIDATION'?'Liquidação':fact.phase==='PAYMENT'?'Pagamento':'Documento'} · <button type="button" className="break-all text-left text-primary underline" onClick={()=>onDocument(fact)}>{fact.documentCode}</button></p><p>UG {fact.managementUnit} · Gestão {fact.management} · Exercício {fact.year}</p><p className="text-muted-foreground">Fontes: {fact.sources.map(source=>labels[source]||source).join(' · ')}</p>{fact.amountConflict?<p className="text-[var(--amendment-warning)]">As fontes publicaram valores diferentes; nenhum total foi escolhido automaticamente.</p>:fact.amount!==null&&<p>Valor do documento: {currency(fact.amount)}</p>}<details className="mt-2"><summary className="cursor-pointer underline">Ver registros de origem</summary><AmendmentDetailList items={fact.sourceRecords} label="registros de origem" render={record=><p key={JSON.stringify(record)} className="break-all text-xs">{labels[record.source]||record.source} · <button type="button" className="text-primary underline" onClick={()=>onRecord(record.source,record.sourceRecordId)}>{record.sourceRecordId}</button> · {currency(record.amount)}</p>}/><p className="mt-2 text-xs text-muted-foreground">Abra um registro para consultar o payload original preservado da fonte.</p></details></div>}/></section>;
}
export function AmendmentResultCard({row,disabled,onOpen,onBeneficiary,programs=[],programsLoading=false,onRecord}:{row:Unified;disabled:boolean;onOpen:()=>void;onBeneficiary?:(value:string)=>void;programs?:readonly TransferProgram[];programsLoading?:boolean;onRecord?:(source:string,id:string)=>void}){
  const essential=essentialOf(row),summary=paymentSummary(row),beneficiaries=essential.beneficiaries;
  const tone=row.paymentStatus==='Pagamento registrado'?'ok':row.committed===null?'unknown':row.committed>0?'attention':'critical';
  const actionCodes=[...new Set(row.rows.map(item=>item.actionCode).filter(Boolean))] as string[];
  const budgetUnits=essential.budgetUnits;
  return <article data-tone={tone} aria-label={`Emenda ${row.amendment}`} className="amendment-report-card">
    <div className="amendment-report-card__top">
      <div className="min-w-0 flex-1 space-y-2">
        <AmendmentCardProgram row={{amendment:row.amendment,rows:row.rows||[],essential,programIdentities:row.programIdentities}} programs={programs} loading={programsLoading}/>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">{actionCodes.length>0&&<span>Ação <strong className="font-mono text-foreground">{actionCodes.join(', ')}</strong></span>}{actionCodes.length>0&&budgetUnits.length>0&&<span aria-hidden="true">·</span>}{budgetUnits.length>0&&<span>Unidade {budgetUnits.join(', ')}</span>}</p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-mono">Emenda {row.amendment}</span>{essential.rp&&<span className="amendment-report-card__rp">{essential.rp}</span>}</p>
      </div>
      {!row.financial&&<div className="amendment-report-card__values" aria-label="Execução financeira da emenda"><div><span>Empenhado</span><strong>{currency(row.committed)}</strong></div><div><span>Liquidado</span><strong>{currency(row.settled)}</strong></div><div className="amendment-report-card__paid"><span>Pago</span><strong>{currency(row.paid)}</strong></div></div>}
    </div>
    {row.financial&&<AmendmentFinancialSummary financial={row.financial} compact/>}
    <div className="amendment-report-card__summary">
      <div className="min-w-0 flex-1"><p className="amendment-report-status font-semibold">{summary.title}</p><p className="mt-1 text-sm text-muted-foreground">{summary.note}</p></div>
      <p className="text-sm"><span className="amendment-card-label block">Último pagamento</span><strong>{formatPaymentDate(row.lastPaymentDate||null)}</strong></p>
    </div>
    <div className="amendment-report-card__footer">
      <p className="min-w-0 text-sm"><span className="text-muted-foreground">Referências nas fontes: </span>{beneficiaries.length>1?`${beneficiaries.length} referências publicadas`:beneficiaries[0]&&onBeneficiary?<button type="button" className="text-left font-semibold text-primary underline" disabled={disabled} onClick={event=>{event.stopPropagation();onBeneficiary(beneficiaries[0]);}}>{formatCnpjInText(beneficiaries[0])}</button>:formatCnpjInText(beneficiaries[0]||'Não informado')}</p>
      <Button type="button" aria-label={`Ver detalhes da emenda ${row.amendment}`} variant="outline" size="sm" disabled={disabled} onClick={onOpen}>Ver detalhes</Button>
    </div>
    <fieldset disabled={disabled} className="min-w-0"><AmendmentReportHierarchy amendment={row.amendment} year={essential.year} rows={row.rows} onRecord={(source,id)=>{if(!disabled){if(onRecord)onRecord(source,id);else onOpen();}}}/></fieldset>
  </article>;
}
function AmendmentTableSkeleton(){return <div className="space-y-3" role="status" aria-label="Carregando emendas">{Array.from({length:3},(_,index)=><Skeleton key={index} className="h-56 w-full rounded-xl"/>)}<span className="sr-only">Consultando emendas individuais…</span></div>}
export function AmendmentLoadingStatus({stage}:{stage:'context'|'search'|'sync'}){
  const message={context:'Carregando parlamentar e exercícios disponíveis…',search:'Carregando emendas…',sync:'Atualizando as fontes oficiais. Esta etapa pode levar alguns minutos; o resultado anterior permanece disponível.'}[stage];
  return <p role="status" aria-live="polite" className="flex items-center gap-2 rounded-xl border bg-muted/50 p-3 text-sm"><LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true"/>{message}</p>;
}
function DetailSkeleton(){return <div className="space-y-4" role="status" aria-label="Carregando detalhes da emenda"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({length:8},(_,index)=><Skeleton key={index} className="h-20 w-full"/>)}</div><Skeleton className="h-28 w-full"/><Skeleton className="h-40 w-full"/><span className="sr-only">Carregando documentos e destinações…</span></div>}
type AmendmentsViewProps={tenantId:string;defaultName:string;defaultAuthorCode?:string};
export function AmendmentsView(props:AmendmentsViewProps){
  const [remote,setRemote]=useState(false);
  const local=localFnsValidationEnabled({development:import.meta.env.DEV,hostname:typeof window==='undefined'?'':window.location.hostname,projectId:firebaseApp.options.projectId,useFunctionsEmulator});
  if(local&&!remote)return <FnsLocalValidationView tenantId={props.tenantId} defaultName={props.defaultName} onOpenRemote={()=>setRemote(true)}/>;
  return <>{local&&<Button variant="outline" className="mb-4" onClick={()=>setRemote(false)}>Consulta FNS local de leitura</Button>}<RemoteAmendmentsView key={JSON.stringify([props.tenantId,props.defaultName,props.defaultAuthorCode])} {...props}/></>;
}
function RemoteAmendmentsView({tenantId,defaultName,defaultAuthorCode=''}:AmendmentsViewProps) {
  const [state,setState]=useState<State|null>(null),[portalKey,setPortalKey]=useState(''),[siopToken,setSiopToken]=useState('');
  const [context,setContext]=useState<{name:string;terms:{id:number;start:string;end:string}[];years:number[];sourceUrl:string}|null>(null);
  const [voteSelection,setVoteSelection]=useState<{amendment:string;year:number}|null>(null);
  const [details,setDetails]=useState<AmendmentDetails|null>(null);
  const detailCache=useRef(new AmendmentClientCache());
  const [detailSelection,setDetailSelection]=useState<DetailTarget>({kind:'amendment',key:''});
  const [detailTrail,setDetailTrail]=useState<DetailTarget[]>([]);
  const detailScroll=useRef<HTMLDivElement|null>(null);
  const detailsRequest=useRef(0);
  const detailReturnFocus=useRef<{element:HTMLElement;scope:string}|null>(null);
  const detailFocusScope=useRef('');
  const detailDialogOpen=useRef(false);detailDialogOpen.current=!!details;
  const searchRequest=useRef(0);
  const initialRequests=useRef<{tenantId:string;state:Promise<any>;programAlerts:Promise<any>;context:Promise<any>}|null>(null);
  const latestProgramData=useRef<{programsUf:string;programNotifications:ProgramNotification[]}|null>(null);
  const programPeriodRequest=useRef(0);
  const programPeriod=useRef({start:'',end:''});
  const programMonitorSuccess=useRef('');
  const [programs,setPrograms]=useState<TransferProgram[]>([]);
  const [filter,setFilter]=useState({name:defaultName,year:new Date().getFullYear(),authorCode:defaultAuthorCode,all:false,source:'transferegov',page:1,onlyPaid:false,programKey:'all'});
  const [reportFilters,setReportFilters]=useState(emptyReportFilters);
  const [paymentDateFrom,setPaymentDateFrom]=useState(''),[paymentDateTo,setPaymentDateTo]=useState('');
  const activeFilter=useRef('');
  const [searchResult,setResults]=useState<SearchResult|null>(null);
  const [consultedAt,setConsultedAt]=useState('');
  const [amendmentType,setAmendmentType]=useState('all'),[refreshVersion,setRefreshVersion]=useState(0);
  activeFilter.current=JSON.stringify({tenantId,...filter,page:0,rp:amendmentType});
  detailFocusScope.current=JSON.stringify([activeFilter.current,filter.page,reportFilters,paymentDateFrom,paymentDateTo]);
  const results=searchResult?.scope===activeFilter.current?searchResult:null;
  const individualFilters=Object.values(reportFilters).some(value=>value!=='all');
  const individualPageFiltered=individualFilters||!!paymentDateFrom||!!paymentDateTo;
  const reportPage=useMemo(()=>filterAmendmentReportPage(results?.rows||[],reportFilters,paymentDateFrom,paymentDateTo),[results?.rows,reportFilters,paymentDateFrom,paymentDateTo]);
  const [movementPage,setMovementPage]=useState(1);
  const [collectiveConflicts,setCollectiveConflicts]=useState<AmendmentConflict[]>([]);
  const [credentialSource,setCredentialSource]=useState<'transparencia'|'siop'|'transferegov'|'parcerias'|'obrasgov'|'investsus-fns'>('transparencia');
  const [sourceMode,setSourceMode]=useState<'public'|'enriched'>('public');
  useEffect(()=>{setSourceMode(state?.settings?.sourceMode||'public');},[state?.settings?.version]);
  const [siopMethod,setSiopMethod]=useState<'login'|'token'>('login');
  const [busy,setBusy]=useState(''),[configurationBusy,setConfigurationBusy]=useState<'save'|'sync'|''>(''),[error,setError]=useState('');
  const [contextLoading,setContextLoading]=useState(true),[stateLoading,setStateLoading]=useState(true),[programsLoading,setProgramsLoading]=useState(true);
  const [programAlertsBusy,setProgramAlertsBusy]=useState(false);
  const [openResults,setOpenResults]=useState<string[]>([]);
  const [collectivesRequestedYear,setCollectivesRequestedYear]=useState<number|null>(null);
  const [siopCpf,setSiopCpf]=useState(''),[siopPassword,setSiopPassword]=useState(''),[clearSiopLogin,setClearSiopLogin]=useState(false);
  const [clearPortal,setClearPortal]=useState(false),[clearSiop,setClearSiop]=useState(false);
  function invalidateDetailRequest(){
    detailsRequest.current++;
    // Release only the detail being invalidated, never another kind of work.
    setBusy(current=>current==='details'?'':current);
  }
  function detailFinalFocus(){
    const origin=detailReturnFocus.current;
    if(detailDialogOpen.current||!origin||origin.scope!==detailFocusScope.current||!origin.element.isConnected||origin.element.matches(':disabled'))return false;
    return origin.element;
  }
  async function call(action:string,extra:Record<string,unknown>={}){
    const configurationAction=action==='save'||action==='sync';
    if(configurationAction){detailCache.current.clear();invalidateDetailRequest();setDetails(null);setDetailTrail([]);}
    if(configurationAction)setConfigurationBusy(action);else setBusy(action);setError('');
    try{
      const response=await httpsCallable<unknown,State>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:action,clientRequestId:crypto.randomUUID(),...(action==='sync'?{year:filter.year}:{}),...extra});
      if(action==='sync')detailCache.current.clear();
      setState(response.data);
      programMonitorSuccess.current=response.data.programMonitor?.successAt||programMonitorSuccess.current;
      if(action==='save'){setPortalKey('');setSiopToken('');setSiopCpf('');setSiopPassword('');setClearSiopLogin(false);setClearPortal(false);setClearSiop(false);}
      return true;
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar.');return false;}finally{if(configurationAction)setConfigurationBusy('');else setBusy('');}
  }
  async function refreshProgramAlerts(periodStart:string,periodEnd:string,quiet=false){
    programPeriod.current={start:periodStart,end:periodEnd};
    const request=++programPeriodRequest.current;if(!quiet){setProgramAlertsBusy(true);setError('');}
    const invoke=()=>httpsCallable<unknown,{programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]}>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'programAlerts',clientRequestId:crypto.randomUUID(),periodStart,periodEnd});
    try{let response;try{response=await invoke();}catch(error){if(!isDeadlineError(error))throw error;response=await invoke();}if(request===programPeriodRequest.current){setPrograms(response.data.programs);latestProgramData.current=response.data;setState(current=>current?{...current,programsUf:response.data.programsUf,programNotifications:response.data.programNotifications}:current);}}
    catch(e){if(!quiet&&request===programPeriodRequest.current)setError(isDeadlineError(e)?'A atualização dos programas excedeu o tempo da fonte oficial. O snapshot anterior foi preservado; tente novamente.':e instanceof Error?e.message:'Não foi possível atualizar os alertas de programas.');}
    finally{if(!quiet&&request===programPeriodRequest.current)setProgramAlertsBusy(false);}
  }
  async function showDetails(row:Unified){
    // Remember the trigger before the loading state disables it. Opening another
    // amendment inside the dialog keeps the original trigger as the return path.
    if(!details){const element=document.activeElement;detailReturnFocus.current=element instanceof HTMLElement&&element!==document.body?{element,scope:detailFocusScope.current}:null;}
    const requestedFilter=activeFilter.current,request=++detailsRequest.current;
    const key=amendmentCacheKey(tenantId,filter.year,row.amendment,state?.settings?.version||'');
    const cached=detailCache.current.read<Omit<AmendmentDetails,'row'>>('details',key);
    setBusy(cached?'':'details');setError('');setDetailSelection({kind:'amendment',key:row.amendment});setDetailTrail([{kind:'amendment',key:row.amendment}]);setDetails(cached?{row,...cached}:{row,rows:[],financialFacts:[],sources:[]});setVoteSelection(null);
    if(cached)return;
    const version=detailCache.current.version;
    try{const r=await httpsCallable<unknown,Omit<AmendmentDetails,'row'>>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'unifiedDetails',clientRequestId:crypto.randomUUID(),filter,amendment:row.amendment});if(activeFilter.current===requestedFilter&&detailsRequest.current===request){const data={...r.data,financialFacts:r.data.financialFacts||[]};detailCache.current.write('details',key,data,version);setDetails({row,...data});}}
    catch(e){if(detailsRequest.current===request&&activeFilter.current===requestedFilter)setError(e instanceof Error?e.message:'Falha ao abrir documentos.');}finally{if(detailsRequest.current===request)setBusy(current=>current==='details'?'':current);}
  }
  async function search(page=1,year=filter.year,quiet=false){
    invalidateDetailRequest();
    const requestedFilter=activeFilter.current,request=++searchRequest.current;
    if(!quiet){setOpenResults(['amendment-results']);setBusy('search');setError('');setResults(null);setDetails(null);setDetailTrail([]);}
    try {const r=await httpsCallable<unknown,SearchResult>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'unifiedSearch',clientRequestId:crypto.randomUUID(),filter:{year,page,onlyPaid:filter.onlyPaid,programKey:filter.programKey}});if(request===searchRequest.current&&activeFilter.current===requestedFilter){if(r.data.programFilterVersion!==1||r.data.programKey!==filter.programKey)throw new Error('O serviço de emendas ainda não confirmou o filtro por programa. Atualize o ambiente antes de continuar.');setResults({...r.data,scope:requestedFilter});setConsultedAt(new Date().toLocaleString('pt-BR'));setFilter(f=>({...f,page:r.data.page}));}}
    catch(e){if(request===searchRequest.current)setError(e instanceof Error?e.message:'Falha na pesquisa.');}finally{if(!quiet&&request===searchRequest.current)setBusy('');}
  }
  const sourceRefresh=useRef(''),refreshFromMonitor=useRef(()=>{});
  refreshFromMonitor.current=()=>{if(results&&!busy&&!configurationBusy&&!details)void search(results.page,filter.year,true);};
  useEffect(()=>{let active=true;setContextLoading(true);setStateLoading(true);setProgramsLoading(true);setError('');
    const request=async(amendmentsAction:string,extra:Record<string,unknown>={})=>{const invoke=()=>httpsCallable<unknown,any>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction,clientRequestId:crypto.randomUUID(),...extra});try{return await invoke();}catch(error){if(amendmentsAction!=='programAlerts'||!isDeadlineError(error))throw error;return invoke();}};
    if(initialRequests.current?.tenantId!==tenantId){searchRequest.current++;setBusy('');setReportFilters(emptyReportFilters);setFilter(f=>({...f,programKey:'all',page:1}));detailCache.current.clear();invalidateDetailRequest();setDetails(null);setDetailTrail([]);setState(null);setContext(null);setPrograms([]);setResults(null);setCollectivesRequestedYear(null);latestProgramData.current=null;sourceRefresh.current='';initialRequests.current={tenantId,state:request('state'),programAlerts:request('programAlerts'),context:request('context')};}
    const pending=initialRequests.current;
    void pending.state.then(response=>{if(!active)return;const data=response.data as State;setState(latestProgramData.current?{...data,...latestProgramData.current}:data);programMonitorSuccess.current=data.programMonitor?.successAt||'';},e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar os alertas de emendas.');}).finally(()=>{if(active)setStateLoading(false);});
    void pending.programAlerts.then(response=>{if(!active)return;const data=response.data as {programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]};setPrograms(data.programs);latestProgramData.current=data;setState(current=>current?{...current,programsUf:data.programsUf,programNotifications:data.programNotifications}:current);},e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar os programas.');}).finally(()=>{if(active)setProgramsLoading(false);});
    void pending.context.then(response=>{if(!active)return;const data=response.data as {name:string;terms:{id:number;start:string;end:string}[];years:number[];sourceUrl:string};setContext(data);const year=data.years[0];if(year){setReportFilters(emptyReportFilters);setFilter(current=>({...current,name:data.name,year,programKey:'all',page:1}));}},e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar os anos disponíveis.');}).finally(()=>{if(active)setContextLoading(false);});
    return()=>{active=false;};},[tenantId]);
  useEffect(()=>{if(context&&context.years.includes(filter.year)&&(amendmentType==='all'||amendmentType==='RP6'))void search();},[context,filter.year,filter.onlyPaid,amendmentType]);
  useEffect(()=>{let active=true,loading=false;const timer=setInterval(async()=>{if(document.hidden||loading)return;loading=true;try{const r=await httpsCallable<unknown,State>(functions,'createPerson')({tenantId,action:'amendments',amendmentsAction:'state',clientRequestId:crypto.randomUUID()});if(active){const previous=programMonitorSuccess.current,next=r.data.programMonitor?.successAt||'';programMonitorSuccess.current=next||previous;setState(r.data);const signature=JSON.stringify(r.data.sources.map(source=>[source.source,source.successAt,source.status]));const oldSignature=sourceRefresh.current;sourceRefresh.current=signature;if(oldSignature&&oldSignature!==signature)refreshFromMonitor.current();setError(current=>current===error?recoverRuntimeAuthenticationMessage(current):current);if(previous&&next&&previous!==next)void refreshProgramAlerts(programPeriod.current.start,programPeriod.current.end,true);}}catch{}finally{loading=false;}},60000);return()=>{active=false;clearInterval(timer);};},[tenantId,error]);

  useEffect(()=>{invalidateDetailRequest();setResults(null);setDetails(null);setDetailTrail([]);setVoteSelection(null);},[filter.name,filter.year,filter.authorCode,filter.all,filter.source]);
  useEffect(()=>{invalidateDetailRequest();setDetails(null);setDetailTrail([]);setVoteSelection(null);},[amendmentType]);
  useEffect(()=>{detailScroll.current?.scrollTo({top:0});},[detailSelection.kind,detailSelection.key]);
  useEffect(()=>{if(amendmentType==='RP6'||(amendmentType==='all'&&collectivesRequestedYear!==filter.year))setCollectiveConflicts([]);},[amendmentType,collectivesRequestedYear,filter.year,tenantId]);
  const individualConflicts=individualPageFiltered?reportPage.rows.flatMap(row=>row.conflicts||[]):results?.conflicts||[];
  const allConflicts=[...new Map([...individualConflicts,...(individualFilters?[]:collectiveConflicts)].map(conflict=>[conflict.id,conflict])).values()];
  const reportFiltersDisabled=!!busy||!!configurationBusy||contextLoading||!results||(amendmentType!=='all'&&amendmentType!=='RP6');
  const movementTotal=state?.notifications.length||0,movementPages=Math.max(1,Math.ceil(movementTotal/DEFAULT_PAGE_SIZE)),safeMovementPage=Math.min(movementPage,movementPages);
  const movementNotifications=(state?.notifications||[]).slice((safeMovementPage-1)*DEFAULT_PAGE_SIZE,safeMovementPage*DEFAULT_PAGE_SIZE);
  const detailRows=details?[...new Map([...details.rows,...details.row.rows.filter(row=>!details.rows.some(other=>other.source===row.source&&other.id===row.id))].map(row=>[JSON.stringify(row),row])).values()]:[];
  const documents=detailDocuments(details?.financialFacts||[],detailRows);
  const beneficiaries=details?essentialOf(details.row,details.rows).beneficiaries:[];
  const navigationGroups:DetailNavigationGroup[]=[
    {title:'Emendas',items:reportPage.rows.map(row=>({target:{kind:'amendment',key:row.amendment},label:row.amendment,description:row.essential?.rp||undefined}))},
    {title:'Documentos',items:documents.map(document=>({target:{kind:'document',key:document.key},label:document.code,description:document.fact?`${document.fact.phase==='COMMITMENT'?'Empenho':document.fact.phase==='LIQUIDATION'?'Liquidação':document.fact.phase==='PAYMENT'?'Pagamento':'Documento'} · UG ${document.fact.managementUnit}`:document.row?.status||'Registro financeiro'}))},
    {title:'Beneficiários',items:[...beneficiaries.map(name=>({target:{kind:'beneficiary' as const,key:name},label:formatCnpjInText(name)})),...(detailSelection.kind==='beneficiary'&&!beneficiaries.some(name=>sameBeneficiary(name,detailSelection.key))?[{target:detailSelection,label:formatCnpjInText(detailSelection.key),description:detailSelection.name||'Identificado no documento'}]:[])]},
    ...(detailSelection.kind==='record'?[{title:'Registro selecionado',items:[{target:detailSelection,label:detailSelection.key,description:labels[detailSelection.source||'']||detailSelection.source}]}]:[]),
  ];
  const selectedDocument=detailSelection.kind==='document'?documents.find(document=>document.key===detailSelection.key):undefined;
  const selectedBeneficiaryRows=detailSelection.kind==='beneficiary'?detailRows.filter(row=>sameBeneficiary(row.beneficiary,detailSelection.key)):[];
  const relatedAmendments=detailSelection.kind==='beneficiary'?reportPage.rows.filter(row=>row.amendment!==details?.row.amendment&&row.essential?.beneficiaries.some(name=>sameBeneficiary(name,detailSelection.key))):[];
  const selectedRecords=detailSelection.kind==='record'?detailRows.filter(row=>row.source===detailSelection.source&&row.id===detailSelection.key):[];
  const selectedCalculations=detailSelection.kind==='record'?(details?.dossier?.calculations.flatMap(calculation=>[...calculation.included.map(reference=>({...reference,phase:calculation.field,included:true})),...calculation.excluded.map(reference=>({...reference,phase:calculation.field,included:false}))])||[]).filter(reference=>reference.source===detailSelection.source&&reference.sourceRecordId===detailSelection.key):[];
  const selectedFactRecords=detailSelection.kind==='record'?documents.flatMap(document=>(document.fact?.sourceRecords||[]).map(record=>({...record,documentCode:document.code}))).filter(record=>record.source===detailSelection.source&&record.sourceRecordId===detailSelection.key):[];
  const selectedTimelineEntries=detailSelection.kind==='record'?(details?.dossier?.timeline||[]).filter(event=>event.source===detailSelection.source&&event.sourceRecordId===detailSelection.key):[];
  const selectedRecordDocuments=detailSelection.kind==='record'?documents.filter(document=>selectedFactRecords.some(record=>document.code===record.documentCode)||selectedTimelineEntries.some(event=>document.code===event.documentCode)||document.code===detailSelection.key):[];
  const navigateDetail=(target:DetailTarget,linked=false)=>{
    if(target.kind==='amendment'&&target.key!==details?.row.amendment){const row=reportPage.rows.find(item=>item.amendment===target.key);if(row)void showDetails(row);return;}
    const enriched=target.kind==='document'?{...target,documentCode:target.documentCode||documents.find(item=>item.key===target.key)?.code}:target;
    setDetailSelection(enriched);
    setDetailTrail(current=>nextAmendmentTrail(current,enriched,linked));
  };
  const selectDetail=(target:DetailTarget)=>navigateDetail(target);
  return <section className="amendments-workspace space-y-5">
    <div><p className="eyebrow">Consulta de recursos públicos</p><h1 className="text-3xl font-black">Emendas</h1><p className="mt-2 text-sm text-muted-foreground">Consulte as emendas e a execução publicadas nas fontes oficiais, por exercício. Confira a origem, a data de atualização e a cobertura de cada consulta.</p></div>
    {error&&<p role={error===runtimeRecoveryNotice?"status":"alert"} aria-live={error===runtimeRecoveryNotice?"polite":undefined} className={error===runtimeRecoveryNotice?"rounded-xl border p-4 text-muted-foreground":"rounded-xl border border-destructive p-4 text-destructive"}>{error}</p>}
    <article className="rounded-2xl border bg-card p-5 space-y-4"><h2 className="font-bold">Emendas de {context?.name||defaultName}</h2><p className="text-sm text-muted-foreground">Escolha o exercício e o tipo. Em “Todas”, as individuais aparecem primeiro, seguidas pelas emendas de bancada, comissão e relator vinculadas ao parlamentar.</p>
      {context&&<details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Ver mandatos e anos disponíveis</summary><p className="mt-2 text-sm">{context.terms.map(t=>`${t.id}ª legislatura: ${t.start.split('-').reverse().join('/')} a ${t.end.split('-').reverse().join('/')}`).join(' · ')}</p><a href={context.sourceUrl} className="text-xs underline" target="_blank" rel="noreferrer">Conferir histórico oficial</a></details>}
      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl"><label className="block">Ano do mandato<select className="block w-full rounded border bg-background p-2" disabled={!context?.years.length||!!busy} value={context?.years.includes(filter.year)?filter.year:''} onChange={e=>{setReportFilters(emptyReportFilters);setPaymentDateFrom('');setPaymentDateTo('');setFilter({...filter,year:Number(e.target.value),page:1,programKey:'all'});}}><option value="" disabled>Selecione um ano disponível</option>{context?.years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
      <label className="block">Tipo de emenda<select className="block w-full rounded border bg-background p-2" disabled={!!busy} value={amendmentType} onChange={e=>{const next=e.target.value;if(next!=='all'&&next!=='RP6')setCollectivesRequestedYear(filter.year);setAmendmentType(next);setReportFilters(emptyReportFilters);setFilter(f=>({...f,page:1}));}}><option value="all">Todas</option><option value="RP3">Comissão — RP3</option><option value="RP5">Relator — RP5</option><option value="RP6">Individuais — RP6</option><option value="RP7">Bancada — RP7</option><option value="RP8">Comissão mista permanente — RP8</option></select></label></div>
      <label className="block max-w-sm text-sm font-medium">Pagamentos<select className="mt-1 block w-full rounded border bg-background p-2" value={filter.onlyPaid?'paid':'all'} onChange={e=>{setReportFilters(emptyReportFilters);setFilter(f=>({...f,onlyPaid:e.target.value==='paid',page:1}));}}><option value="all">Todas as emendas</option><option value="paid">Somente com pagamentos registrados</option></select></label>
      <fieldset className="space-y-3"><legend className="font-semibold">Filtrar emendas individuais da página</legend><div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <AmendmentProgramFilter value={reportFilters.program} options={reportPage.options.program} disabled={reportFiltersDisabled} onChange={program=>setReportFilters(current=>({...current,program}))}/>
        <AmendmentReportAutocomplete label="Ação" value={reportFilters.action} options={reportPage.options.action} disabled={reportFiltersDisabled} allLabel="Todas as ações" emptyLabel="Sem ação identificada" onChange={action=>setReportFilters(current=>({...current,action}))}/>
        <AmendmentReportAutocomplete label="Município / localidade" value={reportFilters.locality} options={reportPage.options.locality} disabled={reportFiltersDisabled} allLabel="Todas as localidades" emptyLabel="Sem localidade publicada" onChange={locality=>setReportFilters(current=>({...current,locality}))}/>
        <AmendmentReportAutocomplete label="Ministério / órgão" value={reportFilters.ministry} options={reportPage.options.ministry} disabled={reportFiltersDisabled} allLabel="Todos os ministérios e órgãos" emptyLabel="Sem órgão identificado" onChange={ministry=>setReportFilters(current=>({...current,ministry}))}/>
      </div><p className="text-xs text-muted-foreground">As opções vêm das emendas carregadas nesta página. Os filtros combinam na mesma emenda e são limpos ao mudar de página.</p>
      <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={()=>{
        setReportFilters(emptyReportFilters);
        setPaymentDateFrom('');setPaymentDateTo('');
      }}>Limpar filtros</Button></fieldset>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium">Pagamento a partir de<Input className="mt-1" type="date" max={paymentDateTo||undefined} value={paymentDateFrom} onChange={e=>setPaymentDateFrom(e.target.value)}/></label>
        <label className="block text-sm font-medium">Pagamento até<Input className="mt-1" type="date" min={paymentDateFrom||undefined} value={paymentDateTo} onChange={e=>setPaymentDateTo(e.target.value)}/></label>
      </div>
      <p className="text-xs text-muted-foreground">O intervalo filtra as emendas já carregadas pela data do pagamento oficial mais recente.</p>
      {context&&!context.years.length&&<p>Nenhum exercício publicado da LOA coincide com o histórico parlamentar disponível.</p>}
      <Button disabled={!!busy||!!configurationBusy||!context?.years.includes(filter.year)} onClick={()=>void (async()=>{if(await call('sync')){if(amendmentType==='all'||amendmentType==='RP6')await search();setRefreshVersion(v=>v+1);}})()}>{configurationBusy==='sync'&&<LoaderCircle className="animate-spin"/>}{configurationBusy==='sync'?'Atualizando…':'Atualizar emendas'}</Button>
      {contextLoading&&<AmendmentLoadingStatus stage="context"/>}
      {configurationBusy==='sync'&&<AmendmentLoadingStatus stage="sync"/>}
      {busy==='search'&&<AmendmentLoadingStatus stage="search"/>}
      <Accordion value={openResults} onValueChange={setOpenResults}>
      <AccordionItem value="amendment-results" className="rounded-xl border px-4">
      <AccordionTrigger className="text-base">Resultados das emendas</AccordionTrigger>
      <AccordionContent className="space-y-4">
      <AmendmentConflictsPanel conflicts={allConflicts}/>
      {(amendmentType==='all'||amendmentType==='RP6')&&<section aria-label="Emendas individuais" className="space-y-4"><h3 className="text-xl font-bold">Individuais</h3>
      {busy==='search'&&<AmendmentTableSkeleton/>}
      {results&&<>
        <div className="rounded-xl bg-muted/50 p-4"><p className="text-2xl font-bold">{results.cacheStatus==='miss'?'Coleta ainda não disponível':`${results.total} ${results.total===1?'emenda individual':'emendas individuais'} em ${filter.year}`}</p><p className="mt-1 text-sm text-muted-foreground">Valores publicados são destinados aos beneficiários; documentos e planos não são somados nem comprovam crédito em conta. Itens de orçamento e documentos estão nos detalhes.</p><p className="mt-2 text-xs text-muted-foreground">{results.generatedAt?`Atualizado em ${new Date(results.generatedAt).toLocaleString('pt-BR')}. `:'Sem coleta concluída. '}{results.lastSuccessAt?`Última coleta completa em ${new Date(results.lastSuccessAt).toLocaleString('pt-BR')}. `:''}{results.cacheAgeMs!==null?`Idade do cache: ${Math.floor(results.cacheAgeMs/60000)} min. `:''}Consulta local em {consultedAt}.</p></div>
        <div className="space-y-1 text-xs text-muted-foreground">{results.sources.filter(source=>source.checkedAt||source.sourcePublishedAt).map(source=><p key={source.source}>{labels[source.source]||source.source}: {source.status==='error'?'última tentativa falhou · ':source.status==='not_configured'?'complemento não ativado · ':''}verificado {source.checkedAt?new Date(source.checkedAt).toLocaleString('pt-BR'):'sem consulta confirmada'} · posição publicada {source.sourcePublishedAt?new Date(source.sourcePublishedAt).toLocaleString('pt-BR'):'não informada pela fonte'}{source.status==='error'&&` · último sucesso ${source.successAt?new Date(source.successAt).toLocaleString('pt-BR'):'não confirmado'}`}</p>)}</div>
        {(results.partial||results.stale||results.cacheStatus==='refreshing')&&<p role="status" className="rounded-xl border border-border p-3 text-sm text-[var(--amendment-warning)]">{results.cacheStatus==='miss'?results.message:results.cacheStatus==='refreshing'?'Atualização em andamento; resultado anterior preservado.':results.stale?'Cache vencido; resultado anterior preservado.': 'Cobertura parcial; fontes indisponíveis não significam ausência de dados.'}</p>}
        {results.sources.filter(s=>s.status!=='ok').map(s=><SourceCoverageNotice key={s.source} coverage={s}/>)}
        {!results.programCatalogAvailable&&<p role="status" className="text-sm text-[var(--amendment-warning)]">Nomes e vínculos de programas de transferência indisponíveis nesta consulta. As classificações SIOP publicadas permanecem disponíveis.</p>}
        {individualPageFiltered&&<p role="status" className="text-sm text-muted-foreground">{reportPage.rows.length} de {results.rows.length} emendas individuais exibidas nesta página.</p>}
        <div className="space-y-3">{reportPage.rows.map(row=><AmendmentResultCard key={row.id} row={row} programs={programs} programsLoading={programsLoading||programAlertsBusy} disabled={!!busy||configurationBusy==='sync'} onOpen={()=>void showDetails(row)} onRecord={(source,id)=>{void showDetails(row);navigateDetail({kind:'record',key:id,source});}} onBeneficiary={value=>{void showDetails(row);navigateDetail({kind:'beneficiary',key:value});}}/>)}</div>
        <p className="text-xs text-muted-foreground">“Pagamento não informado” não significa “não paga”. Um pagamento registrado pode ser parcial ou de restos a pagar; não confirma o crédito na conta do beneficiário. Os valores das três fontes não são somados.</p>
        {!reportPage.rows.length&&results.cacheStatus!=='miss'&&<p>{individualPageFiltered?'Nenhuma emenda desta página corresponde aos filtros selecionados.':filter.onlyPaid?'Nenhuma emenda individual corresponde aos filtros deste exercício.':'Nenhuma emenda no último snapshot. Fontes pendentes podem conter outros registros.'}</p>}
        <ListPagination page={results.page} pageSize={20} total={results.total} label="emendas individuais" disabled={!!busy} onPageChange={page=>{setReportFilters(emptyReportFilters);void search(page);}}/>
      </>}
      </section>}
      {individualFilters&&amendmentType==='all'&&<p role="status" className="text-sm text-muted-foreground">Recorte de emendas individuais. Limpe os filtros da página para exibir também as coletivas.</p>}
      {context?.years.includes(filter.year)&&amendmentType==='all'&&!individualFilters&&collectivesRequestedYear!==filter.year&&<div className="border-t pt-4 space-y-2"><p className="text-sm text-muted-foreground">Emendas de bancada, comissão e relator exigem consulta às fontes oficiais.</p><Button variant="outline" onClick={()=>setCollectivesRequestedYear(filter.year)}>Consultar emendas coletivas</Button></div>}
      {context?.years.includes(filter.year)&&amendmentType!=='RP6'&&(amendmentType!=='all'||collectivesRequestedYear===filter.year)&&<div hidden={individualFilters}><CollectiveAmendmentsView key={`${tenantId}:${filter.year}`} tenantId={tenantId} year={filter.year} name={context.name} type={amendmentType} onlyPaid={filter.onlyPaid} paymentDateFrom={paymentDateFrom} paymentDateTo={paymentDateTo} refreshVersion={refreshVersion} onConflicts={setCollectiveConflicts}/></div>}
      </AccordionContent>
      </AccordionItem>
      </Accordion>
    </article>
    <TransferProgramsView tenantId={tenantId} uf={state?.programsUf||''} monitor={state?.programMonitor||null} programs={programs} notifications={state?.programNotifications||[]} loading={programsLoading||programAlertsBusy} markingRead={busy==='readProgram'} onRead={id=>{void call('readProgram',{id});}} onPeriodChange={(start,end)=>{void refreshProgramAlerts(start,end);}}/>
    <article className="rounded-2xl border bg-card px-5"><Accordion><AccordionItem value="movement-alerts" className="border-0"><AccordionTrigger className="py-5 text-base">Alertas de movimentação<span className="ml-2 text-sm font-normal text-muted-foreground">{movementTotal}</span></AccordionTrigger><AccordionContent className="pb-5"><p className="text-sm text-muted-foreground">Novidades e alterações nas emendas monitoradas. A primeira consulta forma a linha de base e não gera alertas retroativos.</p>{stateLoading&&!state?<div className="space-y-3 py-4" role="status">{Array.from({length:4},(_,index)=><div key={index} className="space-y-2 rounded-xl border bg-card p-4"><Skeleton className="h-5 w-1/2"/><Skeleton className="h-4 w-3/4"/></div>)}<span className="sr-only">Carregando alertas de movimentação…</span></div>:<>{!movementTotal&&<p className="py-4 text-sm">Nenhuma novidade desde a consulta inicial.</p>}<div className="mt-3 space-y-2">{movementNotifications.map(n=><div key={n.id} className="rounded-xl border bg-card p-4 transition-[background-color,box-shadow] duration-150 hover:bg-muted/40 hover:shadow-sm"><strong>{n.title}{n.read?' · lido':''}</strong><p className="text-sm">{labels[n.row.source]} · {n.row.amendment} · {n.row.beneficiary}</p><p className="text-sm"><SourceStatus row={n.row}/></p><p className="text-xs">Detectado em {new Date(n.createdAt).toLocaleString('pt-BR')}</p>{!n.read&&<Button size="sm" variant="ghost" disabled={!!busy} onClick={()=>call('read',{id:n.id})}>{busy==='read'&&<LoaderCircle className="animate-spin"/>}Marcar como lido</Button>}</div>)}</div><ListPagination page={safeMovementPage} total={movementTotal} label="alertas" disabled={!!busy} onPageChange={setMovementPage}/></>}</AccordionContent></AccordionItem></Accordion></article>
    <Dialog open={!!details} onOpenChange={open=>{if(!open){invalidateDetailRequest();setDetails(null);setDetailTrail([]);setVoteSelection(null);}}}>
      <DialogContent ref={detailScroll} finalFocus={detailFinalFocus} className="amendment-report-dialog max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-6xl">
      {details&&<><DialogHeader><DialogTitle>Emenda {details.row.amendment}</DialogTitle><DialogDescription>Informações reunidas por código oficial. Consulte a cobertura e os documentos de cada fonte.</DialogDescription></DialogHeader>
      <AmendmentBreadcrumb trail={detailTrail} onSelect={selectDetail}/>
      <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
      <AmendmentDetailNavigation groups={navigationGroups} active={detailSelection} onSelect={selectDetail}/>
      <div className="min-w-0 space-y-4" aria-live="polite">
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      {detailSelection.kind==='document'&&selectedDocument&&<section className="rounded-xl border p-4 space-y-3"><div><p className="text-xs font-semibold uppercase text-muted-foreground">Documento financeiro</p><h3 className="break-all text-xl font-bold">{selectedDocument.code}</h3></div>{selectedDocument.fact?<><p>{selectedDocument.fact.phase==='COMMITMENT'?'Empenho':selectedDocument.fact.phase==='LIQUIDATION'?'Liquidação':selectedDocument.fact.phase==='PAYMENT'?'Pagamento':'Documento'} · Exercício {selectedDocument.fact.year} · UG {selectedDocument.fact.managementUnit} · Gestão {selectedDocument.fact.management}</p><p>Valor: <strong>{selectedDocument.fact.amountConflict?'Fontes divergentes':currency(selectedDocument.fact.amount)}</strong></p><p className="text-sm text-muted-foreground">Fontes: {selectedDocument.fact.sources.map(source=>labels[source]||source).join(' · ')}</p><div className="border-t pt-3"><h4 className="font-semibold">Registros de origem</h4><AmendmentDetailList items={selectedDocument.fact.sourceRecords} label="registros de origem" render={record=><button key={JSON.stringify(record)} type="button" className="mt-2 block w-full break-all rounded-lg border p-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" onClick={()=>navigateDetail({kind:'record',key:record.sourceRecordId,source:record.source},true)}>{labels[record.source]||record.source} · {record.sourceRecordId} · {currency(record.amount)}</button>}/></div></>:selectedDocument.row&&<><p>{labels[selectedDocument.row.source]||selectedDocument.row.source} · {selectedDocument.row.status||'Situação não informada'}{selectedDocument.row.date&&` · ${selectedDocument.row.date}`}</p><p className="text-sm">{selectedDocument.row.detail}</p>{selectedDocument.row.amount!==null&&<p>Valor informado: {currency(selectedDocument.row.amount)}</p>}</>}{(selectedDocument.fact?.sources.includes('transparencia')||selectedDocument.row?.source==='transparencia')&&<AmendmentDocumentView tenantId={tenantId} amendment={details.row.amendment} document={selectedDocument.code} cache={detailCache.current} onSelectBeneficiary={(cnpj,name,documentCode)=>navigateDetail({kind:'beneficiary',key:cnpj||name,name,documentCode},true)}/>}<p className="text-xs text-muted-foreground">O valor do documento não deve ser somado ao total consolidado da emenda. A publicação do documento não comprova crédito em conta.</p></section>}
      {detailSelection.kind==='beneficiary'&&<section className="rounded-xl border p-4 space-y-3"><div><p className="text-xs font-semibold uppercase text-muted-foreground">Beneficiário informado pelas fontes</p><h3 className="break-all text-xl font-bold">{formatCnpjInText(detailSelection.key)}</h3>{detailSelection.name&&<p className="mt-1 font-medium">{detailSelection.name}</p>}{detailSelection.documentCode&&<p className="mt-1 text-sm text-muted-foreground">Identificado no documento {detailSelection.documentCode}.</p>}</div><p className="text-sm text-muted-foreground">Vínculo com a emenda {details.row.amendment}. Os registros abaixo descrevem o que cada fonte publicou; valores de etapas diferentes não são somados.</p>{selectedBeneficiaryRows.length?selectedBeneficiaryRows.map(row=><div key={JSON.stringify(row)} className="border-t pt-3 text-sm"><strong>{labels[row.source]||row.source}</strong> · {row.status||'Situação não informada'}{row.date&&` · ${row.date}`}<p>{formatAmendmentMoneyText(row.detail)}</p><button type="button" className="mt-1 break-all text-left text-primary underline" onClick={()=>navigateDetail({kind:'record',key:row.id,source:row.source},true)}>Ver registro {row.id}</button>{row.amount!==null&&<p>Valor informado neste registro: {currency(row.amount)}</p>}{row.documentCode&&<button type="button" className="mt-1 break-all text-left text-primary underline" onClick={()=>{const document=documents.find(item=>item.code===row.documentCode);if(document)navigateDetail({kind:'document',key:document.key},true);}}>Documento {row.documentCode}</button>}</div>):<p className="text-sm text-muted-foreground">A fonte trouxe este identificador, mas a consulta detalhada não retornou outro registro associado a ele.</p>}</section>}
      {detailSelection.kind==='beneficiary'&&relatedAmendments.length>0&&<section className="rounded-xl border p-4 space-y-2"><h4 className="font-semibold">Outras emendas desta página com o mesmo beneficiário</h4>{relatedAmendments.map(row=><button key={row.amendment} type="button" className="block break-all text-left text-sm text-primary underline" onClick={()=>void showDetails(row)}>{row.amendment}</button>)}<p className="text-xs text-muted-foreground">Relação limitada às emendas carregadas nesta página; não é uma busca completa por CNPJ.</p></section>}
      {detailSelection.kind==='record'&&<section className="rounded-xl border p-4 space-y-3"><div><p className="text-xs font-semibold uppercase text-muted-foreground">Registro de origem</p><h3 className="break-all text-xl font-bold">{detailSelection.key}</h3>{detailSelection.source==='siop'&&<SiopRecordIdTooltip id={detailSelection.key}/>}<p className="text-sm">{labels[detailSelection.source||'']||detailSelection.source}</p></div>{selectedRecords.length?<AmendmentReportObservations records={selectedRecords}/>:<p>Este identificador aparece nas evidências; a fonte não retornou outro registro detalhado nesta consulta.</p>}</section>}
      {detailSelection.kind==='record'&&(selectedCalculations.length>0||selectedFactRecords.length>0||selectedTimelineEntries.length>0)&&<section className="rounded-xl border p-4 space-y-2 text-sm" aria-label="Evidências do registro">
        <AmendmentDetailList items={selectedCalculations} label="referências de cálculo" render={(calculation,index)=><p key={index}>Memória de cálculo: {calculation.included?'incluído':'excluído'} do valor {calculation.phase==='committed'?'empenhado':calculation.phase==='settled'?'liquidado':'pago'}. {calculation.reason} Valor informado: {currency(calculation.value)}.</p>}/>
        <AmendmentDetailList items={selectedFactRecords} label="referências de documentos" render={(record,index)=><p key={index}>Documento {record.documentCode} · valor publicado por esta fonte: {currency(record.amount)}.</p>}/>
        <AmendmentDetailList items={selectedTimelineEntries} label="eventos do registro" render={(event,index)=><p key={index}>Linha do tempo: {event.date} · {event.stage} · {event.title}.</p>}/>
        <AmendmentDetailList items={selectedRecordDocuments} label="documentos associados ao registro" render={document=><button key={document.key} type="button" className="block text-primary underline" onClick={()=>navigateDetail({kind:'document',key:document.key},true)}>Abrir documento {document.code}</button>}/>
      </section>}
      {detailSelection.kind==='record'&&<details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Payload original do registro de origem</summary><p className="mt-2 text-xs text-muted-foreground">A resposta original da fonte pode conter outros registros além do identificador selecionado.</p><AmendmentRawPayloads provenance={details.provenance||[]} tenantId={tenantId} year={filter.year} amendment={details.row.amendment} source={detailSelection.source} recordId={selectedRecords.length>1?undefined:detailSelection.key} cache={detailCache.current}/></details>}
      {detailSelection.kind==='amendment'&&<>
      <p className={`font-semibold ${paymentSummary(details.row).color}`}>{paymentSummary(details.row).title}</p>
      <p className="text-sm text-muted-foreground">{paymentSummary(details.row).note}</p>
      
      {(details.financial||details.row.financial)?<AmendmentFinancialSummary financial={(details.financial||details.row.financial)!}/>:<div className="grid gap-3 md:grid-cols-3">{[{title:'Empenhado',value:details.row.committed,note:'Valor comprometido no orçamento.'},{title:'Liquidado',value:details.row.settled,note:'Despesa verificada para pagamento.'},{title:`Pago em ${filter.year}`,value:details.row.paid,note:'Valor de pagamento registrado no exercício.'}].map(v=><div key={v.title} className="rounded-xl bg-muted/50 p-4"><p className="text-sm">{v.title}</p><p className="my-1 text-xl font-bold">{currency(v.value)}</p><p className="text-xs text-muted-foreground">{v.note}</p></div>)}</div>}
       {(()=>{const e=essentialOf(details.row,details.rows);const documentCodes=(codes:string[])=>(codes.length?codes.map(code=>{const document=documents.find(item=>item.code===code);return document?<button key={code} type="button" className="block break-all text-left font-semibold text-primary underline" onClick={()=>navigateDetail({kind:'document',key:document.key})}>{code}</button>:<span key={code} className="block break-all font-semibold">{code}</span>}):null);return <section className="rounded-xl border p-4 space-y-3"><h3 className="font-bold">Dados essenciais da emenda</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><p><span className="block text-xs text-muted-foreground">Qual RP?</span><strong>{e.rp||'Não informado'}</strong></p><p><span className="block text-xs text-muted-foreground">Exercício</span><strong>{e.year}</strong></p><p><span className="block text-xs text-muted-foreground">Emenda</span><strong>{e.amendment}</strong></p><p><span className="block text-xs text-muted-foreground">Unidade orçamentária</span><strong>{e.budgetUnits.join(', ')||'Não informada'}</strong></p><div className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Beneficiário</span>{e.beneficiaries.length?e.beneficiaries.map(name=><button key={name} type="button" className="block break-all text-left font-semibold text-primary underline" onClick={()=>navigateDetail({kind:'beneficiary',key:name})}>{formatCnpjInText(name)}</button>):<strong>Não informado</strong>}</div><div><span className="block text-xs text-muted-foreground">Nº Empenho</span>{documentCodes(e.commitments)||<strong>{commitmentNumberLabel(e.commitments,details.row.committed,busy==='details',details.sources.find(s=>s.source==='transparencia')?.status)}</strong>}</div><div><span className="block text-xs text-muted-foreground">Nº Liquidação</span>{documentCodes(e.liquidations)||<strong>Não publicada nesta consulta</strong>}</div><div><span className="block text-xs text-muted-foreground">Nº Pagamento</span>{documentCodes(e.payments)||<strong>Não publicado nesta consulta</strong>}</div>{e.clientAttributedPaid!==null&&e.clientAttributedPaid!==e.totalPaid&&<p className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Valor atribuído a {context?.name||defaultName}</span><strong>{currency(e.clientAttributedPaid)}</strong><span className="block text-xs text-muted-foreground">{e.clientAttributionStatus}</span></p>}</div></section>;})()}
      {details.row.reallocations?.length&&<div className="rounded-xl border p-4 text-sm space-y-2"><p className="font-semibold">Remanejamento confirmado no SIOP</p><p>A dotação atual, o valor indicado a beneficiários e o empenhado estão zerados no SIOP. O histórico registra:</p>{details.row.reallocations.map(r=><p key={r.requestId}>Pedido {r.requestId} · Saneamento aprovado em {r.date.split('-').reverse().join('/')} · Destino: {r.destinations.join(', ')}.</p>)}<p className="text-muted-foreground">A aprovação é do pedido de remanejamento; não comprova pagamento na emenda de destino.</p></div>}
      {!!details.financialFacts.length&&<FinancialFactsSection facts={details.financialFacts} onDocument={fact=>navigateDetail({kind:'document',key:fact.factId})} onRecord={(source,key)=>navigateDetail({kind:'record',key,source})}/>}
      <p className="text-xs text-muted-foreground">Valores do Portal da Transparência obtidos na pesquisa. São etapas da execução da mesma emenda: não devem ser somados. “Não informado” indica falta de um valor consolidado confirmado, não valor zero. Restos a pagar aparecem nos registros abaixo.</p>
       {busy==='details'?<DetailSkeleton/>:<><div className="rounded-xl border p-4"><h3 className="font-bold">Datas dos pagamentos oficiais</h3><p className="mt-1">Último pagamento: <strong>{formatPaymentDate(details.row.lastPaymentDate)}</strong></p><p className="mt-1 text-sm">{details.row.paymentDates?.length?details.row.paymentDates.map(formatPaymentDate).join(' · '):'Nenhuma data de pagamento confirmada nesta consulta.'}</p><p className="mt-2 text-xs text-muted-foreground">{details.row.paymentDateMessage||'Documentos de pagamento do Portal da Transparência. Não inclui datas de empenho, liquidação, consulta ou estorno.'}</p></div><DetailSources details={details} tenantId={tenantId} cache={detailCache.current} onSelectBeneficiary={(cnpj,name,documentCode)=>navigateDetail({kind:'beneficiary',key:cnpj||name,name,documentCode})} onSelectRecord={(source,id)=>navigateDetail({kind:'record',key:id,source})}/></>}
      <Button variant="outline" onClick={()=>setVoteSelection({amendment:details.row.amendment,year:filter.year})}>Consultar vínculo com votações</Button>
      {voteSelection&&<AmendmentVotesPanel tenantId={tenantId} {...voteSelection} onClose={()=>setVoteSelection(null)}/>}
       {details.dossier&&<AmendmentDossierView dossier={details.dossier} provenance={details.provenance} tenantId={tenantId} year={filter.year} amendment={details.row.amendment} cache={detailCache.current} onSelectReference={(source,key)=>navigateDetail({kind:'record',key,source})} onSelectDocument={(code,source)=>{const document=documents.find(item=>item.code===code);navigateDetail(document?{kind:'document',key:document.key}:{kind:'record',key:code,source});}}/>}
      </>}
      </div>
      </div>
      </>}
      </DialogContent>
    </Dialog>
    <details className="rounded-2xl border bg-card p-5 space-y-4"><summary className="cursor-pointer font-bold">Configurações de acesso</summary>
      <div className="grid gap-4 md:grid-cols-3">
        <p className="text-sm md:col-span-3">Parlamentar: <strong>{context?.name||defaultName}</strong>. A identidade e o código do autor são conferidos no servidor a partir do cadastro deste cliente.</p>
        <label className="text-sm md:col-span-3">Modo de consulta<select className="block w-full rounded border bg-background p-2" value={sourceMode} onChange={e=>setSourceMode(e.target.value as 'public'|'enriched')}><option value="public">Fontes públicas — sem credenciais de integração</option><option value="enriched">Fontes públicas com complemento autenticado</option></select></label>
        <p className="text-sm md:col-span-3">A consulta pública usa os arquivos oficiais do Portal e as APIs do Transferegov. Credenciais salvas são preservadas e só são lidas ao ativar o complemento autenticado.</p>
        {sourceMode==='enriched'&&<><label className="text-sm">Fonte para configurar<select className="block w-full rounded border bg-background p-2" value={credentialSource} onChange={e=>setCredentialSource(e.target.value as typeof credentialSource)}><option value="transparencia">Portal da Transparência</option><option value="siop">SIOP</option><option value="transferegov">Transferegov — especiais</option><option value="parcerias">Transferegov — parcerias</option><option value="obrasgov">Obrasgov</option><option value="investsus-fns">FNS — portal público</option></select></label>
        <p className="text-xs text-muted-foreground md:col-span-3">FNAS e FNDE ainda não oferecem contrato de API de emendas confirmado para este produto. Seus painéis oficiais podem ser consultados pelos links na cobertura da emenda.</p>
        {credentialSource==='transparencia'&&<label className="text-sm md:col-span-2">Chave do Portal da Transparência<Input type="password" autoComplete="new-password" value={portalKey} onChange={e=>setPortalKey(e.target.value)} placeholder={state?.settings?.portalKeyStored?savedCredentialMask:'Informe a chave'}/><a className="underline" href="https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email" target="_blank" rel="noreferrer">Obter chave oficial</a><span className="block"><input type="checkbox" checked={clearPortal} onChange={e=>setClearPortal(e.target.checked)}/> Remover chave salva</span></label>}
        {credentialSource==='siop'&&<div className="space-y-2 text-sm md:col-span-2"><label className="block">Forma de acesso SIOP<select className="block w-full rounded border bg-background p-2" value={siopMethod} onChange={e=>setSiopMethod(e.target.value as typeof siopMethod)}><option value="login">CPF e senha</option><option value="token">Token manual</option></select></label>{siopMethod==='login'?<><p>{state?.settings?.siopLoginStored?'CPF e senha salvos — os pontos representam os dados protegidos. Deixe os campos sem editar para manter.':'Informe o acesso autorizado ao SIOP.'}</p><label className="block">CPF SIOP<Input type="password" autoComplete="off" inputMode="numeric" value={siopCpf} onChange={e=>setSiopCpf(e.target.value)} placeholder={state?.settings?.siopLoginStored?savedCredentialMask:'Informe o CPF autorizado'}/></label><label className="block">Senha SIOP<Input type="password" autoComplete="new-password" value={siopPassword} onChange={e=>setSiopPassword(e.target.value)} placeholder={state?.settings?.siopLoginStored?savedCredentialMask:'Informe a senha'}/></label><p className="text-xs text-muted-foreground">O servidor obtém um novo token a cada consulta. CPF e senha salvos têm preferência sobre o token manual.</p><label><input type="checkbox" checked={clearSiopLogin} onChange={e=>setClearSiopLogin(e.target.checked)}/> Remover CPF e senha salvos</label></>:<label className="block">Token SIOP manual<Input type="password" autoComplete="new-password" value={siopToken} onChange={e=>setSiopToken(e.target.value)} placeholder={state?.settings?.siopTokenStored?savedCredentialMask:'Informe o token autorizado'}/><span className="block text-xs text-muted-foreground">Se houver CPF e senha salvos, remova-os para usar o token.</span><span className="block"><input type="checkbox" checked={clearSiopLogin} onChange={e=>setClearSiopLogin(e.target.checked)}/> Remover CPF e senha salvos</span><span className="block"><input type="checkbox" checked={clearSiop} onChange={e=>setClearSiop(e.target.checked)}/> Remover token salvo</span></label>}</div>}
        {['transferegov','parcerias','obrasgov'].includes(credentialSource)&&<p className="text-sm md:col-span-2">Esta fonte usa uma API pública e não exige credenciais para a consulta disponível.</p>}
        {credentialSource==='investsus-fns'&&<div className="space-y-2 text-sm md:col-span-2"><p>A coleta consulta o portal público oficial do FNS automaticamente, sem token institucional ou senha Gov.br.</p><p>Exige CNPJ de indicação publicado por fonte oficial, vínculo municipal e código completo da emenda. Favorecidos de pagamentos não substituem essa indicação. Cobre propostas FAF do exercício; outras modalidades e anos podem ficar fora da consulta. Falhas preservam a evidência anterior.</p></div>}
        </>}
      </div>
      <p className="text-xs text-muted-foreground">Credenciais criptografadas no servidor, separadas por cliente. As APIs públicas do Transferegov e do Obrasgov não exigem chave. Emendas coletivas podem exigir identificação adicional do apoiador.</p>
      <p className="text-xs text-muted-foreground">A coleta pública pode ser iniciada em Atualizar emendas, sem cadastrar acesso SIOP. O monitor implantado verifica novas publicações e preserva o resultado anterior durante falhas; uma consulta recente não altera a data de posição da fonte.</p>
      <div className="flex flex-wrap gap-3"><Button disabled={!!configurationBusy} onClick={()=>call('save',{version:state?.settings?.version||'',values:{sourceMode,portalKey,siopToken,siopCpf,siopPassword,clear_siopLogin:clearSiopLogin,clear_portalKey:clearPortal,clear_siopToken:clearSiop}})}>{configurationBusy==='save'&&<LoaderCircle className="animate-spin"/>}Salvar configuração</Button><Button variant="outline" disabled={!!configurationBusy||!state?.settings} onClick={()=>void (async()=>{await call('sync');await refreshProgramAlerts(programPeriod.current.start,programPeriod.current.end);})()}>{configurationBusy==='sync'&&<LoaderCircle className="animate-spin"/>}{configurationBusy==='sync'?'Consultando as fontes…':'Consultar agora'}</Button></div>
      <p className="text-xs text-muted-foreground">A baseline de programas independe destas configurações: ao abrir o painel, a plataforma consulta automaticamente todos os programas da UF que estiverem abertos, inclusive os próximos do prazo. Programas futuros e encerrados não entram na baseline. Alertas são gerados nas consultas seguintes, somente para novidades ou alterações. As fontes podem publicar dados com atraso.</p>
    </details>
  </section>;
}
