import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {AmendmentsNavigation} from '../../app/amendments-navigation';
import {AmendmentNotificationButton} from '../../app/amendment-notification-button';
import {AmendmentsAlertsPage} from '../../app/amendments-alerts-page';
import {control} from './amendments-alerts-mocks';
import '../../app/globals.css';
Object.assign(window,{__alertsReview:control});
createRoot(document.getElementById('root')!).render(<React.StrictMode><MemoryRouter><div className="mandate-shell">
  <style>{'@media(max-width:600px){.alerts-fixture-aside{display:none}.alerts-fixture-main{margin-left:0!important;padding:12px!important}}'}</style>
  <aside className="alerts-fixture-aside campaign-sidebar mandate-sidebar fixed inset-y-0 left-0 p-3"><nav><AmendmentsNavigation tenantId="fixture-a" active onNavigate={()=>{}}/></nav></aside>
  <main className="alerts-fixture-main" style={{marginLeft:280,padding:20}}><AmendmentNotificationButton tenantId="fixture-a" onOpen={()=>{}}/><AmendmentsAlertsPage tenantId="fixture-a" kind="amendments"/></main>
</div></MemoryRouter></React.StrictMode>);
