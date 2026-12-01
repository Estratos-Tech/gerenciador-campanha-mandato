import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,useLocation,useNavigate} from 'react-router-dom';
import {AmendmentsNavigation} from '../../app/amendments-navigation';
import {AmendmentNotificationButton} from '../../app/amendment-notification-button';
import {AmendmentsAlertsPage} from '../../app/amendments-alerts-page';
import {AlertCenter} from '../../app/alert-center';
import {control} from './amendments-alerts-mocks';
import '../../app/globals.css';
Object.assign(window,{__alertsReview:control});
function FixtureMain(){
  const navigate=useNavigate(),location=useLocation();
  control.location=location.pathname+location.search;
  return <main className="alerts-fixture-main" style={{marginLeft:280,padding:20}}><AmendmentNotificationButton tenantId="fixture-a" onOpen={target=>{control.opened=target||null;navigate(target?`/alertas?origem=${target.source}&alerta=${target.id}`:'/alertas');}}/>{location.pathname==='/alertas'?<AlertCenter tenantId="fixture-a" userId="fixture-user"/>:<AmendmentsAlertsPage tenantId="fixture-a" kind="amendments"/>}</main>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><MemoryRouter><div className="mandate-shell">
  <style>{'@media(max-width:600px){.alerts-fixture-aside{display:none}.alerts-fixture-main{margin-left:0!important;padding:12px!important}}'}</style>
  <aside className="alerts-fixture-aside campaign-sidebar mandate-sidebar fixed inset-y-0 left-0 p-3"><nav><AmendmentsNavigation tenantId="fixture-a" active onNavigate={()=>{}}/></nav></aside>
  <FixtureMain/>
</div></MemoryRouter></React.StrictMode>);
