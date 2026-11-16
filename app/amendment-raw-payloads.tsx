import {useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {AmendmentClientCache, amendmentCacheKey} from './amendment-client-cache';
import {AmendmentDetailList} from './amendment-detail-pagination';

export type AmendmentProvenance={connectorRunId:string;payloadHash:string;source:string;url:string;rawId:string};

export function formatOriginalPayload(payload:string){
  try{return JSON.stringify(JSON.parse(payload),null,2);}catch{return payload;}
}

export function siopRecordFromOriginalPayload(payload:string,recordId:string):unknown|null{
  const parts=recordId.split('-');
  if(parts.length!==4||!/^\d{8}$/.test(parts[0]))return null;
  try{
    const response=JSON.parse(payload);
    if(!Array.isArray(response?.data?.itens))return null;
    for(const item of response.data.itens){
      const classification=item?.classificacao;
      if(String(classification?.emenda)!==parts[0]||String(classification?.programacao)!==parts[1]||String(classification?.dotacao)!==parts[2])continue;
      if(parts[3]==='total')return {classificacao:classification,valor:item.valor,detalhamento:[]};
      const detail=Array.isArray(item.detalhamento)?item.detalhamento.find((entry:{classificacao?:{beneficiario?:unknown}})=>String(entry?.classificacao?.beneficiario)===parts[3]):undefined;
      if(detail)return {classificacao:classification,valor:item.valor,detalhamento:[detail]};
    }
  }catch{return null;}
  return null;
}

export function AmendmentRawPayloads({provenance,tenantId,year,amendment,cache,source,recordId}:{provenance:AmendmentProvenance[];tenantId:string;year:number;amendment:string;cache:AmendmentClientCache;source?:string;recordId?:string}){
  const [opened,setOpened]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState('');
  const [error,setError]=useState('');
  const relevant=source?provenance.filter(item=>item.source===source):provenance;
  async function inspect(item:AmendmentProvenance){
    setError('');setLoading(item.rawId);
    const key=amendmentCacheKey(tenantId,year,amendment,item.rawId);
    const cached=cache.read<string>('payload',key);
    if(cached!==undefined){setOpened(current=>({...current,[item.rawId]:cached}));setLoading('');return;}
    const version=cache.version;
    try{const response=await httpsCallable<unknown,{payload:string}>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:'rawPayload',filter:{year},amendment,rawId:item.rawId});cache.write('payload',key,response.data.payload,version);if(version===cache.version)setOpened(current=>({...current,[item.rawId]:response.data.payload}));}
    catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível abrir o payload.');}
    finally{setLoading('');}
  }
  return <div className="space-y-3">
    {!relevant.length&&<p className="text-sm text-muted-foreground">Nenhum payload original desta fonte foi preservado nesta consulta.</p>}
    <AmendmentDetailList items={relevant} label="payloads originais" render={item=><div key={item.rawId} className="border-t pt-3 text-sm">
      <p><strong>{item.source}</strong> · execução {item.connectorRunId}</p>
      <p className="break-all text-xs text-muted-foreground">SHA-256: {item.payloadHash}</p>
      <a className="break-all text-primary underline" href={item.url} target="_blank" rel="noreferrer">Consulta oficial</a>
      <button type="button" className="ml-2 text-primary underline" disabled={!!loading} onClick={()=>void inspect(item)}>{loading===item.rawId?'Abrindo…':'Ver payload original'}</button>
      {opened[item.rawId]!==undefined&&(()=>{const payload=opened[item.rawId],siopMatch=item.source==='siop'&&recordId?siopRecordFromOriginalPayload(payload,recordId):null;return <div className="mt-2 space-y-2">
        {item.source==='siop'&&recordId&&(siopMatch?<><p className="text-xs">O ID do registro é composto dos campos abaixo. Este é o item e o detalhamento correspondentes na resposta original do SIOP.</p><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{JSON.stringify(siopMatch,null,2)}</pre></>:<p className="text-xs">Esta resposta do SIOP não contém a combinação de emenda, programação, dotação e beneficiário deste registro.</p>)}
        {item.source==='siop'&&recordId?<details><summary className="cursor-pointer text-primary underline">Ver resposta original completa</summary><pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{formatOriginalPayload(payload)}</pre></details>:<>{recordId&&<p className="text-xs">{payload.includes(recordId)?`O identificador ${recordId} aparece neste payload.`:`O identificador ${recordId} não aparece literalmente neste payload; confira os demais registros da fonte.`}</p>}<pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{formatOriginalPayload(payload)}</pre></>}
      </div>;})()}
    </div>}/>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
