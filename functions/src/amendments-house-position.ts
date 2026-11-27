import {archiveCsv,archiveVersion} from './amendments-public-archive';
import {publicSummaryUrl} from './amendments-public-portal';
import {json,money,normalize} from './amendments-core';

type Deputy={name:string;state:string};
type AuthorExecution={code:string;name:string;paid:number;committed:number};
export type HousePosition={
  year:number;
  executionYear:number;
  currentExecution:boolean;
  status:'available'|'unavailable';
  coverage:'confirmed'|'unavailable';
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
};

const cache=new Map<string,{until:number;value:Promise<HousePosition>}>();
const senateCurrent='https://legis.senado.leg.br/dadosabertos/senador/lista/atual';
const senateAway='https://legis.senado.leg.br/dadosabertos/senador/afastados';
const chamberUrl=(page:number)=>`https://dadosabertos.camara.leg.br/api/v2/deputados?${new URLSearchParams({pagina:String(page),itens:'100',ordem:'ASC',ordenarPor:'nome'})}`;
const safeMoney=(value:unknown)=>{const parsed=money(value);if(parsed===null)throw new Error('A execução comparativa contém valor financeiro indisponível.');return parsed;};

export function unavailableHousePosition(year:number,executionYear:number,message:string):HousePosition{
  return {year,executionYear,currentExecution:year===executionYear,status:'unavailable',coverage:'unavailable',rank:null,totalDeputies:null,paidPercentage:null,houseAveragePercentage:null,stateAveragePercentage:null,state:null,committedAwaitingPayment:null,projectedRank:null,quota:null,sourcePublishedAt:null,checkedAt:new Date().toISOString(),message};
}

function senatorNames(payload:any,key:string){
  const rows=payload?.[key]?.Parlamentares?.Parlamentar;
  if(!Array.isArray(rows))throw new Error('A lista oficial do Senado mudou de formato.');
  return rows.flatMap(row=>{
    const identity=row?.IdentificacaoParlamentar;
    return [normalize(identity?.NomeParlamentar),normalize(identity?.NomeCompletoParlamentar)].filter(Boolean);
  });
}

async function deputies():Promise<Deputy[]>{
  const rows:Deputy[]=[];
  for(let page=1;page<=6;page++){
    const payload=await json(chamberUrl(page),{headers:{Accept:'application/json'}});
    if(!Array.isArray(payload?.dados))throw new Error('A lista oficial da Câmara mudou de formato.');
    rows.push(...payload.dados.map((row:any)=>({name:String(row.nome||''),state:String(row.siglaUf||'').toUpperCase()})));
    const next=payload.links?.some((link:any)=>link?.rel==='next');
    if(!next)break;
  }
  if(rows.length<500||new Set(rows.map(row=>normalize(row.name))).size!==rows.length)throw new Error('A composição atual da Câmara não pôde ser confirmada.');
  return rows;
}

async function executions(year:number){
  const version=await archiveVersion(publicSummaryUrl);
  const result=await archiveCsv(version,'EmendasParlamentares.csv',row=>
    row.anodaemenda===String(year)&&normalize(row.tipodeemenda).includes('individual'),[
      'codigodaemenda','anodaemenda','codigodoautordaemenda','nomedoautordaemenda',
      'tipodeemenda','valorempenhado','valorpago','valorrestosapagarpagos',
    ]);
  const authors=new Map<string,AuthorExecution>();
  for(const row of result.rows){
    const code=String(row.codigodoautordaemenda||''),name=String(row.nomedoautordaemenda||'');
    if(!/^\d{4}$/.test(code)||!name)throw new Error('Autor incompleto no arquivo comparativo oficial.');
    const current=authors.get(code)||{code,name,paid:0,committed:0};
    current.paid+=safeMoney(row.valorpago)+safeMoney(row.valorrestosapagarpagos);
    current.committed+=safeMoney(row.valorempenhado);
    authors.set(code,current);
  }
  if(authors.size<500)throw new Error('O arquivo comparativo ainda não contém o universo esperado de autores RP6.');
  return {authors:[...authors.values()],sourcePublishedAt:version.publishedAt};
}

export function projectHousePosition(input:{
  year:number;executionYear:number;authorCode:string;quota:number;authors:AuthorExecution[];
  deputies:Deputy[];senateNames:Set<string>;sourcePublishedAt:string|null;
}):HousePosition{
  const checkedAt=new Date().toISOString(),currentExecution=input.year===input.executionYear;
  if(!currentExecution)return {...unavailableHousePosition(input.year,input.executionYear,`A comparação e o cenário são publicados somente para a execução vigente (${input.executionYear}).`),sourcePublishedAt:input.sourcePublishedAt,checkedAt};
  if(!Number.isFinite(input.quota)||input.quota<=0)throw new Error('A cota individual confirmada não está disponível no retrato vigente.');
  const deputyNames=new Map(input.deputies.map(row=>[normalize(row.name),row]));
  // Afastados do Senado podem hoje exercer mandato na Câmara. Nessa interseção,
  // a composição atual da Câmara prevalece para evitar excluir um deputado.
  const chamber=input.authors.filter(author=>!input.senateNames.has(normalize(author.name))||deputyNames.has(normalize(author.name)));
  const own=chamber.find(author=>author.code===input.authorCode);
  const ownDeputy=own&&deputyNames.get(normalize(own.name));
  if(!own||!ownDeputy||chamber.length<500)throw new Error('Não foi possível conciliar o parlamentar com o universo comparativo da Câmara.');
  const stateAuthors=chamber.filter(author=>deputyNames.get(normalize(author.name))?.state===ownDeputy.state);
  if(!stateAuthors.length)throw new Error('A bancada estadual não pôde ser conciliada com a Câmara.');
  const ordered=[...chamber].sort((a,b)=>b.paid-a.paid||a.name.localeCompare(b.name,'pt-BR'));
  const rank=ordered.findIndex(author=>author.code===own.code)+1;
  const awaiting=Math.max(0,own.committed-own.paid);
  const projectedPaid=own.paid+awaiting;
  const projectedRank=1+ordered.filter(author=>author.code!==own.code&&author.paid>projectedPaid).length;
  const percentage=(amount:number)=>amount/input.quota*100;
  return {year:input.year,executionYear:input.executionYear,currentExecution:true,status:'available',coverage:'confirmed',rank,totalDeputies:chamber.length,paidPercentage:percentage(own.paid),houseAveragePercentage:chamber.reduce((sum,author)=>sum+percentage(author.paid),0)/chamber.length,stateAveragePercentage:stateAuthors.reduce((sum,author)=>sum+percentage(author.paid),0)/stateAuthors.length,state:ownDeputy.state,committedAwaitingPayment:awaiting,projectedRank,quota:input.quota,sourcePublishedAt:input.sourcePublishedAt,checkedAt,message:'Comparação calculada com a execução RP6 publicada pelo Portal da Transparência, a composição parlamentar da Câmara e do Senado e a cota confirmada no retrato deste parlamentar.'};
}

async function loadHousePosition(year:number,executionYear:number,authorCode:string,quota:number):Promise<HousePosition>{
  if(year!==executionYear)return projectHousePosition({year,executionYear,authorCode,quota,authors:[],deputies:[],senateNames:new Set(),sourcePublishedAt:null});
  const [execution,deputyRows,currentSenate,awaySenate]=await Promise.all([
    executions(year),deputies(),json(senateCurrent,{headers:{Accept:'application/json'}}),json(senateAway,{headers:{Accept:'application/json'}}),
  ]);
  const senateNames=new Set([...senatorNames(currentSenate,'ListaParlamentarEmExercicio'),...senatorNames(awaySenate,'AfastamentoAtual')]);
  return projectHousePosition({year,executionYear,authorCode,quota,authors:execution.authors,deputies:deputyRows,senateNames,sourcePublishedAt:execution.sourcePublishedAt});
}

export function housePosition(year:number,executionYear:number,authorCode:string,quota:number){
  const key=JSON.stringify([year,executionYear,authorCode,quota]),old=cache.get(key);
  if(old&&old.until>Date.now())return old.value;
  const value=loadHousePosition(year,executionYear,authorCode,quota);
  cache.set(key,{until:Date.now()+30*60*1000,value});
  void value.catch(()=>{if(cache.get(key)?.value===value)cache.delete(key);});
  return value;
}
