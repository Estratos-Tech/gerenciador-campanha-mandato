'use client';
import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import {Button} from '@/components/ui/button';
import {AmendmentDocumentView} from './amendment-document-view';
import type {AmendmentConflict} from './amendment-conflicts-panel';
type Link={id:string;amendment:string;type:string;author:string;supporter:string;beneficiary:string;municipality:string;uf:string;reference:string;budgetUnit:string;relationship:string;indicated:number|null;committed:number|null;paid:number|null;cancelled:number|null;source:string;sourceUrl:string;date:string};
type Result={rows:Link[];sources:{source:string;status:string;message:string}[];checkedAt:string;partial:boolean;coverage:string;conflictCount:number;conflicts:AmendmentConflict[]};
const names:Record<string,string>={RP3:'Comissão',RP5:'Relator',RP7:'Bancada',RP8:'Comissão mista permanente'};
const money=(n:number|null)=>n===null?'Não informado nesta fonte':n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
type DocumentRow={document:string;commitment:boolean;payment:boolean;phase:string;date:string;species:string};
function CollectiveDocuments({tenantId,amendment}:{tenantId:string;amendment:string}){
  const [documents,setDocuments]=useState<DocumentRow[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function load(){setBusy(true);setError('');try{const r=await httpsCallable<unknown,{documents:DocumentRow[]}>(functions,'createPerson',{timeout:180000})({tenantId,action:'amendments',amendmentsAction:'collectiveDocuments',filter:{year:Number(amendment.slice(0,4))},amendment});setDocuments(r.data.documents);}catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar os documentos.');}finally{setBusy(false);}}
  if(documents===null)return <div className="mt-3"><Button variant="outline" size="sm" disabled={busy} onClick={load}>{busy?'Consultando documentos…':'Ver empenhos e pagamentos oficiais'}</Button>{error&&<p role="alert" className="mt-2 text-destructive">{error}</p>}</div>;
  return <div className="mt-4 space-y-3"><h4 className="font-semibold">Documentos de execução</h4>{!documents.length&&<p className="text-sm">Nenhum empenho, liquidação ou pagamento foi publicado para esta emenda.</p>}{documents.map(d=><div key={d.document} className="rounded-xl border p-3 text-sm"><p className="font-semibold">{d.commitment?'Nº empenho':d.payment?'Nº pagamento (OB)':'Nº documento'}: {d.document}</p><p>{d.phase||'Fase não informada'}{d.species?` · ${d.species}`:''}{d.date?` · ${d.date}`:''}</p><AmendmentDocumentView tenantId={tenantId} amendment={amendment} document={d.document} collective/></div>)}</div>;
}
export function CollectiveAmendmentsView({tenantId,year,name,type,refreshVersion=0,onConflicts}:{tenantId:string;year:number;name:string;type:string;refreshVersion?:number;onConflicts?:(conflicts:AmendmentConflict[])=>void}){
  const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const generation=useRef(0);
  async function refresh(){const request=++generation.current;setBusy(true);setError('');setResult(null);
    try{const r=await httpsCallable<unknown,Result>(functions,'createPerson',{timeout:180000})({tenantId,action:'amendments',amendmentsAction:'collectiveSearch',filter:{year}});if(request===generation.current)setResult(r.data);}
    catch(e){if(request===generation.current)setError(e instanceof Error?e.message:'Não foi possível consultar os vínculos.');}
    finally{if(request===generation.current)setBusy(false);}
  }
  useEffect(()=>{void refresh();return()=>{generation.current++;};},[tenantId,year,refreshVersion]);
  useEffect(()=>{onConflicts?.(result?.conflicts||[]);},[result,onConflicts]);
  const rows=result?.rows.filter(r=>type==='all'||r.type===type)||[];
  const codes=[...new Set(rows.map(r=>r.amendment))];
  return <section hidden={type==='RP6'} aria-label="Emendas coletivas" className="border-t pt-5 space-y-4">
    <div><h3 className="text-xl font-bold">{names[type]||'Bancada, comissão e relator'}</h3><p className="text-sm text-muted-foreground">Somente emendas com vínculo de {name} identificado nas fontes oficiais. Autoria coletiva e participação do parlamentar são apresentadas separadamente.</p></div>
    {busy&&<p role="status" className="text-sm">Consultando emendas coletivas…</p>}
    {error&&<p role="alert" className="text-destructive">{error} Nenhum vínculo foi presumido.</p>}
    {result&&<><p className="font-semibold">{codes.length} emenda(s) · {rows.length} vínculo(s) retornado(s) nesta consulta</p><p className="rounded-xl bg-muted/50 p-3 text-sm">{result.coverage}</p>
      {result.partial&&<p role="status" className="text-amber-700">Cobertura incompleta: há dados de vínculo ou execução ainda indisponíveis pelas APIs. Isso não significa que não existem outras emendas vinculadas.</p>}
      {codes.map(code=>{const links=rows.filter(r=>r.amendment===code);return <details key={code} className="rounded-xl border p-4"><summary className="cursor-pointer font-bold">{names[links[0].type]} · {code} · {links.length} vínculo(s)</summary><p className="mt-2 text-sm">Autor formal: {links[0].author}. Vínculo identificado para {name}: {links[0].relationship.toLowerCase()}.</p>
        {links.map(r=><section key={r.id} className="mt-4 border-t pt-4 space-y-3 text-sm"><h3 className="font-semibold">{r.relationship} · {r.reference}</h3><div className="grid gap-2 rounded-xl bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-4"><p><span className="block text-xs text-muted-foreground">Qual RP?</span><strong>{r.type}</strong></p><p><span className="block text-xs text-muted-foreground">Exercício</span><strong>{year}</strong></p><p><span className="block text-xs text-muted-foreground">Emenda</span><strong>{code}</strong></p><p><span className="block text-xs text-muted-foreground">Unidade orçamentária</span><strong>{r.budgetUnit||'Não informada nesta fonte'}</strong></p><p className="sm:col-span-2"><span className="block text-xs text-muted-foreground">Beneficiário</span><strong>{r.beneficiary||'Não informado'}</strong>{r.municipality&&<span> · {r.municipality}/{r.uf}</span>}</p><p><span className="block text-xs text-muted-foreground">Nº Empenho</span><strong>Consultar documentos abaixo</strong></p><p><span className="block text-xs text-muted-foreground">Nº Pagamento</span><strong>Consultar documentos abaixo</strong></p></div><p>Parlamentar identificado na fonte: {r.supporter}</p>
          {r.relationship==='Indicação de beneficiário'?<><p><strong>Valor vinculado à indicação de {name}:</strong> {money(r.indicated)}</p><p className="text-muted-foreground">Indicação nominal registrada; as APIs não individualizam quanto deste valor foi efetivamente pago. O valor indicado não comprova transferência.</p></>:<><p className="font-semibold">{r.paid===null?'Pagamento não informado nesta fonte':r.paid>0?'Há pagamento registrado na emenda coletiva':'Sem pagamento registrado na emenda coletiva'}</p><div className="grid gap-2 sm:grid-cols-4"><p>Valor total empenhado: {money(r.committed)}</p><p>Valor total pago: {money(r.paid)}</p><p>Cancelado: {money(r.cancelled)}</p><p>Pago na parcela de {name}: Não individualizado pela fonte</p></div><p className="text-muted-foreground">Valores totais da emenda coletiva. O dinheiro é destinado ao beneficiário, não ao parlamentar. O vínculo institucional com a bancada não permite atribuir uma parcela paga a {name}.</p></>}
          {r.date&&<p>Última movimentação informada: {r.date}</p>}<a className="underline text-primary" href={r.sourceUrl} target="_blank" rel="noreferrer">Conferir registro oficial · {r.source}</a></section>)}<CollectiveDocuments tenantId={tenantId} amendment={code}/>
      </details>;})}
      {!codes.length&&<p>Nenhum vínculo deste tipo foi localizado para o parlamentar e ano selecionados nas bases consultadas.</p>}
      <details className="text-sm"><summary className="cursor-pointer">Cobertura e atualização</summary><p>Consulta em {new Date(result.checkedAt).toLocaleString('pt-BR')}. As consultas utilizam exclusivamente APIs. O horário desta consulta não é a data de publicação dos dados oficiais.</p>{result.sources.map(s=><p key={s.source} className="mt-2">{s.source}: {s.status==='ok'?'consultada':'indisponível'}. {s.message}</p>)}<p className="mt-2">O monitor verifica as fontes a cada 60 minutos quando habilitado. Enquanto a cobertura das coletivas estiver incompleta, os alertas dessa categoria ficam pendentes e o histórico é preservado. Nas fontes disponíveis, a primeira consulta estabelece a referência inicial. A publicação oficial pode ter atraso; não há garantia de tempo real.</p></details>
    </>}
  </section>;
}
