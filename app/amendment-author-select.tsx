'use client';
import {useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {requestAmendments} from './amendments-client';
type Author={name:string;code:string;office?:string;source?:string};
const normalized=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function AmendmentAuthorSelect({tenantId,year,name,code,disabled,onChange}:{tenantId:string;year:number;name:string;code:string;disabled?:boolean;onChange:(a:Author)=>void}){
 const [rows,setRows]=useState<Author[]>([]),[office,setOffice]=useState('all'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[coverage,setCoverage]=useState('');
 useEffect(()=>{let active=true;setBusy(true);setError('');setRows([]);setCoverage('');
 const call=httpsCallable<any,any>(functions,'createPerson',{timeout:540000});
 Promise.allSettled([requestAmendments<any>(tenantId,'authors',{year}),call({action:'parliamentarianCatalog',source:'camara'}),call({action:'parliamentarianCatalog',source:'senado'})]).then(results=>{
  if(!active)return;const authors=results[0];if(authors.status==='rejected'){setError('Não foi possível carregar o catálogo de autores deste ano.');return;}
  setCoverage(authors.value.data.sources?.map((s:any)=>s.message).join(' ')||'');
  const federal=results[1].status==='fulfilled'?results[1].value.data.rows:[],senate=results[2].status==='fulfilled'?results[2].value.data.rows:[];
  const list:Author[]=authors.value.data.rows.map((a:Author)=>{const f=federal.filter((p:any)=>normalized(p.name)===normalized(a.name)),s=senate.filter((p:any)=>normalized(p.name)===normalized(a.name));return {...a,office:f.length===1&&!s.length?'6':s.length===1&&!f.length?'5':'unknown'};});setRows(list);
 }).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[tenantId,year]);
 useEffect(()=>{const matches=rows.filter(a=>normalized(a.name)===normalized(name));if(matches.length===1&&matches[0].code!==code)onChange(matches[0]);},[rows,name,code]);
 const shown=rows.filter(a=>(office==='all'||a.office===office)&&(!query||normalized(a.name).includes(normalized(query))||a.code.includes(query.trim()))),selected=shown.find(a=>a.code===code&&normalized(a.name)===normalized(name));
 return <div className="grid gap-3 md:grid-cols-2">
 <label>Cargo<select className="block w-full rounded border bg-background p-2" disabled={disabled} value={office} onChange={e=>{setOffice(e.target.value);if(e.target.value!=='all'&&!rows.some(a=>a.code===code&&normalized(a.name)===normalized(name)&&a.office===e.target.value))onChange({name:'',code:''});}}><option value="all">Todos os autores federais disponíveis</option><option value="6">Deputado federal em exercício</option><option value="5">Senador em exercício</option><option value="unknown">Demais autores / cargo não confirmado</option><option value="state">Deputado estadual ou distrital</option></select></label>
 <label className="md:col-span-2">Buscar autor<input className="block w-full rounded border bg-background p-2" placeholder="Nome ou código orçamentário" value={query} onChange={e=>setQuery(e.target.value)} disabled={disabled||busy}/></label>
 <label>Autor da emenda<select className="block w-full rounded border bg-background p-2" disabled={disabled||busy||office==='state'} value={selected?`${selected.code}:${selected.name}`:''} onChange={e=>{const a=shown.find(a=>`${a.code}:${a.name}`===e.target.value);if(a)onChange(a);}}><option value="">{busy?'Carregando autores…':name?`${name}${code?' · código '+code:''}`:'Selecione o autor'}</option>{shown.map(a=><option key={`${a.code}:${a.name}`} value={`${a.code}:${a.name}`}>{a.name} · {a.code}</option>)}</select></label>
 {office==='state'?<p className="text-sm md:col-span-2">Deputados estaduais e distritais apresentam emendas ao orçamento local. A consulta estadual ainda precisa da integração do respectivo estado; as fontes conectadas aqui cobrem emendas federais.</p>:<p className="text-xs text-muted-foreground md:col-span-2">Código orçamentário: {code||'não identificado'}. Preenchido pela identificação oficial do autor. Autores da LOA e de transferências especiais do ano selecionado, incluindo autores que já saíram do mandato. O filtro de cargo indica exercício atual; para anos anteriores, use todos os autores. A presença no catálogo não garante dados de execução nas fontes conectadas.</p>}
 {coverage&&<p className="text-xs text-muted-foreground md:col-span-2">{coverage} {rows.length} autores disponíveis.</p>}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
