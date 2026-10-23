import { createHash } from 'node:crypto';
import { json } from './amendments-core';

/** Only add a record after documentary review. Never infer a budget-to-legislative
 * identity from the author, year, amendment number, related propositions or text.
 * An official document must identify BOTH the full budget code/year and the exact
 * legislative proposition. Review must confirm a direct approval vote, not a
 * suppression, procedural request, report, highlight or whole-budget vote.
 * Hash the complete official voting `dados` object to invalidate changed evidence.
 * No records have passed this review yet. */
export type ReviewedLink = {
  amendment: string; year: number; propositionId: number; voteId: string;
  evidenceUrl: string; evidenceQuote: string; reviewedAt: string;
  kind: 'direct-amendment-approval'; voteSha256: string;
};
export const reviewedLinks: readonly ReviewedLink[] = Object.freeze([]);
const base='https://dadosabertos.camara.leg.br/api/v2';
const officialEvidence=(url:string)=>{
  try { const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&['www.camara.leg.br','www2.camara.leg.br','www.congressonacional.leg.br','www25.senado.leg.br','legis.senado.leg.br','dadosabertos.camara.leg.br'].includes(u.hostname); } catch {return false;}
};
export const voteDigest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function confirmedObject(link:ReviewedLink, vote:any) {
  const objects=vote?.objetosPossiveis;
  return link.kind==='direct-amendment-approval' && officialEvidence(link.evidenceUrl)
    && link.evidenceQuote.includes(link.amendment) && !!link.reviewedAt
    && /^\d+-\d+$/.test(link.voteId) && vote?.id===link.voteId
    && /^\d{12}$/.test(link.amendment) && Number(link.amendment.slice(0,4))===link.year
    && Array.isArray(objects) && objects.length===1
    && objects[0].id===link.propositionId && /^EM[A-Z]*$/.test(objects[0].siglaTipo||'')
    && voteDigest(vote)===link.voteSha256;
}
export async function amendmentVotes(amendment:string,year:number,links:readonly ReviewedLink[]=reviewedLinks) {
  if(!/^\d{12}$/.test(amendment)||Number(amendment.slice(0,4))!==year)
    return {status:'unconfirmed',amendment,year,message:'Identificação orçamentária insuficiente para vincular uma votação.',votings:[]};
  const matches=links.filter(l=>l.amendment===amendment&&l.year===year);
  if(!matches.length)return {status:'unconfirmed',amendment,year,message:'Não há vínculo documental confirmado entre esta emenda e uma votação individual. Isso não significa que ela não foi apreciada ou aprovada.',votings:[]};
  const votings=[];
  for(const link of matches){
    const response=await json(`${base}/votacoes/${link.voteId}`),vote=response.dados;
    if(!confirmedObject(link,vote))throw new Error('A evidência da votação precisa ser revisada. Nenhum voto será atribuído à emenda.');
    // This endpoint returns the full list and rejects pagina/itens parameters.
    const responseVotes=await json(`${base}/votacoes/${link.voteId}/votos`);
    if(!Array.isArray(responseVotes.dados)||!Array.isArray(responseVotes.links)||responseVotes.links.some((l:any)=>l.rel==='next'))throw new Error('Resposta incompleta da Câmara. Nenhuma lista parcial será exibida.');
    const votes:any[]=[];const seen=new Set<number>();
    for(const v of responseVotes.dados){
      const d=v.deputado_;
      if(!Number.isInteger(d?.id)||!d.nome||typeof v.tipoVoto!=='string'||seen.has(d.id))throw new Error('Registros de votação inconsistentes. Consulta interrompida.');
      seen.add(d.id);votes.push({id:d.id,name:d.nome,party:d.siglaPartido||'',uf:d.siglaUf||'',vote:v.tipoVoto});
    }
    votings.push({id:link.voteId,date:vote.data,description:vote.descricao,organ:vote.siglaOrgao,url:`${base}/votacoes/${link.voteId}`,evidenceUrl:link.evidenceUrl,evidenceQuote:link.evidenceQuote,reviewedAt:link.reviewedAt,votes});
  }
  return {status:'confirmed',amendment,year,message:'Vínculo documental conferido. Os votos são reproduzidos como registrados pela Câmara. Ausência de registro não significa voto contrário ou abstenção.',votings};
}
