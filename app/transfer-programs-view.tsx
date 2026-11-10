'use client';
import {useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export type TransferProgram={
 id:string;sourceId:string;code:string;name:string;year:number;ministry:string;executor:string;budgetAction:string;actionCode:string;instrument:string;eligibilities:string[];states:string[];qualification:string;callForProjects:boolean;rps:string[];rpEvidence:string;matchedAmendments:string[];windowKind:string;windowLabel:string;startDate:string;endDate:string;status:'open'|'closing'|'upcoming'|'expired'|'unknown';daysToDeadline:number|null;sourceUrl:string;
};
export type ProgramNotification={id:string;title:string;note:string;read:boolean;createdAt:string;program:TransferProgram};
type Result={rows:TransferProgram[];page:number;total:number;hasMore:boolean;checkedAt:string;coverage:string;sourceUrl:string;uf:string};
const statusLabel:Record<TransferProgram['status'],string>={open:'Aberto',closing:'Prazo próximo',upcoming:'Abre em breve',expired:'Encerrado',unknown:'Prazo não informado'};
const statusColor:Record<TransferProgram['status'],string>={open:'text-emerald-700',closing:'text-amber-700',upcoming:'text-blue-700',expired:'text-muted-foreground',unknown:'text-muted-foreground'};
const date=(value:string)=>value?value.split('-').reverse().join('/'):'Não informada';

export function TransferProgramsView({tenantId,year,notifications,onRead}:{tenantId:string;year:number;notifications:ProgramNotification[];onRead:(id:string)=>void}){
 const [filters,setFilters]=useState({search:'',status:'attention',rp:'',instrument:'',eligibility:''});
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(page=1){
  setBusy(true);setError('');
  try{const response=await httpsCallable<unknown,Result>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'programs',filter:{...filters,year,page}});setResult(response.data);}
  catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar os programas.');}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[tenantId,year]);
 return <article className="rounded-2xl border bg-card p-5 space-y-5">
  <div><p className="eyebrow">Transferegov</p><h2 className="text-xl font-bold">Programas, chamamentos e prazos</h2><p className="mt-1 text-sm text-muted-foreground">Programas disponibilizados para a UF do parlamentar. O sistema reúne prazos, público elegível, instrumento, ação orçamentária e RP, e sinaliza quando a classificação foi inferida.</p></div>
  {!!notifications.length&&<section className="rounded-xl border border-amber-300 p-4"><h3 className="font-bold">Alertas de programas</h3>{notifications.map(notification=><div key={notification.id} className="mt-3 border-t pt-3"><strong>{notification.title}{notification.read?' · lido':''}</strong><p className="text-sm">{notification.program.code} · {notification.program.name}</p><p className="text-sm">Prazo: {date(notification.program.endDate)} · {notification.program.rps.join(', ')||'RP não informado'}</p><p className="text-xs text-muted-foreground">{notification.note} Detectado em {new Date(notification.createdAt).toLocaleString('pt-BR')}.</p>{!notification.read&&<Button size="sm" variant="ghost" onClick={()=>onRead(notification.id)}>Marcar como lido</Button>}</div>)}</section>}
  <div className="grid gap-3 md:grid-cols-5">
   <label className="text-sm md:col-span-2">Programa, ação ou ministério<Input value={filters.search} onChange={e=>setFilters({...filters,search:e.target.value})} placeholder="Buscar no catálogo"/></label>
   <label className="text-sm">Situação<select className="block w-full rounded border bg-background p-2" value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="attention">Abertos e vencendo</option><option value="closing">Prestes a vencer</option><option value="open">Abertos</option><option value="upcoming">Ainda não abertos</option><option value="expired">Encerrados</option><option value="unknown">Prazo não informado</option><option value="">Todos</option></select></label>
   <label className="text-sm">Resultado Primário<select className="block w-full rounded border bg-background p-2" value={filters.rp} onChange={e=>setFilters({...filters,rp:e.target.value})}><option value="">Todos</option><option value="RP6">RP6 · Individual</option><option value="RP8">RP8 · Comissão</option><option value="RP2">RP2 · Discricionário</option></select></label>
   <label className="text-sm">Instrumento<Input value={filters.instrument} onChange={e=>setFilters({...filters,instrument:e.target.value})} placeholder="Convênio, contrato…"/></label>
   <label className="text-sm md:col-span-2">Público elegível<Input value={filters.eligibility} onChange={e=>setFilters({...filters,eligibility:e.target.value})} placeholder="Município, OSC, consórcio…"/></label>
   <div className="self-end"><Button disabled={busy} onClick={()=>load()}>{busy?'Consultando…':'Aplicar filtros'}</Button></div>
  </div>
  {error&&<p role="alert" className="rounded-xl border border-destructive p-3 text-destructive">{error}</p>}
  {result&&<>
   <div className="rounded-xl bg-muted/50 p-4"><strong>{result.total} {result.total===1?'prazo encontrado':'prazos encontrados'} para {result.uf} em {year}</strong><p className="text-xs text-muted-foreground">Atualizado em {new Date(result.checkedAt).toLocaleString('pt-BR')}. Um programa pode aparecer mais de uma vez quando possui instrumentos ou janelas de proposta diferentes.</p></div>
   {!result.rows.length&&<p>Nenhum programa corresponde aos filtros. Isso não comprova que não existam oportunidades em fontes fora deste catálogo.</p>}
   <div className="space-y-3">{result.rows.map(program=><section key={program.id} className="rounded-xl border p-4 space-y-2">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-muted-foreground">{program.ministry||'Órgão não informado'} · {program.code}</p><h3 className="font-bold">{program.name}</h3></div><strong className={statusColor[program.status]}>{statusLabel[program.status]}{program.daysToDeadline!==null&&program.daysToDeadline>=0?` · ${program.daysToDeadline} dias`:''}</strong></div>
    <div className="grid gap-2 text-sm md:grid-cols-3"><p><span className="block text-xs text-muted-foreground">Período</span>{program.windowLabel}: {date(program.startDate)} a {date(program.endDate)}</p><p><span className="block text-xs text-muted-foreground">Instrumento</span>{program.instrument}</p><p><span className="block text-xs text-muted-foreground">Ação orçamentária</span>{program.budgetAction||'Não informada'}{program.actionCode&&program.actionCode!==program.budgetAction?` · ação ${program.actionCode}`:''}</p><p><span className="block text-xs text-muted-foreground">RP</span>{program.rps.join(', ')||'Não informado'}<span className="block text-xs text-muted-foreground">{program.rpEvidence}</span></p><p className="md:col-span-2"><span className="block text-xs text-muted-foreground">Público elegível</span>{program.eligibilities.join(' · ')||'Não informado pela fonte'}</p></div>
    {program.matchedAmendments.length>0&&<p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800"><strong>Cruzamento com emendas indicadas:</strong> {program.matchedAmendments.join(', ')}</p>}
    <p className="text-xs text-muted-foreground">{program.qualification||'Qualificação da proposta não informada'}{program.callForProjects?' · Chamamento de projeto':''}</p>
    <a className="text-xs underline" href={program.sourceUrl} target="_blank" rel="noreferrer">Conferir documentação da fonte oficial</a>
   </section>)}</div>
   <div className="flex items-center gap-3"><Button variant="outline" disabled={busy||result.page===1} onClick={()=>load(result.page-1)}>Anterior</Button><span className="text-sm">Página {result.page}</span><Button variant="outline" disabled={busy||!result.hasMore} onClick={()=>load(result.page+1)}>Próxima</Button></div>
   <p className="text-xs text-muted-foreground">{result.coverage} A elegibilidade final depende dos critérios completos do programa e deve ser conferida no Transferegov.</p>
  </>}
 </article>;
}
