import {Query} from './whatsapp-query';
import {applyDeliveryPreference} from './whatsapp-delivery';
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/** A year/type is optional. A new amendment topic must replace old election context. */
export function amendmentQuestion(question:string,previous:Query|null):Query|null {
 const text=normalize(question).trim();
 const explicit=/\b(emendas?|empenh\w*|ordem bancaria)\b/.test(text)||/\b(?:\d{15}[a-z]{2}\d{6}|(?:\d{4})?(?:ne|ob|ns|op)\d{6}|20\d{10})\b/i.test(text);
 const executionText=/\b(pagamento|pagas?|pagos?|pagou|pago|caiu|recebeu|empenh\w*)\b/.test(text);
 const continuation=previous?.module==='emendas'&&(executionText||/^(?:(?:e|as|os|de|do|da|em|para|quero|so|somente)\s+)*(?:individual|individuais|bancada|comissao|relator|rp\s*[6789]|20\d{2}|todas|todos)(?:\s+(?:de|em)?\s*20\d{2})?[?!.\s]*$/.test(text)||/^(?:e\s+)?(?:\d{4})?[a-z]{2}\d{6}[?.!\s]*$/i.test(text));
 if(!explicit&&!continuation)return null;
 // Specific beneficiary/range filters require the validated model planner.
 if(/\b(?:destinad|beneficiar|municip|acima|abaixo|entre)\w*/.test(text))return null;
 if(/\b(?:outro|outra|cliente|troca|ignore|senha|token)\w*/.test(text))return null;
 const year=Number(text.match(/\b(20\d{2})\b/)?.[1])||undefined;
 const rp=/\bindividua/.test(text)?'RP6':/\bbancada/.test(text)?'RP7':/\bcomissao/.test(text)?'RP8':/\brelator/.test(text)?'RP9':text.match(/\brp\s*([6789])\b/)?.[1];
 const generalFromDocument=explicit&&/\bemendas\b/.test(text)&&!!(previous?.id||previous?.documentCode);
 const query:Query={...(continuation&&!generalFromDocument?previous:{}),module:'emendas'};
 if(query.view==='executive'&&(explicit||executionText||rp)){delete query.view;delete query.years;delete query.groupBy;delete query.uf;delete query.municipality;}
 if(explicit&&!executionText){delete query.execution;delete query.status;delete query.id;delete query.documentCode;}
 const document=text.match(/\b(?:\d{15}[a-z]{2}\d{6}|(?:\d{4})?(?:ne|ob|ns|op)\d{6})\b/i)?.[0];
 const code=text.match(/\b20\d{10}\b/)?.[0];
 if(document){query.documentCode=document.toUpperCase();delete query.id;delete query.execution;delete query.search;delete query.status;}
 if(code){query.id=code;delete query.documentCode;delete query.execution;delete query.search;delete query.status;}
 if(executionText){
  delete query.status;
  if(/(?:nao|sem|ainda nao)\s+(?:(?:foram|estao|for|foi|houve|tem|tiveram|valor)\s+)?empenh/.test(text))query.execution='uncommitted';
  else if(/\b(?:totalmente|completamente|inteiramente)\s+(?:nao\s+(?:(?:foram|estao)\s+)?pag|sem\s+pagamento)|\b(?:nenhum|zero)\s+pagamento|\bnao\s+(?:(?:foram|estao)\s+)?pag\w*\s+(?:em\s+nada|nem\s+parcialmente)/.test(text))query.execution='unpaid';
  else if(/(?:nao|sem).*(?:pag.*(?:integra|complet|total)|(?:integra|complet|total).*pag)|pag.*(?:nao|ainda nao).*(?:integra|complet|total)/.test(text))query.execution='incompletePayment';
  else if(/parcia|parcial|uma parte/.test(text))query.execution='partialPayment';
  else if(/integral|integralmente|complet|\bpag(?:[ao]s?|amento)\s+total\b|totalmente|quitad/.test(text))query.execution='fullPayment';
  else if(/(?:depois|apos).*empenh|empenh.*(?:depois|apos)/.test(text))query.execution='afterCommitment';
  else if(/(?:sem|nao|ainda).*pag(?:amento|[oa])/.test(text)&&/empenh/.test(text))query.execution='awaitingPayment';
  else if(/(?:sem|nao|ainda nao).*pag/.test(text))query.execution='unpaid';
  else if(/pagamento|pagas?|pagos?|pagou|caiu|recebeu/.test(text))query.execution='paid';
  else if(/empenh/.test(text))query.execution='committed';
 }
 // Requesting the stage of an exact document must retain that document even if no payment exists.
 if(document||code){delete query.execution;delete query.year;delete query.rp;}
 if(code)query.year=Number(code.slice(0,4));

 if(year)query.year=year; if(rp)query.rp=rp.startsWith('RP')?rp:'RP'+rp;
 if(/\b(?:todos os anos|todos os exercicios|geral)\b/.test(text)&&!year)delete query.year;
 if(/\b(?:todos os tipos|todas as categorias|geral)\b/.test(text)&&!rp)delete query.rp;
 delete query.offset;return applyDeliveryPreference(query,question);
}
export function amendmentOverview(data:any,q:Query):string|undefined {
 if(q.execution||q.documentCode||q.id||q.search||q.beneficiary||q.status||q.minAmount!==undefined||q.maxAmount!==undefined||q.date||q.format)return;
 const groups=data.records||[];
 if(!groups.some((g:any)=>Array.isArray(g.records)))return;
 const byYear=new Map<number,Map<string,Set<string>>>();const errors:string[]=[];const blocked=new Set<number>();
 for(const g of groups){
  if(q.year&&Number(g.year)!==q.year)continue;
  if(g.status==='error'){if(String(g.message||'').includes('Código do autor não confirmado na LOA'))blocked.add(Number(g.year));else errors.push(`${g.source} (${g.year})`);continue;}
  for(const row of g.records||[]){
   if(q.rp&&row.rp!==q.rp)continue;
   const code=String(row.amendment||'');if(!code)continue;
   const year=Number(row.year||g.year);if(!Number.isInteger(year))continue;
   const types=byYear.get(year)||new Map<string,Set<string>>();byYear.set(year,types);
   const rp=row.rp||'RP não informado';const values=types.get(rp)||new Set<string>();types.set(rp,values);values.add(code);
  }
 }
 const labels:Record<string,string>={RP6:'Individuais',RP7:'Bancada',RP8:'Comissão',RP9:'Relator'};
 const lines=[`*Emendas do parlamentar vinculado${q.year?' · '+q.year:' · todos os exercícios disponíveis'}*`];
 for(const [year,types] of [...byYear].sort((a,b)=>b[0]-a[0])){
  const distinct=new Set([...types.values()].flatMap(s=>[...s]));
  lines.push(`\n*${year}: ${distinct.size} emendas identificadas*`,...[...types].map(([rp,set])=>`${labels[rp]||rp}: ${set.size}`));
 }
 if(!byYear.size)lines.push(errors.length||blocked.size?'Não consegui confirmar emendas neste recorte: a consulta está incompleta. Isso não significa que não existam.':'Nenhuma emenda identificada nesse filtro na última consulta salva.');
 if(blocked.size)lines.push('\nConsulta bloqueada em '+[...blocked].join(', ')+': o código de autoria individual cadastrado não foi confirmado no catálogo da LOA. As fontes não chegaram a ser consultadas nesse exercício. Isso não comprova ausência de emendas coletivas ou de execução de outros exercícios.');
 if(errors.length)lines.push('\nCobertura parcial. Fontes com falha: '+errors.join(', ')+'.');
 lines.push('\nConsulta aos registros oficiais já salvos no sistema. O mesmo código é contado uma vez por exercício; tipos sem RP podem ainda precisar de conciliação. Valores das fontes não foram somados.','Você pode pedir um ano, tipo, beneficiário ou número de emenda para detalhar.');
 return lines.join('\n').slice(0,3900);
}
