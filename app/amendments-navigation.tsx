import {NavLink,useLocation} from 'react-router-dom';
import {ChevronDown,HandCoins} from 'lucide-react';
import {useAmendmentNotifications} from './use-amendment-notifications';
import {notificationCounts} from '@/lib/amendment-notifications-store';
import {amendmentNavigation} from '@/lib/app-routes';

export function AmendmentsNavigation({tenantId,active,onNavigate}:{tenantId:string;active:boolean;onNavigate:()=>void}) {
  const location=useLocation();
  const {data,error}=useAmendmentNotifications(tenantId);
  const counts=data?notificationCounts(data):null;
  const coverage=counts?.global?'no escopo do tenant':'no retrato disponível';
  const badge=(count:number)=>count>0?<span className="ml-auto rounded-full bg-sidebar-primary px-2 py-0.5 text-xs text-sidebar-primary-foreground" aria-label={`${count} não lidos ${coverage}`}>{count>99?'99+':count}</span>:null;
  return <details open={active} className="amendments-menu group">
    <summary aria-label={`Emendas${counts?`, ${counts.total} alertas não lidos ${coverage}`:''}${error?' · atualização indisponível':''}`} className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-sidebar-foreground hover:bg-sidebar-accent [&::-webkit-details-marker]:hidden">
      <HandCoins className="size-[18px] shrink-0"/><span className="mandate-sidebar-label">Emendas</span><span className="mandate-sidebar-label ml-auto flex items-center gap-2">{counts&&badge(counts.programs+counts.amendments)}<ChevronDown className="size-3.5 transition-transform group-open:rotate-180"/></span>
    </summary>
    <div className="amendments-submenu ml-5 space-y-1 border-l border-sidebar-border py-1 pl-3" aria-label="Submenus de emendas">
      {amendmentNavigation.map(item=>{
        const kind=item.path.endsWith('alertas-programas')?'programs':item.path.endsWith('alertas-emendas')?'amendments':null;
        const target=kind?`/emendas#amendments-alerts-${kind}`:item.path;
        const selected=location.pathname==='/emendas'?(kind?location.hash===`#amendments-alerts-${kind}`:item.path==='/emendas'&&!location.hash.startsWith('#amendments-alerts')):location.pathname===item.path;
        return <NavLink key={item.path} to={target} onClick={()=>{onNavigate();if(kind)window.dispatchEvent(new CustomEvent('amendments-alerts-navigate',{detail:{kind}}));}} className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${selected?'bg-sidebar-primary text-sidebar-primary-foreground':'text-sidebar-foreground/75 hover:bg-sidebar-accent'}`}>{item.label}{counts&&kind&&badge(kind==='programs'?counts.programs:counts.amendments)}</NavLink>;
      })}
    </div>
  </details>;
}
