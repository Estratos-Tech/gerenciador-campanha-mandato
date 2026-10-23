import { budgetAuthors } from './amendments-unified';
import { json, normalize } from './amendments-core';
const cache=new Map<string,{until:number;rows:any[]}>();
export async function parliamentarianCatalog(source:string){
 if(!['camara','senado'].includes(source))throw new Error('Fonte de parlamentares inválida.');
 const saved=cache.get(source);if(saved&&saved.until>Date.now())return {rows:saved.rows};
 let rows:any[]=[];
 if(source==='camara'){
  for(let page=1;page<=10;page++){
   const r=await json(`https://dadosabertos.camara.leg.br/api/v2/deputados?pagina=${page}&itens=100&ordem=ASC&ordenarPor=nome`);
   if(!Array.isArray(r.dados)||!Array.isArray(r.links))throw new Error('Formato inesperado da Câmara.');
   rows.push(...r.dados.map((p:any)=>({source,id:String(p.id),name:p.nome,uf:p.siglaUf.toLowerCase(),officeCode:'6',party:p.siglaPartido,photoUrl:p.urlFoto,officialUrl:p.uri,status:'Em exercício'})));
   if(!r.links.some((l:any)=>l.rel==='next'))break;
   if(page===10)throw new Error('Catálogo incompleto da Câmara.');
  }
 }else{
  const r=await json('https://legis.senado.leg.br/dadosabertos/senador/lista/atual.json');
  const list=r.ListaParlamentarEmExercicio?.Parlamentares?.Parlamentar;
  if(!Array.isArray(list))throw new Error('Formato inesperado do Senado.');
  rows=list.map((v:any)=>{const p=v.IdentificacaoParlamentar;return {source,id:p.CodigoParlamentar,name:p.NomeParlamentar,uf:p.UfParlamentar.toLowerCase(),officeCode:'5',party:p.SiglaPartidoParlamentar,photoUrl:String(p.UrlFotoParlamentar||'').replace(/^http:/,'https:'),officialUrl:String(p.UrlPaginaParlamentar||'').replace(/^http:/,'https:'),status:'Em exercício'};});
 }
 if(rows.some(p=>!p.id||!p.name||!p.uf))throw new Error('Identificação incompleta na fonte oficial.');
 // A code is attached only when the official source has exactly one matching author.
 try {const authors=await budgetAuthors(new Date().getFullYear());rows=rows.map(p=>{const matches=authors.filter(a=>normalize(a.name)===normalize(p.name));const codes=[...new Set(matches.map(a=>a.code))];return codes.length===1?{...p,budgetAuthorCode:codes[0]}:p;});}catch{/* A budget outage must not hide the official parliamentarian roster. */}
 cache.set(source,{until:Date.now()+300000,rows});return {rows};
}
