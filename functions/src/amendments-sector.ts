import {createHash} from 'node:crypto';
import {AmendmentRow,MonitorConfig,SectorAccess,SectorSource,changes,json,money} from './amendments-core';

const sources:SectorSource[]=['investsus-fns','fnas','fnde'];
const configurableSources:SectorSource[]=['investsus-fns','estruturasuas','simec-fnde'];
const sectorByBudgetUnit:Record<string,SectorSource>={'36':'investsus-fns','55':'fnas','26':'fnde'};
const allowedHosts:Record<SectorSource,string[]>={
  'investsus-fns':['investsus-geral-api.saude.gov.br'],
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
export type SectorMonitorFailure={code:string;reason:'not_linked'|'unauthorized'|'unavailable'|'contract'};
export type SectorMonitorResult={rows:AmendmentRow[];succeededCodes:string[];failures:SectorMonitorFailure[]};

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
    const siopRows=records.filter(row=>row.source==='siop');
    const routed=[...new Set(siopRows.map(row=>sectorByBudgetUnit[String(row.budgetUnit||'').slice(0,2)]).filter((source):source is SectorSource=>Boolean(source)))];
    if(routed.length===1)result[routed[0]].push({code,siopRows});
  }
  for(const source of sources)result[source].sort((a,b)=>a.code.localeCompare(b.code));
  return result;
}

function monitorFailure(error:unknown):SectorMonitorFailure['reason']{
  const message=error instanceof Error?error.message:'';
  if(/CNPJ de beneficiário|vínculo seguro|não publicou/i.test(message))return 'not_linked';
  if(/token|credencial|HTTP 40[13]|permiss/i.test(message))return 'unauthorized';
  if(/HTTP 5\d\d|timeout|indispon|network|fetch failed/i.test(message))return 'unavailable';
  return 'contract';
}

export async function collectSectorMonitor(source:SectorSource,targets:readonly SectorMonitorTarget[],config:MonitorConfig,loader:typeof sectorForAmendment=sectorForAmendment):Promise<SectorMonitorResult>{
  if(targets.length>200)throw new Error('Mais de 200 emendas com rota setorial; restrinja o período antes da consulta automática.');
  const rows:AmendmentRow[]=[],succeededCodes:string[]=[],failures:SectorMonitorFailure[]=[];
  for(let start=0;start<targets.length;start+=4){
    const batch=await Promise.all(targets.slice(start,start+4).map(async target=>{
      try{
        const found=await loader(source,target.code,config,target.siopRows);
        if(found.some(row=>row.source!==source||row.amendment!==target.code))throw new Error('A fonte setorial retornou registro fora da emenda consultada.');
        return {target,found};
      }catch(error){return {target,error};}
    }));
    for(const item of batch){
      if('error' in item){failures.push({code:item.target.code,reason:monitorFailure(item.error)});continue;}
      succeededCodes.push(item.target.code);rows.push(...item.found);
    }
  }
  const unique=new Map(rows.map(row=>[`${row.source}:${row.id}`,row]));
  return {rows:[...unique.values()],succeededCodes,failures};
}

export function validateSectorAccess(source:SectorSource,input:unknown,old?:Partial<SectorAccess>):SectorAccess {
  if(source==='fnas'||source==='fnde')throw new Error('Fonte sem contrato oficial de API de emendas; integração indisponível.');
  if(!configurableSources.includes(source)||!input||typeof input!=='object'||Array.isArray(input))throw new Error('Configuração setorial inválida.');
  const value=input as Record<string,unknown>;
  const token=value.clear===true?'':typeof value.token==='string'?value.token.trim()||old?.token||'':old?.token||'';
  const endpoint=source==='investsus-fns'||value.clear===true?'':typeof value.endpoint==='string'?value.endpoint.trim()||old?.endpoint||'':old?.endpoint||'';
  const authMode=source==='investsus-fns'?'bearer':value.authMode===undefined?old?.authMode||'bearer':value.authMode;
  const headerName=authMode==='api-key'?(typeof value.headerName==='string'?value.headerName.trim():old?.headerName||'x-api-key'):'Authorization';
  if(token.length>12000||endpoint.length>1000||!['bearer','api-key'].includes(String(authMode))||!/^(?:Authorization|x-[a-z0-9-]{1,40})$/.test(headerName))throw new Error('Credencial setorial inválida.');
  if(source!=='investsus-fns'&&endpoint){
    if(!endpoint.includes('{amendment}')||/\{(?!amendment\}|year\})/.test(endpoint))throw new Error('O endereço deve conter {amendment} e só pode usar {year} como outro marcador.');
    let url:URL;try{url=new URL(endpoint.replaceAll('{amendment}','202600000001').replaceAll('{year}','2026'));}catch{throw new Error('Endereço da API institucional inválido.');}
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!allowedHosts[source].includes(url.hostname))throw new Error('Use um endereço HTTPS do domínio oficial desta fonte, sem redirecionamento ou porta personalizada.');
    if([...url.searchParams.keys()].some(key=>/token|secret|senha|password|api.?key/i.test(key)))throw new Error('Informe credenciais somente no campo de token, nunca na URL.');
  }
  return {token,endpoint,authMode:authMode as SectorAccess['authMode'],headerName};
}

function authorizedHeaders(access:SectorAccess){return access.authMode==='api-key'?{[access.headerName]:access.token}:{Authorization:`Bearer ${access.token}`};}
function objectText(value:any){if(typeof value==='string')return value;if(value&&typeof value==='object')return String(value.descricao||value.nome||value.dsObjeto||'');return '';}

async function investsus(code:string,c:MonitorConfig,access:SectorAccess,siopRows:readonly AmendmentRow[]):Promise<AmendmentRow[]>{
  const beneficiaries=[...new Set(siopRows.map(r=>digits(r.beneficiary)).filter(v=>v.length===14))];
  if(!beneficiaries.length)throw new Error('O SIOP não publicou CNPJ de beneficiário para consultar o InvestSUS com vínculo seguro.');
  if(beneficiaries.length>30)throw new Error('Mais de 30 CNPJs de beneficiários; revisão necessária antes da consulta InvestSUS.');
  const rows:AmendmentRow[]=[];
  for(const cnpj of beneficiaries){
    const url=`https://investsus-geral-api.saude.gov.br/recursos?${new URLSearchParams({ano:String(c.year),cnpj})}`;
    const result=await json(url,{headers:authorizedHeaders(access),redirect:'error'});
    if(!Array.isArray(result)||result.length>2000)throw new Error('Formato ou volume inesperado da API InvestSUS.');
    for(const resource of result){
      if(!resource||typeof resource!=='object'||!Array.isArray(resource.emendas))throw new Error('Contrato InvestSUS sem lista de emendas.');
      for(const amendment of resource.emendas){
        if(exactCode(amendment?.coEmenda??amendment?.nuEmenda,c.year)!==code)continue;
        const object=objectText(resource.objeto);
        rows.push({id:`recurso-${hash([cnpj,resource.idProgramaObjetoEsfera,amendment.coEmenda,amendment.nuEmenda,object])}`,source:'investsus-fns',amendment:code,beneficiary:cnpj,status:'Recurso de emenda identificado no InvestSUS',date:'',amount:money(amendment.valor),payment:false,object:object||undefined,objectStage:'indication',detail:`CNPJ ${cnpj}; ação ${objectText(resource.acao)||'não informada'}; valor da emenda no recurso, não pagamento.`});
      }
    }
  }
  return rows;
}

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
  const access=c.sectorAccess?.[source];
  if(!access?.token)throw new Error('Token institucional não configurado para esta fonte.');
  const valid=validateSectorAccess(source,access,access);
  return source==='investsus-fns'?investsus(code,c,valid,siopRows):institutional(source,code,c,valid);
}
