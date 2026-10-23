'use client';
import {useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {BRAZIL_STATES,TSE_OFFICES,loadTseResult,candidatePhotoUrl,officialResultUrl} from '@/lib/tse-results';
import type {ParliamentarianIdentity} from '@/lib/campaign-types';
export function ParliamentarianSelect({value,onChange}:{value:ParliamentarianIdentity|null;onChange:(p:ParliamentarianIdentity|null)=>void}){
 const [source,setSource]=useState<'camara'|'senado'|'tse'>(value?.source||'camara');
 const [uf,setUf]=useState(value?.uf||'ro'),[office,setOffice]=useState(value?.officeCode||'6'),[rows,setRows]=useState<ParliamentarianIdentity[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setBusy(true);setError('');setRows([]);(async()=>{
  if(source==='tse'){const o=TSE_OFFICES.find(o=>o.code===office)!;const r=await loadTseResult({office:o,uf});return r.candidates.filter(p=>p.elected).map(p=>({source:'tse' as const,id:p.sequence,name:p.ballotName,uf,officeCode:office,party:p.party,photoUrl:candidatePhotoUrl({office:o,uf,sequence:p.sequence}),officialUrl:officialResultUrl(),status:p.status||'Eleito',candidateNumber:p.number,electionYear:2026}));}
  const r=await httpsCallable<unknown,{rows:ParliamentarianIdentity[]}>(functions,'createPerson')({action:'parliamentarianCatalog',source});return r.data.rows.filter(p=>p.uf===uf);
 })().then(r=>{if(active)setRows(r);}).catch(()=>{if(active)setError('Não foi possível carregar a fonte oficial. Tente novamente.');}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[source,uf,office,retry]);
 const selectClass='h-10 w-full rounded-md border bg-background px-3';
 return <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
 <label className="grid gap-2 text-sm font-bold">Base oficial<select className={selectClass} value={source} onChange={e=>{setSource(e.target.value as typeof source);onChange(null);}}><option value="camara">Deputados federais em exercício — Câmara</option><option value="senado">Senadores em exercício — Senado</option><option value="tse">Eleitos em 2026 — TSE</option></select></label>
 <label className="grid gap-2 text-sm font-bold">Estado<select className={selectClass} value={uf} onChange={e=>{setUf(e.target.value);if(office==='8'&&e.target.value!=='df')setOffice('7');if(office==='7'&&e.target.value==='df')setOffice('8');onChange(null);}}>{BRAZIL_STATES.map(([c,n])=><option key={c} value={c}>{n}</option>)}</select></label>
 {source==='tse'&&<label className="grid gap-2 text-sm font-bold">Cargo na eleição<select className={selectClass} value={office} onChange={e=>{setOffice(e.target.value);onChange(null);}}>{TSE_OFFICES.filter(o=>uf==='df'?o.code!=='7':o.code!=='8').map(o=><option key={o.code} value={o.code}>{o.label}</option>)}</select></label>}
 <label className="grid gap-2 text-sm font-bold sm:col-span-2">Parlamentar / eleito<select className={selectClass} disabled={busy||!!error} value={value?`${value.source}:${value.id}`:''} onChange={e=>onChange(rows.find(p=>`${p.source}:${p.id}`===e.target.value)||null)}><option value="">{busy?'Carregando nomes oficiais…':'Selecione o parlamentar'}</option>{rows.map(p=><option key={`${p.source}:${p.id}`} value={`${p.source}:${p.id}`}>{p.name} · {p.party}/{p.uf.toUpperCase()} · {p.status}</option>)}</select></label>
 {error&&<p role="alert" className="text-sm text-destructive">{error} <button type="button" className="underline" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></p>}
 {!busy&&!error&&!rows.length&&<p className="text-sm">Nenhum nome encontrado nesta base para o filtro.</p>}
 <p className="text-xs text-muted-foreground sm:col-span-2">Código orçamentário: {value?.budgetAuthorCode||'não identificado automaticamente na fonte federal deste ano'}. Mandato atual e candidatura de 2026 são vínculos distintos. A seleção usa o identificador oficial, não apenas o nome. A lista em exercício cobre Câmara e Senado; para os demais cargos, consulte os eleitos no TSE.</p>
 </div>;
}
