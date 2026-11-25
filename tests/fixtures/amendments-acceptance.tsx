import React from 'react';
import {MemoryRouter} from 'react-router-dom';
import {createRoot} from 'react-dom/client';
import {AmendmentsDashboard} from '../../app/amendments-dashboard';
import {AmendmentResultCard} from '../../app/amendment-result-card';
import '../../app/globals.css';
const seed=(window as any).__acceptance;
function Fixture(){return <main style={{maxWidth:1360,margin:'auto',padding:16}}>
  <p role="note">Revisão local · {seed.label} · nenhuma escrita no Firebase</p>
  <AmendmentsDashboard tenantId="review-only" defaultName="Revisão de Emendas" cacheUserId="acceptance"/>
  <section className="amendments-prototype" id="acceptance-scenarios"><h2>Cenários fictícios de validação visual</h2>{seed.scenarios.map((row:any)=><div key={row.amendment} data-scenario={row.reviewScenario}><AmendmentResultCard row={row} initiallyExpanded /></div>)}</section>
</main>}
createRoot(document.getElementById('root')!).render(<MemoryRouter><Fixture/></MemoryRouter>);
