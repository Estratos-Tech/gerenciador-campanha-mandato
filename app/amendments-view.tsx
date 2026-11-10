'use client';
import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import { AmendmentDocumentView } from './amendment-document-view';
import {formatPaymentDate} from '@/lib/amendment-payment-date';
import { CollectiveAmendmentsView } from './amendments-collective-view';
import { AmendmentVotesPanel } from './amendment-votes-panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { amendmentSourceStatus } from '@/lib/amendment-status';
import {AmendmentConflictsPanel, AmendmentConflict} from './amendment-conflicts-panel';
import {ProgramNotification,TransferProgramsView} from './transfer-programs-view';
type Row={id:string;source:string;amendment:string;beneficiary:string;status:string;date:string;amount:number|null;detail:string;payment:boolean;year?:number;rp?:string;budgetUnit?:string;actionCode?:string;documentCode?:string};
type Essential={rp:string|null;year:number;amendment:string;budgetUnits:string[];beneficiaries:string[];commitments:string[];payments:string[];totalPaid:number|null;clientAttributedPaid:number|null;clientAttributionStatus:string};
type Unified={lastPaymentDate?:string|null;paymentDates?:string[];paymentDateStatus?:string;paymentDateMessage?:string;paymentDateCheckedAt?:string;id:string;amendment:string;rows:Row[];paymentStatus:string;budgetSituation?:{title:string;description:string};reallocations?:{requestId:string;date:string;destinations:string[]}[];paid:number|null;committed:number|null;settled:number|null;essential:Essential;conflicts:AmendmentConflict[]};
type Coverage={source:string;status:string;message:string};
type SearchResult={rows:Unified[];page:number;hasMore:boolean;total:number;partial:boolean;sources:Coverage[];conflictCount:number;conflicts:AmendmentConflict[]};
const currency=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
type Settings={name:string;year:number;authorCode:string;enabled:boolean;monitorAllYears?:boolean;portalKeyStored?:boolean;siopTokenStored?:boolean;siopLoginStored?:boolean;version?:string};
type State={settings:Settings|null;sources:{source:string;status:string;message:string;checkedAt?:string;successAt?:string;rows?:Row[]}[];notifications:{id:string;title:string;read:boolean;createdAt:string;row:Row}[];programNotifications:ProgramNotification[]};
const labels:Record<string,string>={coletivas:'Emendas coletivas — vínculos oficiais','siop-historico':'SIOP — histórico e situação',transferegov:'Transferegov — transferências especiais',transparencia:'Portal da Transparência',siop:'SIOP — orçamento impositivo'};
const links:Record<string,string>={transferegov:'https://api-publica.transferegov.gestao.gov.br/especiais/docs',transparencia:'https://portaldatransparencia.gov.br/emendas',siop:'https://www1.siop.planejamento.gov.br/siopdoc/doku.php/api:impositivo'};
function SourceStatus({row}:{row:Row}) {const status=amendmentSourceStatus(row);return <span><span className="text-muted-foreground">{status.label}: </span><strong>{status.value}</strong></span>;}
const sourcePurpose:Record<string,{title:string;description:string}>={
  transparencia:{title:'Pagamentos e execução',description:'Portal da Transparência. Mostra os valores de execução e os documentos publicados para esta emenda.'},
  siop:{title:'Orçamento e destinações',description:'SIOP. Uma emenda pode ter vários itens de orçamento e beneficiários. Esses registros são partes da mesma emenda e não comprovam pagamento.'},
  transferegov:{title:'Planos de transferência especial',description:'Transferegov. Uma emenda pode financiar mais de um plano. O valor do plano não é um valor pago.'},
};
function paymentSummary(row:Unified) {
  if(row.paymentStatus==='Recursos remanejados'&&row.reallocations?.length)return {title:'Recursos remanejados',note:'Dotação zerada no SIOP. Há pedido de saneamento aprovado com destino a outra emenda.',color:'text-amber-700'};
  if(row.paymentStatus==='Pagamento registrado')return {title:'Há pagamento registrado',note:row.paid===0?'Há pagamento de restos a pagar; o valor pago do exercício abaixo é zero. Veja os detalhes.':'Pode ser parcial. Veja os valores e documentos nos detalhes.',color:'text-emerald-700'};
  if(row.budgetSituation)return {title:row.budgetSituation.title,note:row.budgetSituation.description,color:'text-amber-700'};
  if(row.paymentStatus==='Sem pagamento registrado na fonte')return {title:'Sem pagamento registrado',note:'O Portal informa zero pago no exercício e em restos a pagar nesta consulta.',color:'text-amber-700'};
  return {title:'Motivo não informado pela fonte',note:'Pagamento não confirmado nesta consulta. As fontes não forneceram uma situação que explique essa ausência.',color:'text-muted-foreground'};
}
function essentialOf(row:Unified,extra:Row[]=[]):Essential{
  const all=[...(row.rows||[]),...extra],base=row.essential||{rp:null,year:Number(row.amendment.slice(0,4)),amendment:row.amendment,budgetUnits:[],beneficiaries:[],commitments:[],payments:[],totalPaid:row.paid,clientAttributedPaid:null,clientAttributionStatus:'Vínculo não recalculado'};
  return {...base,
    budgetUnits:[...new Set([...base.budgetUnits,...all.map(r=>r.budgetUnit||'').filter(Boolean)])],
    beneficiaries:[...new Set([...base.beneficiaries,...all.map(r=>r.beneficiary||'').filter(Boolean)])],
    commitments:[...new Set([...base.commitments,...all.map(r=>r.documentCode||'').filter(d=>/NE\d{6}$/i.test(d))])],
    payments:[...new Set([...base.payments,...all.map(r=>r.documentCode||'').filter(d=>/OB\d{6}$/i.test(d))])],
  };
}
function DetailSources({details,tenantId}:{tenantId:string;details:{row:Unified;rows:Row[];sources:Coverage[]}}){
  const rows=[...details.rows.map(r=>({...r,detail:[...new Set([details.row.rows.find(x=>x.source===r.source&&x.id===r.id)?.detail,r.detail].filter(Boolean))].join(' ')})),...details.row.rows.filter(x=>!details.rows.some(y=>y.source===x.source&&y.id===x.id))];
  return <div className="space-y-3">{['transparencia','siop','transferegov'].map(source=>{
    const records=rows.filter(r=>r.source===source),coverage=details.sources.find(s=>s.source===source),purpose=sourcePurpose[source];
    return <details key={source} className="rounded-xl border p-4" open={source==='transparencia'}><summary className="cursor-pointer font-semibold">{purpose.title}<span className="ml-2 text-xs font-normal text-muted-foreground">{records.length ? `${records.length} registros de detalhe` : 'Sem registros exibidos'}</span></summary>
      <p className="my-3 text-sm text-muted-foreground">{purpose.description}</p>
      {coverage&&coverage.status!=='ok'&&<p className="text-sm text-amber-700">Não foi possível atualizar esta fonte: {coverage.message}. Os dados já obtidos na pesquisa permanecem visíveis.</p>}
      {!records.length&&<p className="text-sm">Nenhum registro desta fonte foi obtido para esta emenda. Isso não comprova ausência de pagamento.</p>}
      {records.map(r=><div key={`${r.source}:${r.id}`} className="mt-3 border-t pt-3 space-y-1 text-sm"><p><SourceStatus row={r}/>{r.date&&<span> · {r.date}</span>}</p>{r.beneficiary&&<p><span className="text-muted-foreground">Referência informada pela fonte: </span>{r.beneficiary}</p>}<p>{r.detail}</p>{(r.rp||r.budgetUnit)&&<p><strong>{r.rp||'RP não informado'}</strong> · Exercício {r.year} · Unidade orçamentária: {r.budgetUnit||'Não informada'}</p>}{r.documentCode&&<AmendmentDocumentView tenantId={tenantId} amendment={r.amendment} document={r.documentCode}/>}{r.amount!==null&&<p>{source==='siop'?'Valor orçamentário informado':source==='transferegov'?'Valor previsto neste registro':'Valor informado neste registro'}: {currency(r.amount)}</p>}</div>)}
      <a className="mt-3 inline-block text-xs underline" href={links[source]} target="_blank" rel="noreferrer">Sobre os dados do {source==='siop'?'SIOP':source==='transferegov'?'Transferegov':'Portal da Transparência'}</a>
    </details>;
  })}</div>;
}
const initial:Settings={name:'',year:new Date().getFullYear(),authorCode:'',enabled:false};
export function AmendmentsView({tenantId,defaultName,defaultAuthorCode=''}:{tenantId:string;defaultName:string;defaultAuthorCode?:string}) {
  const [state,setState]=useState<State|null>(null),[form,setForm]=useState({...initial,name:defaultName,authorCode:defaultAuthorCode}),[portalKey,setPortalKey]=useState(''),[siopToken,setSiopToken]=useState('');
  const [context,setContext]=useState<{name:string;terms:{id:number;start:string;end:string}[];years:number[];sourceUrl:string}|null>(null);
  const [voteSelection,setVoteSelection]=useState<{amendment:string;year:number}|null>(null);
  const [details,setDetails]=useState<{row:Unified;rows:Row[];sources:Coverage[]}|null>(null);
  const [filter,setFilter]=useState({name:defaultName,year:new Date().getFullYear(),authorCode:defaultAuthorCode,all:false,source:'transferegov',page:1,onlyPaid:false});
  const activeFilter=useRef('');activeFilter.current=JSON.stringify({...filter,page:0});
  const [results,setResults]=useState<SearchResult|null>(null);
  const [consultedAt,setConsultedAt]=useState('');
  const [amendmentType,setAmendmentType]=useState('all'),[refreshVersion,setRefreshVersion]=useState(0);
  const [collectiveConflicts,setCollectiveConflicts]=useState<AmendmentConflict[]>([]);
  const detailsRef=useRef<HTMLElement>(null);
  const [busy,setBusy]=useState(''),[error,setError]=useState('');
  const [siopCpf,setSiopCpf]=useState(''),[siopPassword,setSiopPassword]=useState(''),[clearSiopLogin,setClearSiopLogin]=useState(false);
  const [clearPortal,setClearPortal]=useState(false),[clearSiop,setClearSiop]=useState(false);
  async function call(action:string,extra:Record<string,unknown>={}){
    setBusy(action);setError('');
    try{
      const response=await httpsCallable<unknown,State>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:action,...extra});
      setState(response.data);
      if(action==='state'||action==='save')setForm(response.data.settings||{...initial,name:defaultName,authorCode:defaultAuthorCode});
      if(action==='save'){setPortalKey('');setSiopToken('');setSiopCpf('');setSiopPassword('');setClearSiopLogin(false);setClearPortal(false);setClearSiop(false);}
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar.');}finally{setBusy('');}
  }
  async function showDetails(row:Unified){
    const requestedFilter=activeFilter.current;
    setBusy('details');setError('');setDetails({row,rows:[],sources:[]});setVoteSelection(null);
    try{const r=await httpsCallable<unknown,{rows:Row[];sources:Coverage[]}>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'unifiedDetails',filter,amendment:row.amendment});if(activeFilter.current===requestedFilter)setDetails({row,...r.data});}
    catch(e){setError(e instanceof Error?e.message:'Falha ao abrir documentos.');}finally{setBusy('');}
  }
  async function search(page=1,year=filter.year){
    const requestedFilter=activeFilter.current;
    setBusy('search');setError('');setResults(null);setDetails(null);
    try {const r=await httpsCallable<unknown,SearchResult>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'unifiedSearch',filter:{year,page,onlyPaid:filter.onlyPaid}});if(activeFilter.current===requestedFilter){setResults(r.data);setConsultedAt(new Date().toLocaleString('pt-BR'));setFilter(f=>({...f,page}));}}
    catch(e){setError(e instanceof Error?e.message:'Falha na pesquisa.');}finally{setBusy('');}
  }
  useEffect(()=>{let active=true;void (async()=>{
    await call('state');
    try{const r=await httpsCallable<unknown,{name:string;terms:{id:number;start:string;end:string}[];years:number[];sourceUrl:string}>(functions,'createPerson')({tenantId,action:'amendments',amendmentsAction:'context'});
      if(!active)return;setContext(r.data);const year=r.data.years[0];
      if(year){setFilter(f=>({...f,name:r.data.name,year}));setForm(f=>({...f,name:r.data.name,year:r.data.years.includes(f.year)?f.year:year}));}
    }catch(e){if(active)setError(e instanceof Error?e.message:'Não foi possível carregar os mandatos.');}
  })();return()=>{active=false;};},[tenantId]);
  useEffect(()=>{if(context&&context.years.includes(filter.year))void search();},[context,filter.year,filter.onlyPaid]);
  useEffect(()=>{let active=true,loading=false;const timer=setInterval(async()=>{if(document.hidden||loading)return;loading=true;try{const r=await httpsCallable<unknown,State>(functions,'createPerson')({tenantId,action:'amendments',amendmentsAction:'state'});if(active)setState(r.data);}catch{}finally{loading=false;}},60000);return()=>{active=false;clearInterval(timer);};},[tenantId]);

  useEffect(()=>{if(details)detailsRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[details?.row.id]);
  useEffect(()=>{setResults(null);setDetails(null);setVoteSelection(null);},[filter.name,filter.year,filter.authorCode,filter.all,filter.source]);
  useEffect(()=>{setDetails(null);setVoteSelection(null);},[amendmentType]);
  const allConflicts=[...new Map([...(results?.conflicts||[]),...collectiveConflicts].map(conflict=>[conflict.id,conflict])).values()];
  return <section className="space-y-5">
    <div><p className="eyebrow">Consulta de recursos públicos</p><h1 className="text-3xl font-black">Emendas</h1><p className="mt-2 text-sm text-muted-foreground">Consulte as emendas e a execução publicadas nas fontes oficiais, por exercício. Confira a origem, a data de atualização e a cobertura de cada consulta.</p></div>
    {error&&<p role="alert" className="rounded-xl border border-destructive p-4 text-destructive">{error}</p>}
    <article className="rounded-2xl border bg-card p-5 space-y-4"><h2 className="font-bold">Emendas de {context?.name||defaultName}</h2><p className="text-sm text-muted-foreground">Escolha o exercício e o tipo. Em “Todas”, as individuais aparecem primeiro, seguidas pelas emendas de bancada, comissão e relator vinculadas ao parlamentar.</p>
      {context&&<details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Ver mandatos e anos disponíveis</summary><p className="mt-2 text-sm">{context.terms.map(t=>`${t.id}ª legislatura: ${t.start.split('-').reverse().join('/')} a ${t.end.split('-').reverse().join('/')}`).join(' · ')}</p><a href={context.sourceUrl} className="text-xs underline" target="_blank" rel="noreferrer">Conferir histórico oficial</a></details>}
      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl"><label className="block">Ano do mandato<select className="block w-full rounded border bg-background p-2" disabled={!context?.years.length||!!busy} value={context?.years.includes(filter.year)?filter.year:''} onChange={e=>setFilter({...filter,year:Number(e.target.value),page:1})}><option value="" disabled>Selecione um ano disponível</option>{context?.years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
      <label className="block">Tipo de emenda<select className="block w-full rounded border bg-background p-2" disabled={!!busy} value={amendmentType} onChange={e=>setAmendmentType(e.target.value)}><option value="all">Todas</option><option value="RP6">Individuais — RP6</option><option value="RP7">Bancada — RP7</option><option value="RP8">Comissão — RP8</option><option value="RP9">Relator — RP9</option><option value="RP3">Outras programações — RP3</option><option value="RP5">Outras programações — RP5</option></select></label></div>
      <label className="block max-w-sm text-sm font-medium">Pagamentos<select className="mt-1 block w-full rounded border bg-background p-2" value={filter.onlyPaid?'paid':'all'} onChange={e=>setFilter(f=>({...f,onlyPaid:e.target.value==='paid',page:1}))}><option value="all">Todas as emendas</option><option value="paid">Somente com pagamentos registrados</option></select></label>
      <p className="text-xs text-muted-foreground">Pagamentos mais recentes primeiro. A data é a do documento oficial de pagamento mais recente. Emendas sem data publicada ficam ao final; estornos e cancelamentos não contam como novos pagamentos.</p>
      {context&&!context.years.length&&<p>Nenhum exercício publicado da LOA coincide com o histórico parlamentar disponível.</p>}
      <Button disabled={!!busy||!context?.years.includes(filter.year)} onClick={()=>{void search();setRefreshVersion(v=>v+1);}}>{busy==='search'?'Consultando…':'Atualizar emendas'}</Button>
      <AmendmentConflictsPanel conflicts={allConflicts}/>
      {(amendmentType==='all'||amendmentType==='RP6')&&<section aria-label="Emendas individuais" className="space-y-4"><h3 className="text-xl font-bold">Individuais</h3>
      {busy==='search'&&<p role="status" className="text-sm">Consultando emendas individuais…</p>}
      {results&&<>
        <div className="rounded-xl bg-muted/50 p-4"><p className="text-2xl font-bold">{results.total} {results.total===1?'emenda individual encontrada':'emendas individuais encontradas'} em {filter.year}</p><p className="mt-1 text-sm text-muted-foreground">Cada linha abaixo é uma emenda. Seus itens de orçamento, beneficiários e planos ficam reunidos nos detalhes, sem aumentar essa contagem.</p><p className="mt-2 text-xs text-muted-foreground">Consulta realizada em {consultedAt}. As fontes podem publicar informações com atraso.</p></div>
        {results.partial&&<p role="status" className="rounded-xl border border-amber-300 p-3 text-sm text-amber-700">Consulta incompleta: uma ou mais fontes não responderam. A lista e os valores podem estar incompletos.</p>}
        {results.sources.filter(s=>s.status!=='ok').map(s=><p key={s.source} className="text-sm text-amber-700">{labels[s.source]||s.source}: {s.message}</p>)}
        <div className="overflow-auto"><table className="w-full min-w-[1100px] text-sm text-left"><thead><tr className="border-b"><th className="py-3 pr-4">RP / Exercício</th><th className="py-3 pr-4">Emenda</th><th className="py-3 pr-4">UO / Beneficiário</th><th className="py-3 pr-4">Nº Empenho / Pagamento</th><th className="py-3 pr-4">Último pagamento</th><th className="py-3 pr-4">Situação</th><th className="py-3">Valor pago total<span className="block text-xs font-normal text-muted-foreground">Portal da Transparência</span></th><th className="py-3">Vinculado ao parlamentar<span className="block text-xs font-normal text-muted-foreground">Pago aos beneficiários da emenda</span></th><th><span className="sr-only">Detalhes</span></th></tr></thead><tbody>{results.rows.map(r=>{const summary=paymentSummary(r),e=essentialOf(r);return <tr key={r.id} className="border-b align-top"><td className="py-4 pr-4"><strong>{e.rp||'RP não informado'}</strong><p>{e.year}</p></td><td className="py-4 pr-4"><button className="font-bold underline text-primary" disabled={!!busy} onClick={()=>showDetails(r)}>{r.amendment||'Identificação incompleta'}</button></td><td className="py-4 pr-4"><p><strong>UO:</strong> {e.budgetUnits.join(', ')||'Não informada'}</p><p className="max-w-xs"><strong>Beneficiário:</strong> {e.beneficiaries.join(', ')||'Abrir detalhes'}</p></td><td className="py-4 pr-4"><p><strong>Empenho:</strong> {e.commitments.join(', ')||'Abrir detalhes'}</p><p><strong>Pagamento:</strong> {e.payments.join(', ')||'Abrir detalhes'}</p></td><td className="py-4 pr-4"><strong>{formatPaymentDate(r.lastPaymentDate)}</strong><p className="mt-1 max-w-48 text-xs text-muted-foreground">{r.paymentDateStatus==='unavailable'?r.paymentDateMessage:r.paymentDateCheckedAt?`Portal da Transparência · consulta em ${new Date(r.paymentDateCheckedAt).toLocaleString('pt-BR')}`:'Portal da Transparência · documento de pagamento'}</p></td><td className="py-4 pr-4"><p className={`font-semibold ${summary.color}`}>{summary.title}</p><p className="mt-1 max-w-xs text-xs text-muted-foreground">{summary.note}</p></td><td className="py-4 pr-4 whitespace-nowrap font-semibold">{currency(e.totalPaid)}</td><td className="py-4 pr-4 whitespace-nowrap"><strong>{currency(e.clientAttributedPaid)}</strong><p className="max-w-[220px] whitespace-normal text-xs text-muted-foreground">{e.clientAttributionStatus}. O recurso é pago ao beneficiário, não ao parlamentar.</p></td><td className="py-4"><Button variant="outline" size="sm" disabled={!!busy} onClick={()=>showDetails(r)}>Ver detalhes</Button></td></tr>;})}</tbody></table></div>
        <p className="text-xs text-muted-foreground">“Pagamento não informado” não significa “não paga”. Um pagamento registrado pode ser parcial ou de restos a pagar; não confirma o crédito na conta do beneficiário. Os valores das três fontes não são somados.</p>
        {!results.rows.length&&<p>Nenhuma emenda encontrada nas fontes que responderam. Fontes pendentes podem conter outros registros.</p>}
        <div className="flex items-center gap-3"><Button variant="outline" disabled={!!busy||results.page===1} onClick={()=>search(results.page-1)}>Anterior</Button><span className="text-sm">Página {results.page}</span><Button variant="outline" disabled={!!busy||!results.hasMore} onClick={()=>search(results.page+1)}>Próxima</Button></div>
      </>}
      </section>}
      {context?.years.includes(filter.year)&&<CollectiveAmendmentsView key={`${tenantId}:${filter.year}`} tenantId={tenantId} year={filter.year} name={context.name} type={amendmentType} onlyPaid={filter.onlyPaid} refreshVersion={refreshVersion} onConflicts={setCollectiveConflicts}/>}
    </article>
    <TransferProgramsView tenantId={tenantId} year={filter.year} notifications={state?.programNotifications||[]} onRead={id=>{void call('readProgram',{id});}}/>
    {details&&<article ref={detailsRef} className="scroll-mt-6 rounded-2xl border bg-card p-5 space-y-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-muted-foreground">Uma emenda · informações reunidas por código oficial</p><h2 className="font-bold text-xl">Emenda {details.row.amendment}</h2></div><Button variant="ghost" onClick={()=>{setDetails(null);setVoteSelection(null);}}>Fechar</Button></div>
      <p className={`font-semibold ${paymentSummary(details.row).color}`}>{paymentSummary(details.row).title}</p>
      <p className="text-sm text-muted-foreground">{paymentSummary(details.row).note}</p>
      {(()=>{const e=essentialOf(details.row,details.rows);return <section className="rounded-xl border p-4 space-y-3"><h3 className="font-bold">Dados essenciais da emenda</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><p><span className="block text-xs text-muted-foreground">Qual RP?</span><strong>{e.rp||'Não informado'}</strong></p><p><span className="block text-xs text-muted-foreground">Exercício</span><strong>{e.year}</strong></p><p><span className="block text-xs text-muted-foreground">Emenda</span><strong>{e.amendment}</strong></p><p><span className="block text-xs text-muted-foreground">Unidade orçamentária</span><strong>{e.budgetUnits.join(', ')||'Não informada'}</strong></p><p className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Beneficiário</span><strong>{e.beneficiaries.join(', ')||'Não informado'}</strong></p><p><span className="block text-xs text-muted-foreground">Nº Empenho</span><strong>{e.commitments.join(', ')||'Não publicado nesta consulta'}</strong></p><p><span className="block text-xs text-muted-foreground">Nº Pagamento</span><strong>{e.payments.join(', ')||'Não publicado nesta consulta'}</strong></p><p><span className="block text-xs text-muted-foreground">Valor pago total</span><strong>{currency(e.totalPaid)}</strong></p><p className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Valor pago em emenda atribuída a {context?.name||defaultName}</span><strong>{currency(e.clientAttributedPaid)}</strong><span className="block text-xs text-muted-foreground">{e.clientAttributionStatus}. O valor foi destinado ao beneficiário; não é pagamento pessoal ao parlamentar.</span></p></div></section>;})()}
      {details.row.reallocations?.length&&<div className="rounded-xl border p-4 text-sm space-y-2"><p className="font-semibold">Remanejamento confirmado no SIOP</p><p>A dotação atual, o valor indicado a beneficiários e o empenhado estão zerados no SIOP. O histórico registra:</p>{details.row.reallocations.map(r=><p key={r.requestId}>Pedido {r.requestId} · Saneamento aprovado em {r.date.split('-').reverse().join('/')} · Destino: {r.destinations.join(', ')}.</p>)}<p className="text-muted-foreground">A aprovação é do pedido de remanejamento; não comprova pagamento na emenda de destino.</p></div>}
      <div className="grid gap-3 md:grid-cols-3">{[{title:'Empenhado',value:details.row.committed,note:'Valor comprometido no orçamento.'},{title:'Liquidado',value:details.row.settled,note:'Despesa verificada para pagamento.'},{title:`Pago em ${filter.year}`,value:details.row.paid,note:'Valor de pagamento registrado no exercício.'}].map(v=><div key={v.title} className="rounded-xl bg-muted/50 p-4"><p className="text-sm">{v.title}</p><p className="my-1 text-xl font-bold">{currency(v.value)}</p><p className="text-xs text-muted-foreground">{v.note}</p></div>)}</div>
      <p className="text-xs text-muted-foreground">Valores do Portal da Transparência obtidos na pesquisa. São etapas da execução da mesma emenda: não devem ser somados. “Não informado” indica falta de um valor consolidado confirmado, não valor zero. Restos a pagar aparecem nos registros abaixo.</p>
      {busy==='details'&&<p role="status">Carregando documentos e destinações…</p>}
      <div className="rounded-xl border p-4"><h3 className="font-bold">Datas dos pagamentos oficiais</h3><p className="mt-1">Último pagamento: <strong>{formatPaymentDate(details.row.lastPaymentDate)}</strong></p><p className="mt-1 text-sm">{details.row.paymentDates?.length?details.row.paymentDates.map(formatPaymentDate).join(' · '):'Nenhuma data de pagamento confirmada nesta consulta.'}</p><p className="mt-2 text-xs text-muted-foreground">{details.row.paymentDateMessage||'Documentos de pagamento do Portal da Transparência. Não inclui datas de empenho, liquidação, consulta ou estorno.'}</p></div>
      <DetailSources details={details} tenantId={tenantId}/>
      <Button variant="outline" onClick={()=>setVoteSelection({amendment:details.row.amendment,year:filter.year})}>Consultar vínculo com votações</Button>
    </article>}
    {voteSelection&&<AmendmentVotesPanel tenantId={tenantId} {...voteSelection} onClose={()=>setVoteSelection(null)}/>}
    <details className="rounded-2xl border bg-card p-5 space-y-4"><summary className="cursor-pointer font-bold">Configurações de acesso e monitoramento</summary>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="text-sm">Ano monitorado<select className="block w-full rounded border bg-background p-2" disabled={!context?.years.length} value={context?.years.includes(form.year)?form.year:''} onChange={e=>setForm({...form,year:Number(e.target.value)})}><option value="" disabled>Selecione o ano</option>{context?.years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
        <p className="text-sm md:col-span-2">Parlamentar: <strong>{context?.name||defaultName}</strong>. A identidade e o código do autor são conferidos no servidor a partir do cadastro deste cliente.</p>
        <label className="text-sm">Chave do Portal da Transparência<Input type="password" autoComplete="new-password" value={portalKey} onChange={e=>setPortalKey(e.target.value)} placeholder={state?.settings?.portalKeyStored?'Salva — deixe vazio para manter':'Informe a chave'}/><a className="underline" href="https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email" target="_blank" rel="noreferrer">Obter chave oficial</a><span className="block"><input type="checkbox" checked={clearPortal} onChange={e=>setClearPortal(e.target.checked)}/> Remover chave salva</span></label>
        <div className="space-y-2 text-sm"><p className="font-semibold">Acesso SIOP deste cliente</p><p>{state?.settings?.siopLoginStored?'CPF e senha salvos — deixe os campos vazios para manter.':'Informe o acesso autorizado ao SIOP.'}</p><label className="block">CPF SIOP<Input autoComplete="off" inputMode="numeric" value={siopCpf} onChange={e=>setSiopCpf(e.target.value)}/></label><label className="block">Senha SIOP<Input type="password" autoComplete="new-password" value={siopPassword} onChange={e=>setSiopPassword(e.target.value)}/></label><p className="text-xs text-muted-foreground">O servidor obtém um novo token a cada consulta, inclusive no monitor automático. CPF e senha têm preferência sobre o token manual.</p><label><input type="checkbox" checked={clearSiopLogin} onChange={e=>setClearSiopLogin(e.target.checked)}/> Remover CPF e senha salvos</label></div>
        <label className="text-sm">Token SIOP manual (alternativa)<Input type="password" autoComplete="new-password" value={siopToken} onChange={e=>setSiopToken(e.target.value)} placeholder={state?.settings?.siopTokenStored?'Salvo — deixe vazio para manter':'Informe o token autorizado'}/><span className="text-xs text-muted-foreground">Expira conforme o SIOP (documentação: 48h). Renove quando solicitado.</span><span className="block"><input type="checkbox" checked={clearSiop} onChange={e=>setClearSiop(e.target.checked)}/> Remover token salvo</span></label>
      </div>
      <p className="text-xs text-muted-foreground">Credenciais criptografadas no servidor, separadas por cliente. O Transferegov não exige chave. Emendas coletivas podem exigir identificação adicional do apoiador.</p>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.monitorAllYears===true} onChange={e=>setForm({...form,monitorAllYears:e.target.checked})}/> Monitorar todos os anos disponíveis dos mandatos deste parlamentar</label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/> Consultar automaticamente a cada hora e gerar alertas neste painel</label>
      <div className="flex flex-wrap gap-3"><Button disabled={!!busy||!context?.years.includes(form.year)} onClick={()=>call('save',{version:state?.settings?.version||'',values:{...form,portalKey,siopToken,siopCpf,siopPassword,clear_siopLogin:clearSiopLogin,clear_portalKey:clearPortal,clear_siopToken:clearSiop}})}>Salvar configuração</Button><Button variant="outline" disabled={!!busy||!state?.settings} onClick={()=>call('sync')}>{busy==='sync'?'Consultando as fontes…':'Consultar agora'}</Button></div>
      <p className="text-xs text-muted-foreground">A primeira consulta bem-sucedida registra o histórico inicial. Alertas são gerados nas consultas seguintes, somente para novidades ou alterações. As fontes podem publicar dados com atraso.</p>
    </details>
    <article className="rounded-2xl border bg-card p-5"><h2 className="font-bold">Alertas de movimentação</h2><p className="text-sm text-muted-foreground">Alertas por fonte; um mesmo repasse pode aparecer em mais de uma fonte. Não some esses registros.</p>{!state?.notifications.length&&<p className="py-4 text-sm">Nenhuma novidade desde a consulta inicial.</p>}{state?.notifications.map(n=><div key={n.id} className="mt-3 border-t pt-3"><strong>{n.title}{n.read?' · lido':''}</strong><p className="text-sm">{labels[n.row.source]} · {n.row.amendment} · {n.row.beneficiary}</p><p className="text-sm"><SourceStatus row={n.row}/></p><p className="text-xs">Detectado em {new Date(n.createdAt).toLocaleString('pt-BR')}</p>{!n.read&&<Button size="sm" variant="ghost" disabled={!!busy} onClick={()=>call('read',{id:n.id})}>Marcar como lido</Button>}</div>)}</article>
  </section>;
}
