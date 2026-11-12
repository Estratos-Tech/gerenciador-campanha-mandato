import municipalities from './data/whatsapp-municipalities.json';
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function resolveElectionCity(text:string,uf?:string){
 const input=' '+norm(text)+' ';
 const matches=Object.entries(municipalities).filter(([id,c])=>(!uf||c.uf===uf)&&(id===text||c.tse===text||input.includes(' '+norm(c.name)+' ')));
 const longest=Math.max(0,...matches.map(([,c])=>c.name.length));
 const best=matches.filter(([,c])=>c.name.length===longest);
 return best.length===1?{ibge:best[0][0],...best[0][1]}:undefined;
}
const labels:Record<number,string>={1:'Presidente',3:'Governador',5:'Senador',6:'Deputado federal',7:'Deputado estadual',8:'Deputado distrital',11:'Prefeito',13:'Vereador'};
export async function historicalElectionAnswer(q:{year:number;office:number;uf?:string;municipality?:string;limit?:number;turn?:number},request=fetch){
 const municipal=[11,13].includes(q.office);
 if(q.year<1990||q.year>new Date().getFullYear()||q.year%2!==0)return 'Informe um ano de eleição disponível no Gabinete Pro (a partir de 1990).';
 if(municipal&&q.year%4!==0||!municipal&&q.year%4!==2)return `Em ${q.year} não houve eleição ordinária para esse cargo. Informe um ano de eleição ${municipal?'municipal, como 2024 ou 2020':'geral, como 2022 ou 2018'}.`;
 if(q.year===1992)return 'O acervo do Gabinete Pro não possui a base nacional de candidatos de 1992. Não vou substituir esse ano por outra eleição.';
 if(municipal&&q.uf==='df')return 'O Distrito Federal não tem eleição para prefeito ou vereador.';
 const city=municipal&&q.municipality?resolveElectionCity(q.municipality,q.uf):undefined;
 if(municipal&&!city)return 'Qual município e estado você quer consultar? Por exemplo: vereadores de Barras, PI, em 2024.';
 const ufs=q.office===1?['br']:q.uf==='br'?'ac al ap am ba ce df es go ma mt ms mg pa pb pr pe pi rj rn rs ro rr sc sp se to'.split(' ').filter(uf=>q.office===8?uf==='df':q.office===7?uf!=='df':true):q.uf?[q.uf]:[];
 if(!ufs.length)return 'De qual estado você quer consultar o resultado?';
 try{
 const rows:any[]=[];const warnings:string[]=[];
 for(let i=0;i<ufs.length;i+=5)await Promise.all(ufs.slice(i,i+5).map(async uf=>{
  const r=await request(`https://gerenciador-campanha-mandato.web.app/data/mandate-history/${q.year}/${uf}.json`,{signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('Fonte indisponível');const data=await r.json();
  if(data.year!==q.year||!Array.isArray(data.rows))throw Error('Ano incorreto');
  warnings.push(...(data.warnings||[]));
  rows.push(...data.rows.filter((v:any)=>norm(v.office)===norm(labels[q.office])&&(!city||v.municipalityTse===city.tse)).map((v:any)=>({...v,source:data.source})));
 }));
 // This is the same elected-candidate archive displayed by the map; never claim a full ranking.
 rows.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const title=`*${labels[q.office]} · ${city?city.name+' / ':''}${(q.uf||'Brasil').toUpperCase()} · ${q.year}*`;
 const coverage='Acervo histórico do Gabinete Pro / TSE: somente eleitos, em ordem alfabética. Não é ranking de todos os candidatos. Votos e turnos só são informados quando disponíveis na base.';
 const lines=rows.slice(0,q.limit||20).map(r=>`${r.name} (${r.party}) · ${r.status}${r.votes!==undefined?' · '+Number(r.votes).toLocaleString('pt-BR')+' votos':''}`);
 return [title,coverage,`${rows.length} eleitos encontrados; exibindo ${lines.length}.`,...lines, q.turn?'Este acervo não separa os eleitos por turno; não foi aplicado filtro de turno.':'',warnings.length?'Há avisos de cobertura na fonte; confira o acervo no mapa territorial.':'',rows[0]?.source?'Fonte: '+rows[0].source:'Nenhum eleito localizado nesse recorte.'].filter(Boolean).join('\n').slice(0,3900);
 }catch{return `Não consegui consultar o acervo de ${q.year} agora. Tente novamente; não substituí pelos dados de 2026.`;}
}
