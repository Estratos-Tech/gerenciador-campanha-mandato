import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Icon, StitchPageLoading } from '../components/stitch/components';
import { stitchCardTheme } from '../components/stitch/card-theme';
import { validExecutionAlertPage, type AlertFilters, type AlertMetric, type ExecutionAlertFilter, type ExecutionAlertPage, type ExecutionAlertSeverity, type ExecutionAlertType } from '../lib/stitch-execution-alerts';
import { createExecutionAlertFixture, type AlertScenario } from '../tests/fixtures/stitch-execution-alerts';
import './stitch-execution-alerts.css';

const money = (cents:number|null) => cents===null?'Indisponível':(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const date = (value:string|null) => value ? new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}) : 'Não informado';
const priorityLabels:Record<ExecutionAlertSeverity,string>={critical:'Crítico',deadline:'Prazo',attention:'Atenção'};
const priorityClasses:Record<ExecutionAlertSeverity,string>={critical:'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container',deadline:'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container',attention:'bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container'};
const typeLabels:Record<ExecutionAlertType,string>={official_blocker:'Impedimento oficial',financial_conflict:'Conflito financeiro',official_deadline:'Prazo oficial',official_pending:'Pendência oficial'};

export function StitchExecutionAlerts({year,tenantId,uid}:{year:number;tenantId:string;uid:string}) {
  const identityKey='synthetic-identity-1';
  const source=useMemo(()=>createExecutionAlertFixture(tenantId,identityKey,uid),[tenantId,uid]);
  const [filters,setFilters]=useState<AlertFilters>({states:['open'],read:'all'});
  const [query,setQuery]=useState('');
  const [scenario,setScenario]=useState<AlertScenario>('normal');
  const [cursor,setCursor]=useState<string>();
  const [previous,setPrevious]=useState<(string|undefined)[]>([]);
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState<{key:string;data:ExecutionAlertPage}|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const generation=useRef(0);
  const request=useMemo(()=>({contractVersion:1 as const,tenantId,years:[year],filters,limit:20,...(cursor?{cursor}:{})}),[tenantId,year,filters,cursor]);
  const key=JSON.stringify(request);
  const page=result?.key===key?result.data:null;
  useEffect(()=>{
    const current=++generation.current;
    setLoading(true);setError('');source.scenario=scenario;
    source.page(request).then(value=>{
      if(current!==generation.current)return;
      if(!validExecutionAlertPage(value,request,identityKey))throw new Error('INCOMPATIBLE');
      setResult({key,data:value});
    }).catch(reason=>{
      if(current!==generation.current)return;
      if(reason instanceof Error&&reason.message==='permission-denied') {setResult(null);setError('Acesso negado no cenário de teste. Os resultados foram removidos.');}
      else if(reason instanceof Error&&reason.message==='CURSOR_EXPIRED'){setCursor(undefined);setPrevious([]);setNotice('A página expirou. A consulta foi reiniciada.');}
      else setError('Não foi possível carregar um retrato válido. Tente novamente. Dados anteriores, quando exibidos, estão desatualizados.');
    }).finally(()=>{if(current===generation.current)setLoading(false);});
    return ()=>{++generation.current;};
  },[source,request,key,revision,scenario]);
  function apply(next:AlertFilters){setFilters(next);setCursor(undefined);setPrevious([]);setNotice('');}
  async function markPage(ids:NonNullable<ExecutionAlertPage['items'][number]['eventRef']>[]) {
    if(busy||!ids.length)return;
    const current=generation.current;setBusy(true);setNotice('');
    try {
      const receipts=await Promise.allSettled(ids.map(event=>source.markRead(event)));
      if(generation.current!==current)return;
      const done=receipts.filter(r=>r.status==='fulfilled').length;
      if(receipts.some(r=>r.status==='rejected'&&r.reason instanceof Error&&r.reason.message==='permission-denied')){setResult(null);setError('Acesso negado. Resultados removidos.');return;}
      setNotice(`${done} de ${ids.length} ${ids.length===1?'leitura confirmada':'leituras confirmadas'} nesta simulação${done<ids.length?'. Alguns itens não foram confirmados; atualize antes de repetir.':'.'}`);
      setCursor(undefined);setPrevious([]);setRevision(v=>v+1);
    } finally {setBusy(false);}
  }
  if(loading&&!page)return <StitchPageLoading label="Carregando alertas de execução…"/>;
  const unread=page?.items.filter(a=>!a.read&&a.eventRef).map(a=>a.eventRef!)??[];
  const priority:ExecutionAlertFilter=filters.priorities?.[0]??'all';
  return <div className="stitch-execution-alerts flex flex-col gap-gutter-lg" style={stitchCardTheme} aria-busy={loading}>
    <p role="status" className="stitch-badge self-start">PRÉVIA · DADOS SINTÉTICOS · relógio demonstrativo {date(page?.evaluatedAt??null)}</p>
    <header className="flex flex-wrap items-end justify-between gap-gutter-md">
      <div className="flex flex-col gap-1"><h1 className="font-headline text-headline-lg">Alertas de Execução</h1><p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Impedimentos, pendências e prazos críticos · exercício {year}.</p></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar alertas por prioridade">{(['all','critical','deadline','attention'] as const).map(p=><button key={p} type="button" aria-pressed={priority===p} className={`rounded-full px-3 py-1.5 text-label-sm ${priority===p?'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-soft-btn':'bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant'}`} onClick={()=>apply({...filters,priorities:p==='all'?undefined:[p]})}>{p==='all'?'Todos':priorityLabels[p]}</button>)}</div>
    </header>
    <form className="rounded-lg bg-light-surface dark:bg-dark-surface atomic-border p-gutter-md flex flex-wrap gap-3 items-end" onSubmit={e=>{e.preventDefault();apply({...filters,query:query.trim()||undefined});}}>
      <label className="text-label-lg flex-1 min-w-48">Buscar alerta<input className="stitch-input" maxLength={120} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Emenda, entidade ou motivo…"/></label>
      <label className="text-label-lg">Situação<select className="stitch-input" value={filters.states?.length===2?'all':filters.states?.[0]??'open'} onChange={e=>apply({...filters,states:e.target.value==='all'?['open','resolved']:[e.target.value as 'open'|'resolved']})}><option value="open">Em aberto</option><option value="resolved">Sanados</option><option value="all">Todas</option></select></label>
      <label className="text-label-lg">Tipo<select className="stitch-input" value={filters.types?.[0]??''} onChange={e=>apply({...filters,types:e.target.value?[e.target.value as ExecutionAlertType]:undefined})}><option value="">Todos os tipos</option>{Object.entries(typeLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <label className="text-label-lg">Fonte<select className="stitch-input" value={filters.sources?.[0]??''} onChange={e=>apply({...filters,sources:e.target.value?[e.target.value]:undefined})}><option value="">Todas as fontes</option>{['SIOP','Transferegov','FNS'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label className="text-label-lg">Leitura<select className="stitch-input" value={filters.read??'all'} onChange={e=>apply({...filters,read:e.target.value as AlertFilters['read']})}><option value="all">Todos</option><option value="unread">Não lidos</option><option value="read">Lidos</option></select></label>
      <Button variant="secondary" type="submit">Buscar</Button><Button variant="quiet" onClick={()=>{setQuery('');apply({states:['open'],read:'all'});}}>Limpar</Button>
    </form>
    {error&&<div role="alert" className="rounded-lg atomic-border p-gutter-md"><p>{error}</p><Button variant="secondary" className="mt-3" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</Button></div>}
    {notice&&<p role="status">{notice}</p>}
    {page&&<>
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch" aria-label="Resumo de alertas">
        <SummaryCard label="Valor com bloqueio comprovado" icon="gpp_maybe" tone="error" metric={page.summary.retained} detail="Parcelas com impedimento; conflitos não compõem este valor."/>
        <SummaryCard label="Valor associado a prazos" icon="schedule" tone="primary" metric={page.summary.deadline} detail="Prazos vencidos ou em até 30 dias; não representa perda confirmada."/>
        <SummaryCard label="Sanados no mês" icon="verified" tone="secondary" metric={page.summary.resolved} detail="Resoluções no mês do relógio demonstrativo, com os demais filtros aplicados."/>
      </section>
      <div className="flex flex-wrap justify-between items-center gap-3"><p className="text-body-sm">{page.summary.counts.all} alertas · {page.summary.amendments} emendas · {unread.length} não lidos nesta página</p><div className="flex gap-2"><Button variant="secondary" disabled={busy||loading||!unread.length} onClick={()=>void markPage(unread)}>Marcar página como lida</Button><Button variant="quiet" disabled={loading||busy} onClick={()=>setRevision(v=>v+1)}>Atualizar</Button></div></div>
      <section className="flex flex-col gap-3" aria-label="Lista priorizada de alertas">
        {!page.items.length&&<p role="status" className="rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-lg atomic-border">{page.snapshot.sources.every(s=>s.coverage==='confirmed'&&!s.stale)?'Nenhum alerta corresponde ao recorte deste cenário.':'Nenhum alerta disponível neste recorte. A cobertura incompleta não confirma ausência de pendências.'}</p>}
        {page.items.map(alert=><article key={alert.id} data-severity={alert.priority} className="rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-md shadow-soft-premium atomic-border flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-label-sm ${priorityClasses[alert.priority]}`}>{priorityLabels[alert.priority]}</span><span className="font-mono text-mono-sm">{alert.amendment??alert.officialRecordId}</span><span className="stitch-badge">{alert.source}</span><span className="text-label-sm">{alert.state==='resolved'?'Sanado':alert.read?'Lido':'Não lido'}{alert.origin==='baseline'?' · Linha de base':''}</span></div>
            <Button variant="secondary" disabled={alert.read||!alert.eventRef||busy||loading} onClick={()=>alert.eventRef&&void markPage([alert.eventRef])}><Icon name={alert.read?'done_all':'done'}/>{alert.read?'Lido':'Marcar como lido'}</Button></div>
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-headline text-title-md">{alert.title}</h2><span className="font-headline text-title-md tabular-nums">{alert.beneficiary} · {money(alert.value.amountCents)}</span></div>
          {alert.deadline&&<p className="text-label-lg">{alert.state==='resolved'?'Prazo registrado no encerramento':alert.deadline.overdue?'Prazo vencido':alert.deadline.daysRemaining===0?'Vence hoje':`Vence em ${alert.deadline.daysRemaining} dias`} · {alert.deadline.precision==='date'?alert.deadline.date.split('-').reverse().join('/'):date(alert.deadline.date)} · Brasília</p>}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3"><div className="rounded-md bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 p-3 atomic-border flex flex-col gap-1"><span className="text-label-sm uppercase">{typeLabels[alert.type]} · evidência sintética</span><p className="text-body-sm">{alert.officialText}</p><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{alert.interpretation}</p></div><div className="rounded-md bg-light-surface-variant/30 dark:bg-dark-surface-variant/30 p-3 border border-dashed border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Tratativa do gabinete</span><p className="text-body-sm">{alert.treatment??'Nenhuma tratativa registrada nesta simulação.'}</p><p className="text-body-sm">Links para a emenda indisponíveis: estes exemplos não pertencem à base da Consulta e do Kanban.</p></div></div>
          <details className="text-body-sm"><summary className="cursor-pointer">Fonte e datas da evidência</summary><dl className="grid sm:grid-cols-2 gap-2 mt-3"><div><dt>Registro</dt><dd>{alert.officialRecordId}</dd></div><div><dt>Publicado pela fonte</dt><dd>{date(alert.evidence.sourcePublishedAt)}</dd></div><div><dt>Consultado</dt><dd>{date(alert.evidence.checkedAt)}</dd></div><div><dt>Resolução detectada</dt><dd>{date(alert.resolvedAt)}</dd></div></dl><p className="mt-2">Evidência demonstrativa · nenhuma consulta oficial realizada.</p></details>
        </article>)}
      </section>
      <nav aria-label="Paginação dos alertas" className="flex justify-between items-center"><span className="text-body-sm">Página {previous.length+1}</span><div className="flex gap-2"><Button variant="secondary" disabled={!previous.length||loading||busy} onClick={()=>{setCursor(previous.at(-1));setPrevious(p=>p.slice(0,-1));}}>Anterior</Button><Button variant="secondary" disabled={!page.nextCursor||loading||busy} onClick={()=>{setPrevious(p=>[...p,cursor]);setCursor(page.nextCursor??undefined);}}>Próxima</Button></div></nav>
      <footer className="rounded-lg bg-light-surface/85 dark:bg-dark-surface/85 atomic-border px-gutter-lg py-3 flex flex-col gap-3"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Cobertura do cenário · os valores dos cards não são somáveis entre si</span>{page.snapshot.sources.map(s=><div key={s.source} className="text-body-sm"><strong>{s.source}</strong> · {s.coverage==='confirmed'?'Cobertura completa no cenário':'Cobertura parcial no cenário'}{s.stale||error?' · Desatualizado':''}<p>Última tentativa: {date(s.lastAttemptAt)} · Último sucesso: {date(s.lastSuccessAt)}</p>{s.reason&&<p>{s.reason}</p>}</div>)}</footer>
    </>}
    <details className="text-body-sm rounded-lg atomic-border p-3"><summary className="cursor-pointer">Cenários da prévia</summary><label className="block mt-3 text-label-lg">Resposta simulada<select className="stitch-input" value={scenario} onChange={e=>{setCursor(undefined);setPrevious([]);setScenario(e.target.value as AlertScenario);}}>{[['normal','Dados disponíveis'],['partial','Fonte parcial e desatualizada'],['empty','Sem ocorrências'],['unavailable','Serviço indisponível'],['denied','Acesso negado'],['malformed','Resposta incompatível']].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label><p className="mt-2">Leitura simulada apenas nesta sessão. Nenhum dado é enviado ao backend.</p></details>
  </div>;
}
function SummaryCard({label,icon,tone,metric,detail}:{label:string;icon:string;tone:'error'|'primary'|'secondary';metric:AlertMetric;detail:string}) {
  const color=tone==='error'?'text-light-error dark:text-dark-error':tone==='primary'?'text-light-primary dark:text-dark-primary':'text-light-secondary dark:text-dark-secondary';
  return <article className="h-full rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-md shadow-soft-premium atomic-border flex flex-col justify-between gap-2"><div className="flex items-center justify-between gap-2"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">{label}</span><span className={color}><Icon name={icon}/></span></div><span className={`font-headline text-headline-lg tabular-nums ${color}`}>{money(metric.amountCents)}</span>{metric.coverage!=='confirmed'&&<span className="text-body-sm">Subtotal conhecido: {money(metric.knownAmountCents)} · {metric.excluded} parcelas excluídas/indisponíveis · cobertura {metric.coverage==='partial'?'parcial':'indisponível'}</span>}<span className="text-body-sm">{metric.count} alertas · {metric.amendments} emendas</span><span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{detail}</span></article>;
}
