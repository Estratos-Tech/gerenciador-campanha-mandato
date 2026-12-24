import {loadPaymentDates, PaymentDates, PaymentDateCache, isPaymentDocument} from './amendment-payments';
import { json, money, formatMoney, normalize, MonitorConfig, portalAuthorName, siop } from './amendments-core';
import { collectiveExecutionDocument, collectivePortalDocumentPage, collectivePortalDocuments } from './amendment-documents';
import {reconcileAmendment} from './amendment-reconciliation';
import {loaAuthors, BudgetAuthor} from './budget-catalog';

export type CollectiveType = 'RP3' | 'RP5' | 'RP7' | 'RP8' | 'RP9';
export type CollectiveLink = Partial<PaymentDates> & {
  id:string; amendment:string; type:CollectiveType; author:string; supporter:string;
  beneficiary:string; municipality:string; uf:string; reference:string;
  budgetUnit:string; beneficiaryDocument?:string; budgetAmount?:number|null; remainsPaid?:number|null;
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
  if(t.includes('bancada')||/^(?:rp)?7$/.test(t))return 'RP7';
  if(t.includes('comissao')||/^(?:rp)?8$/.test(t))return 'RP8';
  if(t.includes('relator')||/^(?:rp)?9$/.test(t))return 'RP9';
  if(/^(?:rp)?3$/.test(t))return 'RP3';
  if(/^(?:rp)?5$/.test(t))return 'RP5';
  return null;
}
function amendmentCode(value:unknown,year:number){
  const raw=String(value||'').replace(/\D/g,'');
  return /^\d{8}$/.test(raw)?`${year}${raw}`:raw;
}
function requesterMatches(value:unknown,c:Pick<MonitorConfig,'name'>){
  const actual=normalize(value),full=normalize(c.name),catalogue=normalize(c.name.replace(/^(?:dr\.?|dra\.?|doutor|doutora)\s+/i,''));
  return !!actual&&(actual===full||actual===catalogue);
}
export function transferLinks(rows:any[],c:Pick<MonitorConfig,'year'|'authorCode'|'name'>):CollectiveLink[]{
  const result=new Map<string,CollectiveLink>();
  for(const r of rows){
    const type=collectiveType(r.in_tipo_emenda_parlamentar),code=amendmentCode(r.nr_emenda,c.year);
    if(!type||Number(r.aa_emenda)!==c.year||!new RegExp(`^${c.year}\\d{8}$`).test(code))continue;
    const links=(Array.isArray(r.indicacoes_beneficiario)?r.indicacoes_beneficiario:[]).filter((s:any)=>normalize(s.tp_solicitante)==='parlamentar'&&requesterMatches(s.nm_solicitante,c));
    for(const s of links){
      const id=`transferegov:${r.id_beneficiario_emenda_parlamentar_programa}:${s.id_solicitante}`;
      result.set(id,{id,amendment:code,type,author:r.nm_parlamentar||'',supporter:s.nm_solicitante||c.name,beneficiary:r.nm_beneficiario_emenda||'',municipality:r.nm_municipio_beneficiario_emenda||'',uf:r.sg_uf_beneficiario_emenda||'',reference:String(r.id_beneficiario_emenda_parlamentar_programa),budgetUnit:'',relationship:'Indicação de beneficiário',indicated:money(s.vl_indicado_solicitante),committed:null,paid:null,cancelled:null,source:'Transferegov — Parcerias',sourceUrl:`${base}?${new URLSearchParams({id_beneficiario_emenda_parlamentar_programa:String(r.id_beneficiario_emenda_parlamentar_programa)})}`,date:''});
    }
  }
  return [...result.values()];
}
async function indications(c:MonitorConfig){
  return beneficiaryPages(c,{indicacao_nm_solicitante:portalAuthorName(c)});
}
async function beneficiaryPages(c:MonitorConfig,params:Record<string,string>){
  const all:any[]=[];let expected:number|undefined;
  for(let page=1;page<=100;page++){
    const r=await json(`${base}?${new URLSearchParams({...params,aa_emenda:String(c.year),pagina:String(page),tamanho_da_pagina:'200'})}`);
    if(!Array.isArray(r.data)||!Number.isInteger(r.total_pages)||!Number.isInteger(r.total_items))throw new Error('Formato da API de indicações alterado.');
    if(expected!==undefined&&expected!==r.total_items)throw new Error('A fonte mudou durante a paginação; atualize a consulta.');
    expected=r.total_items;all.push(...r.data);
    if(page>=r.total_pages){if(all.length!==expected||new Set(all.map(r=>String(r.id_beneficiario_emenda_parlamentar_programa))).size!==all.length)throw new Error('Consulta de indicações incompleta ou com registros repetidos.');return all;}
  }
  throw new Error('Consulta excedeu o limite de páginas.');
}
export function institutionalTransferLinks(rows:any[],c:MonitorConfig,uf:string,author:BudgetAuthor):CollectiveLink[]{
  return rows.map(r=>{
    const code=amendmentCode(r.nr_emenda,c.year);
    if(Number(r.aa_emenda)!==c.year||String(r.cd_parlamentar)!==author.code||!new RegExp(`^${c.year}${author.code}\\d{4}$`).test(code)||collectiveType(r.in_tipo_emenda_parlamentar)!=='RP7')throw new Error('Transferegov retornou outro autor ou exercício para a bancada.');
    return {id:`transferegov-bancada:${r.id_beneficiario_emenda_parlamentar_programa}`,amendment:code,type:'RP7',author:author.name,supporter:`${c.name} — integrante da bancada de ${uf}`,beneficiary:String(r.nm_beneficiario_emenda||''),beneficiaryDocument:String(r.nr_cnpj_beneficiario_emenda||''),municipality:String(r.nm_municipio_beneficiario_emenda||''),uf:String(r.sg_uf_beneficiario_emenda||''),reference:String(r.id_beneficiario_emenda_parlamentar_programa),budgetUnit:'',relationship:'Vínculo institucional de bancada',indicated:money(r.vl_total_emenda),committed:null,paid:null,cancelled:null,source:'Transferegov — Beneficiários da bancada',sourceUrl:`${base}?${new URLSearchParams({id_beneficiario_emenda_parlamentar_programa:String(r.id_beneficiario_emenda_parlamentar_programa)})}`,date:''};
  });
}
async function institutionalTransfers(c:MonitorConfig):Promise<SourceResult>{
  try{const {uf,author}=await bancadaAuthor(c);const rows=institutionalTransferLinks(await beneficiaryPages(c,{cd_parlamentar:author.code}),c,uf,author);return {source:'Transferegov — Beneficiários da bancada',status:'ok',message:`${rows.length} beneficiário(s)/programa(s) publicados para a bancada. Valores institucionais, sem atribuição pessoal ao parlamentar.`,rows};}
  catch(e){return {source:'Transferegov — Beneficiários da bancada',status:'pending',message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}
}
async function deputyState(c:MonitorConfig){
  const r=await json(`https://dadosabertos.camara.leg.br/api/v2/deputados?${new URLSearchParams({nome:portalAuthorName(c),ordem:'ASC',ordenarPor:'nome'})}`);
  const target=normalize(portalAuthorName(c));
  const candidates=Array.isArray(r.dados)?r.dados.filter((d:any)=>normalize(d.nome).includes(target)||target.includes(normalize(d.nome))||normalize(d.nomeCivil).includes(target)):[];
  const ufs=[...new Set(candidates.map((d:any)=>String(d.siglaUf||'')).filter((v:string)=>stateNames[v]))];
  if(ufs.length!==1)throw new Error('A API da Câmara não identificou uma única UF para o parlamentar.');
  return ufs[0] as string;
}
async function bancadaAuthor(c:MonitorConfig):Promise<{uf:string;author:BudgetAuthor}>{
  const uf=await deputyState(c),expected=normalize(`Bancada de ${stateNames[uf]}`);
  const matches=(await loaAuthors(c.year)).filter(a=>a.code!==c.authorCode&&normalize(a.name)===expected);
  if(matches.length!==1)throw new Error(`O catálogo oficial da LOA ${c.year} não identificou uma única bancada para ${uf}.`);
  return {uf,author:matches[0]};
}
async function portalPages(c:MonitorConfig,author:string){
  if(!c.portalKey)throw new Error('Informe a chave do Portal da Transparência nas configurações.');
  const rows:any[]=[];
  for(let page=1;page<=100;page++){
    const r=await json(`${portal}/emendas?${new URLSearchParams({nomeAutor:portalAuthorName({...c,name:author}),ano:String(c.year),pagina:String(page)})}`,{headers:{'chave-api-dados':c.portalKey}});
    if(!Array.isArray(r))throw new Error('Formato inesperado do Portal da Transparência.');
    if(!r.length)return rows;
    rows.push(...r);
  }
  throw new Error('Consulta ao Portal excedeu o limite de páginas.');
}
async function institutionalBancada(c:MonitorConfig):Promise<CollectiveLink[]>{
  const {uf,author}=await bancadaAuthor(c),rows=await portalPages(c,author.name);
  return rows.flatMap((r:any)=>{
    const code=amendmentCode(r.codigoEmenda,c.year);
    if(!new RegExp(`^${c.year}${author.code}\\d{4}$`).test(code))return [];
    return [{id:`transparencia-bancada:${code}`,amendment:code,type:'RP7' as const,author:String(r.nomeAutor||author.name),supporter:`${c.name} — integrante da bancada de ${uf}`,beneficiary:String(r.localidadeDoGasto||''),municipality:String(r.localidadeDoGasto||''),uf,reference:code,budgetUnit:'',relationship:'Vínculo institucional de bancada' as const,indicated:null,committed:money(r.valorEmpenhado),paid:money(r.valorPago),remainsPaid:money(r.valorRestoPago),cancelled:null,source:'Portal da Transparência + Câmara dos Deputados',sourceUrl:`https://portaldatransparencia.gov.br/emendas/detalhe?codigoEmenda=${encodeURIComponent(code)}`,date:''}];
  });
}
export function siopBancadaLinks(rows:import('./amendments-core').AmendmentRow[],c:MonitorConfig,uf:string,author:BudgetAuthor):CollectiveLink[]{
  return rows.map(r=>({id:`siop-bancada:${r.id}`,amendment:r.amendment,type:'RP7',author:author.name,supporter:`${c.name} — integrante da bancada de ${uf}`,beneficiary:r.beneficiary,beneficiaryDocument:r.beneficiary,municipality:'',uf,reference:r.id,budgetUnit:r.budgetUnit||'',budgetAmount:r.budgetAmount??null,relationship:'Vínculo institucional de bancada',indicated:r.beneficiaryAmount??null,committed:r.committed??null,paid:null,cancelled:null,source:'SIOP — Orçamento Impositivo + Câmara dos Deputados',sourceUrl:'https://www.siop.planejamento.gov.br/siop/',date:r.date}));
}
async function siopCollectives(c:MonitorConfig):Promise<SourceResult>{
  try{
    const {uf,author}=await bancadaAuthor(c),rows=await siop({...c,name:author.name,authorCode:author.code});
    const links=siopBancadaLinks(rows,c,uf,author);
    return {source:'SIOP — Orçamento Impositivo + Câmara dos Deputados',status:'ok',message:`API GraphQL consultada para o autor institucional ${author.name} (${author.code}): ${new Set(links.map(r=>r.amendment)).size} emenda(s) e ${links.length} detalhamento(s) de bancada.`,rows:links};
  }catch(e){return {source:'SIOP — Orçamento Impositivo',status:'pending',message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}
}
export async function collectiveSearch(c:MonitorConfig,withDates=false,dateCache?:PaymentDateCache,selectedAmendment?:string){
  const sources:SourceResult[]=await Promise.all([
    (async()=>{try{const rows=await institutionalBancada(c);return {source:'Portal da Transparência + Câmara dos Deputados',status:'ok' as const,message:`Consulta executada. ${rows.length} emenda(s) de bancada vinculada(s) institucionalmente pela UF do mandato; isso não atribui indicação individual ao parlamentar.`,rows};}catch(e){return {source:'Portal da Transparência + Câmara dos Deputados',status:'pending' as const,message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}})(),
    (async()=>{try{const rows=transferLinks(await indications(c),c);return {source:'Transferegov — Parcerias',status:'ok' as const,message:`Consulta por nome do solicitante executada. ${rows.length} vínculo(s) nominal(is) retornado(s). Valores indicados não são pagamentos.`,rows};}catch(e){return {source:'Transferegov — Parcerias',status:'pending' as const,message:e instanceof Error?e.message:'Fonte indisponível.',rows:[]};}})(),
    siopCollectives(c),
    institutionalTransfers(c),
  ]);
  const unique=new Map<string,CollectiveLink>();
  for(const row of sources.flatMap(s=>s.rows))unique.set(row.id,row);
  const rows=[...unique.values()].filter(row=>!selectedAmendment||row.amendment===selectedAmendment).sort((a,b)=>a.amendment.localeCompare(b.amendment)||a.id.localeCompare(b.id));
  if(withDates){
    const allowed=[...new Set(rows.map(r=>r.amendment))];
    const dates=await loadPaymentDates(allowed,code=>collectivePortalDocuments(c,code,allowed),dateCache);
    for(const row of rows)Object.assign(row,dates.get(row.amendment));
    const unavailable=[...dates.values()].filter(d=>d.paymentDateStatus==='unavailable');
    if(unavailable.length)sources.push({source:'Datas dos pagamentos — Portal da Transparência',status:'pending',message:`Datas incompletas em ${unavailable.length} emenda(s). Consulte a cobertura de cada emenda.`,rows:[]});
  }
  const conflicts=[...new Set(rows.map(r=>r.amendment))].flatMap(amendment=>reconcileAmendment(rows.filter(r=>r.amendment===amendment).map(r=>({id:r.id,source:r.source.includes('SIOP')?'siop':r.source.includes('Transferegov')?'transferegov':'transparencia',amendment:r.amendment,beneficiary:r.beneficiary,status:r.type,date:r.date,amount:r.indicated,payment:false,year:c.year,rp:r.type,budgetUnit:r.budgetUnit||undefined,paid:r.paid,detail:`${r.relationship}: ${r.reference}.`})),c.year,amendment).conflicts);
  return {rows,sources:sources.map(({rows:_,...s})=>s),checkedAt:new Date().toISOString(),partial:sources.some(s=>s.status!=='ok'),conflictCount:conflicts.length,conflicts,coverage:'Consulta exclusivamente por APIs oficiais. O catálogo da LOA da Câmara identifica o autor institucional da bancada estadual; o SIOP consulta dotação, RP, unidade orçamentária e beneficiários desse autor, e o Portal cruza a execução publicada. Isso comprova vínculo institucional da bancada, não autoria nem parcela pessoal do parlamentar. O Transferegov identifica somente solicitações nominais publicadas para comissão ou relator. Planilhas e PDFs são apenas conferência e não completam nem alteram os resultados.'};
}
export async function collectiveDocuments(c:MonitorConfig,amendment:string,page=1){
  const result=await collectiveSearch(c),allowed=[...new Set(result.rows.map(r=>r.amendment))];
  if(!allowed.includes(amendment))throw new Error('A fonte oficial não vinculou esta emenda coletiva ao cliente.');
  const resultPage=await collectivePortalDocumentPage(c,amendment,allowed,page);
  return {amendment,year:c.year,page,hasMore:resultPage.hasMore,documents:resultPage.documents.map(d=>({document:d.codigoDocumento,commitment:d.codigoDocumento.includes('NE'),payment:isPaymentDocument(d),phase:String(d.fase||''),date:String(d.data||''),species:String(d.especieTipo||'')})),checkedAt:new Date().toISOString()};
}
export async function collectiveDocumentDetail(c:MonitorConfig,amendment:string,document:string,page?:number){
  const result=await collectiveSearch(c),allowed=[...new Set(result.rows.map(r=>r.amendment))];
  return collectiveExecutionDocument(c,amendment,document,allowed,page);
}
export async function collectiveMonitorSnapshot(c:MonitorConfig) {
  const result=await collectiveSearch(c);
  if(result.partial&&!result.rows.length)throw new Error('Monitoramento das coletivas incompleto: uma ou mais APIs oficiais não responderam. O histórico anterior foi preservado; nenhum pagamento foi inferido.');
  const rows:import('./amendments-core').AmendmentRow[]=result.rows.map(r=>({id:r.id,source:'coletivas',amendment:r.amendment,beneficiary:r.beneficiary,status:r.paid===null?'Sem informação de pagamento':r.paid>0?'Pagamento registrado na emenda coletiva':'Sem pagamento registrado',date:r.date,amount:r.paid??r.indicated,payment:false,year:c.year,rp:r.type,budgetUnit:r.budgetUnit||'',detail:`${r.relationship}: ${r.reference}. Tipo ${r.type}; autor formal ${r.author}; vínculo ${r.supporter}. ${r.source}. Valores coletivos não são uma cota exclusiva do parlamentar e não confirmam crédito em conta.`}));
  // Collective amendments may have thousands of documents. Monitor published
  // source totals; retrieve documents page by page when the user opens them.
  for(let i=0;i<rows.length;i++){
    const link=result.rows[i];
    if(link.paid!==null){rows[i].amount=link.paid+(link.remainsPaid||0);rows[i].payment=rows[i].amount!>0;rows[i].detail+=` Pago no exercício: ${formatMoney(link.paid)}; restos pagos: ${formatMoney(link.remainsPaid)}.`;}
    rows[i].coverageProvider=link.source;
    const ownSources=result.sources.filter(s=>s.source===link.source);
    const pending=ownSources.filter(s=>s.status!=='ok');
    if(link.paymentDateStatus==='unavailable')pending.push({source:'Datas dos pagamentos - Portal da Transparência',status:'pending',message:'Datas não individualizadas para esta emenda.'});
    rows[i].coverageDetails=pending.map(s=>({source:s.source,status:s.status}));
    if(pending.length){rows[i].coverageStatus='partial';rows[i].coverageMessage='Consulta incompleta da fonte responsável por este vínculo coletivo.';}
  }
  return {rows,sources:result.sources,partial:result.partial};
}

export async function collectiveMonitor(c:MonitorConfig):Promise<import('./amendments-core').AmendmentRow[]> {return (await collectiveMonitorSnapshot(c)).rows;}
