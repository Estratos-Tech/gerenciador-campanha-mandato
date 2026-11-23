import {NavLink} from 'react-router-dom';
import {ChevronDown,HandCoins} from 'lucide-react';
import {useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {amendmentNavigation} from '@/lib/app-routes';

export function AmendmentsNavigation({tenantId,active,onNavigate}:{tenantId:string;active:boolean;onNavigate:()=>void}) {
  const [counts,setCounts]=useState<{programs:number;amendments:number}|null>(null);
  useEffect(()=>{
    let active=true,loading=false;
    const refresh=async()=>{
      if(loading||document.hidden)return;
      loading=true;
      try {
        const response=await httpsCallable(functions,'createPerson')({tenantId,action:'amendments',amendmentsAction:'state'});
        if(active)window.dispatchEvent(new CustomEvent('amendments-notifications',{detail:{tenantId,state:response.data}}));
      }catch{/* Preserve the last available counts on a transient failure. */}
      finally{loading=false;}
    };
    const update=(event:Event)=>{
      const data=(event as CustomEvent).detail;
      if(data.tenantId!==tenantId)return;
      setCounts({programs:(data.state.programNotifications||[]).filter((n:{read:boolean})=>!n.read).length,amendments:(data.state.notifications||[]).filter((n:{read:boolean})=>!n.read).length});
    };
    window.addEventListener('amendments-notifications',update);
    void refresh();
    const timer=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('amendments-notifications',update);};
  },[tenantId]);
  const badge=(count:number)=>count>0?<span className="ml-auto rounded-full bg-sidebar-primary px-2 py-0.5 text-xs text-sidebar-primary-foreground" aria-label={`${count} não lidos no retrato disponível`}>{count>99?'99+':count}</span>:null;
  return <details open={active} className="amendments-menu group">
    <summary aria-label="Emendas" className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-sidebar-foreground hover:bg-sidebar-accent [&::-webkit-details-marker]:hidden">
      <HandCoins className="size-[18px] shrink-0"/><span className="mandate-sidebar-label">Emendas</span><span className="mandate-sidebar-label ml-auto flex items-center gap-2">{counts&&badge(counts.programs+counts.amendments)}<ChevronDown className="size-3.5 transition-transform group-open:rotate-180"/></span>
    </summary>
    <div className="amendments-submenu ml-5 space-y-1 border-l border-sidebar-border py-1 pl-3" aria-label="Submenus de emendas">
      {amendmentNavigation.map(item=><NavLink key={item.path} to={item.path} onClick={onNavigate} className={({isActive})=>`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${isActive?'bg-sidebar-primary text-sidebar-primary-foreground':'text-sidebar-foreground/75 hover:bg-sidebar-accent'}`}>{item.label}{counts&&badge(item.path.endsWith('alertas-programas')?counts.programs:item.path.endsWith('alertas-emendas')?counts.amendments:0)}</NavLink>)}
    </div>
  </details>;
}
