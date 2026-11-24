import {verifiedIndicationDocuments} from './amendment-public-policy';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {AmendmentRow,capturePublicSourcePayload,money} from './amendments-core';
import {observedFetch} from './observability';

// Linked by https://portalfns.saude.gov.br/consultas/ (#/detalhada and #/proposta).
// Paths/filters come from the portal's detalhadaService.js and propostaService.js.
export const FNS_PORTAL='https://consultafns.saude.gov.br';
export const FNS_CONNECTOR_VERSION='fns-public-proposals-v1';
type RecordValue=Record<string,any>;
export type FnsResponseCheckpoint={
  read:(url:string)=>Promise<string|null>;
  write:(url:string,body:string)=>Promise<void>;
};
export type FnsRequestBudget={take:()=>boolean};
export type FnsCollectionOptions={
  maxRequests?:number;
  deadlineAt?:number;
  checkpoint?:FnsResponseCheckpoint;
  requestBudget?:FnsRequestBudget;
};
type Collection={responses:Map<string,RecordValue>;requests:number;maxRequests:number;bytes:number;deadline:number;checkpoint?:FnsResponseCheckpoint;requestBudget?:FnsRequestBudget;rateLimitedUntil?:number};
const collection=new AsyncLocalStorage<Collection>();
export function withFnsCollection<T>(task:()=>Promise<T>,options:FnsCollectionOptions={}):Promise<T>{
  return collection.getStore()?task():collection.run({responses:new Map(),requests:0,maxRequests:Math.max(1,Math.floor(options.maxRequests??80)),bytes:0,deadline:options.deadlineAt??Date.now()+90000,checkpoint:options.checkpoint,requestBudget:options.requestBudget},task);
}
const digits=(value:unknown)=>String(value??'').replace(/\D/g,'');
const object=(value:any):value is RecordValue=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
// Only operational identifiers are used in IDs. Amount/status changes keep the ID.
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,20);
let nextRequestAt=0;
// Rate-limit metadata contains no tenant data. Share the pause across this instance.
let rateLimitedUntil=0;
export function fnsRetryAfterAt():number|null{
  const until=Math.max(rateLimitedUntil,collection.getStore()?.rateLimitedUntil||0);
  return until>Date.now()?until:null;
}
function rateLimitError(until:number){return new Error(`Portal público FNS respondeu HTTP 429; novas consultas suspensas até ${new Date(until).toISOString()}. Snapshot anterior preservado.`);}
function assertNotRateLimited(state:Collection){
  // A 429 stops this collection even if a short Retry-After expires while it runs.
  if(state.rateLimitedUntil||rateLimitedUntil>Date.now())throw rateLimitError(Math.max(state.rateLimitedUntil||0,rateLimitedUntil));
}
function deferredError(){return new Error('Coleta FNS adiada ao atingir o orçamento interno de requisições; continuará em uma próxima execução.');}
function retryAfterUntil(value:string|null,now:number){
  const text=value?.trim()||'';
  const parsed=/^\d+$/.test(text)?now+Number(text)*1000:Date.parse(text);
  return Number.isFinite(parsed)&&parsed<=253402300799999&&parsed>now?parsed:now+300000;
}
async function read(path:string,params:Record<string,string>):Promise<RecordValue>{
  const state=collection.getStore();
  if(!state)throw new Error('Coleta FNS sem escopo.');
  const url=`${FNS_PORTAL}/recursos/${path}?${new URLSearchParams(params)}`;
  const cached=state.responses.get(url);if(cached)return cached;
  assertNotRateLimited(state);
  const checkpoint=await state.checkpoint?.read(url);
  if(checkpoint!==undefined&&checkpoint!==null){
    const parsed=parseBody(checkpoint),length=Buffer.byteLength(checkpoint);
    state.bytes+=length;if(state.bytes>8000000)throw new Error('Evidência pública FNS excedeu 8 MB nesta coleta.');
    state.responses.set(url,parsed);return parsed;
  }
  if(state.requests>=state.maxRequests||Date.now()>=state.deadline||state.requestBudget&&!state.requestBudget.take())throw deferredError();
  state.requests++;
  const now=Date.now(),slot=Math.max(now,nextRequestAt);nextRequestAt=slot+250;
  if(slot>now)await new Promise(resolve=>setTimeout(resolve,slot-now));
  assertNotRateLimited(state);
  const timeout=Math.min(15000,state.deadline-Date.now());
  if(timeout<=0)throw new Error('Timeout da coleta pública FNS; snapshot anterior preservado.');
  let response:Response;
  try{response=await observedFetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(timeout)},{provider:'fns-public',source:'investsus-fns'});}
  catch{throw new Error('Portal público FNS indisponível ou timeout; tente novamente mais tarde.');}
  if(response.status===429){
    const until=retryAfterUntil(response.headers.get('retry-after'),Date.now());
    state.rateLimitedUntil=until;rateLimitedUntil=Math.max(rateLimitedUntil,until);
    await response.body?.cancel();
    throw rateLimitError(rateLimitedUntil);
  }
  if(!response.ok)throw new Error(`Portal público FNS respondeu HTTP ${response.status}; não exige token institucional. Tente novamente mais tarde.`);
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Formato inesperado no portal público FNS; login, CAPTCHA ou HTML não serão contornados.');
  if(Number(response.headers.get('content-length')||0)>2000000){await response.body?.cancel();throw new Error('Resposta pública FNS excedeu 2 MB.');}
  const reader=response.body?.getReader();if(!reader)throw new Error('Resposta pública FNS sem corpo.');
  const chunks:Uint8Array[]=[];let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>2000000)throw new Error('Resposta pública FNS excedeu 2 MB.');chunks.push(value);}}
  finally{await reader.cancel();}
  state.bytes+=length;
  if(state.bytes>8000000)throw new Error('Evidência pública FNS excedeu 8 MB nesta coleta.');
  const body=Buffer.concat(chunks).toString('utf8');
  const result=parseBody(body);
  // Also retain valid JSON error envelopes, without logging the body.
  capturePublicSourcePayload(url,body);
  await state.checkpoint?.write(url,body);
  state.responses.set(url,result);return result;
}
function parseBody(body:string):RecordValue{
  let data:any;try{data=JSON.parse(body);}catch{throw new Error('Portal público FNS não retornou JSON válido.');}
  if(!object(data)||!object(data.resultado)||data.erros?.length||data.mensagens?.some((m:any)=>m?.tipo==='ERRO'))throw new Error('Contrato do portal público FNS inválido ou consulta recusada.');
  return data.resultado;
}
async function pages(path:string,params:Record<string,string>,entities=false):Promise<RecordValue[]>{
  const rows:RecordValue[]=[];let expectedTotal:number|undefined;const signatures=new Set<string>();
  for(let page=1;page<=5;page++){
    const result=await read(path,{...params,count:'100',page:String(page)});
    const items=entities?result.dados:result.itensPagina,total=entities?result.total:result.totalItens;
    const index=entities?result.pagina:result.numeroPagina;
    if(!Array.isArray(items)||items.some(v=>!object(v))||items.length>100||!Number.isInteger(total)||total<0||total>200||!Number.isInteger(result.totalPaginas)||result.totalPaginas<0||result.totalPaginas>5||index!==page-1||expectedTotal!==undefined&&expectedTotal!==total)throw new Error('Paginação ou volume inesperado no portal público FNS; coleta incompleta.');
    expectedTotal=total;
    const signature=hash(items);
    if(items.length&&signatures.has(signature))throw new Error('Portal público FNS repetiu uma página; coleta incompleta.');
    signatures.add(signature);rows.push(...items);
    if(rows.length>total)throw new Error('Total inconsistente no portal público FNS.');
    if(page>=result.totalPaginas){if(rows.length!==total)throw new Error('Portal público FNS retornou página incompleta.');return rows;}
    if(!items.length)throw new Error('Portal público FNS interrompeu a paginação.');
  }
  throw new Error('Consulta pública FNS excedeu cinco páginas.');
}
function date(value:unknown){return typeof value==='number'&&Number.isFinite(value)&&!Number.isNaN(new Date(value).getTime())?new Date(value).toISOString():'';}

export function normalizeFnsProposal(proposal:RecordValue,code:string,year:number,cnpj:string):AmendmentRow[]{
  if(!object(proposal)||!/^\d{17}$/.test(proposal.nuProposta)||digits(proposal.cnpj)!==cnpj)throw new Error('Proposta pública FNS sem vínculo seguro com o CNPJ de beneficiário.');
  if(!Array.isArray(proposal.parlamentares)||proposal.parlamentares.some((p:any)=>!object(p)||!/^\d{8}$/.test(String(p.coEmendaPolitica))||!/^\d{4}$/.test(String(p.nuAnoExercicio))))throw new Error('Proposta pública FNS sem contrato de autoria verificável.');
  if(proposal.coTipoProposta!=null&&(typeof proposal.coTipoProposta!=='string'||proposal.coTipoProposta.length>200)||proposal.situacao!==undefined&&(!object(proposal.situacao)||proposal.situacao.descricaoSituacaoproposta!==undefined&&(typeof proposal.situacao.descricaoSituacaoproposta!=='string'||proposal.situacao.descricaoSituacaoproposta.length>500)))throw new Error('Metadados da proposta pública FNS fora do contrato.');
  const linked=proposal.parlamentares.filter((p:RecordValue)=>`${p.nuAnoExercicio}${p.coEmendaPolitica}`===code&&String(p.nuAnoExercicio)===String(year));
  if(!linked.length)return [];
  const values=[...new Set(linked.map((p:RecordValue)=>money(p.vlIndObjeto)))];
  if(values.length>1)throw new Error('Proposta pública FNS com valores de indicação divergentes para a mesma emenda.');
  // Proposal totals/OBs may combine several amendments. Never allocate them to one.
  return [{id:`fns-proposta-${hash([cnpj,proposal.nuProposta,code])}`,source:'investsus-fns',amendment:code,year,proposalId:String(proposal.nuProposta),beneficiary:'',beneficiaryDocument:cnpj,beneficiaryRole:'indication',status:String(proposal.situacao?.descricaoSituacaoproposta||'Situação da proposta não informada'),date:date(proposal.situacao?.dataSituacaoProjeto),amount:values[0]??null,amendmentAttributedAmount:values[0]??null,payment:false,...(proposal.coTipoProposta?{object:proposal.coTipoProposta}:{}),objectStage:'proposal',coverageStatus:'partial',coverageMessage:'Propostas FAF do exercício consultado e município do beneficiário; não cobre todo o histórico nem todos os repasses FNS.',detail:`Proposta FAF ${proposal.nuProposta}; beneficiário identificado pelo CNPJ consultado, sem nome publicado neste contrato. Valor atribuído por esta emenda. Empenho, pago agregado e ordens bancárias da proposta constam da evidência bruta e não são atribuídos como pagamento desta emenda. Fonte: ${FNS_PORTAL}/#/proposta; coleta pública sem token institucional.`}];
}

export async function fnsForAmendment(code:string,year:number,siopRows:readonly AmendmentRow[]):Promise<AmendmentRow[]>{
  if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('FNS exige código oficial completo da emenda e exercício correspondente.');
  const beneficiaries=verifiedIndicationDocuments(siopRows,code);
  if(!beneficiaries.length)throw new Error('Nenhuma fonte oficial consultada publicou CNPJ de beneficiário indicado para vínculo seguro no portal público FNS.');
  // Officially linked beneficiaries define scope; request/time/byte budgets bound each slice.
  return collectFnsBeneficiaries(code,year,beneficiaries);
}

// Local validation accepts an explicit public reference; it does not claim SIOP provenance.
export async function fnsForPublicReference(code:string,year:number,cnpj:string):Promise<AmendmentRow[]>{
  if(!new RegExp(`^${year}\\d{8}$`).test(code)||!/^\d{14}$/.test(cnpj))throw new Error('Referência pública FNS inválida.');
  return collectFnsBeneficiaries(code,year,[cnpj]);
}

async function collectFnsBeneficiaries(code:string,year:number,beneficiaries:readonly string[]):Promise<AmendmentRow[]>{
  const rows:AmendmentRow[]=[];
  for(const cnpj of beneficiaries){
    const entities=await pages('consulta-detalhada/entidades',{ano:String(year),tipoConsulta:'1',cpfCnpjUg:cnpj},true);
    const exact=entities.filter(e=>digits(e.cpfCnpj)===cnpj);
    if(!exact.length)throw new Error('Portal público FNS sem vínculo seguro do beneficiário ao município; não confirma ausência de repasses.');
    if(exact.length!==1||exact[0].esferaAdministrativa!=='MUNICIPAL'||!/^\d{6,7}$/.test(exact[0].codigoMunicipioIBGE)||!/^[A-Z]{2}$/.test(exact[0].uf))throw new Error('Beneficiário sem vínculo seguro municipal único no portal público FNS; coleta estadual/federal não mapeada.');
    const params={ano:String(year),sgUf:String(exact[0].uf),coMunicipioIbge:String(exact[0].codigoMunicipioIBGE),coEsfera:'MUNICIPAL'};
    const groups=await pages('proposta/consultar',params);
    if(groups.length>20)throw new Error('Mais de vinte grupos de propostas FNS; restrinja a coleta.');
    const proposals=new Set<string>();
    for(const group of groups){
      if(typeof group.coTipoProposta!=='string'||!group.coTipoProposta||group.coTipoProposta.length>200||typeof group.dsTipoRecurso!=='string'||!group.dsTipoRecurso||group.dsTipoRecurso.length>200)throw new Error('Grupo de propostas públicas FNS sem tipo verificável.');
      if(!group.dsTipoRecurso.includes('EMENDA'))continue;
      const listed=await pages('proposta/consultar',{...params,tpProposta:group.coTipoProposta,tpRecurso:group.dsTipoRecurso});
      for(const item of listed){if(!/^\d{17}$/.test(item.nuProposta))throw new Error('Listagem pública FNS sem número de proposta.');proposals.add(item.nuProposta);}
      if(proposals.size>60)throw new Error('Mais de sessenta propostas FNS; coleta incompleta, snapshot anterior preservado.');
    }
    for(const number of proposals){
      const proposal=await read('proposta/obter-proposta',{nuProposta:number});
      if(proposal.nuProposta!==number||!/^\d{14}$/.test(digits(proposal.cnpj)))throw new Error('Detalhe de proposta pública FNS com identidade inválida.');
      if(digits(proposal.cnpj)!==cnpj)continue;
      rows.push(...normalizeFnsProposal(proposal,code,year,cnpj));
    }
  }
  return [...new Map(rows.map(row=>[row.id,row])).values()];
}

// Discovery is partial: a missing proposal cannot delete previously known evidence.
export function mergeFnsSnapshot(previous:readonly AmendmentRow[],current:readonly AmendmentRow[],succeededCodes:readonly string[]=current.map(row=>row.amendment)):AmendmentRow[]{
  const succeeded=new Set(succeededCodes);
  const replaced=new Set(current.filter(row=>succeeded.has(row.amendment)).map(row=>row.amendment));
  const rows=new Map<string,AmendmentRow>(previous.filter(row=>!row.id.startsWith('recurso-')||!replaced.has(row.amendment)).map(row=>[row.id,{...row,coverageStatus:'partial' as const,coverageMessage:succeeded.has(row.amendment)?'Snapshot anterior preservado; proposta não reencontrada nesta coleta de cobertura parcial.':'Snapshot anterior preservado; consulta da emenda falhou ou ficou incompleta.'}]));
  for(const row of current)rows.set(row.id,row);
  if(rows.size>400)throw new Error('Snapshot público FNS excedeu quatrocentos registros; revisão necessária.');
  return [...rows.values()];
}
