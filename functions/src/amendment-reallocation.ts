import { json, MonitorConfig, siopAccessToken } from './amendments-core';
export type Reallocation={requestId:string;date:string;destinations:string[]};
// A request can mix several origins/destinations. Do not infer their pairings.
export function confirmedReallocations(data:any,year:number,author:string):Map<string,Reallocation[]> {
 const result=new Map<string,Reallocation[]>();
 const valid=(code:unknown)=>typeof code==='string'&&new RegExp(`^${author}\\d{4}$`).test(code);
 if(!Array.isArray(data?.itens)||!Array.isArray(data?.pedidos))throw new Error('Histórico de remanejamentos incompleto.');
 const zero=new Set(data.itens.filter((i:any)=>valid(i.classificacao?.emenda)&&i.valor?.dotacao===0&&i.valor?.empenhado===0&&i.valor?.beneficiario===0).map((i:any)=>i.classificacao.emenda));
 for(const p of data.pedidos){
  if(p.status!=='Aprovado'||!p.operacoes?.includes('Saneamento')||!/^\d+$/.test(String(p.id))||!/^\d{4}-\d{2}-\d{2}T/.test(p.dataHora||''))continue;
  const from=p.de, to=p.para;
  if(!Array.isArray(from)||!from.length||!Array.isArray(to)||!to.length||[...from,...to].some(i=>!valid(i.classificacao?.emenda)||typeof i.valor!=='number'||i.valor<=0))continue;
  const origins=[...new Set<string>(from.map((i:any)=>i.classificacao.emenda))];
  if(origins.length!==1||!zero.has(origins[0]))continue;
  const destinations=[...new Set<string>(to.map((i:any)=>i.classificacao.emenda))];
  if(destinations.includes(origins[0]))continue;
  const code=String(year)+origins[0], list=result.get(code)||[];
  if(!list.some(x=>x.requestId===String(p.id)))list.push({requestId:String(p.id),date:p.dataHora.slice(0,10),destinations:destinations.map(c=>String(year)+c)});
  result.set(code,list.sort((a,b)=>b.date.localeCompare(a.date)));
 }
 return result;
}
export type BudgetSituation={title:string;description:string;committed?:number;budgetAmount?:number};
export function budgetSituations(data:any,year:number,author:string):Map<string,BudgetSituation>{
 const result=new Map<string,BudgetSituation>();
 if(!Array.isArray(data?.itens))throw new Error('Situação orçamentária indisponível.');
 const money=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 for(const i of data.itens){
  const code=i.classificacao?.emenda,v=i.valor;
  if(typeof code!=='string'||!new RegExp(`^${author}\\d{4}$`).test(code)||!v)continue;
  let reason:BudgetSituation|undefined;
  if(typeof v.impedimento==='number'&&v.impedimento>0)reason={title:'Com impedimento no SIOP',description:`O SIOP registra ${money(v.impedimento)} com impedimento à execução. Pode afetar apenas parte da emenda; não comprova ausência de outros pagamentos.`};
  else if(typeof v.bloqueado?.dotacao==='number'&&v.bloqueado.dotacao>0)reason={title:'Recursos bloqueados no SIOP',description:`O SIOP registra ${money(v.bloqueado.dotacao)} da dotação bloqueados. O bloqueio pode ser parcial e não comprova ausência de outros pagamentos.`};
  else if(v.dotacao===0&&v.empenhado===0)reason={title:'Dotação zerada no SIOP',description:'A dotação atual e o empenhado são zero. A causa da dotação zerada não foi confirmada no histórico consultado.'};
  else if(typeof v.dotacao==='number'&&v.dotacao>0&&v.beneficiario===0&&v.empenhado===0)reason={title:'Sem beneficiário indicado no SIOP',description:'Há dotação, mas o valor indicado a beneficiários e o empenhado estão zerados no SIOP.'};
  else if(typeof v.dotacao==='number'&&v.dotacao>0&&typeof v.beneficiario==='number'&&v.beneficiario>0&&v.empenhado===0)reason={title:'Sem empenho registrado no SIOP',description:'Há dotação e indicação a beneficiários, mas o SIOP informa valor empenhado zero.'};
  else if(typeof v.empenhado==='number'&&v.empenhado>0)reason={title:'Empenho registrado; pagamento não confirmado',description:`O SIOP registra ${money(v.empenhado)} empenhados. Empenho é um compromisso orçamentário; a fonte não explica a ausência de informação de pagamento.`};
  if(reason)result.set(String(year)+code,{...reason,committed:typeof v.empenhado==='number'?v.empenhado:undefined,budgetAmount:typeof v.dotacao==='number'?v.dotacao:undefined});
 }
 return result;
}
export async function reallocationHistory(c:MonitorConfig){
 const token=await siopAccessToken(c);
 const filter=`{exercicio:${JSON.stringify(String(c.year))},autor:${JSON.stringify(c.authorCode)}}`;
 const query=`{itens(filtro:${filter}){classificacao{emenda} valor{dotacao beneficiario empenhado impedimento bloqueado{dotacao}}} pedidos(filtro:${filter}){id status dataHora operacoes de{classificacao{emenda} valor} para{classificacao{emenda} valor}}}`;
 const r=await json('https://www.siop.planejamento.gov.br/modulo/impositivo/itens/api',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({query})});
 if(r.errors?.length)throw new Error('Não foi possível confirmar o histórico de remanejamentos no SIOP.');
 return {reallocations:confirmedReallocations(r.data,c.year,c.authorCode),situations:budgetSituations(r.data,c.year,c.authorCode)};
}
