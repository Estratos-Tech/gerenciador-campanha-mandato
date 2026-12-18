export type Evidence={id:string;source:string;kind:'projeto'|'norma'|'movimentacao'|'publicacao';title:string;summary:string;status:string;url:string;documentUrl?:string;author?:string;sourceId?:string;capturedAt?:string;contentSha256?:string;date?:string;organ?:string};
export type LegislativeIdea={title:string;gap:string;proposal:string;differences:string;review:string;evidenceIds:string[]};
export function topicInput(value:unknown){if(typeof value!=='string'||value.trim().length<3||value.trim().length>150)throw Error('Informe um tema entre 3 e 150 caracteres.');return value.trim();}
export function authorInput(value:unknown){if(typeof value!=='string'||value.trim().length<2||value.trim().length>120||/["\u0000-\u001f\u007f]/u.test(value))throw Error('Informe um autor entre 2 e 120 caracteres, sem aspas.');return value.trim();}
export function officialUrl(value:unknown){try{const u=new URL(String(value));return u.protocol==='https:'&&['camara.leg.br','senado.leg.br','senado.gov.br','planalto.gov.br'].some(h=>u.hostname===h||u.hostname.endsWith('.'+h))?u.href:undefined;}catch{return undefined;}}
export function lawReferences(rows:Evidence[]){const found=new Map<string,{number:string;year:string}>();for(const r of rows)for(const m of r.summary.matchAll(/Lei\s+(?:n[ºo°.]*\s*)?([\d.]+),?\s*(?:\/\s*|de\s+(?:\d{1,2}\s+de\s+\p{L}+\s+de\s+)?)(\d{4})/giu)){const number=m[1].replace(/\./g,'');if(/^\d{1,6}$/.test(number))found.set(`${number}/${m[2]}`,{number,year:m[2]});}return [...found.values()];}
export function parseAnalysis(raw:string,rows:Evidence[]):{ideas:LegislativeIdea[]}{const value=JSON.parse(raw.replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));const ids=new Set(rows.map(r=>r.id));if(!Array.isArray(value.ideas)||value.ideas.length<1||value.ideas.length>5)throw Error('Análise sem propostas verificáveis.');
 const ideas=value.ideas.map((v:any)=>{if(!Array.isArray(v.evidenceIds)||!v.evidenceIds.length||v.evidenceIds.some((id:any)=>typeof id!=='string'||!ids.has(id)))throw Error('A IA citou uma fonte que não consta na pesquisa.');for(const k of ['title','gap','proposal','differences','review'])if(typeof v[k]!=='string'||!v[k].trim()||v[k].length>6000)throw Error('Análise incompleta.');const gap=v.gap.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!:]+$/,'');
 if(/^(?:hipotese de lacuna|possivel lacuna|lacuna a verificar|a verificar|lacuna)$/.test(gap))throw Error('A IA não descreveu a lacuna.');
 return {title:v.title,gap:v.gap,proposal:v.proposal,differences:v.differences,review:v.review,evidenceIds:v.evidenceIds};});return {ideas};}

/** Optional presentation metadata, without substituting capture time for publication date. */
export function officialEvidenceMetadata(row: any): Pick<Evidence, 'date' | 'organ'> {
 const rawDate = row.dataApresentacao || row.documento?.dataApresentacao;
 const day = typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(rawDate) ? rawDate.slice(0,10) : '';
 const date = day && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day ? day : undefined;
 const rawOrgan = row.statusProposicao?.siglaOrgao || (Array.isArray(row.autuacoes) ? [...new Set(row.autuacoes.map((item: any) => typeof item.nomeEnteControleAtual === 'string' ? item.nomeEnteControleAtual.trim() : '').filter(Boolean))].join(' · ') : '');
 const organ = typeof rawOrgan === 'string' ? rawOrgan.trim().slice(0,200) : '';
 return {...(date ? {date} : {}), ...(organ ? {organ} : {})};
}
