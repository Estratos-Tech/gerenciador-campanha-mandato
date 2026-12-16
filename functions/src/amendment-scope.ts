import { json, normalize } from './amendments-core';
import { budgetYears, loaAuthors } from './budget-catalog';

export type Identity = {source:string;id:string;name:string;budgetAuthorCode?:string};
export type Mandate = {id:number;start:string;end:string};
type MaterializedScope = {year?:unknown;authorCode?:unknown;scope?:unknown;verified?:unknown};
export function mandateYears(terms:Mandate[], available:number[], currentYear:number) {
  return [...new Set(available.filter(year => year <= currentYear && terms.some(t =>
    year >= Number(t.start.slice(0,4)) && year <= Number(t.end.slice(0,4))
  )))].sort((a,b)=>b-a);
}
export function materializedMandateContext(identity:Identity,activeScopes:unknown,identityMatches:boolean,configuredAuthorCode:string,currentYear=new Date().getFullYear()){
  if(identity?.source!=='camara'||!/^[0-9]+$/.test(identity.id)||!identityMatches||!Array.isArray(activeScopes))throw new Error('Histórico materializado do parlamentar indisponível.');
  const authorCode=/^\d{4}$/.test(String(identity.budgetAuthorCode||''))?String(identity.budgetAuthorCode):String(configuredAuthorCode||'');
  const years=[...new Set(activeScopes.flatMap((scope:MaterializedScope)=>{
    const year=Number(scope?.year);
    return Number.isInteger(year)&&year>=2009&&year<=currentYear&&/^\d{4}$/.test(authorCode)&&scope?.authorCode===authorCode&&scope?.verified===true&&typeof scope?.scope==='string'&&/^[a-f0-9]{64}$/.test(scope.scope)?[year]:[];
  }))].filter(year=>activeScopes.filter((scope:MaterializedScope)=>scope?.year===year).length===1).sort((a,b)=>b-a);
  if(!years.length)throw new Error('Histórico materializado do parlamentar indisponível.');
  return {name:identity.name,terms:[] as Mandate[],years,sourceUrl:`https://dadosabertos.camara.leg.br/api/v2/deputados/${identity.id}/historico`};
}
export function materializedMandateAuthor(identity:Identity,activeScopes:unknown,identityMatches:boolean,configuredAuthorCode:string,year:number){
  const context=materializedMandateContext(identity,activeScopes,identityMatches,configuredAuthorCode);
  if(!context.years.includes(year))throw new Error('Autor e exercício não confirmados no histórico materializado.');
  const authorCode=/^\d{4}$/.test(String(identity.budgetAuthorCode||''))?String(identity.budgetAuthorCode):String(configuredAuthorCode||'');
  return {name:identity.name,authorCode,year};
}
const historyCache=new Map<string,{until:number;value:{name:string;terms:Mandate[];years:number[];sourceUrl:string}}>();
const historyPending=new Map<string,Promise<{name:string;terms:Mandate[];years:number[];sourceUrl:string}>>();
// The REST legislatura routes can time out while the Câmara's documented JSON
// catalog remains available. Both sources carry official dates, never estimates.
const legislatureCatalogUrl='https://dadosabertos.camara.leg.br/arquivos/legislaturas/json/legislaturas.json';
export async function officialTerms(ids:number[]):Promise<Mandate[]> {
  let catalog:any;
  try { catalog=await json(legislatureCatalogUrl); }
  catch { throw new Error('Câmara dos Deputados: catálogo oficial de legislaturas temporariamente indisponível. Tente novamente em alguns minutos.'); }
  if(!Array.isArray(catalog?.dados))throw new Error('Câmara dos Deputados: formato do catálogo de legislaturas inválido.');
  return ids.map(id=>{
    const rows=catalog.dados.filter((d:any)=>d.idLegislatura===id);
    const d=rows[0];
    if(rows.length!==1||!/^\d{4}-\d{2}-\d{2}$/.test(d?.dataInicio)||!/^\d{4}-\d{2}-\d{2}$/.test(d?.dataFim)||!Number.isFinite(Date.parse(d.dataInicio))||!Number.isFinite(Date.parse(d.dataFim))||d.dataInicio>d.dataFim)throw new Error('Câmara dos Deputados: datas de legislatura não confirmadas no catálogo oficial.');
    return {id,start:d.dataInicio,end:d.dataFim};
  });
}
export async function clientMandates(identity:Identity) {
  if(identity?.source!=='camara'||!/^\d+$/.test(identity.id)) throw new Error('Vincule o deputado federal da Câmara no cadastro do cliente para carregar seus mandatos.');
  const key=`${identity.source}:${identity.id}`,old=historyCache.get(key);
  if(old&&old.until>Date.now())return old.value;
  const pending=historyPending.get(key);if(pending)return pending;
  const work=(async()=>{
  const base='https://dadosabertos.camara.leg.br/api/v2';
  const sourceUrl=`${base}/deputados/${identity.id}/historico`;
  const [history,available]=await Promise.all([
    json(sourceUrl,{headers:{Accept:'application/json'}}),budgetYears()
  ]);
  if(!Array.isArray(history.dados)||!Array.isArray(history.links)||history.links.some((l:any)=>l.rel==='next')) throw new Error('Histórico parlamentar incompleto.');
  if(history.dados.some((h:any)=>h.id!==Number(identity.id)||!Number.isInteger(h.idLegislatura)))throw new Error('Identificação divergente no histórico parlamentar.');
  const ids=[...new Set<number>(history.dados.map((h:any)=>h.idLegislatura))];
  const terms=await officialTerms(ids);
  // History already validates every row against this exact deputy ID. Use its
  // latest official name instead of requiring a second, redundant REST request.
  const name=[...history.dados].sort((a:any,b:any)=>String(b.dataHora||'').localeCompare(String(a.dataHora||'')))[0]?.nome;
  if(!name)throw new Error('Nome oficial do parlamentar indisponível.');
  const value={name,terms:terms.sort((a,b)=>b.id-a.id),years:mandateYears(terms,[...available.keys()],new Date().getFullYear()),sourceUrl};
  historyCache.set(key,{until:Date.now()+300000,value});return value;
  })();
  historyPending.set(key,work);try{return await work;}finally{historyPending.delete(key);}
}
export async function clientAuthor(identity:Identity,year:number) {
  const context=await clientMandates(identity);
  if(!context.years.includes(year))throw new Error('Ano fora dos mandatos disponíveis do parlamentar deste cliente.');
  const authors=await loaAuthors(year);
  // A saved official author code is stronger than a name. Never substitute another
  // author on a name match when the registered code is absent in this exercise.
  const matches=identity.budgetAuthorCode
    ?authors.filter(a=>a.code===identity.budgetAuthorCode)
    :authors.filter(a=>normalize(a.name)===normalize(context.name));
  if(matches.length!==1)throw new Error('Código do autor não confirmado na LOA deste ano. Nenhum outro parlamentar será consultado.');
  return {name:matches[0].name,authorCode:matches[0].code,year};
}
export function assertClientAmendment(code:string,year:number,authorCode:string) {
  if(!new RegExp(`^${year}${authorCode}\\d{4}$`).test(code))throw new Error('Esta emenda não pertence ao parlamentar e ano selecionados.');
}
