import {load} from 'cheerio';
import {unzipSync} from 'fflate';
import {XMLParser} from 'fast-xml-parser';
import {createHash} from 'node:crypto';
import {observedFetch} from './observability';
import {AmendmentRow,MonitorConfig,capturePublicSourcePayload,money,normalize} from './amendments-core';
import {publicRow} from './amendment-public-policy';

export const PUBLIC_IMPEDIMENT_VERSION='public-impediments-dated-v1';
const reportRoot=(year:number)=>`https://www.gov.br/planejamento/pt-br/assuntos/orcamento/orcamentos-anuais/${year}/`;
const months=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
export function impedimentPosition(url:string):string|null{
  // Use the actual filename separators, preserving accents only through normalization.
  const match=/posicao-de-(\d{1,2})-de-([a-z]+)-de-(\d{4})/.exec(decodeURI(url).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
  if(!match||!months.includes(match[2]))return null;
  const date=`${match[3]}-${String(months.indexOf(match[2])+1).padStart(2,'0')}-${match[1].padStart(2,'0')}`;
  const parsed=new Date(date+'T00:00:00Z');return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===date?date:null;
}
async function read(url:string,year:number,max:number){
  if(!url.startsWith(reportRoot(year)))throw new Error('Relatório fora da origem oficial do exercício.');
  const r=await observedFetch(url,{redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw new Error(`Relatório público do Planejamento respondeu HTTP ${r.status}.`);
  const reader=r.body?.getReader();if(!reader)throw new Error('Relatório público sem conteúdo.');
  const chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error('Relatório público acima do limite.');chunks.push(value);}}
  finally{await reader.cancel();}
  return Buffer.concat(chunks);
}
const xml=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@',parseTagValue:false,processEntities:true});
function text(value:any):string{
  if(value===null||value===undefined)return '';
  if(typeof value!=='object')return String(value);
  if(Array.isArray(value))return value.map(text).join('');
  return value.t!==undefined?text(value.t):value.r!==undefined?text(value.r):value['#text']!==undefined?text(value['#text']):'';
}
export function parseImpedimentWorkbook(bytes:Uint8Array,c:MonitorConfig,position:string):AmendmentRow[]{
  let expanded=0;
  const members=unzipSync(bytes,{filter:file=>{
    if(!['xl/sharedStrings.xml','xl/worksheets/sheet1.xml'].includes(file.name))return false;
    expanded+=file.originalSize;if(expanded>96*1024*1024)throw new Error('Relatório expandido acima do limite.');return true;
  }});
  if(!members['xl/sharedStrings.xml']||!members['xl/worksheets/sheet1.xml'])throw new Error('Estrutura do relatório XLSX alterada.');
  const strings:string[]=[];
  const shared=new TextDecoder().decode(members['xl/sharedStrings.xml']);
  for(const match of shared.matchAll(/<si(?:\s[^>]*)?>[\s\S]*?<\/si>/g))strings.push(text(xml.parse(match[0]).si));
  const sheet=new TextDecoder().decode(members['xl/worksheets/sheet1.xml']);
  let headers:string[]|null=null;const rows:AmendmentRow[]=[];
  for(const match of sheet.matchAll(/<row(?:\s[^>]*)?>[\s\S]*?<\/row>/g)){
    const parsed=xml.parse(match[0]).row,cells=Array.isArray(parsed?.c)?parsed.c:parsed?.c?[parsed.c]:[];
    const values:string[]=[];
    for(const cell of cells){const name=String(cell['@r']||'').replace(/\d/g,'');let index=0;for(const letter of name)index=index*26+letter.charCodeAt(0)-64;const value=cell['@t']==='s'?strings[Number(cell.v)]||'':cell['@t']==='inlineStr'?text(cell.is):String(cell.v??'');values[index-1]=value;}
    const names=values.map(normalize);
    if(!headers){if(names.includes('anoexercicio')&&names.includes('numeroemenda')){headers=names;for(const key of ['autorNome','beneficiario','valorindicadoporbeneficiario','valorimpedidoporbeneficiario','tipoimpedimento','justificativaimpedimentodesc'].map(normalize)){if(!headers.includes(key))throw new Error('Colunas do relatório de impedimentos alteradas.');}}continue;}
    const row=Object.fromEntries(headers.map((h,i)=>[h,values[i]||'']));
    const digits=row.numeroemenda.replace(/\D/g,''),code=digits.length===8?`${c.year}${digits}`:digits;
    if(row.anoexercicio!==String(c.year)||!new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(code))continue;
    const indicated=money(row.valorindicadoporbeneficiario),impeded=money(row.valorimpedidoporbeneficiario);
    if(rows.length>=3000)throw new Error('Recorte de impedimentos acima do limite.');
    rows.push(publicRow({id:`public-impediment-${createHash('sha256').update(JSON.stringify([position,row])).digest('hex').slice(0,24)}`,source:'impedimentos-publicos',amendment:code,year:c.year,beneficiary:row.beneficiarionome||'',beneficiaryDocument:/^\d{14}$/.test(row.beneficiario)?row.beneficiario:undefined,beneficiaryRole:'indication',objectStage:'indication',status:`Impedimento na posição de ${position}`,date:position,amount:impeded,payment:false,sourcePublishedAt:position+'T00:00:00Z',detail:`Retrato histórico, não estado atual. Posição ${position}. Valor indicado: ${indicated===null?'não informado':indicated}; valor impedido: ${impeded===null?'não informado':impeded}. Tipo: ${row.tipoimpedimento||'não informado'}. Justificativa: ${row.justificativaimpedimentodesc||'não informada'}.` }));
  }
  if(!headers)throw new Error('Cabeçalho do relatório de impedimentos não encontrado.');
  return rows;
}
export async function publicImpediments(c:MonitorConfig):Promise<{rows:AmendmentRow[];sourcePublishedAt:string;reportUrl:string}>{
  const page=reportRoot(c.year)+'relatorio-de-emendas-parlamentares-impositivas-individuais-e-de-bancada';
  const $=load((await read(page,c.year,2*1024*1024)).toString('utf8'));
  const links=$('a[href]').toArray().map(a=>new URL($(a).attr('href')!,page).href).filter(url=>url.startsWith(reportRoot(c.year))&&url.includes('.xlsx')).map(url=>({url,position:impedimentPosition(url)})).filter((r):r is {url:string;position:string}=>!!r.position).sort((a,b)=>b.position.localeCompare(a.position));
  if(!links.length)throw new Error('Nenhum relatório XLSX datado publicado para o exercício.');
  const latest=links[0],url=/(?:@@|%40%40)download\/file$/i.test(latest.url)?latest.url:latest.url.replace(/\/$/,'')+'/@@download/file';
  const bytes=await read(url,c.year,16*1024*1024),rows=parseImpedimentWorkbook(bytes,c,latest.position);
  capturePublicSourcePayload(url,JSON.stringify({format:'official-xlsx-extract-v1',archiveHash:createHash('sha256').update(bytes).digest('hex'),position:latest.position,year:c.year,authorCode:c.authorCode,rows}));
  return {rows,sourcePublishedAt:latest.position+'T00:00:00Z',reportUrl:url};
}
