import {Module} from './whatsapp-assistant-core';
import {parseQuery,Query,validDate,consultationRows} from './whatsapp-query';
export type AgendaDraft={title?:string;date?:string;time?:string;location?:string};
export type AssistantIntent={action:'consult';query:Query}|{action:'agenda.create';event:AgendaDraft}|{action:'help'|'cancel'};
export function parseAssistantIntent(raw:string,allowed:readonly string[]):AssistantIntent|null{
 try{
  const v=JSON.parse(raw);if(!v||Array.isArray(v))return null;
  if(['help','cancel'].includes(v.action)&&Object.keys(v).length===1)return v;
  if(v.action==='consult'&&Object.keys(v).every(k=>['action','query'].includes(k))){const query=parseQuery(JSON.stringify(v.query),allowed);return query?{action:'consult',query}:null;}
  if(v.action==='agenda.create'&&allowed.includes('agenda')&&Object.keys(v).every(k=>['action','event'].includes(k))){
   const e=v.event;if(!e||Array.isArray(e)||typeof e!=='object'||Object.keys(e).some(k=>!['title','date','time','location'].includes(k)))return null;
   for(const [k,value] of Object.entries(e))if(typeof value!=='string'||!value.trim()||value.length>(k==='location'?500:k==='title'?180:20))return null;
   if(e.date&&!validDate(e.date)||e.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time))return null;
   return {action:'agenda.create',event:Object.fromEntries(Object.entries(e).map(([k,v])=>[k,(v as string).trim()]))};
  }
  return null;
 }catch{return null;}
}
export function agendaRequested(text:string,previous:AssistantIntent|null){
 const q=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/\b(nao|nunca)\b/.test(q))return false;
 return /\b(agendar|agende|marcar|marque|registrar|registre|cadastrar|cadastre|adicione|inclua|coloque|crie)\b/.test(q)||previous?.action==='agenda.create'&&missingAgendaFields(previous.event).length>0;
}
export function missingAgendaFields(e:AgendaDraft){return ([['title','título'],['date','dia (com mês e ano)'],['time','horário'],['location','local']] as const).filter(([k])=>!e[k]).map(([,label])=>label);}
export function agendaEvent(e:AgendaDraft,now=Date.now()){
 if(missingAgendaFields(e).length||!validDate(e.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time||''))throw Error('Informe título, dia, horário e local.');
 const startsAt=new Date(`${e.date}T${e.time}:00-03:00`);
 if(startsAt.getTime()<now-60000)throw Error('Esse horário já passou. Informe uma data e um horário futuros para agendar.');
 return {title:e.title!,address:e.location!,startsAt,calendarType:'ulissis',status:'scheduled',allDay:false};
}
const rpNames:Record<string,string>={RP6:'Individuais',RP7:'Bancada',RP8:'Comissão',RP9:'Relator'};
export function amendmentInventory(data:any,rp?:string){
 const rows=consultationRows(data).filter(r=>!rp||r.rp===rp),groups=new Map<string,{type:string;years:Set<number>;codes:Set<string>}>();
 for(const r of rows){if(!/^\d{12}$/.test(String(r.amendment)))continue;const type=r.rp||'RP não informado',key=type;const g=groups.get(key)||{type,years:new Set<number>(),codes:new Set<string>()};g.codes.add(r.amendment);const y=Number(r.year||r.amendment.slice(0,4));if(Number.isInteger(y))g.years.add(y);groups.set(key,g);}
 const lines=[...groups.values()].sort((a,b)=>a.type.localeCompare(b.type)).map(g=>`• ${rpNames[g.type]||g.type} (${g.type}): ${g.codes.size} emenda(s). Exercícios: ${[...g.years].sort().join(', ')}.`);
 const unavailable=(data.records||[]).filter((r:any)=>r.status==='error').map((r:any)=>`${r.source} ${r.year}`);
 return [`Encontrei estas emendas nas consultas salvas do seu parlamentar:`,...lines,lines.length?'Diga o exercício que deseja consultar, ou informe diretamente a emenda, o beneficiário ou uma faixa de valor.':'Ainda não há registros disponíveis neste recorte. Isso não comprova ausência de emendas.',unavailable.length?`Fontes indisponíveis: ${unavailable.join(', ')}.`:'',data.notice||''].filter(Boolean).join('\n\n').slice(0,3900);
}
const moduleLabels:Record<string,string>={financeiro:'financeiro',pagamentos:'pagamentos de produção',emendas:'emendas',agenda:'agenda',apoiadores:'apoiadores',lideres:'líderes',grupos:'grupos',estrategias:'estratégias',instagram:'Instagram',reembolsos:'notas e reembolsos',resultados:'seu resultado eleitoral',mapa:'mapa territorial',rede:'rede e jornada',pesquisa:'pesquisas legislativas salvas',configuracoes:'dados gerais do cliente',propostas:'propostas',comunicacao:'comunicação'};
export const toolHelp=(allowed:readonly Module[])=>`Posso consultar ${allowed.map(m=>moduleLabels[m]).join(', ')} do cliente vinculado ao seu login. Diga o que precisa; por exemplo, “quais emendas individuais de 2025 foram pagas?”. Para registrar um compromisso na agenda do parlamentar, informe título, dia, horário e local. Não faço pagamentos nem outras alterações.`;
