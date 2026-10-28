import { json, money, normalize, MonitorConfig, portalAuthorName, siop } from './amendments-core';
import { collectiveExecutionDocument, collectivePortalDocuments } from './amendment-documents';
import {reconcileAmendment} from './amendment-reconciliation';

export type CollectiveType = 'RP3' | 'RP5' | 'RP7' | 'RP8';
export type CollectiveLink = {
  id:string; amendment:string; type:CollectiveType; author:string; supporter:string;
  beneficiary:string; municipality:string; uf:string; reference:string;
  relationship:'Apoiamento de empenho'|'Indicação de beneficiário'|'Vínculo institucional de bancada';
  indicated:number|null; committed:number|null; paid:number|null; cancelled:number|null;
  source:string; sourceUrl:string; date:string;
};
type SourceResult={source:string;status:'ok'|'pending';message:string;rows:CollectiveLink[]};
const base='https://api-publica.transferegov.gestao.gov.br/parcerias/beneficiario_emenda_parlamentar';
const portal='https://api.portaldatransparencia.gov.br/api-de-dados';
const stateNames:Record<string,string>={AC:'ACRE',AL:'ALAGOAS',AP:'AMAPA',AM:'AMAZONAS',BA:'BAHIA',CE:'CEARA',DF:'DISTRITO FEDERAL',ES:'ESPIRITO SANTO',GO:'GOIAS',MA:'MARANHAO',MT:'MATO GROSSO',MS:'MATO GROSSO DO SUL',MG:'MINAS GERAIS',PA:'PARA',PB:'PARAIBA',PR:'PARANA',PE:'PERNAMBUCO',PI:'PIAUI',RJ:'RIO DE JANEIRO',RN:'RIO GRANDE DO NORTE',RS:'RIO GRANDE DO SUL',RO:'RONDONIA',RR:'RORAIMA',SC:'SANTA CATARINA',SP:'SAO PAULO',SE:'SERGIPE',TO:'TOCANTINS'};

export function collectiveType(value:unknown):CollectiveType|null {
  const t=normalize(value);
  if(t.includes('bancada')||/^rp\s*7$/.test(t))return 'RP7';
  if(t.includes('comissaomista')||/^rp\s*8$/.test(t))return 'RP8';
  if(t.includes('comissao')||/^rp\s*3$/.test(t))return 'RP3';
  if(t.includes('relator')||/^rp\s*5$/.test(t))return 'RP5';
  return null;
}
function requesterMatches(value:unknown,c:Pick<MonitorConfig,'name'>){
  const actual=normalize(value),full=normalize(c.name),catalogue=normalize(c.name.replace(/^(?:dr\.?|dra\.?|doutor|doutora)\s+/i,''));
  return !!actual&&(actual===full||actual===catalogue);
}
export function transferLinks(rows:any[],c:Pick<MonitorConfig,'year'|'authorCode'|'name'>):CollectiveLink[]{
  const result=new Map<string,CollectiveLink>();
  for(const r of rows){
    const type=collectiveType(r.in_tipo_emenda_parlamentar),code=String(r.nr_emenda||'').replace(/[.\s-]/g,'');
    if(!type||Number(r.aa_emenda)!==c.year||!new RegExp(`^${c.year}\\d{8}$`).test(code))continue;
    const links=(Array.isArray(r.indicacoes_beneficiario)?r.indicacoes_beneficiario:[]).filter((s:any)=>normalize(s.tp_solicitante)==='parlamentar'&&requesterMatches(s.nm_solicitante,c));
    for(const s of links){
      const id=`transferegov:${r.id_beneficiario_emenda_parlamentar_programa}:${s.id_solicitante}`;
      result.set(id,{id,amendment:code,type,author:r.nm_parlamentar||'',supporter:s.nm_solicitante||c.name,beneficiary:r.nm_beneficiario_emenda||'',municipality:r.nm_municipio_beneficiario_emenda||'',uf:r.sg_uf_beneficiario_emenda||'',reference:String(r.id_beneficiario_emenda_parlamentar_programa),relationship:'Indicação de beneficiário',indicated:money(s.vl_indicado_solicitante),committed:null,paid:null,cancelled:null,source:'Transferegov — Parcerias',sourceUrl:`${base}?${new URLSearchParams({id_beneficiario_emenda_parlamentar_programa:String(r.id_beneficiario_emenda_parlamentar_programa)})}`,date:''});
    }
  }
  return [...result.values()];
}
async function indications(c:MonitorConfig){
  const all:any[]=[];let expected:number|undefined;
  for(let page=1;page<=100;page++){
    const r=await json(`${base}?${new URLSearchParams({aa_emenda:String(c.year),indicacao_nm_solicitante:portalAuthorName(c),pagina:String(page),tamanho_da_pagina:'200'})}`);
    if(!Array.isArray(r.data)||!Number.isInteger(r.total_pages)||!Number.isInteger(r.total_items))throw new Error('Formato da API de indicações alterado.');
    if(expected!==undefined&&expected!==r.total_items)throw new Error('A fonte mudou durante a paginação; atualize a consulta.');
    expected=r.total_items;all.push(...r.data);
    if(page>=r.total_pages){if(all.length!==expected)throw new Error('Consulta de indicações incompleta.');return all;}
  }
  throw new Error('Consulta excedeu o limite de páginas.');
}
async function deputyState(c:MonitorConfig){
  const r=await json(`https://dadosabertos.camara.leg.br/api/v2/deputados?${new URLSearchParams({nome:portalAuthorName(c),ordem:'ASC',ordenarPor:'nome'})}`);
  const target=normalize(portalAuthorName(c));
  const candidates=Array.isArray(r.dados)?r.dados.filter((d:any)=>normalize(d.nome).includes(target)||target.includes(normalize(d.nome))||normalize(d.nomeCivil).includes(target)):[];
  const ufs=[...new Set(candidates.map((d:any)=>String(d.siglaUf||'')).filter((v:string)=>stateNames[v]))];
  if(ufs.length!==1)throw new Error('A API da Câmara não identificou uma única UF para o parlamentar.');
  return ufs[0] as string;
}
async function portalPages(c:MonitorConfig,author:string){
  if(!c.portalKey)throw new Error('Informe a chave do Portal da Transparência nas configurações.');
  const rows:any[]=[];
  for(let page=1;page<=100;page++){
    const r=await json(`${portal}/emendas?${new URLSearchParams({nomeAutor:author,ano:String(c.year),pagina:String(page)})}`,{headers:{'chave-api-dados':c.portalKey}});
    if(!Array.isArray(r))throw new Error('Formato inesperado do Portal da Transparência.');
    if(!r.length)return rows;
    rows.push(...r);
  }
  throw new Error('Consulta ao Portal excedeu o limite de páginas.');
}
async function institutionalBancada(c:MonitorConfig):Promise<CollectiveLink[]>{
  const uf=await deputyState(c),author=`BANCADA DE ${stateNames[uf]}`,rows=await portalPages(c,author);
  return rows.flatMap((r:any)=>{
    const type=collectiveType(r.tipoEmenda),code=String(r.codigoEmenda||'').replace(/\D/g,'');
    if(type!=='RP7'||!new RegExp(`^${c.year}\\d{8}$`).test(code)||normalize(r.nomeAutor)!==normalize(author))return [];
    return [{id:`transparencia-bancada:${code}`,amendment:code,type,author:String(r.nomeAutor),supporter:`${c.name} — integrante da bancada de ${uf}`,beneficiary:String(r.localidadeDoGasto||''),municipality:String(r.localidadeDoGasto||''),uf,reference:code,relationship:'Vínculo institucional de bancada' as const,indicated:money(r.valorEmpenhado),committed:money(r.valorEmpenhado),paid:money(r.valorPago),cancelled:null,source:'Portal da Transparência + Câmara dos Deputados',sourceUrl:`https://portaldatransparencia.gov.br/emendas/detalhe?codigoEmenda=${encodeURIComponent(code)}`,date:''}];
  });
}
async function siopProbe(c:MonitorConfig):Promise<SourceResult>{
  try{
    const rows=await siop(c),types=[...new Set(rows.map(r=>r.rp).filter(Boolean))];
    return {source:'SIOP — Orçamento Impositivo',status:'ok',message:`API GraphQL consultada para o autor ${c.authorCode}: ${rows.length} item(ns), resultado(s) primário(s) ${types.join(', ')||'não informado'}. Essa operação é individual por autor; RP3/RP5/RP7/RP8 exigem o Web Service SIOP com credencial de integração própria.`,rows:[]};
  }catch(e){return {source:'SIOP — Orçamento Impositivo',status:'pending',message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}
}
export async function collectiveSearch(c:MonitorConfig){
  const sources:SourceResult[]=await Promise.all([
    (async()=>{try{const rows=await institutionalBancada(c);return {source:'Portal da Transparência + Câmara dos Deputados',status:'ok' as const,message:`Consulta executada. ${rows.length} emenda(s) de bancada vinculada(s) institucionalmente pela UF do mandato; isso não atribui indicação individual ao parlamentar.`,rows};}catch(e){return {source:'Portal da Transparência + Câmara dos Deputados',status:'pending' as const,message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}})(),
    (async()=>{try{const rows=transferLinks(await indications(c),c);return {source:'Transferegov — Parcerias',status:'ok' as const,message:`Consulta por nome do solicitante executada. ${rows.length} vínculo(s) nominal(is) retornado(s). Valores indicados não são pagamentos.`,rows};}catch(e){return {source:'Transferegov — Parcerias',status:'pending' as const,message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}})(),
    siopProbe(c),
  ]);
  const unique=new Map<string,CollectiveLink>();
  for(const row of sources.flatMap(s=>s.rows))unique.set(row.id,row);
  const rows=[...unique.values()].sort((a,b)=>a.amendment.localeCompare(b.amendment)||a.id.localeCompare(b.id));
  const conflicts=[...new Set(rows.map(r=>r.amendment))].flatMap(amendment=>reconcileAmendment(rows.filter(r=>r.amendment===amendment).map(r=>({id:r.id,source:r.source.includes('Transferegov')?'transferegov':'transparencia',amendment:r.amendment,beneficiary:r.beneficiary,status:r.type,date:r.date,amount:r.indicated,payment:false,year:c.year,rp:r.type,paid:r.paid,detail:`${r.relationship}: ${r.reference}.`})),c.year,amendment).conflicts);
  return {rows,sources:sources.map(({rows:_,...s})=>s),checkedAt:new Date().toISOString(),partial:sources.some(s=>s.status!=='ok'),conflictCount:conflicts.length,conflicts,coverage:'Consulta exclusivamente por APIs oficiais. Portal e Câmara identificam participação institucional em emendas da bancada estadual; isso não equivale a autoria ou indicação pessoal. O Transferegov identifica apenas solicitações nominais publicadas. A API GraphQL do SIOP cobre as emendas individuais do autor; RP3/RP5/RP7/RP8 dependem do Web Service SIOP e de credencial própria. Planilhas e PDFs não completam nem alteram os resultados.'};
}
export async function collectiveDocuments(c:MonitorConfig,amendment:string){
  const result=await collectiveSearch(c),allowed=[...new Set(result.rows.map(r=>r.amendment))];
  if(!allowed.includes(amendment))throw new Error('A fonte oficial não vinculou esta emenda coletiva ao cliente.');
  const documents=await collectivePortalDocuments(c,amendment,allowed);
  return {amendment,year:c.year,documents:documents.map(d=>({document:d.codigoDocumento,commitment:d.codigoDocumento.includes('NE'),payment:d.codigoDocumento.includes('OB')||normalize(d.fase)==='pagamento',phase:String(d.fase||''),date:String(d.data||''),species:String(d.especieTipo||'')})),checkedAt:new Date().toISOString()};
}
export async function collectiveDocumentDetail(c:MonitorConfig,amendment:string,document:string){
  const result=await collectiveSearch(c),allowed=[...new Set(result.rows.map(r=>r.amendment))];
  return collectiveExecutionDocument(c,amendment,document,allowed);
}
export async function collectiveMonitor(c:MonitorConfig):Promise<import('./amendments-core').AmendmentRow[]> {
  const result=await collectiveSearch(c);
  if(result.partial)throw new Error('Monitoramento das coletivas incompleto: uma ou mais APIs oficiais não responderam. O histórico anterior foi preservado; nenhum pagamento foi inferido.');
  const rows:import('./amendments-core').AmendmentRow[]=result.rows.map(r=>({id:r.id,source:'coletivas',amendment:r.amendment,beneficiary:r.beneficiary,status:r.paid===null?'Sem informação de pagamento':r.paid>0?'Pagamento registrado na emenda coletiva':'Sem pagamento registrado',date:r.date,amount:r.paid??r.indicated,payment:false,year:c.year,rp:r.type,detail:`${r.relationship}: ${r.reference}. Tipo ${r.type}; autor formal ${r.author}; vínculo ${r.supporter}. ${r.source}. Valores coletivos não são uma cota exclusiva do parlamentar e não confirmam crédito em conta.`}));
  const codes=[...new Set(result.rows.map(r=>r.amendment))];
  for(const amendment of codes)for(const d of await collectivePortalDocuments(c,amendment,codes))rows.push({id:`doc-${d.id}-${d.codigoDocumento}`,source:'transparencia',amendment,beneficiary:'',status:String(d.fase||''),date:String(d.data||''),amount:null,payment:normalize(d.fase)==='pagamento',year:c.year,rp:result.rows.find(r=>r.amendment===amendment)?.type,documentCode:d.codigoDocumento,detail:`Documento ${d.codigoDocumento}; espécie ${d.especieTipo||''}. Não confirma crédito em conta.`});
  return rows;
}
