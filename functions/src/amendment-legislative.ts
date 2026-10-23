import { budgetStage, budgetYears, loaBase, officialHtml } from './budget-catalog';
const text=(html:string)=>html.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
export type LegislativeItem={code:string;title:string;value:string};
export function parseAutograph(html:string,year:number) {
  const heading=html.match(/<h2\b[^>]*class=["'][^"']*titulo-secao[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i)?.[1];
  if(!heading||text(heading)!==`${year} - Redação Final - Autógrafo`)throw new Error('O documento não confirma o exercício e a etapa solicitados.');
  const pagination=text(html).match(/Exibindo resultados de (\d+) a (\d+) de (\d+) encontrados/);
  if(!pagination)throw new Error('A Câmara não confirmou a quantidade de resultados.');
  const items:LegislativeItem[]=[];
  for(const row of html.matchAll(/<tr\b[^>]*class=['"]g-table__row['"][^>]*>([\s\S]*?)<\/tr>/g)){
    const cell=(name:string)=>row[1].match(new RegExp(`<td\\b[^>]*data-th=['"]${name}['"][^>]*>([\\s\\S]*?)<\\/td>`))?.[1];
    const short=text(cell('Emenda')||'').replace(/\s/g,'');
    const title=cell('Título/Subtítulo')?.match(/<span\b[^>]*class=["']título_subtitulo["'][^>]*>([\s\S]*?)<\/span>/)?.[1] || cell('Título/Subtítulo');
    if(!/^\d{8}$/.test(short)||!title||!cell('Valor'))throw new Error('Registro legislativo incompleto.');
    items.push({code:`${year}${short}`,title:text(title),value:text(cell('Valor')!)});
  }
  const [start,end,total]=pagination.slice(1).map(Number);
  if(items.length!==end-start+1||start<1||end>total)throw new Error('Página legislativa incompleta.');
  return {items,start,end,total};
}
export async function legislativeEvidence(code:string,year:number) {
  const id=(await budgetYears()).get(year);
  if(!id)throw new Error('Exercício ainda não disponível na Câmara.');
  const stage=await budgetStage(year,'Redação Final - Autógrafo');
  const params=new URLSearchParams({codPL:id,ano:String(year),numMomento:stage,autor:code.slice(4,8),agruparPor:'nomeAutor',pagina:'1'});
  const url=`${loaBase}/emendas-loa__resultado?${params}`;
  let count=0,total:number|undefined;
  const items:LegislativeItem[]=[];
  for(let page=1;page<=50;page++){
    params.set('pagina',String(page));
    const parsed=parseAutograph(await officialHtml(`${loaBase}/emendas-loa__resultado?${params}`),year);
    if(parsed.start!==count+1||(total!==undefined&&parsed.total!==total))throw new Error('Resultados mudaram durante a leitura da Câmara.');
    total=parsed.total;count+=parsed.items.length;items.push(...parsed.items);
    if(count===total)return {
      status:items.some(i=>i.code===code)?'located':'not_located',url,year,
      stage:'Redação Final - Autógrafo',items:items.filter(i=>i.code===code),
      message:'Este registro comprova a presença na redação final consultada, quando localizada. Não identifica votos individuais nem comprova pagamento. Uma votação do orçamento em conjunto não será atribuída a esta emenda.',
    };
  }
  throw new Error('Consulta legislativa excedeu o limite; nenhum resultado parcial foi apresentado.');
}
