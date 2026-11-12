import { json, normalize } from './amendments-core';
import { budgetYears, loaAuthors } from './budget-catalog';

export type Identity = {source:string;id:string;name:string;budgetAuthorCode?:string};
export type Mandate = {id:number;start:string;end:string};
export function mandateYears(terms:Mandate[], available:number[], currentYear:number) {
  return [...new Set(available.filter(year => year <= currentYear && terms.some(t =>
    year >= Number(t.start.slice(0,4)) && year <= Number(t.end.slice(0,4))
  )))].sort((a,b)=>b-a);
}
const historyCache=new Map<string,{until:number;value:{name:string;terms:Mandate[];years:number[];sourceUrl:string}}>();
const historyPending=new Map<string,Promise<{name:string;terms:Mandate[];years:number[];sourceUrl:string}>>();
export async function clientMandates(identity:Identity) {
  if(identity?.source!=='camara'||!/^\d+$/.test(identity.id)) throw new Error('Vincule o deputado federal da Câmara no cadastro do cliente para carregar seus mandatos.');
  const key=`${identity.source}:${identity.id}`,old=historyCache.get(key);
  if(old&&old.until>Date.now())return old.value;
  const pending=historyPending.get(key);if(pending)return pending;
  const work=(async()=>{
    const base='https://dadosabertos.camara.leg.br/api/v2';
    const sourceUrl=`${base}/deputados/${identity.id}/historico`;
    const [person,history,available]=await Promise.all([
      json(`${base}/deputados/${identity.id}`,{headers:{Accept:'application/json'}}),
      json(sourceUrl,{headers:{Accept:'application/json'}}),budgetYears()
    ]);
    if(person.dados?.id!==Number(identity.id)||!Array.isArray(history.dados)||!Array.isArray(history.links)||history.links.some((l:any)=>l.rel==='next')) throw new Error('Histórico parlamentar incompleto.');
    if(history.dados.some((h:any)=>h.id!==Number(identity.id)||!Number.isInteger(h.idLegislatura)))throw new Error('Identificação divergente no histórico parlamentar.');
    const ids=[...new Set<number>(history.dados.map((h:any)=>h.idLegislatura))];
    const terms=await Promise.all(ids.map(async id=>{
      const {dados:d}=await json(`${base}/legislaturas/${id}`,{headers:{Accept:'application/json'}});
      if(d?.id!==id||!/^\d{4}-\d{2}-\d{2}$/.test(d.dataInicio)||!/^\d{4}-\d{2}-\d{2}$/.test(d.dataFim))throw new Error('Datas de legislatura inválidas.');
      return {id,start:d.dataInicio,end:d.dataFim};
    }));
    const name=person.dados.ultimoStatus?.nome;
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
