import {queryMandatePublicData} from './mandate-public';
import {officialAgendaRange} from './whatsapp-official-agenda';
import {Module,projectRecord} from './whatsapp-assistant-core';
import {Query} from './whatsapp-query';

export async function assistantMandateData(module:Module,tenant:FirebaseFirestore.DocumentData,query?:Query){
 if(module==='agenda'&&(query?.source&&query.source!=='parlamentar'||query?.view==='votes'||query?.view==='laws')||module==='mapa'&&tenant.systemMode==='mandate'||module==='propostas'||module==='comunicacao'){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  let request:any;
  if(module==='agenda')request={action:query?.view==='votes'?'votes':query?.view==='laws'?'laws':'agenda',source:query?.source||'camara',date:query?.date||today,start:query?.date||today,end:query?.endDate||query?.date||today,days:1};
  if(module==='mapa')request={action:'politicians',uf:(query?.uf||tenant.tseUf||tenant.parliamentarian?.uf||'br').toLowerCase(),...(query?.municipality?{municipality:query.municipality}:{}),...(query?.year?{period:String(query.year)}:{})};
  if(module==='propostas')request={action:query?.view==='document'?'proposalDocument':'proposalCandidates',office:query?.office||String(tenant.tseOfficeCode||'3'),territory:query?.municipality||query?.uf||(query?.office==='1'?'BR':tenant.tseUf)||'BR',id:query?.id};
  if(module==='comunicacao'){
   if(!tenant.parliamentarian?.name)return {records:[],notice:'Parlamentar não cadastrado. Selecione-o nas configurações.'};
   request={action:'communication',name:tenant.parliamentarian.name,identity:tenant.parliamentarian,start:query?.date||today,end:query?.endDate||query?.date||today,offset:0};
  }
  const data=request.action==='agenda'?await officialAgendaRange({...query!,module:'agenda',source:request.source},queryMandatePublicData,today):await queryMandatePublicData(request);
  const list=(data as any).rows||(data as any).records||[];
  return {records:list.map((r:any)=>projectRecord(String(module==='propostas'&&query?.view==='document'?query.id:r.id||r.url||''),{...r,source:r.source||data.source||r.voteSource,year:r.year||r.voteYear||r.photoYear,turn:r.turn||r.voteTurn,date:r.date||r.start?.slice(0,10)},['name','title','description','summary','text','author','relation','date','start','end','source','url','sourceUrl','audio','video','office','uf','party','votes','year','turn','status','totalPages','extraction'])),warnings:(data as any).warnings||[],partial:(data as any).partial===true||(data as any).hasMore===true||!!(data as any).nextOffset,notice:(data as any).scope||(data as any).note||'Consulta oficial. Cobertura limitada aos registros publicados pela fonte.'};
 }
}
