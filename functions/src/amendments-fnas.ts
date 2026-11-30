import {observedFetch,observedTransport} from './observability';
import {createHash} from 'node:crypto';
import ExcelJS from 'exceljs';
import WebSocket from 'ws';
import {AmendmentRow,MonitorConfig,capturePublicSourcePayload,normalize} from './amendments-core';

export const FNAS_CONNECTOR_VERSION='public-qlik-programming-link-v2';
export const FNAS_EXPORT_PAGE='https://paineis.mds.gov.br/public/extensions/RFF/microdados-emendas.html';
export const FNAS_LINK_PUBLICATION='https://fnas.mds.gov.br/wp-content/uploads/2026/03/ENTES-PENDENTES_09.03.26-1.pdf';
const APP='7ee60957-baa0-418c-a9d8-6ddc6ec69af9',TABLE='80c8309f-72eb-46cd-8a69-bf47d90e567f';
export const FNAS_PROGRAM_PAGE='https://paineis.mds.gov.br/public/extensions/Acompanhamento_de_Programacoes_do_Estrutura_SUAS/Acompanhamento_de_Programacoes_do_Estrutura_SUAS.html';
const PROGRAM_APP='36ab6458-2890-4d1a-aec1-cd2b3056ce37',PROGRAM_TABLE='mLnzv';
const HEADERS=['IBGE','UF','Município','Bloco','Tipo de Execução','Tipo do Programa','Grupo 1','Grupo 2','Região','Entidade','OB SIAFI','Sigla Partido Político','Nome Partido','Nome Parlamentar','Ordem Bancária','Programação','GND','Tipo Emenda','Valor de Repasse'];
const PROGRAM_HEADERS=['TEMPO DE CADASTRO','ANO','AUTOR','EMENDA','TIPO EMENDA','IBGE','UF','ENTE','PORTE','CNPJ','ESFERA','PROGRAMA','PROGRAMAÇÃO','PROCESSO SEI','GND','VALOR PROGRAMADO','PTRES','PLANO INTERNO','FONTE','NE SIAFI','DATA NE SIAFI','VALOR EMPENHADO','AGÊNCIA','CONTA CORRENTE','OB PGTO','DATA OB PGTO','VALOR PAGO','OBJETO','SISTEMA','SITUAÇÃO PROGRAMAÇÃO','Nº PARCERIA','DATA CADASTRO','DIAS CADASTRO'];
type Link={amendment:string;programming:string;gnd:string;uf:string;municipality:string;author:string};
type WorkbookRecord={programming:string;gnd:string;uf:string;municipality:string;fund:string;author:string;bankOrder:string;amount:number;row:number;ibge:string};
type ProgramRecord=Link&{ibge:string;entity:string;document:string;scope:string;programmed:number;committed:number|null;paid:number|null;bankOrder:string;bankOrderDate:string;status:string;object:string;partnership:string;row:number};
export type FnasMaterializedSnapshot={status:string;message:string;rows:AmendmentRow[];connectorRunId:string|null};
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const publicName=(value:string)=>normalize(value).replace(/^(dr|dra|doutor|doutora)/,'');

export function parseFnasPublication(text:string,year:number,targetCodes:readonly string[]):Link[]{
  const targets=new Set(targetCodes),result:Link[]=[],seen=new Set<string>();
  for(const line of text.split(/\r?\n/)){
    const prefix=new RegExp(`^${year}\\s+([A-Z]{2})\\s+(.+?)\\s+(MUNICIPAL|ESTADUAL)\\s+`).exec(line);
    if(!prefix)continue;
    for(const amendment of targets){
      const suffix=amendment.slice(4),match=new RegExp(`\\b${suffix}\\s+(\\d)\\s+(\\d{15}|-)\\s+`).exec(line);
      if(!match||match[2]==='-')continue;
      const author=line.slice(prefix[0].length,match.index).trim();
      if(!author)throw new Error('Publicação FNAS sem autor identificável.');
      const key=`${amendment}:${match[2]}`;
      if(seen.has(key))throw new Error(`Programação FNAS duplicada na publicação: ${key}`);
      seen.add(key);
      result.push({amendment,programming:match[2],gnd:match[1],uf:prefix[1],municipality:prefix[2].trim(),author});
    }
  }
  return result;
}

export async function parseFnasWorkbook(bytes:Uint8Array):Promise<{rows:WorkbookRecord[];rowCount:number}>{
  if(bytes.length>15_000_000||Buffer.from(bytes.subarray(0,2)).toString()!=='PK')throw new Error('Exportação FNAS não é um XLSX dentro do limite de 15 MB.');
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes) as any);
  const sheet=workbook.worksheets[0];
  const headerValues=sheet?.getRow(1).values;
  if(!sheet||!Array.isArray(headerValues)||JSON.stringify(headerValues.slice(1).map(String))!==JSON.stringify(HEADERS))throw new Error('Esquema da exportação FNAS mudou; nenhuma atribuição efetuada.');
  if(sheet.rowCount>100_001)throw new Error('Exportação FNAS acima do limite de 100 mil linhas.');
  const rows:WorkbookRecord[]=[];
  sheet.eachRow((row,index)=>{
    if(index===1)return;
    const value=(column:number)=>String(row.getCell(column).value??'').trim();
    const amount=Number(row.getCell(19).value);
    if(!/^\d{15}$/.test(value(16))||!/^\d+$/.test(value(15))||!Number.isFinite(amount)||amount<=0) return;
    rows.push({ibge:value(1),uf:value(2),municipality:value(3),fund:value(10),author:value(14),bankOrder:value(15),programming:value(16),gnd:value(17),amount,row:index});
  });
  return {rows,rowCount:sheet.rowCount-1};
}

export async function parseFnasProgramWorkbook(bytes:Uint8Array,year:number,targetCodes:readonly string[]):Promise<{rows:ProgramRecord[];rowCount:number}>{
  if(bytes.length>15_000_000||Buffer.from(bytes.subarray(0,2)).toString()!=='PK')throw new Error('Exportação de programações FNAS inválida ou acima de 15 MB.');
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes) as any);
  const sheet=workbook.worksheets[0],headers=sheet?.getRow(1).values;
  if(!sheet||!Array.isArray(headers)||JSON.stringify(headers.slice(1).map(String))!==JSON.stringify(PROGRAM_HEADERS))throw new Error('Esquema da exportação de programações FNAS mudou; nenhuma atribuição efetuada.');
  if(sheet.rowCount>100_001)throw new Error('Exportação de programações FNAS acima de 100 mil linhas.');
  const targets=new Set(targetCodes),seen=new Set<string>(),owners=new Map<string,string>(),rows:ProgramRecord[]=[];
  sheet.eachRow((row,index)=>{
    if(index===1)return;
    const value=(column:number)=>String(row.getCell(column).value??'').trim();
    const amendment=value(4);if(!targets.has(amendment)||Number(value(2))!==year)return;
    const programming=value(13),gnd=value(15),programmed=Number(row.getCell(16).value);
    if(!/^\d{12}$/.test(amendment)||!/^\d{15}$/.test(programming)||!/^[1-9]$/.test(gnd)||!Number.isFinite(programmed)||programmed<=0)throw new Error(`Programação FNAS inválida na linha ${index}.`);
    const number=(column:number)=>{const raw=value(column);if(!raw||raw==='-')return null;const parsed=Number(row.getCell(column).value);if(!Number.isFinite(parsed)||parsed<0)throw new Error(`Valor FNAS inválido na linha ${index}.`);return parsed;};
    const bankOrder=value(25)==='-'?'':value(25),paid=number(27);
    if((bankOrder&&(!/^\d+$/.test(bankOrder)||paid===null))||(!bankOrder&&paid!==null))throw new Error(`OB e valor pago divergentes na programação FNAS ${programming}.`);
    const key=`${programming}:${bankOrder||'sem-ob'}`;
    if(seen.has(key))throw new Error(`Programação FNAS duplicada: ${key}`);seen.add(key);
    if(owners.has(programming)&&owners.get(programming)!==amendment)throw new Error(`Programação FNAS associada a duas emendas: ${programming}`);
    owners.set(programming,amendment);
    rows.push({amendment,programming,gnd,uf:value(7),municipality:value(8),author:value(3),ibge:value(6),entity:value(8),document:value(10)==='-'?'':value(10),scope:value(11),programmed,committed:number(22),paid,bankOrder,bankOrderDate:value(26)==='-'?'':value(26),status:value(30),object:value(28),partnership:value(31),row:index});
  });
  return {rows,rowCount:sheet.rowCount-1};
}

export function reconcileFnasPublicPrograms(programs:readonly ProgramRecord[],records:readonly WorkbookRecord[],year:number):{rows:AmendmentRow[];unmatchedProgramming:string[];programmingCount:number;transferCount:number;pendingCount:number}{
  const byProgram=new Map<string,ProgramRecord[]>();
  for(const program of programs)byProgram.set(program.programming,[...(byProgram.get(program.programming)||[]),program]);
  const matched=new Set<string>(),rows:AmendmentRow[]=[];
  for(const record of records){
    const candidates=byProgram.get(record.programming);if(!candidates)continue;
    const program=candidates.find(item=>item.bankOrder===record.bankOrder)||candidates[0];
    const first=normalize(program.author.replace(/^(?:DR\.?|DRA\.?|DOUTOR(?:A)?)\s+/i,'').split(/\s+/)[0]);
    const last=normalize(program.author.split(/\s+/).at(-1));
    const author=publicName(record.author);
    if(record.gnd!==program.gnd||record.uf!==program.uf||normalize(record.municipality)!==normalize(program.municipality)||record.ibge!==program.ibge||!author.startsWith(first)||!author.endsWith(last)||record.bankOrder!==program.bankOrder||record.amount!==program.paid)throw new Error(`Vínculo FNAS divergente na linha ${record.row}; nenhuma atribuição efetuada.`);
    const matchKey=`${record.programming}:${record.bankOrder}`;
    if(matched.has(matchKey))throw new Error(`Repasse FNAS duplicado: ${matchKey}`);matched.add(matchKey);
    const document=/^\d{14}$/.test(program.document)?program.document:undefined;
    const detail=`Programação ${program.programming}; OB ${record.bankOrder}. Vínculo direto com a emenda no painel público EstruturaSUAS e conferência do repasse na exportação FNAS.${document?` CNPJ ${document} publicado no cadastro da mesma programação pelo EstruturaSUAS; nome do fundo publicado na exportação de repasses.`:''} Valor da OB não é somado novamente ao indicador Pago da emenda.${program.partnership&&program.partnership!=='Não se aplica'?` Identificador de parceria publicado: ${program.partnership}.`:''}`;
    rows.push({id:`fnas-repasse-${program.programming}-${record.bankOrder}`,source:'fnas',amendment:program.amendment,year,beneficiary:record.fund||'Nome não publicado pela fonte',beneficiaryDocument:document,beneficiaryRole:'fund_recipient',municipality:record.municipality,municipalityIbge:record.ibge,uf:record.uf,status:program.status,date:program.bankOrderDate, dateKind:program.bankOrderDate?'bank_order':undefined,amount:record.amount,payment:false,paid:null,committed:program.committed,operationKind:'fund_transfer',proposalId:program.programming,proposalNumber:program.programming,instrumentId:record.bankOrder,expenseGroup:program.gnd,object:program.object,detail,coverageStatus:'partial',coverageMessage:'Vínculo direto publicado pelo EstruturaSUAS; valor da OB conferido no painel de repasses FNAS. A abrangência da exportação pública não equivale a uma certidão de inexistência.'});
  }
  for(const program of programs){
    if(program.bankOrder){if(!matched.has(`${program.programming}:${program.bankOrder}`))throw new Error(`OB publicada sem repasse conciliado: ${program.programming}`);continue;}
    rows.push({id:`fnas-programacao-${program.programming}`,source:'fnas',amendment:program.amendment,year,beneficiary:program.entity||'Nome não publicado pela fonte',beneficiaryRole:'programmed_entity',beneficiaryDocument:/^\d{14}$/.test(program.document)?program.document:undefined,municipality:program.municipality,municipalityIbge:program.ibge,uf:program.uf,status:program.status,date:'',amount:program.programmed,amendmentAttributedAmount:program.programmed,payment:false,paid:null,committed:program.committed,operationKind:'fund_programming',proposalId:program.programming,proposalNumber:program.programming,expenseGroup:program.gnd,object:program.object,detail:`Programação ${program.programming} vinculada diretamente à emenda no painel EstruturaSUAS. Valor programado: R$ ${program.programmed.toFixed(2)}; empenho publicado: ${program.committed===null?'indisponível':`R$ ${program.committed.toFixed(2)}`}; nenhuma OB publicada nesta exportação. O CNPJ, quando presente, é do ente cadastrado na programação.${program.partnership&&program.partnership!=='Não se aplica'?` Identificador de parceria publicado: ${program.partnership}.`:''}`,coverageStatus:'partial',coverageMessage:'Programação pública sem OB na exportação atual; a ausência de pagamento por esta emenda não é inferida deste registro.'});
  }
  return {rows,unmatchedProgramming:[],programmingCount:byProgram.size,transferCount:matched.size,pendingCount:rows.filter(row=>row.operationKind==='fund_programming').length};
}

export function reconcileFnasRecords(links:readonly Link[],records:readonly WorkbookRecord[],year:number):{rows:AmendmentRow[];unmatchedProgramming:string[]}{
  const byProgram=new Map<string,Link>();
  for(const link of links){if(byProgram.has(link.programming))throw new Error('A publicação FNAS relaciona a mesma programação a mais de uma emenda.');byProgram.set(link.programming,link);}
  const rows:AmendmentRow[]=[],seen=new Set<string>(),matched=new Set<string>();
  for(const record of records){
    const link=byProgram.get(record.programming);if(!link)continue;
    const author=publicName(record.author);
    const expectedTokens=link.author.replace(/^(?:DR\.?|DRA\.?|DOUTOR(?:A)?)\s+/i,'').trim().split(/\s+/);
    const first=normalize(expectedTokens[0]),last=normalize(expectedTokens.at(-1));
    if(record.gnd!==link.gnd||record.uf!==link.uf||normalize(record.municipality)!==normalize(link.municipality)||!author.startsWith(first)||!author.endsWith(last))throw new Error(`Vínculo FNAS divergente na linha ${record.row}; nenhuma atribuição efetuada.`);
    const id=`fnas-repasse-${record.programming}-${record.bankOrder}`;
    if(seen.has(id))throw new Error(`Repasse FNAS duplicado: ${id}`);seen.add(id);matched.add(record.programming);
    rows.push({id,source:'fnas',amendment:link.amendment,year,beneficiary:record.fund||'Nome não publicado pela fonte',beneficiaryRole:'fund_recipient',municipality:record.municipality,municipalityIbge:record.ibge,uf:record.uf,status:'Repasse fundo a fundo publicado',date:'',amount:record.amount,payment:false,paid:null,committed:null,operationKind:'fund_transfer',proposalId:record.programming,proposalNumber:record.programming,instrumentId:record.bankOrder,expenseGroup:record.gnd,detail:`Ordem bancária ${record.bankOrder}; programação ${record.programming}. Vínculo publicado na lista FNAS de 09/03/2026. O repasse não substitui o total Pago por esta emenda do Portal da Transparência.`,coverageStatus:'partial',coverageMessage:'Vínculo por publicação histórica FNAS; exportação de repasses sem número de emenda e sem cobertura integral.'});
  }
  return {rows,unmatchedProgramming:links.filter(link=>!matched.has(link.programming)).map(link=>link.programming)};
}

export function mergeFnasRows(current:readonly AmendmentRow[],previous:readonly AmendmentRow[]):AmendmentRow[]{
  const ids=new Set(current.map(row=>row.id)),programs=new Set(current.map(row=>row.proposalId).filter(Boolean));
  const retained=previous.filter(row=>row.source==='fnas'&&!ids.has(row.id)&&!(row.operationKind==='fund_programming'&&row.proposalId&&programs.has(row.proposalId))).map(row=>({...row,coverageStatus:'partial' as const,coverageMessage:'Registro de coleta anterior preservado; a exportação atual não o apresentou na cobertura vinculável.'}));
  const rows=[...current,...retained];
  if(Buffer.byteLength(JSON.stringify(rows))>650000)throw new Error('Volume FNAS acima do limite do snapshot; registros anteriores preservados.');
  return rows;
}

export function selectFnasSnapshot(data:unknown,scope:string,year:number,amendment:string):FnasMaterializedSnapshot|null{
  if(!data||typeof data!=='object')return null;
  const value=data as Record<string,unknown>;
  if(value.source!=='fnas'||value.scope!==scope||value.year!==year||!Array.isArray(value.rows))return null;
  const rows=value.rows.filter((row:AmendmentRow)=>row&&row.source==='fnas'&&row.amendment===amendment&&row.year===year);
  return {status:String(value.status||'unavailable'),message:String(value.message||'Cobertura FNAS não informada.'),rows,connectorRunId:typeof value.connectorRunId==='string'?value.connectorRunId:null};
}

async function exportFnasWorkbook(appId:string,objectId:string):Promise<{bytes:Buffer;url:string;reloadAt:string|null;response:Response}>{
  const ws=new WebSocket(`wss://paineis.mds.gov.br/public/app/${appId}`,{handshakeTimeout:15000});
  let cookies='';const pending=new Map<number,{resolve:(value:any)=>void;reject:(reason:Error)=>void}>();let nextId=0;
  ws.on('upgrade',response=>{cookies=(response.headers['set-cookie']||[]).map(value=>value.split(';')[0]).join('; ');});
  ws.on('message',message=>{let response:any;try{response=JSON.parse(String(message));}catch{return;}const item=pending.get(response.id);if(!item)return;pending.delete(response.id);if(response.error)item.reject(new Error(`Qlik FNAS recusou ${response.id}: ${response.error.code||'erro'}.`));else item.resolve(response.result);});
  ws.on('close',()=>{for(const item of pending.values())item.reject(new Error('Sessão Qlik FNAS encerrada durante a exportação.'));pending.clear();});
  const call=(handle:number,method:string,params:unknown[])=>observedTransport(`paineis.mds.gov.br/public/qlik/${method}`,()=>new Promise<any>((resolve,reject)=>{
    const id=++nextId,timer=setTimeout(()=>{pending.delete(id);reject(new Error(`Qlik FNAS excedeu o prazo em ${method}.`));ws.terminate();},60000);
    pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
    ws.send(JSON.stringify({jsonrpc:'2.0',id,delta:false,handle,method,params}));
  }));
  try{
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Timeout ao abrir Qlik FNAS.')),15000);ws.once('open',()=>{clearTimeout(timer);resolve();});ws.once('error',error=>{clearTimeout(timer);reject(error);});});
    const app=(await call(-1,'OpenDoc',[appId,'','','',false]))?.qReturn?.qHandle;
    if(!Number.isInteger(app))throw new Error('Qlik FNAS não abriu o aplicativo público.');
    const layout=await call(app,'GetAppLayout',[]);const reloadAt=layout?.qLayout?.qLastReloadTime||null;
    const object=(await call(app,'GetObject',[objectId]))?.qReturn?.qHandle;
    if(!Number.isInteger(object))throw new Error('Qlik FNAS não disponibilizou a tabela pública.');
    const path=(await call(object,'ExportData',['OOXML','/qHyperCubeDef','','P']))?.qUrl;
    if(typeof path!=='string'||!/^\/tempcontent\/[a-f\d-]+\/[a-f\d-]+\.xlsx\?serverNodeId=[a-z\d-]+$/i.test(path))throw new Error('Qlik FNAS retornou endereço de exportação inesperado.');
    const url=`https://paineis.mds.gov.br/public${path}`;
    const response=await observedFetch(url,{headers:{Cookie:cookies},signal:AbortSignal.timeout(30000),redirect:'error'},{source:'fnas',provider:'fnas-public'});
    if(!response.ok)throw new Error(`Exportação FNAS respondeu HTTP ${response.status}.`);
    const bytes=Buffer.from(await response.arrayBuffer());
    return {bytes,url,reloadAt,response};
  }finally{if(ws.readyState===WebSocket.OPEN)ws.close();else ws.terminate();}
}

export async function collectFnas(config:MonitorConfig,targetCodes:readonly string[]){
  if(config.year!==2026)throw new Error('Exportação pública de programações FNAS validada somente para 2026.');
  const [workbook,programWorkbook]=await Promise.all([exportFnasWorkbook(APP,TABLE),exportFnasWorkbook(PROGRAM_APP,PROGRAM_TABLE)]);
  const [parsed,programs]=await Promise.all([parseFnasWorkbook(workbook.bytes),parseFnasProgramWorkbook(programWorkbook.bytes,config.year,targetCodes)]);
  const matched=reconcileFnasPublicPrograms(programs.rows,parsed.rows,config.year);
  capturePublicSourcePayload(workbook.url,JSON.stringify({encoding:'base64-xlsx',sourcePage:FNAS_EXPORT_PAGE,sha256:digest(workbook.bytes),data:workbook.bytes.toString('base64')}),workbook.response);
  capturePublicSourcePayload(programWorkbook.url,JSON.stringify({encoding:'base64-xlsx',sourcePage:FNAS_PROGRAM_PAGE,sha256:digest(programWorkbook.bytes),data:programWorkbook.bytes.toString('base64')}),programWorkbook.response);
  return {...matched,workbookHash:digest(workbook.bytes),publicationHash:digest(programWorkbook.bytes),exportRows:parsed.rowCount,programExportRows:programs.rowCount,linkedPrograms:matched.programmingCount,reloadAt:programWorkbook.reloadAt,repasseReloadAt:workbook.reloadAt};
}
