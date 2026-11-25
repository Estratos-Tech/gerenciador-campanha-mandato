const alerts=Array.from({length:125},(_,i)=>({id:i.toString(16).padStart(64,'0'),title:`Alerta ${i}`,read:false,createdAt:'2026-11-23T12:00:00Z',row:{amendment:'202699990001',source:'fixture',detail:'Evidência fictícia',status:`Situação ${i}`}})).reverse();
export const control={calls:[] as string[]};
function state(){return {settings:{enabled:true},sources:[],programsUf:'RO',programMonitor:null,notifications:alerts.slice(0,100).map(n=>({...n})),programNotifications:[],unreadCounts:{amendments:alerts.filter(n=>!n.read).length,programs:0,total:alerts.filter(n=>!n.read).length}};}
export async function invoke(input:{amendmentsAction:string;after?:string;id?:string}){
  control.calls.push(input.amendmentsAction);
  if(input.amendmentsAction==='state')return {data:state()};
  if(input.amendmentsAction==='read'){
    await new Promise(resolve=>setTimeout(resolve,120));
    const item=alerts.find(n=>n.id===input.id);if(item)item.read=true;
    return {data:state()};
  }
  if(input.amendmentsAction==='notificationPage'){
    const start=input.after?alerts.findIndex(n=>n.id===input.after)+1:0,items=alerts.slice(start,start+20).map(n=>({...n})),hasMore=start+20<alerts.length;
    return {data:{items,hasMore,nextCursor:hasMore?items[items.length-1].id:null}};
  }
  throw Error('Ação inesperada: '+input.amendmentsAction);
}
