import type {Firestore} from 'firebase-admin/firestore';
import {projectRecord,type Module} from './whatsapp-assistant-core';
import {buildConference} from './bb-conference';
import type {Query} from './whatsapp-query';
const definitions:Record<string,{collection:string;fields:string[]}>= {
 financeiro:{collection:'campaignExpenses',fields:['description','supplier','category','totalValue','phase1Value','phase2Value','phase1Paid','phase2Paid','isBudgetEnvelope','status','dueDate','paymentDate','createdAt']},
 pagamentos:{collection:'bbPixProductionBatches',fields:['status','environment','requestNumber','totalCents','date','createdAt','updatedAt']},
 agenda:{collection:'events',fields:['title','name','description','startsAt','endsAt','address','calendarType','status','notes','createdVia']},
 apoiadores:{collection:'people',fields:['name','city','region','status','sourceName']},
 lideres:{collection:'sources',fields:['name','city','region','type','active']},
 grupos:{collection:'groups',fields:['name','description','status']},
 estrategias:{collection:'campaignStrategies',fields:['title','objective','status','updatedAt']},
 mapa:{collection:'people',fields:['name','city','region','neighborhood','status']},
 rede:{collection:'people',fields:['name','city','region','status','sourceName','rootLeaderId','parentId','referrerPersonId','journeyStage','stage']},
 instagram:{collection:'instagramFollowerSnapshots',fields:['date','followersCount','followers','username']}
};
export async function readWorkspaceInternalRecords(db:Firestore,linked:{tenantId:string;userId?:string;linkedRole?:string;leaderId?:string},module:Module,query?:Query){
 const c=linked;
 const def=definitions[module];
 let q=module==='reembolsos'?db.collection('reimbursementClients').doc(c.tenantId).collection('invoices'):def?db.collection(def.collection).where('tenantId','==',c.tenantId):null;
 if(linked.linkedRole==='leader'&&['apoiadores','mapa','rede','grupos'].includes(module)){
  if(!linked.leaderId)throw Error('Liderança sem rede vinculada.');
  q=q!.where('rootLeaderId','==',linked.leaderId);
 }
 if(!q)throw Error('Consulta não disponível.');

 // Page before filtering: a matching record must not disappear after the first 100.
 const docs:any[]=[];let cursor:any=null,partial=false;
 for(let page=0;page<20;page++){
  let pageQuery=q.orderBy('__name__').limit(500);if(cursor)pageQuery=pageQuery.startAfter(cursor);
  const pageRows=await pageQuery.get();docs.push(...pageRows.docs);if(pageRows.size<500)break;cursor=pageRows.docs[pageRows.size-1];if(page===19)partial=true;
 }
 if(module==='pagamentos'&&query?.view==='items'){
  if(!query.id)return {records:[],notice:'Informe o número do lote para consultar os lançamentos.'};
  const batch=docs.find(d=>d.id===query.id||String(d.data().requestNumber)===query.id);
  if(!batch)return {records:[],notice:'Lote não encontrado entre os pagamentos deste cliente.'};
  const stored=batch.data(),response=stored.lastResponse||stored.response;
  const conference=(await batch.ref.collection('conferences').doc('initial').get()).data();
  const rows=conference?.rows||(response?.pagamentos?buildConference(stored,response).rows:[]);
  const checks=await batch.ref.collection('paymentChecks').get();const byId=new Map<string,Record<string,any>>(checks.docs.map((d:any)=>[d.id,d.data()]));
  return {records:rows.map((r:any)=>({ ...projectRecord(String(r.paymentId||r.id||''),r,['expectedName','bankName','amountCents','bankState','classification','paymentId']),receiptAvailable:byId.get(String(r.paymentId))?.receiptAvailable===true})),notice:'Conferência e comprovantes já salvos do lote de produção. A conferência pode anteceder a situação atual: confira a data no sistema. Não envia nem libera pagamentos. Ausência de comprovante não confirma recebimento.'};
 }
 return {records:docs.filter(d=>module!=='agenda'||(d.data().calendarType||'ulissis')==='ulissis').map(d=>projectRecord(d.id,d.data(),def?.fields||['supplier','number','issuedAt','amountCents','category','description','paid','status','integrationStatus'])),partial,notice:`${partial?'Consulta limitada a 10.000 registros. Não calcule totais globais.':'Registros disponíveis do cliente vinculado ao login.'} ${module==='pagamentos'?'Somente lotes de produção. Não envia nem libera pagamentos. Situação de envio não comprova pagamento concluído.':''}`};
}

export async function readClientElectionResults(tenant:any){
 const office=String(tenant.tseOfficeCode||''),number=String(tenant.tseCandidateNumber||''),sequence=String(tenant.tseCandidateSequence||''),uf=String(tenant.tseUf||'').toLowerCase();
 if(!/^[135678]$/.test(office)||!/^\d{1,5}$/.test(number)||!['ac','al','ap','am','ba','ce','df','es','go','ma','mt','ms','mg','pa','pb','pr','pe','pi','rj','rn','rs','ro','rr','sc','sp','se','to'].includes(uf))return {records:[],unavailable:true,notice:'Candidato eleitoral não vinculado corretamente nas configurações.'};
 const records:any[]=[],warnings:string[]=[];
 for(const turn of ['1','2']){
  if(turn==='2'&&!['1','3'].includes(office))continue;
  const election=turn==='1'?(office==='1'?'6257':'6259'):(office==='1'?'6258':'6260'),scope=office==='1'?'br':uf;
  const url=`https://resultados.tse.jus.br/oficial/ele2026/${election}/dados/${scope}/${scope}-c${office.padStart(4,'0')}-e${election.padStart(6,'0')}-u.json`;
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok){warnings.push(`Turno ${turn}: fonte indisponível.`);continue;}const data=await r.json() as any;
   const matches=(data.carg||[]).flatMap((c:any)=>(c.agr||[]).flatMap((a:any)=>(a.par||[]).flatMap((p:any)=>(p.cand||[]).filter((x:any)=>String(x.n)===number&&(!sequence||String(x.sqcand)===sequence)).map((x:any)=>({x,party:p.sg})))));
   if(matches.length!==1){warnings.push(`Turno ${turn}: candidato não confirmado.`);continue;}
   const {x,party}=matches[0];records.push({year:2026,id:`tse-2026-${turn}-${scope}-${office}-${number}`,name:x.nmu||x.nm,number,party,votes:x.vap,percent:x.pvapn||x.pvap,status:x.st,turn,source:url,generatedAt:`${data.dg||''} ${data.hg||''}`});
  }catch{warnings.push(`Turno ${turn}: consulta indisponível.`);}
 }
 return {records,warnings,notice:'Resultados oficiais do TSE 2026 para o candidato vinculado ao cliente. Para ver a distribuição, pergunte “de quais municípios vieram meus votos?”.'};
}
