import {verifiedBudgetRows} from './amendment-public-policy';
import {fnsForAmendment,fnsRetryAfterAt,withFnsCollection} from './amendments-fns';
import {createHash} from 'node:crypto';
import {AmendmentRow,MonitorConfig,SectorAccess,SectorSource,changes,json,money} from './amendments-core';

const sources:SectorSource[]=['investsus-fns','fnas','fnde'];
const configurableSources:SectorSource[]=['investsus-fns','estruturasuas','simec-fnde'];
const sectorByBudgetUnit:Record<string,SectorSource>={'36':'investsus-fns','55':'fnas','26':'fnde'};
const allowedHosts:Record<SectorSource,string[]>={
  'investsus-fns':[],
  estruturasuas:['estruturasuas.mds.gov.br','api.estruturasuas.mds.gov.br','fnas.mds.gov.br','aplicacoes.mds.gov.br'],
  'simec-fnde':['simec.mec.gov.br','api.simec.mec.gov.br','www.fnde.gov.br','api.fnde.gov.br'],
  fnas:[],
  fnde:[],
};
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,20);
const digits=(value:unknown)=>String(value??'').replace(/\D/g,'');
const field=(record:Record<string,any>,...names:string[])=>names.map(name=>record[name]).find(value=>value!==undefined&&value!==null&&value!=='');
function stringField(record:Record<string,any>,...names:string[]){return String(field(record,...names)??'');}
function exactCode(value:unknown,year:number){const raw=digits(value);return raw.length===12?raw:raw.length===8?`${year}${raw}`:'';}
function codeField(record:Record<string,any>){const value=field(record,'numeroEmenda','codigoEmenda','nrEmenda','nr_emenda','numero_emenda','emenda');return value&&typeof value==='object'?field(value,'codigo','numero','numeroEmenda','coEmenda','nuEmenda'):value;}

export type SectorMonitorTarget={code:string;siopRows:AmendmentRow[]};
export type SectorMonitorFailure={code:string;reason:'not_linked'|'unauthorized'|'unavailable'|'contract'|'deferred';failureCode:string;message:string;failureId:string};
export type SectorMonitorResult={rows:AmendmentRow[];succeededCodes:string[];failures:SectorMonitorFailure[];coveragePartial?:boolean;retryAfterAt?:number};

export function sectorMonitorDelta(previousRows:readonly AmendmentRow[],previousBaselineCodes:readonly string[],currentRows:readonly AmendmentRow[],succeededCodes:readonly string[]){
  const baseline=new Set(previousBaselineCodes),comparable=new Set(succeededCodes.filter(code=>baseline.has(code)));
  return {
    changed:changes(previousRows.filter(row=>comparable.has(row.amendment)) as AmendmentRow[],currentRows.filter(row=>comparable.has(row.amendment)) as AmendmentRow[]),
    baselineCodes:[...new Set([...baseline,...succeededCodes])].sort(),
  };
}

export function sectorMonitorTargets(rows:readonly AmendmentRow[],year:number):Record<SectorSource,SectorMonitorTarget[]> {
  const result:Record<SectorSource,SectorMonitorTarget[]>={'investsus-fns':[],estruturasuas:[],'simec-fnde':[],fnas:[],fnde:[]};
  const byCode=new Map<string,AmendmentRow[]>(),pattern=new RegExp(`^${year}\\d{8}$`);
  for(const row of rows){
    if(!pattern.test(row.amendment))continue;
    const list=byCode.get(row.amendment)||[];list.push(row);byCode.set(row.amendment,list);
  }
  for(const [code,records] of byCode){
    const budgetRows=verifiedBudgetRows(records);const siopRows=records.filter(row=>row.source==='siop'||row.source==='parcerias'&&(row.beneficiaryRole==='indication'||row.objectStage==='proposal')||row.source==='transparencia'&&row.officialClassification===true);
    const routed=[...new Set(budgetRows.map(row=>sectorByBudgetUnit[String(row.budgetUnit||'').slice(0,2)]).filter((source):source is SectorSource=>Boolean(source)))];
    if(routed.length===1)result[routed[0]].push({code,siopRows});
  }
  for(const source of sources)result[source].sort((a,b)=>a.code.localeCompare(b.code));
  return result;
}

export function classifySectorMonitorFailure(source:SectorSource,code:string,error:unknown):SectorMonitorFailure{
  let message='';try{const candidate=error&&typeof error==='object'&&'message' in error?(error as {message?:unknown}).message:undefined;if(typeof candidate==='string')message=candidate;}catch{/* O diagnóstico seguro permanece não classificado. */}
  const http=/HTTP (\d{3})/i.exec(message)?.[1];
  let reason:SectorMonitorFailure['reason']='contract',failureCode='UNCLASSIFIED_FAILURE',safeMessage='A coleta falhou sem uma causa técnica classificada.';
  if(/adiada.*orçamento interno|orçamento interno de requisições|Limite da coleta pública FNS atingido/i.test(message)){reason='deferred';failureCode='COLLECTION_BUDGET_DEFERRED';safeMessage='A consulta foi adiada pelo orçamento interno e continuará em uma próxima execução.';}
  else if(/CNPJ de beneficiário|vínculo seguro|não publicou/i.test(message)){reason='not_linked';failureCode='OFFICIAL_LINK_NOT_PUBLISHED';safeMessage='O vínculo oficial necessário para consultar a proposta não foi publicado.';}
  else if(http==='429'){reason='unavailable';failureCode='HTTP_429_RATE_LIMITED';safeMessage='O portal limitou temporariamente as consultas com HTTP 429.';}
  else if(http==='401'||http==='403'){reason='unauthorized';failureCode=`HTTP_${http}_ACCESS_REFUSED`;safeMessage=`O portal recusou a consulta com HTTP ${http}.`;}
  else if(http){reason=http.startsWith('5')?'unavailable':'contract';failureCode=`HTTP_${http}`;safeMessage=`O portal respondeu HTTP ${http}.`;}
  else if(/timeout|indispon|network|fetch failed/i.test(message)){reason='unavailable';failureCode=/timeout/i.test(message)?'SOURCE_TIMEOUT':'SOURCE_UNAVAILABLE';safeMessage=/timeout/i.test(message)?'A consulta excedeu o tempo limite.':'O portal ou a rede estavam indisponíveis durante a consulta.';}
  else if(/excedeu 2 MB|excedeu 8 MB|acima do limite|Mais de 200|mais de 200|Mais de \d+ CNPJs|Mais de vinte grupos|Mais de sessenta propostas/i.test(message)){failureCode='RESPONSE_LIMIT_EXCEEDED';safeMessage='A resposta excedeu o limite seguro configurado para a coleta.';}
  else if(/não retornou JSON válido/i.test(message)){failureCode='INVALID_JSON';safeMessage='O portal não retornou JSON válido.';}
  else if(/Formato inesperado|HTML|content-type/i.test(message)){failureCode='UNEXPECTED_CONTENT_TYPE';safeMessage='O portal retornou um formato diferente do JSON esperado.';}
  else if(/Paginação|página incompleta|repetiu uma página|Total inconsistente|cinco páginas/i.test(message)){failureCode='INVALID_PAGINATION';safeMessage='A paginação publicada pelo portal estava incompleta ou inconsistente.';}
  else if(/Contrato|contrato|fora da emenda consultada/i.test(message)){failureCode='INVALID_CONTRACT';safeMessage='A resposta não respeitou o contrato ou o vínculo esperado para a emenda.';}
  const failureId=hash([source,code,failureCode]);
  return {code,reason,failureCode,message:safeMessage,failureId};
}

export async function collectSectorMonitor(source:SectorSource,targets:readonly SectorMonitorTarget[],config:MonitorConfig,loader:typeof sectorForAmendment=sectorForAmendment):Promise<SectorMonitorResult>{
  if(targets.length>200)throw new Error('Mais de 200 emendas com rota setorial; restrinja o período antes da consulta automática.');
  const rows:AmendmentRow[]=[],succeededCodes:string[]=[],failures:SectorMonitorFailure[]=[];
  for(let start=0;start<targets.length;start+=(source==='investsus-fns'?1:4)){
    const batch=await Promise.all(targets.slice(start,start+(source==='investsus-fns'?1:4)).map(async target=>{
      try{
        const found=await loader(source,target.code,config,target.siopRows);
        if(found.some(row=>row.source!==source||row.amendment!==target.code))throw new Error('A fonte setorial retornou registro fora da emenda consultada.');
        return {target,found};
      }catch(error){return {target,error};}
    }));
    for(const item of batch){
      if('error' in item){failures.push(classifySectorMonitorFailure(source,item.target.code,item.error));continue;}
      succeededCodes.push(item.target.code);rows.push(...item.found);
    }
  }
  const unique=new Map(rows.map(row=>[`${row.source}:${row.id}`,row]));
  const retryAfterAt=source==='investsus-fns'?fnsRetryAfterAt():null;
  return {rows:[...unique.values()],succeededCodes,failures,...(source==='investsus-fns'?{coveragePartial:true}:{}),...(retryAfterAt?{retryAfterAt}:{})};
}

export function validateSectorAccess(source:SectorSource,input:unknown,old?:Partial<SectorAccess>):SectorAccess {
  if(source==='fnas'||source==='fnde')throw new Error('Fonte sem contrato oficial de API de emendas; integração indisponível.');
  if(!configurableSources.includes(source)||!input||typeof input!=='object'||Array.isArray(input))throw new Error('Configuração setorial inválida.');
  if(source==='investsus-fns')return {token:'',endpoint:'',authMode:'bearer',headerName:'Authorization'};
  const value=input as Record<string,unknown>;
  const token=value.clear===true?'':typeof value.token==='string'?value.token.trim()||old?.token||'':old?.token||'';
  const endpoint=value.clear===true?'':typeof value.endpoint==='string'?value.endpoint.trim()||old?.endpoint||'':old?.endpoint||'';
  const authMode=value.authMode===undefined?old?.authMode||'bearer':value.authMode;
  const headerName=authMode==='api-key'?(typeof value.headerName==='string'?value.headerName.trim():old?.headerName||'x-api-key'):'Authorization';
  if(token.length>12000||endpoint.length>1000||!['bearer','api-key'].includes(String(authMode))||!/^(?:Authorization|x-[a-z0-9-]{1,40})$/.test(headerName))throw new Error('Credencial setorial inválida.');
  if(endpoint){
    if(!endpoint.includes('{amendment}')||/\{(?!amendment\}|year\})/.test(endpoint))throw new Error('O endereço deve conter {amendment} e só pode usar {year} como outro marcador.');
    let url:URL;try{url=new URL(endpoint.replaceAll('{amendment}','202600000001').replaceAll('{year}','2026'));}catch{throw new Error('Endereço da API institucional inválido.');}
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!allowedHosts[source].includes(url.hostname))throw new Error('Use um endereço HTTPS do domínio oficial desta fonte, sem redirecionamento ou porta personalizada.');
    if([...url.searchParams.keys()].some(key=>/token|secret|senha|password|api.?key/i.test(key)))throw new Error('Informe credenciais somente no campo de token, nunca na URL.');
  }
  return {token,endpoint,authMode:authMode as SectorAccess['authMode'],headerName};
}

function authorizedHeaders(access:SectorAccess){return access.authMode==='api-key'?{[access.headerName]:access.token}:{Authorization:`Bearer ${access.token}`};}
function genericRecords(result:any):Record<string,any>[]{
  const list=Array.isArray(result)?result:Array.isArray(result?.data)?result.data:Array.isArray(result?.items)?result.items:Array.isArray(result?.registros)?result.registros:Array.isArray(result?.records)?result.records:Array.isArray(result?.content)?result.content:null;
  if(!list||list.length>2000||list.some((r:any)=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('Contrato institucional não retornou uma lista de registros válida.');
  return list;
}
async function institutional(source:Exclude<SectorSource,'investsus-fns'>,code:string,c:MonitorConfig,access:SectorAccess):Promise<AmendmentRow[]>{
  if(!access.endpoint)throw new Error('Informe o endpoint oficial da API institucional desta fonte.');
  const url=access.endpoint.replaceAll('{amendment}',encodeURIComponent(code)).replaceAll('{year}',String(c.year));
  const result=await json(url,{headers:authorizedHeaders(access),redirect:'error'});
  const records=genericRecords(result);
  const found=records.some(r=>codeField(r)!==undefined);
  if(records.length&&!found)throw new Error('A API respondeu, mas não publicou o campo do código da emenda; o contrato precisa ser mapeado.');
  return records.filter(r=>exactCode(codeField(r),c.year)===code).map(r=>{
    const object=stringField(r,'objeto','descricaoObjeto','dsObjeto','descricao_objeto');
    const proposal=stringField(r,'numeroProposta','idProposta','nrProposta','numero_proposta');
    const instrument=stringField(r,'numeroInstrumento','idInstrumento','nrInstrumento','numero_instrumento');
    const stage=instrument?'instrument':proposal?'proposal':'indication';
    return {id:`registro-${hash([source,field(r,'id','idProposta','numeroProposta','numeroInstrumento'),r])}`,source,amendment:code,beneficiary:stringField(r,'beneficiario','nomeBeneficiario','cnpjBeneficiario','cnpj'),status:stringField(r,'situacao','status','situacaoProposta','situacao_proposta')||'Situação não informada',date:stringField(r,'data','dataSituacao','dataProposta','data_situacao'),amount:money(field(r,'valorEmenda','valor','valorRepasse','valor_emenda')),payment:false,object:object||undefined,objectStage:stage,detail:`${proposal?`Proposta ${proposal}. `:''}${instrument?`Instrumento ${instrument}. `:''}Registro da API institucional; valor não tratado como pagamento federal.`} satisfies AmendmentRow;
  });
}

export async function sectorForAmendment(source:SectorSource,code:string,c:MonitorConfig,siopRows:readonly AmendmentRow[]):Promise<AmendmentRow[]>{
  if(source==='fnas'||source==='fnde')throw new Error('Fonte sem contrato oficial de API de emendas; integração indisponível.');
  if(source==='investsus-fns')return withFnsCollection(()=>fnsForAmendment(code,c.year,siopRows));
  const access=c.sectorAccess?.[source];
  if(!access?.token)throw new Error('Token institucional não configurado para esta fonte.');
  const valid=validateSectorAccess(source,access,access);
  return institutional(source,code,c,valid);
}
