/** Read-only comparison. --live performs public GETs only; output stays outside the source tree. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {collectDiscretionaryProposals}=require('../functions/lib/amendments-discricionarias');
const {parceriasForAmendment}=require('../functions/lib/amendments-parcerias');
const {captureSourcePayloads}=require('../functions/lib/amendments-core');
const {normalizeFnsProposal}=require('../functions/lib/amendments-fns');
const {projectAmendmentFinancials}=require('../functions/lib/amendment-financial-projection');
const args=Object.fromEntries(process.argv.slice(2).map(arg=>{const [key,...v]=arg.replace(/^--/,'').split('=');return [key,v.join('=')||true]}));
const snapshot=String(args.snapshot||'.local/firebase-dr-fernando-sanitized');
const out=String(args.out||'.local/emendas-acceptance');
await mkdir(out,{recursive:true});
const html=await readFile(String(args.report||'/home/eu/Downloads/relatorio-emendas-2026-deputado-dr-fernando-maximo.html'),'utf8');
const documents=(await readFile(path.join(snapshot,'firestore.ndjson'),'utf8')).trim().split('\n').map(JSON.parse);
const manifest=JSON.parse(await readFile(path.join(snapshot,'manifest.json'),'utf8'));
const strip=s=>s.replace(/<[^>]*>/g,' ').replace(/&[^;]+;/g,' ').replace(/\s+/g,' ').trim();
const checklist=[];
for(const article of html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)){
 const code=article[1].match(/20264360\d{4}/)?.[0];if(!code)continue;
 for(const tr of article[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)){
  const cells=[...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(m=>strip(m[1]));if(cells.length<4)continue;
  const number=cells[0].match(/\b(?:\d{3,5}\/2026|\d{17}|09032026-(?:2-)?\d+)\b/)?.[0];
  const kind=number?'proposal_or_plan':cells[0].includes('Aplicação direta')?'direct_application':code==='202643600012'&&!cells[3].includes('sem proposta')?'fnas_transfer':'indication_without_proposal';
  checklist.push({referenceOrdinal:checklist.length+1,amendment:code,referenceNumber:number||null,kind,unidentifiedExecution:code==='202643600012'&&cells[1].includes('beneficiário ainda não identificado')});
 }
}
const attempts=[],freshRows=[],evidence=[],unlinkedProposals=[];
async function get(url){
 const attemptedAt=new Date().toISOString();
 try{const response=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:'error'});const text=await response.text();attempts.push({url,attemptedAt,status:response.status});if(!response.ok)throw new Error(`HTTP ${response.status}`);const payload=JSON.parse(text);evidence.push({url,capturedAt:new Date().toISOString(),sha256:createHash('sha256').update(text).digest('hex'),payload});return payload;}
 catch(error){attempts.push({url,attemptedAt,status:'failed',reason:error.name});throw error;}
}
if(args.live){
 for(const code of [...new Set(checklist.map(x=>x.amendment))]){
  const attemptedAt=new Date().toISOString();
  try{const captured=await captureSourcePayloads(()=>parceriasForAmendment(code));if(captured.error)throw captured.error;const rows=captured.result;evidence.push(...captured.payloads);freshRows.push(...rows);attempts.push({source:'parcerias',amendment:code,attemptedAt,status:'ok',count:rows.length});}
  catch{attempts.push({source:'parcerias',amendment:code,attemptedAt,status:'unavailable'});}
 }
 for(const prefix of new Set(checklist.map(item=>item.amendment.slice(0,8)))){
  const attemptedAt=new Date().toISOString();
  const result=await captureSourcePayloads(()=>collectDiscretionaryProposals({year:Number(prefix.slice(0,4)),authorCode:prefix.slice(4)}));
  evidence.push(...result.payloads);
  if(result.result)freshRows.push(...result.result);
  attempts.push({source:'discricionarias',scope:prefix,attemptedAt,status:result.error?'unavailable':'ok'});
 }
 for(const item of checklist.filter(x=>/^\d+\/2026$/.test(x.referenceNumber||''))){
  if(freshRows.some(r=>r.source==='discricionarias' && r.amendment===item.amendment && r.proposalNumber===item.referenceNumber))continue;
  const url=`https://api-publica.transferegov.gestao.gov.br/discricionarias/propostas?nr_proposta=${encodeURIComponent(item.referenceNumber)}`;
  const attemptedAt=new Date().toISOString();
  try{const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('HTTP');const data=await response.json();
   const matches=data.data?.filter(p=>p.nr_proposta===item.referenceNumber)||[];
   // Deliberately whitelist fields: the response includes contact and bank details irrelevant to reconciliation.
   for(const p of matches)unlinkedProposals.push({referenceNumber:item.referenceNumber,id:String(p.id_proposta),source:'discricionarias',status:String(p.sit_proposta),url,checkedAt:attemptedAt,amendmentLinkConfirmed:false});
   attempts.push({source:'discricionarias',proposal:item.referenceNumber,attemptedAt,status:'ok'});
  }catch{attempts.push({source:'discricionarias',proposal:item.referenceNumber,attemptedAt,status:'unavailable'});}
 }
 for(const item of checklist.filter(x=>/^\d{17}$/.test(x.referenceNumber||''))){
  try{const result=await get(`https://consultafns.saude.gov.br/recursos/proposta/obter-proposta?nuProposta=${item.referenceNumber}`);const p=result.resultado;
   // The HTML supplies only a lookup key. The official response must independently prove authorship.
   const rows=normalizeFnsProposal(p,item.amendment,2026,String(p.cnpj));
   freshRows.push(...rows.map(row=>({...row,beneficiary:String(p.noEntidade||''),municipality:String(p.noMunicipio||''),uf:String(p.sgUf||'')})));
  }catch{attempts.push({source:'investsus-fns',amendment:item.amendment,proposal:item.referenceNumber,status:'unavailable',attemptedAt:new Date().toISOString()});}
  await new Promise(resolve=>setTimeout(resolve,260));
 }
 try{const plans=await get('https://api-publica.transferegov.gestao.gov.br/especiais/planos-acao-especiais?ano_emenda_parlamentar_plano_acao=2026&codigo_parlamentar_emenda_plano_acao=4360&tamanho_da_pagina=200');
  if(plans.total_items!==plans.data.length||plans.total_pages>1)throw new Error('Incomplete');
  for(const p of plans.data){const code=String(p.numero_emenda_parlamentar_plano_acao);if(!/^20264360\d{4}$/.test(code)||Number(p.ano_emenda_parlamentar_plano_acao)!==2026||String(p.codigo_parlamentar_emenda_plano_acao)!=='4360')throw new Error('Scope mismatch');
   freshRows.push({id:`pa-${p.id_plano_acao}`,source:'transferegov',amendment:code,year:2026,proposalId:String(p.id_plano_acao),proposalNumber:String(p.codigo_plano_acao),operationKind:'action_plan',objectStage:'proposal',beneficiary:'',status:String(p.situacao_plano_acao||''),date:'',amount:p.valor_custeio_plano_acao==null||p.valor_investimento_plano_acao==null?null:Number(p.valor_custeio_plano_acao)+Number(p.valor_investimento_plano_acao),payment:false,detail:'Plano publicado na consulta oficial; beneficiário não consultado nesta verificação.'});
  }
 }catch{attempts.push({source:'transferegov',status:'unavailable',attemptedAt:new Date().toISOString()});}
}
const base=documents.filter(x=>x.path.includes('/scopes/')&&x.path.split('/').length===6&&x.data.amendment?.startsWith('2026')).map(x=>x.data.row);
const normalizeNumber=v=>String(v||'').replace(/^0+(?=\d+\/)/,'');
const reconciled=checklist.map(item=>{
 const matches=freshRows.filter(r=>r.amendment===item.amendment&&item.referenceNumber&&normalizeNumber(r.proposalNumber)===normalizeNumber(item.referenceNumber));
 const status=matches.length?'localizado e reconciliado':unlinkedProposals.some(p=>p.referenceNumber===item.referenceNumber)?'divergência real a investigar':item.kind==='fnas_transfer'?'fonte indisponível':item.kind==='direct_application'&&base.find(r=>r.amendment===item.amendment)?.rows.some(r=>r.source==='siop'&&r.applicationMode==='90')?'localizado e reconciliado':item.referenceNumber&&freshRows.some(r=>r.amendment===item.amendment&&r.proposalId&&!r.proposalNumber)?'identificador interno ainda não relacionado ao número público':'não localizado na cobertura atual';
 return {...item,status,...(unlinkedProposals.some(p=>p.referenceNumber===item.referenceNumber)?{note:'Número público localizado em Discricionárias e Legais; vínculo com esta emenda e parcela financeira não publicados no endpoint consultado.'}:{}),sourceRecords:matches.map(r=>({source:r.source,id:r.id,proposalId:r.proposalId,proposalNumber:r.proposalNumber}))};
});
const materialized=base.map(row=>{
 const current=freshRows.filter(r=>r.amendment===row.amendment);
 const ids=new Set(current.map(r=>`${r.source}:${r.id}`));
 const rows=[...row.rows.filter(r=>!ids.has(`${r.source}:${r.id}`)),...current];
 const sourceCoverage=[{source:'discricionarias',status:attempts.find(a=>a.source==='discricionarias' && a.scope===row.amendment.slice(0,8))?.status || 'never_checked'},{source:'siop',status:'ok'},{source:'transparencia',status:'ok'},...['parcerias','transferegov','investsus-fns'].map(source=>({source,status:current.some(r=>r.source===source)?source==='investsus-fns'?'partial':'ok':'unavailable'})),...(['202643600012','202643600006'].includes(row.amendment)?[{source:'fnas',status:'not_connected'}]:[]),...(row.amendment==='202643600004'?[{source:'fnde',status:'not_connected'}]:[])];
 return {...row,rows,financial:projectAmendmentFinancials(row.amendment,rows,sourceCoverage)};
});
const result={snapshotCreatedAt:manifest.createdAt,checkedAt:new Date().toISOString(),mode:args.live?'public-read-only':'snapshot-only',limitations:['Snapshot sanitizado: CNPJs não podem ser cruzados com identidades reais das consultas novas.','HTML usado apenas como checklist; valores e situações não foram importados.','FNS: consultas dirigidas aos números do checklist; não confirmam ausência de outras propostas.','Nenhuma gravação no Firebase.'],counts:Object.fromEntries([...new Set(checklist.map(x=>x.kind))].map(kind=>[kind,checklist.filter(x=>x.kind===kind).length])),reconciled,unlinkedProposals,attempts,referenceCountNote:'As 35 linhas na tabela FNAS contêm 34 repasses identificados e uma execução agregada sem beneficiário. As outras tabelas contêm cinco linhas explícitas sem proposta; o agregado não foi convertido em ausência de proposta.'};
await writeFile(path.join(out,'reconciliation.json'),JSON.stringify(result,null,2));
await writeFile(path.join(out,'materialized-review.json'),JSON.stringify(materialized,null,2));
await writeFile(path.join(out,'public-evidence.json'),JSON.stringify(evidence,null,2));
await writeFile(path.join(out,'reconciliation.html'),`<!doctype html><meta charset="utf-8"><title>Reconciliação de Emendas</title><style>body{font:14px system-ui;margin:32px}table{border-collapse:collapse}td,th{padding:8px;border:1px solid #ccc}code{white-space:nowrap}</style><h1>Reconciliação — ${result.checkedAt}</h1><p>Snapshot: ${result.snapshotCreatedAt}</p><p>${result.limitations.join(' ')}</p><p>${result.referenceCountNote}</p><table><tr><th>Emenda</th><th>Referência</th><th>Tipo</th><th>Resultado</th><th>Evidência / limite</th></tr>${reconciled.map(r=>`<tr><td>${r.amendment}</td><td>${r.referenceNumber||'Não publicado'}</td><td>${r.kind}</td><td>${r.status}</td><td>${r.note||r.sourceRecords.map(s=>`${s.source}: ${s.proposalId||s.id} → ${s.proposalNumber||'número público não publicado'}`).join('; ')}</td></tr>`).join('')}</table>`);
console.log(JSON.stringify({counts:result.counts,statuses:reconciled.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),rows:freshRows.length,out}));
