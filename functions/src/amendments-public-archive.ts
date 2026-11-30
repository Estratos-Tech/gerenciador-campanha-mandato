import {sourceRetryAfter} from './amendment-public-policy';
import {Inflate} from 'fflate';
import {parse} from 'csv-parse';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {observedFetch} from './observability';

export type ArchiveVersion={url:string;etag:string;publishedAt:string|null};
const allowedHost='dadosabertos-download.cgu.gov.br';
const MAX_COMPRESSED=24*1024*1024,MAX_EXPANDED=400*1024*1024;
export const discretionaryArchiveUrl="https://api-publica.transferegov.gestao.gov.br/downloads/dadosgov/siconv_emenda.zip";
function archiveUrl(url:string){const p=new URL(url);if(url===discretionaryArchiveUrl)return p;if(p.protocol!=='https:'||p.hostname!==allowedHost||p.port||p.username||p.password||!/^\/PortalDaTransparencia\/saida\/emendas-parlamentares(?:-documentos)?\/[A-Za-z0-9_.-]+\.zip$/.test(p.pathname)||p.search||p.hash)throw new Error('Arquivo fora da origem oficial permitida.');return p;}
async function response(url:string,init:RequestInit={}){
  archiveUrl(url);
  const r=await observedFetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(90000)},{source:url===discretionaryArchiveUrl?'discricionarias':'transparencia'});
  if(!r.ok){const error=new Error(`Arquivo público do Portal respondeu HTTP ${r.status}; resultado anterior preservado.`);if(r.status===429)Object.assign(error,{retryAfterAt:sourceRetryAfter(r.headers.get('retry-after'))});throw error;}
  return r;
}
export async function archiveVersion(url:string):Promise<ArchiveVersion>{
  const r=await response(url,{method:'HEAD'}),etag=r.headers.get('etag')||'',date=r.headers.get('last-modified');
  if(!etag)throw new Error('Arquivo público sem identificador de versão; coleta consistente não confirmada.');
  return {url,etag,publishedAt:date&&Number.isFinite(Date.parse(date))?new Date(date).toISOString():null};
}
async function range(v:ArchiveVersion,start:number|string,end?:number){
  const requested=typeof start==='string'?start:`${start}-${end}`;
  const r=await response(v.url,{headers:{Range:`bytes=${requested}`,'If-Match':v.etag}});
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('content-range')||'');
  if(r.status!==206||!match||r.headers.get('etag')!==v.etag){await r.body?.cancel();throw new Error('Arquivo mudou ou não permite leitura parcial validada.');}
  const [from,to,total]=match.slice(1).map(Number);
  if(typeof start==='number'&&(from!==start||to!==end)||to-from+1>MAX_COMPRESSED){await r.body?.cancel();throw new Error('Intervalo do arquivo público inválido ou acima do limite.');}
  const reader=r.body?.getReader();if(!reader)throw new Error('Arquivo sem conteúdo.');
  const parts:Uint8Array[]=[];let bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>to-from+1||bytes>MAX_COMPRESSED)throw new Error('Arquivo público excedeu o limite declarado.');parts.push(value);}}
  finally{await reader.cancel();}
  if(bytes!==to-from+1)throw new Error('Arquivo público truncado.');
  return {bytes:Buffer.concat(parts),from,total};
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
/** Read one exact CSV member. Other files and authors are never retained in memory/cache. */
export async function archiveCsv(v:ArchiveVersion,filename:string,accept:(row:Record<string,string>)=>boolean,required:string[]):Promise<{rows:Record<string,string>[];memberHash:string}> {
  const tail=await range(v,'-65536'),b=tail.bytes,eocd=b.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
  if(eocd<0||eocd+22>b.length||b.readUInt16LE(eocd+4)!==0||b.readUInt16LE(eocd+6)!==0||b.readUInt16LE(eocd+8)!==b.readUInt16LE(eocd+10))throw new Error('Índice ZIP inválido.');
  const count=b.readUInt16LE(eocd+10),offset=b.readUInt32LE(eocd+16)-tail.from;
  if(count===65535||offset<0)throw new Error('Índice ZIP acima do limite suportado.');
  let at=offset,entry:{offset:number;size:number;expanded:number;crc:number}|undefined;
  for(let i=0;i<count;i++){
    if(at<0||at+46>b.length||b.readUInt32LE(at)!==0x02014b50)throw new Error('Índice ZIP incompleto.');
    const len=b.readUInt16LE(at+28),extra=b.readUInt16LE(at+30),comment=b.readUInt16LE(at+32),name=b.subarray(at+46,at+46+len).toString('utf8');
    if(name===filename){if(entry||b.readUInt16LE(at+8)&1||b.readUInt16LE(at+10)!==8)throw new Error('Membro ZIP ambíguo, cifrado ou não suportado.');entry={offset:b.readUInt32LE(at+42),size:b.readUInt32LE(at+20),expanded:b.readUInt32LE(at+24),crc:b.readUInt32LE(at+16)};}
    at+=46+len+extra+comment;
  }
  if(!entry||entry.size>MAX_COMPRESSED||entry.expanded>MAX_EXPANDED)throw new Error('CSV ausente ou acima do limite de coleta.');
  const header=(await range(v,entry.offset,entry.offset+29)).bytes;
  if(header.readUInt32LE(0)!==0x04034b50)throw new Error('Cabeçalho ZIP inválido.');
  const start=entry.offset+30+header.readUInt16LE(26)+header.readUInt16LE(28);
  const compressed=(await range(v,start,start+entry.size-1)).bytes;
  const rows:Record<string,string>[]=[],hash=createHash('sha256');let expanded=0,crc=0xffffffff,inflateError:Error|undefined;
  const chunks:Uint8Array[]=[],decoder=new TextDecoder(v.url===discretionaryArchiveUrl?'utf-8':'windows-1252');
  const csv=parse({delimiter:';',bom:true,columns:(names:string[])=>{
    const normalized=names.map(n=>n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''));
    if(new Set(normalized).size!==normalized.length||required.some(n=>!normalized.includes(n)))throw new Error('Colunas oficiais do CSV alteradas.');return normalized;
  },skip_empty_lines:true,max_record_size:65536,on_record:(row:Record<string,string>)=>{if(accept(row)){if(rows.length>=20000)throw new Error('Recorte do CSV excedeu 20000 registros.');rows.push(row);}return null;}});
  const complete=once(csv,'end');complete.catch(()=>{});csv.resume();
  const inflate=new Inflate((chunk)=>{expanded+=chunk.length;if(expanded>entry!.expanded||expanded>MAX_EXPANDED){inflateError=new Error('CSV expandido excedeu o limite.');return;}hash.update(chunk);for(const byte of chunk)crc=crcTable[(crc^byte)&255]^(crc>>>8);chunks.push(chunk);});
  try{
    for(let i=0;i<compressed.length;i+=32768){
      inflate.push(compressed.subarray(i,i+32768),i+32768>=compressed.length);
      if(inflateError)throw inflateError;
      for(const chunk of chunks.splice(0)){if(!csv.write(decoder.decode(chunk,{stream:true})))await once(csv,'drain');}
    }
    csv.end(decoder.decode());await complete;
    if(expanded!==entry.expanded||((crc^0xffffffff)>>>0)!==entry.crc)throw new Error('Integridade do CSV não confere.');
    return {rows,memberHash:hash.digest('hex')};
  }catch(error){csv.destroy();throw error;}
}
