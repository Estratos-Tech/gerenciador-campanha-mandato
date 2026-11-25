import {useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {AmendmentClientCache, amendmentCacheKey} from './amendment-client-cache';
import {AmendmentDetailList} from './amendment-detail-pagination';

export type AmendmentProvenance={connectorRunId:string;payloadHash:string;source:string;url:string;rawId:string};

export function archivedFnasPayload(payload:string):{kind:'xlsx'|'pdf';base64:string;sha256:string;size:number;sourcePage?:string}|null{
  try{
    const value=JSON.parse(payload);
    const kind=value?.encoding==='base64-xlsx'?'xlsx':value?.encoding==='base64-pdf'?'pdf':null;
    if(!kind||typeof value.data!=='string'||value.data.length>16_000_000||!/^[A-Za-z0-9+/]*={0,2}$/.test(value.data)||!/^[0-9a-f]{64}$/.test(value.sha256))return null;
    const sourcePage=value.sourcePage==='https://paineis.mds.gov.br/public/extensions/RFF/microdados-emendas.html'||value.sourcePage==='https://paineis.mds.gov.br/public/extensions/Acompanhamento_de_Programacoes_do_Estrutura_SUAS/Acompanhamento_de_Programacoes_do_Estrutura_SUAS.html'?value.sourcePage:undefined;
    return {kind,base64:value.data,sha256:value.sha256,size:Math.floor(value.data.length*3/4)-(value.data.endsWith('==')?2:value.data.endsWith('=')?1:0),sourcePage};
  }catch{return null;}
}

export function officialEvidencePage(url:string):string{
  try{const parsed=new URL(url);if(parsed.hostname==='paineis.mds.gov.br'&&parsed.pathname.startsWith('/public/tempcontent/'))return 'https://fnas.mds.gov.br/acesse-agora-novo-portal-de-dados-do-fnas/';}catch{}
  return url;
}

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
  function downloadArchivedFnas(payload:string,rawId:string){
    const archive=archivedFnasPayload(payload);if(!archive)return;
    const binary=Uint8Array.from(atob(archive.base64),character=>character.charCodeAt(0));
    const blob=new Blob([binary],{type:archive.kind==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`fnas-evidencia-${amendment}-${rawId}.${archive.kind}`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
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
      <a className="break-all text-primary underline" href={officialEvidencePage(item.url)} target="_blank" rel="noreferrer">Consulta oficial</a>
      <button type="button" className="ml-2 text-primary underline" disabled={!!loading} onClick={()=>void inspect(item)}>{loading===item.rawId?'Abrindo…':'Ver payload original'}</button>
      {opened[item.rawId]!==undefined&&(()=>{const payload=opened[item.rawId],archive=item.source==='fnas'?archivedFnasPayload(payload):null,siopMatch=item.source==='siop'&&recordId?siopRecordFromOriginalPayload(payload,recordId):null;return <div className="mt-2 space-y-2">
        {archive&&<div className="rounded-lg bg-muted p-3 text-xs"><p>Arquivo {archive.kind.toUpperCase()} preservado · {archive.size.toLocaleString('pt-BR')} bytes · SHA-256 {archive.sha256}</p>{archive.sourcePage&&<a className="mt-2 block text-primary underline" href={archive.sourcePage} target="_blank" rel="noreferrer">Painel público de origem</a>}<button type="button" className="mt-2 text-primary underline" onClick={()=>downloadArchivedFnas(payload,item.rawId)}>Baixar arquivo arquivado</button></div>}
        {item.source==='siop'&&recordId&&(siopMatch?<><p className="text-xs">O ID do registro é composto dos campos abaixo. Este é o item e o detalhamento correspondentes na resposta original do SIOP.</p><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{JSON.stringify(siopMatch,null,2)}</pre></>:<p className="text-xs">Esta resposta do SIOP não contém a combinação de emenda, programação, dotação e beneficiário deste registro.</p>)}
        {!archive&&(item.source==='siop'&&recordId?<details><summary className="cursor-pointer text-primary underline">Ver resposta original completa</summary><pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{formatOriginalPayload(payload)}</pre></details>:<>{recordId&&<p className="text-xs">{payload.includes(recordId)?`O identificador ${recordId} aparece neste payload.`:`O identificador ${recordId} não aparece literalmente neste payload; confira os demais registros da fonte.`}</p>}<pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed">{formatOriginalPayload(payload)}</pre></>)}
      </div>;})()}
    </div>}/>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
