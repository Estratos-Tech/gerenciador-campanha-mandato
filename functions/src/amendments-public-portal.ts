import {publicRow} from './amendment-public-policy';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {AmendmentRow,MonitorConfig,capturePublicSourcePayload,money,normalize} from './amendments-core';
import {ArchiveVersion,archiveCsv,archiveVersion} from './amendments-public-archive';

export const PUBLIC_PORTAL_VERSION='portal-public-csv-v3-document-values-territory';
export const publicSummaryUrl='https://dadosabertos-download.cgu.gov.br/PortalDaTransparencia/saida/emendas-parlamentares/EmendasParlamentares.zip';
export const publicDocumentsUrl=(year:number)=>`https://dadosabertos-download.cgu.gov.br/PortalDaTransparencia/saida/emendas-parlamentares-documentos/${year}_EmendasParlamentaresPorDocumento.zip`;
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rp=(value:string)=>{const v=normalize(value);return v.includes('individual')?'RP6':v.includes('bancada')?'RP7':v.includes('comissao')?'RP8':v.includes('relator')?'RP9':undefined;};
export function publicPortalScope(row:Record<string,string>,c:Pick<MonitorConfig,'year'|'authorCode'>){return row.anodaemenda===String(c.year)&&row.codigodoautordaemenda===c.authorCode&&new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(row.codigodaemenda);}
export function normalizePublicSummary(records:Record<string,string>[],c:MonitorConfig,publishedAt:string|null):AmendmentRow[]{
  const grouped=new Map<string,Record<string,string>[]>(),seen=new Set<string>();
  for(const record of records){
    if(!publicPortalScope(record,c))throw new Error('CSV retornou outro autor ou exercício.');
    const id=hash(record);if(seen.has(id))throw new Error('Linha repetida no CSV; total não confirmado.');seen.add(id);
    const list=grouped.get(record.codigodaemenda)||[];list.push(record);grouped.set(record.codigodaemenda,list);
  }
  const rows:AmendmentRow[]=[];
  for(const [code,items] of grouped){
    const sum=(key:string)=>{const values=items.map(r=>money(r[key]));if(values.some(v=>v===null))return null;const cents=values.reduce<number>((total,v)=>total+Math.round(v!*100),0);if(!Number.isSafeInteger(cents))throw new Error('Valor público fora da precisão monetária segura.');return cents/100;};
    rows.push({id:`emenda-${code}`,source:'transparencia',amendment:code,year:c.year,beneficiary:'',status:items[0].tipodeemenda||'Emenda',date:'',amount:null,payment:false,rp:rp(items[0].tipodeemenda),committed:sum('valorempenhado'),settled:sum('valorliquidado'),paid:sum('valorpago'),remainsPaid:sum('valorrestosapagarpagos'),sourcePublishedAt:publishedAt||undefined,detail:'Totais do CSV oficial por emenda, somando suas classificações e localidades. Não somar com documentos, propostas ou planos.'});
    for(const item of items){
      const {valorempenhado:_,valorliquidado:__,valorpago:___,valorrestosapagarinscritos:____,valorrestosapagarcancelados:_____,valorrestosapagarpagos:______,...identity}=item;
      rows.push({id:`public-class-${hash(identity).slice(0,24)}`,source:'transparencia',amendment:code,year:c.year,beneficiary:item.municipio||item.localidadedeaplicacaodorecurso||'',status:'Classificação orçamentária publicada',date:'',amount:null,payment:false,rp:rp(item.tipodeemenda),budgetProgramCode:item.codigoprograma,budgetProgramName:item.nomeprograma,actionCode:item.codigoacao,actionName:item.nomeacao||undefined,officialClassification:true,sourcePublishedAt:publishedAt||undefined,detail:`Programa ${item.codigoprograma}: ${item.nomeprograma||'nome não informado'}. Ação ${item.codigoacao}: ${item.nomeacao||'nome não informado'}. Localidade: ${item.localidadedeaplicacaodorecurso||'não informada'}.`});
    }
  }
  return rows.map(publicRow);
}
export function normalizePublicDocuments(records:Record<string,string>[],c:MonitorConfig,publishedAt:string|null):AmendmentRow[]{
  return [...new Map(records.map(r=>{
    if(!publicPortalScope(r,c))throw new Error('Documento fora do autor/exercício autorizado.');
    const code=r.codigodocumento?.trim().toUpperCase();if(!/^\d{15}[A-Z]{2}\d{6}$/.test(code))throw new Error('CSV sem identificação integral do documento.');
    const id=`public-doc-${hash(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a.localeCompare(b)))).slice(0,32)}`;
    const row:AmendmentRow={id,source:'transparencia',amendment:r.codigodaemenda,year:c.year,beneficiary:r.favorecido||'',beneficiaryDocument:r.codigofavorecido,beneficiaryRole:'execution',status:r.fasedadespesa||'Fase não informada',date:r.datadocumento||'',amount:null,payment:normalize(r.fasedadespesa)==='pagamento',documentCode:code,documentGrain:'document',documentExpenseElement:r.codigoelementodespesa||undefined,documentBudgetPlan:r.codigoplanoorcamentario||undefined,documentBudgetLocator:r.codigosubtitulolocalizador||undefined,documentManagementUnit:code.slice(0,6),documentManagement:code.slice(6,11),documentFiscalYear:Number(code.slice(11,15)),documentAttribution:'membership_only',documentCommitted:money(r.valorempenhado),documentPaid:money(r.valorpago),applicationMunicipality:r.municipiodeaplicacaodorecurso||undefined,applicationMunicipalityIbge:r.codigoibgedomunicipiodeaplicacaodorecurso||undefined,applicationUf:r.ufdeaplicacaodorecurso||undefined,beneficiaryMunicipality:r.municipiofavorecido||undefined,beneficiaryUf:r.uffavorecido||undefined,rp:rp(r.tipodeemenda),budgetUnit:r.codigounidadeorcamentaria,budgetUnitName:r.unidadeorcamentaria||undefined,actionCode:r.codigoacao,actionName:r.acao||undefined,expenseGroup:r.codigogrupodespesa,applicationMode:r.codigomodalidadeaplicacaodespesa,budgetProgramCode:r.codigoprograma,budgetProgramName:r.programa,officialClassification:true,sourcePublishedAt:publishedAt||undefined,detail:`Documento ${code}; fase ${r.fasedadespesa}. Vínculo oficial no CSV por documento. O favorecido da execução não é tomado como beneficiário indicado. Valores documentais preservados separadamente; vínculo não comprova parcela exclusiva da emenda. Localidade de aplicação distinta da sede do favorecido. Valores consolidados vêm do CSV por emenda.`};
    return [id,publicRow(row)] as const;
  })).values()];
}
type Previous={connectorVersion?:string;sourceVersions?:Record<string,string>;rows?:AmendmentRow[];sourcePublishedAt?:string|null};
async function loadPublicPortal(c:MonitorConfig,previous?:Previous):Promise<{rows:AmendmentRow[];sourceVersions:Record<string,string>;sourcePublishedAt:string|null;unchanged:boolean}> {
  if(!Number.isInteger(c.year)||!/^\d{4}$/.test(c.authorCode))throw new Error('Autor/exercício oficial obrigatório para o CSV público.');
  const summary=await archiveVersion(publicSummaryUrl),documents=await archiveVersion(publicDocumentsUrl(c.year));
  const versions={summary:summary.etag,documents:documents.etag};
  if(previous?.connectorVersion===PUBLIC_PORTAL_VERSION&&previous.sourceVersions?.summary===versions.summary&&previous.sourceVersions?.documents===versions.documents&&Array.isArray(previous.rows))return {rows:previous.rows,sourceVersions:versions,sourcePublishedAt:previous.sourcePublishedAt||null,unchanged:true};
  const read=async(v:ArchiveVersion,filename:string,required:string[])=>{
    const result=await archiveCsv(v,filename,r=>publicPortalScope(r,c),required);
    capturePublicSourcePayload(v.url,JSON.stringify({format:'official-csv-extract-v1',member:filename,memberHash:result.memberHash,archiveVersion:v.etag,publishedAt:v.publishedAt,year:c.year,authorCode:c.authorCode,records:result.rows}));
    return result.rows;
  };
  const required=['codigodaemenda','anodaemenda','codigodoautordaemenda'];
  const totals=normalizePublicSummary(await read(summary,'EmendasParlamentares.csv',[...required,'valorempenhado','valorliquidado','valorpago','valorrestosapagarpagos']),c,summary.publishedAt);
  const docs=normalizePublicDocuments(await read(documents,`${c.year}_EmendasParlamentares_PorDocumento.csv`,[...required,'codigodocumento','fasedadespesa','datadocumento']),c,documents.publishedAt);
  return {rows:[...totals,...docs],sourceVersions:versions,sourcePublishedAt:[summary.publishedAt,documents.publishedAt].filter((v):v is string=>!!v).sort()[0]||null,unchanged:false};
}

const publicCollection=new AsyncLocalStorage<Map<string,ReturnType<typeof loadPublicPortal>>>();
export function withPublicPortalCollection<T>(work:()=>Promise<T>):Promise<T>{return publicCollection.getStore()?work():publicCollection.run(new Map(),work);}
export function collectPublicPortal(c:MonitorConfig,previous?:Previous):ReturnType<typeof loadPublicPortal>{
  const collection=publicCollection.getStore(),key=JSON.stringify([c.year,c.authorCode]);
  if(collection?.has(key))return collection.get(key)!;
  const request=loadPublicPortal(c,previous);collection?.set(key,request);return request;
}
