import {Query,validDate} from './whatsapp-query';
// Only the official read adapter is injected. No arbitrary URL/tool execution.
export async function officialAgendaRange(q:Query,read:(request:any)=>Promise<any>,today:string){
 const start=q.date||today,end=q.endDate||start;
 if(!validDate(start)||!validDate(end)||end<start||Date.parse(end)-Date.parse(start)>30*86400000||!['camara','senado','stf'].includes(q.source||''))throw Error('Período ou agenda oficial inválidos.');
 const count=(Date.parse(end)-Date.parse(start))/86400000+1,rows:any[]=[],warnings:string[]=[];
 for(let i=0;i<count;i+=3){
  const dates=Array.from({length:Math.min(3,count-i)},(_,j)=>new Date(Date.parse(start)+(i+j)*86400000).toISOString().slice(0,10));
  const result=await Promise.allSettled(dates.map(date=>read({action:'agenda',source:q.source,date,days:1})));
  result.forEach((r,j)=>{if(r.status==='rejected')warnings.push(`Agenda de ${dates[j]} indisponível; a cobertura do período está incompleta.`);else{rows.push(...(r.value.rows||[]).map((row:any)=>({...row,date:row.date||row.start?.slice(0,10)||dates[j]})));warnings.push(...r.value.warnings||[]);}});
 }
 return {rows,warnings,scope:`Agenda oficial ${q.source}, de ${start} até ${end}.`,partial:warnings.length>0};
}
