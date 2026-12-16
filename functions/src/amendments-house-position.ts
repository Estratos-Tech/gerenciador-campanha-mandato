import {createHash} from 'node:crypto';
import {archiveCsv,archiveVersion} from './amendments-public-archive';
import {publicSummaryUrl} from './amendments-public-portal';
import {stateByIbgeCode} from './amendment-territory';
import {json,money,normalize} from './amendments-core';

type Deputy={name:string;state:string};
type AuthorExecution={code:string;name:string;paid:number;committed:number};
export type HousePosition={
  year:number;
  executionYear:number;
  currentExecution:boolean;
  status:'available'|'unavailable';
  coverage:'confirmed'|'partial'|'unavailable';
  rank:number|null;
  totalDeputies:number|null;
  paidPercentage:number|null;
  houseAveragePercentage:number|null;
  stateAveragePercentage:number|null;
  state:string|null;
  committedAwaitingPayment:number|null;
  projectedRank:number|null;
  quota:number|null;
  sourcePublishedAt:string|null;
  checkedAt:string;
  message:string;
  rankingBasis:'PUBLISHED_RP6_PAID_INCLUDING_REMAINS';
  houseAveragePaid:number|null;
  stateAveragePaid:number|null;
  universe:{definition:'CURRENT_DEPUTIES_EXACT_NAME';expected:number;matched:number;excludedAuthors:number}|null;
  scenario:{kind:'SIMULATION';additionalPaid:number;projectedPaid:number;rank:number}|null;
  provenance:{archive:{url:string;etag:string;memberHash:string};chamber:{urls:string[];checkedAt:string;sha256:string}}|null;
};

const cache=new Map<string,{until:number;value:Promise<HousePosition>}>();
const chamberUrl=(page:number)=>`https://dadosabertos.camara.leg.br/api/v2/deputados?${new URLSearchParams({pagina:String(page),itens:'100',ordem:'ASC',ordenarPor:'nome'})}`;
const safeMoney=(value:unknown)=>{const parsed=money(value);if(parsed===null)throw new Error('A execução comparativa contém valor financeiro indisponível.');return parsed;};

export function unavailableHousePosition(year:number,executionYear:number,message:string):HousePosition{
  return {year,executionYear,currentExecution:year===executionYear,status:'unavailable',coverage:'unavailable',rank:null,totalDeputies:null,paidPercentage:null,houseAveragePercentage:null,stateAveragePercentage:null,state:null,committedAwaitingPayment:null,projectedRank:null,quota:null,sourcePublishedAt:null,checkedAt:new Date().toISOString(),message,rankingBasis:'PUBLISHED_RP6_PAID_INCLUDING_REMAINS',houseAveragePaid:null,stateAveragePaid:null,universe:null,scenario:null,provenance:null};
}

async function deputies(){
  const rows:Deputy[]=[],urls:string[]=[];
  for(let page=1;page<=6;page++){
    urls.push(chamberUrl(page));
    const payload=await json(chamberUrl(page),{headers:{Accept:'application/json'}});
    if(!Array.isArray(payload?.dados))throw new Error('A lista oficial da Câmara mudou de formato.');
    rows.push(...payload.dados.map((row:any)=>({name:String(row.nome||''),state:String(row.siglaUf||'').toUpperCase()})));
    const next=payload.links?.some((link:any)=>link?.rel==='next');
    if(!next)break;
    if(page===6)throw new Error('Paginação da composição da Câmara incompleta.');
  }
  if(rows.length<500||new Set(rows.map(row=>normalize(row.name))).size!==rows.length)throw new Error('A composição atual da Câmara não pôde ser confirmada.');
  return {rows,provenance:{urls,checkedAt:new Date().toISOString(),sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')}};
}

async function executions(year:number){
  const version=await archiveVersion(publicSummaryUrl);
  const result=await archiveCsv(version,'EmendasParlamentares.csv',row=>
    row.anodaemenda===String(year)&&normalize(row.tipodeemenda).includes('individual'),[
      'codigodaemenda','anodaemenda','codigodoautordaemenda','nomedoautordaemenda',
      'tipodeemenda','valorempenhado','valorpago','valorrestosapagarpagos',
    ]);
  return {rows:result.rows,sourcePublishedAt:version.publishedAt,provenance:{url:version.url,etag:version.etag,memberHash:result.memberHash}};
}

export function houseAuthorCoverage(rows:readonly Record<string,string>[],deputies:readonly Deputy[]){
  const names=new Set<string>(),byCode=new Map<string,Set<string>>();
  for(const row of rows){
    const name=normalize(row.nomedoautordaemenda),code=String(row.codigodoautordaemenda||'');
    if(!name||!/^\d{4}$/.test(code))continue;
    names.add(name);
    const variants=byCode.get(code)||new Set<string>();variants.add(name);byCode.set(code,variants);
  }
  return {matched:deputies.filter(deputy=>names.has(normalize(deputy.name))).length,
    expected:deputies.length,ambiguousCodes:[...byCode.values()].filter(variants=>variants.size>1).length};
}

export function unambiguousHouseRows(rows:readonly Record<string,string>[]){
  const namesByCode=new Map<string,Set<string>>();
  for(const row of rows){
    const code=String(row.codigodoautordaemenda||''),name=normalize(row.nomedoautordaemenda);
    const names=namesByCode.get(code)||new Set<string>();names.add(name);namesByCode.set(code,names);
  }
  return rows.filter(row=>namesByCode.get(String(row.codigodoautordaemenda||''))?.size===1);
}

function cents(value:number){
  const result=Math.round(value*100);
  if(!Number.isFinite(value)||!Number.isSafeInteger(result))throw new Error('Valor comparativo acima da precisão segura.');
  return result;
}
export function aggregateHouseExecutions(rows:readonly Record<string,string>[],year:number):AuthorExecution[]{
  const authors=new Map<string,AuthorExecution>(),seen=new Set<string>();
  for(const row of rows){
    const code=String(row.codigodoautordaemenda||''),name=String(row.nomedoautordaemenda||'').trim();
    if(!/^\d{4}$/.test(code)||!name||row.anodaemenda!==String(year)||
      !new RegExp(`^${year}${code}\\d{4}$`).test(row.codigodaemenda)||!normalize(row.tipodeemenda).includes('individual'))
      throw new Error('Identificação ou recorte incompleto no arquivo comparativo oficial.');
    const identity=JSON.stringify(Object.entries(row).sort(([a],[b])=>a.localeCompare(b)));
    if(seen.has(identity))throw new Error('Linha repetida no arquivo comparativo.');seen.add(identity);
    const current=authors.get(code)||{code,name,paid:0,committed:0};
    if(normalize(current.name)!==normalize(name))throw new Error('Autoria comparativa ambígua.');
    const paid=cents(current.paid)+cents(safeMoney(row.valorpago))+cents(safeMoney(row.valorrestosapagarpagos));
    const committed=cents(current.committed)+cents(safeMoney(row.valorempenhado));
    if(!Number.isSafeInteger(paid)||!Number.isSafeInteger(committed))throw new Error('Total comparativo acima da precisão segura.');
    authors.set(code,{code,name:current.name,paid:paid/100,committed:committed/100});
  }
  return [...authors.values()];
}

export function projectHousePosition(input:{
  year:number;executionYear:number;authorCode:string;quota:number;authors:AuthorExecution[];
  deputies:Deputy[];senateNames:Set<string>;sourcePublishedAt:string|null;
}):HousePosition{
  const checkedAt=new Date().toISOString(),currentExecution=input.year===input.executionYear;
  if(!currentExecution)return {...unavailableHousePosition(input.year,input.executionYear,`A comparação e o cenário são publicados somente para a execução vigente (${input.executionYear}).`),sourcePublishedAt:input.sourcePublishedAt,checkedAt};
  if(!Number.isFinite(input.quota)||input.quota<=0)throw new Error('A cota individual confirmada não está disponível no retrato vigente.');
  if(!input.sourcePublishedAt||!Number.isFinite(Date.parse(input.sourcePublishedAt)))throw new Error('Posição temporal da fonte comparativa indisponível.');
  const deputyNames=new Map(input.deputies.map(row=>[normalize(row.name),row]));
  const authorCodes=new Set(input.authors.map(row=>row.code));
  if(input.deputies.length<500||deputyNames.size!==input.deputies.length||authorCodes.size!==input.authors.length||
    input.deputies.some(row=>!normalize(row.name)||!Object.values(stateByIbgeCode).includes(row.state)))
    throw new Error('Universo da Câmara incompleto ou ambíguo.');
  // Only positive exact matches to the current Chamber roster enter the universe.
  const chamber=input.authors.filter(author=>deputyNames.has(normalize(author.name)));
  const matches=new Set(chamber.map(author=>normalize(author.name)));
  if(!chamber.length||matches.size!==chamber.length)
    throw new Error('Composição da Câmara sem correspondência financeira unívoca.');
  for(const author of chamber){cents(author.paid);cents(author.committed);}
  const own=chamber.find(author=>author.code===input.authorCode);
  const ownDeputy=own&&deputyNames.get(normalize(own.name));
  if(!own||!ownDeputy)throw new Error('Parlamentar fora do universo comparativo confirmado da Câmara.');
  const quota=cents(input.quota);if(quota<=0)throw new Error('Cota comparativa sem base positiva.');
  const stateAuthors=chamber.filter(author=>deputyNames.get(normalize(author.name))!.state===ownDeputy.state);
  const ownPaid=cents(own.paid),awaiting=Math.max(0,cents(own.committed)-ownPaid),projectedPaid=ownPaid+awaiting;
  if(!Number.isSafeInteger(awaiting)||!Number.isSafeInteger(projectedPaid))throw new Error('Cenário acima da precisão segura.');
  const rank=1+chamber.filter(author=>cents(author.paid)>ownPaid).length;
  const projectedRank=1+chamber.filter(author=>author.code!==own.code&&cents(author.paid)>projectedPaid).length;
  const average=(authors:AuthorExecution[])=>{
    let total=0;for(const author of authors){total+=cents(author.paid);if(!Number.isSafeInteger(total))throw new Error('Média acima da precisão segura.');}
    return Math.round(total/authors.length)/100;
  };
  const complete=chamber.length===input.deputies.length;
  return {year:input.year,executionYear:input.executionYear,currentExecution:true,status:'available' as const,coverage:complete?'confirmed' as const:'partial' as const,rank,
    totalDeputies:chamber.length,paidPercentage:Number((ownPaid/quota*100).toFixed(2)),
    houseAveragePercentage:null,stateAveragePercentage:null,state:ownDeputy.state,committedAwaitingPayment:awaiting/100,
    projectedRank,quota:quota/100,sourcePublishedAt:input.sourcePublishedAt,checkedAt,
    rankingBasis:'PUBLISHED_RP6_PAID_INCLUDING_REMAINS' as const,houseAveragePaid:average(chamber),stateAveragePaid:average(stateAuthors),
    universe:{definition:'CURRENT_DEPUTIES_EXACT_NAME' as const,expected:input.deputies.length,matched:chamber.length,excludedAuthors:input.authors.length-chamber.length},
    scenario:{kind:'SIMULATION' as const,additionalPaid:awaiting/100,projectedPaid:projectedPaid/100,rank:projectedRank},provenance:null,
    message:`RP6 do exercício vigente: pago no exercício mais restos pagos. ${complete?'Universo completo':'Cobertura parcial: posição e médias apenas entre os deputados conciliados; não representam a classificação de toda a Câmara.'} Correspondência exata e unívoca de nome no arquivo oficial. Empates compartilham posição. Médias em reais; percentuais médios indisponíveis sem cotas individuais dos pares. O cenário simula pagamento do saldo empenhado e não prevê pagamento.`};
}

async function loadHousePosition(year:number,executionYear:number,authorCode:string,quota:number):Promise<HousePosition>{
  if(year!==executionYear)return projectHousePosition({year,executionYear,authorCode,quota,authors:[],deputies:[],senateNames:new Set(),sourcePublishedAt:null});
  const [execution,deputyRows]=await Promise.all([executions(year),deputies()]);
  const authors=aggregateHouseExecutions(unambiguousHouseRows(execution.rows),year);
  return {...projectHousePosition({year,executionYear,authorCode,quota,authors,deputies:deputyRows.rows,senateNames:new Set(),sourcePublishedAt:execution.sourcePublishedAt}),
    provenance:{archive:execution.provenance,chamber:deputyRows.provenance}};
}

export function housePosition(year:number,executionYear:number,authorCode:string,quota:number){
  const key=JSON.stringify([year,executionYear,authorCode,quota]),old=cache.get(key);
  if(old&&old.until>Date.now())return old.value;
  const value=loadHousePosition(year,executionYear,authorCode,quota);
  cache.set(key,{until:Date.now()+30*60*1000,value});
  void value.catch(()=>{if(cache.get(key)?.value===value)cache.delete(key);});
  return value;
}
