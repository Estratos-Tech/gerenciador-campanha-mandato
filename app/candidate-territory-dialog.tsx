'use client';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { BRAZIL_STATES, loadMunicipalities, loadTseResult, type TseOffice, type TseCandidateResult } from '@/lib/tse-results';
type Territory={name:string;votes:number};
export function CandidateTerritoryDialog({candidate,office,uf,turn=1,onClose}:{candidate:TseCandidateResult|null;office:TseOffice;uf:string;turn?:1|2;onClose:()=>void}) {
  const [state,setState]=useState(uf==='br'?'df':uf),[rows,setRows]=useState<Territory[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[unmapped,setUnmapped]=useState(0),[progress,setProgress]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>setState(uf==='br'?'df':uf),[uf]);
  useEffect(()=>{
    if(!candidate)return;
    let active=true;setRows([]);setError('');setUnmapped(0);setLoading(true);setProgress('');
    async function run(){
      if(state==='df'){
        if(turn===2)throw new Error('A distribuição por RA do 2º turno ainda não foi publicada neste painel. Não são usados votos do 1º turno.');
        const response=await fetch('/data/tse-df-ra-2026.json');if(!response.ok)throw new Error('Não foi possível carregar o cruzamento por RA.');
        const data=await response.json() as {generatedAt:string;candidates:Record<string,{regions:{ra:string;votes:number}[];unmappedVotes:number}>}, item=data.candidates?.[`${office.code}-${candidate!.number}`];
        if(!item)throw new Error('Este candidato ainda não está no arquivo de votação por seção. Consulte o TSE ou tente após uma atualização dos dados.');
        if(active){setRows(item.regions.map((r:{ra:string;votes:number})=>({name:r.ra,votes:r.votes})));setUnmapped(item.unmappedVotes);setProgress(`Arquivo TSE gerado em ${data.generatedAt} · 1º turno`);}return;
      }
      const cities=await loadMunicipalities(state);if(!cities.length)throw new Error('O TSE não retornou municípios para esta UF.');
      const result:Territory[]=[];let failed=0;
      for(let i=0;i<cities.length;i+=6){
        if(!active)return;
        const batch=await Promise.allSettled(cities.slice(i,i+6).map(async city=>{
          const data=await loadTseResult({office,uf:state,municipality:city,turn});
          return {name:city.name,votes:data.candidates.find(c=>c.number===candidate!.number)?.votes||0};
        }));
        for(const r of batch){if(r.status==='fulfilled')result.push(r.value);else failed++;}
        if(active)setProgress(`${Math.min(i+6,cities.length)} de ${cities.length} municípios consultados`);
      }
      if(active){setRows(result.sort((a,b)=>b.votes-a.votes||a.name.localeCompare(b.name,'pt-BR')));if(failed)setError(`Resultado parcial: ${failed} municípios não responderam. Tente novamente para completar.`);}
    }
    run().catch(e=>{if(active)setError(e.message||'Falha na consulta.');}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[candidate?.number,office.code,state,retry,turn]);
  const total=rows.reduce((n,r)=>n+r.votes,0);
  return <Dialog open={!!candidate} onOpenChange={v=>{if(!v)onClose();}}><DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{candidate?.ballotName} — origem dos votos</DialogTitle><DialogDescription>{office.label} · {candidate?.number} · {turn}º turno de 2026. Distribuição pelo local de votação, não pela residência do eleitor.</DialogDescription></DialogHeader>
    {uf==='br'&&<label>Estado para detalhar<select className="ml-3 rounded border bg-background p-2" value={state} onChange={e=>setState(e.target.value)}>{BRAZIL_STATES.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>}
    <h3 className="font-bold">{state==='df'?'Regiões administrativas do DF':`Municípios de ${state.toUpperCase()}`}</h3>
    {loading&&<p role="status">Carregando… {progress}</p>}
    {error&&<div role="alert" className="text-amber-700">{error}<Button variant="outline" disabled={loading} onClick={()=>setRetry(x=>x+1)}>Tentar novamente</Button></div>}
    {!loading&&<><p className="text-sm">{total.toLocaleString('pt-BR')} votos nos locais carregados. {progress}</p>{unmapped>0&&<p className="text-sm text-amber-700">{unmapped.toLocaleString('pt-BR')} votos não puderam ser associados a uma RA e não estão distribuídos abaixo.</p>}<table className="w-full text-sm text-left"><thead><tr><th>Local</th><th className="text-right">Votos</th><th className="text-right">% dos votos mapeados</th></tr></thead><tbody>{rows.map(r=><tr key={r.name} className="border-t"><td className="py-2">{r.name}</td><td className="text-right font-bold">{r.votes.toLocaleString('pt-BR')}</td><td className="text-right">{(total?r.votes/total*100:0).toLocaleString('pt-BR',{maximumFractionDigits:2})}%</td></tr>)}</tbody></table></>}
  </DialogContent></Dialog>;
}
