import {AmendmentClientCache} from './amendment-client-cache';
import {AmendmentDetailList} from './amendment-detail-pagination';
import {SiopRecordIdTooltip} from './amendment-siop-record-tooltip';
import {AmendmentProvenance,AmendmentRawPayloads} from './amendment-raw-payloads';
import {fnasAwaitingCollection,fnasAwaitingCollectionMessage} from './amendment-fnas-coverage';

type Coverage={source:string;status:string;message:string;reason:string};
type Reference={source:string;sourceRecordId:string;value:number|null;reason:string};
type CoverageArea={key:'identification'|'planning'|'financial'|'physical'|'accountability';label:string;percentage:number;covered:number;total:number;status:'complete'|'partial'|'unavailable';message:string;criteria:{key:string;label:string;covered:boolean}[]};
export type Dossier={
  route:{sector:string;agency:string|null;actions:string[];applicationModes:string[];expenseGroups:string[];object:string|null;basis:string;coverage:Coverage[]};
  coverageAreas?:CoverageArea[];
  calculations:{field:'committed'|'settled'|'paid';value:number|null;rule:string;included:Reference[];excluded:Reference[]}[];
  timeline:{id:string;date:string;stage:string;title:string;source:string;sourceRecordId:string;documentCode?:string}[];
  objects:{stage:string;value:string;source:string;sourceRecordId:string}[];
  physicalExecution:{status:string;message:string;projects:{projectId:string;name:string|null;situation:string|null;percent:number|null;updatedAt:string|null;sourceRecordId:string}[]};
  accountability:{status:string;message:string};
};

const names:Record<string,string>={discricionarias:'Transferegov — Discricionárias e Legais',siop:'SIOP',transparencia:'Portal da Transparência',transferegov:'Transferegov — especiais',parcerias:'Transferegov — parcerias','execucao-direta':'Execução direta / Portal','investsus-fns':'FNS — portal público',fnas:'FNAS — repasses fundo a fundo',fnde:'FNDE (não conectado)',estruturasuas:'EstruturaSUAS (legado)','simec-fnde':'SIMEC / FNDE (legado)',obrasgov:'Obrasgov'};
const sectorNames:Record<string,string>={health:'Saúde',social:'Assistência social',education:'Educação',general:'Execução geral',undetermined:'Rota não determinada'};
const money=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

export function AmendmentDossierView({dossier,provenance=[],tenantId,year,amendment,onSelectReference,onSelectDocument,cache}: {
  dossier:Dossier;provenance?:AmendmentProvenance[];tenantId:string;year:number;amendment:string;
  onSelectReference:(source:string,sourceRecordId:string)=>void;onSelectDocument:(code:string,source:string)=>void;cache:AmendmentClientCache;
}){
  const reference=(source:string,id:string)=><><button type="button" className="break-all text-left text-primary underline" onClick={()=>onSelectReference(source,id)}>{id}</button>{source==='siop'&&<SiopRecordIdTooltip id={id}/>}</>;
  return <div className="space-y-4">
    <section className="rounded-xl border p-4 space-y-3">
      <div><h3 className="font-bold">Cobertura do rastreamento</h3><p className="text-xs text-muted-foreground">Percentual de critérios documentais encontrados em cada área. Não representa percentual do recurso corretamente aplicado.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(dossier.coverageAreas||[]).map(area=><details key={area.key} className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer list-none"><span className="flex items-center justify-between gap-3"><strong>{area.label}</strong><span className={area.status==='complete'?'text-emerald-700 dark:text-emerald-300':area.status==='partial'?'text-amber-700 dark:text-amber-300':'text-muted-foreground'}>{area.percentage}%</span></span><span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Cobertura de ${area.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={area.percentage}><span className="block h-full rounded-full bg-primary" style={{width:`${area.percentage}%`}}/></span><span className="mt-1 block text-xs text-muted-foreground">{area.covered} de {area.total} critérios</span></summary>
          <p className="mt-3 text-xs text-muted-foreground">{area.message}</p>
          <ul className="mt-2 space-y-1">{area.criteria.map(item=><li key={item.key}>{item.covered?'✓':'○'} {item.label}</li>)}</ul>
        </details>)}
        {!dossier.coverageAreas?.length&&<p className="text-sm text-muted-foreground">Cobertura ainda não calculada neste retrato. Atualize o detalhamento da emenda.</p>}
      </div>
    </section>
    <section className="rounded-xl border p-4 space-y-2">
      <h3 className="font-bold">Linha do tempo</h3>
      {dossier.timeline.length?<AmendmentDetailList items={dossier.timeline} label="eventos" render={event=><p key={event.id} className="border-t pt-2 text-sm"><strong>{event.date}</strong> · {event.stage===event.title?event.stage:`${event.stage} · ${event.title}`}<span className="block text-xs text-muted-foreground">{names[event.source]||event.source} · registro {reference(event.source,event.sourceRecordId)}{event.documentCode&&event.documentCode!==event.sourceRecordId&&<> · documento <button type="button" className="text-primary underline" onClick={()=>onSelectDocument(event.documentCode!,event.source)}>{event.documentCode}</button></>}</span></p>}/>:<p className="text-sm text-muted-foreground">As fontes consultadas não publicaram datas de evento para esta emenda.</p>}
    </section>
    <section className="rounded-xl border p-4 space-y-2">
      <h3 className="font-bold">Objeto por etapa</h3>
      {(['indication','proposal','instrument'] as const).map(stage=>{const objects=dossier.objects.filter(item=>item.stage===stage);return <div key={stage} className="border-t pt-2 text-sm"><strong>{stage==='indication'?'Indicação':stage==='proposal'?'Proposta / plano':'Instrumento'}</strong>{objects.length?<AmendmentDetailList items={objects} label="objetos" render={item=><p key={`${item.source}:${item.sourceRecordId}`}>{item.value}<span className="block text-xs text-muted-foreground">{names[item.source]||item.source} · {reference(item.source,item.sourceRecordId)}</span></p>}/>:<p className="text-muted-foreground">Objeto não publicado nas fontes conectadas.</p>}</div>;})}
    </section>
    <section className="rounded-xl border p-4 space-y-2 text-sm">
      <h3 className="font-bold">Execução física e prestação de contas</h3>
      <p>Execução física: {dossier.physicalExecution.message}</p>
      <AmendmentDetailList items={dossier.physicalExecution.projects} label="projetos" render={project=><p key={project.projectId} className="border-t pt-2"><strong>Projeto {project.projectId}</strong> · {project.name||'Nome não informado'} · {project.situation||'Situação não informada'} · {project.percent===null?'Percentual não informado':`${project.percent}% da execução física do projeto`}<span className="block text-xs text-muted-foreground">Atualização: {project.updatedAt||'não informada'} · registro {reference('obrasgov',project.sourceRecordId)}</span></p>}/>
      <p>Prestação de contas: {dossier.accountability.message}</p>
    </section>
    <details className="rounded-xl border p-4 space-y-2 text-sm"><summary className="cursor-pointer font-bold">Evidência e payloads</summary><p className="mt-2 text-xs text-muted-foreground">Cada consulta guarda uma cópia imutável com identificador da execução e hash SHA-256. Uma resposta pode reunir várias emendas.</p><AmendmentRawPayloads provenance={provenance} tenantId={tenantId} year={year} amendment={amendment} cache={cache}/></details>
    <details className="rounded-xl border p-4 space-y-3"><summary className="cursor-pointer font-bold">Cobertura das fontes</summary><p className="mt-2 text-sm">{sectorNames[dossier.route.sector]||dossier.route.sector} · UO {dossier.route.agency||'não informada'} · ação {dossier.route.actions.join(', ')||'não informada'} · modalidade {dossier.route.applicationModes.join(', ')||'não informada'} · GND {dossier.route.expenseGroups.join(', ')||'não informado'}</p><p className="text-xs text-muted-foreground">{dossier.route.basis}</p><AmendmentDetailList items={dossier.route.coverage} label="fontes" render={coverage=><div key={coverage.source} className="border-t pt-2 text-sm"><strong>{names[coverage.source]||coverage.source}</strong> · {fnasAwaitingCollection(coverage.source,coverage.status,year)?'Sem coleta neste retrato':coverage.status==='ok'?'Consulta concluída':coverage.status==='partial'?'Cobertura parcial':coverage.status==='not_connected'?'Pendente de integração':coverage.status==='not_linked'?'Sem vínculo ou endpoint':coverage.status==='unauthorized'?'Acesso não autorizado':'Consulta indisponível'}<p className="text-muted-foreground">{fnasAwaitingCollection(coverage.source,coverage.status,year)?fnasAwaitingCollectionMessage:`${coverage.reason}. ${coverage.message}`}</p></div>}/></details>
    <details className="rounded-xl border p-4 space-y-2"><summary className="cursor-pointer font-bold">Memória de cálculo</summary><p className="mt-2 text-xs text-muted-foreground">Valores consolidados pertencem a etapas diferentes; as parcelas excluídas não entram no total.</p>{dossier.calculations.map(calculation=><details key={calculation.field} className="border-t pt-2 text-sm"><summary className="cursor-pointer font-semibold">{calculation.field==='committed'?'Empenhado':calculation.field==='settled'?'Liquidado':'Pago'}: {money(calculation.value)} · Ver memória de cálculo</summary><p className="mt-2">{calculation.rule}</p><p className="mt-2 font-medium">Incluídas</p>{calculation.included.length?<AmendmentDetailList items={calculation.included} label="parcelas incluídas" render={item=><p key={`${item.source}:${item.sourceRecordId}`} className="break-all">{names[item.source]||item.source} · {reference(item.source,item.sourceRecordId)} · {money(item.value)} · {item.reason}</p>}/>:<p>Nenhuma parcela com valor consolidado confirmado.</p>}<p className="mt-2 font-medium">Excluídas ({calculation.excluded.length})</p><AmendmentDetailList items={calculation.excluded} label="parcelas excluídas" render={item=><p key={`${item.source}:${item.sourceRecordId}`} className="break-all text-muted-foreground">{names[item.source]||item.source} · {reference(item.source,item.sourceRecordId)} · {item.reason}</p>}/></details>)}</details>
  </div>;
}
