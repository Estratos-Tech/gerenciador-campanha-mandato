import { useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
// The Vite suffix isolates all Firebase calls in this graph from production.
// @ts-expect-error Vite preview module graph
import { FinanceView } from '../finance-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { LegislativeResearchView } from '../legislative-research-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { ReimbursementsView } from '../reimbursements-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { StrategyView } from '../strategy-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { ElectionResultsView } from '../election-results-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { MandateAgenda } from '../mandate-agenda?legacyMock';
// @ts-expect-error Vite preview module graph
import { MandateAlerts } from '../mandate-alerts?legacyMock';
// @ts-expect-error Vite preview module graph
import { AlertCenter } from '../alert-center?legacyMock';
// @ts-expect-error Vite preview module graph
import { BbPixSandboxView } from '../bb-pix-sandbox-view?legacyMock';
// @ts-expect-error Vite preview module graph
import { InstagramAnalyticsSettings } from '../instagram-analytics-settings?legacyMock';
import type { LegacyPage } from './catalog';
import { Timestamp, fixtureCollections, previewChanges } from './mock-runtime';
import { LegislativeMonitoringView } from './legislative-monitoring';

import './legacy-preview.css';
const expenses=[{id:'expense-1',description:'Material para atividades do gabinete',category:'Material gráfico',supplier:'Fornecedor Alfa',quantity:500,unitValue:2,totalValue:1000,vehicleRentalValue:0,phase1Value:1000,phase2Value:0,contractedPeopleCount:0,status:'planned',forecastFunding:'campaign',dueDate:'2026-12-15',source:'manual'}];
const events=[{id:'agenda-1',title:'Reunião de equipe',startsAt:Timestamp.now(),address:'Gabinete',notes:'Acompanhamento das atividades da semana.',status:'scheduled',calendarType:'ulissis'}];
fixtureCollections.campaignExpenses ??= expenses;
fixtureCollections.fuelEntries ??= [{id:'fuel-1',date:'2026-12-06',vehiclePlate:'Veículo 01',vehicleLink:'Cedido',contractLinked:'',invoiceNumber:'001',liters:38.5,valuePerLiter:6,totalValue:231,phase:'1'}];
fixtureCollections.campaignVehicles ??= [{id:'vehicle-1',plate:'Veículo 01',model:'Sedã',owner:'Equipe regional',link:'Cedido',active:true,startDate:'2026-06-01'}];
fixtureCollections.financeContractors ??= [{id:'contractor-1',normalizedName:'fornecedor alfa',name:'Fornecedor Alfa',partyType:'PJ',role:'Prestador PJ',source:'contract_platform',active:true,totalValue:1000}];
export function LegacyPreview({page,onNavigate}:{page:LegacyPage;onNavigate?:(page:LegacyPage)=>void}) {
 const [,refresh]=useState(0);
 useEffect(()=>{const listener=()=>refresh(v=>v+1);previewChanges.addEventListener('change',listener);return()=>previewChanges.removeEventListener('change',listener);},[]);
 let content;
 if(['expenses','forecasts','contractors','fuel','vehicles'].includes(page))content=<FinanceView onTabChange={(tab:string)=>{const target=({overview:'expenses',expenses:'expenses',forecast:'forecasts',contractors:'contractors',fuel:'fuel',vehicles:'vehicles',pix:'payments'} as Record<string,LegacyPage>)[tab];if(target && target!==page)onNavigate?.(target);}} initialTab={({expenses:'overview',forecasts:'forecast',contractors:'contractors',fuel:'fuel',vehicles:'vehicles'} as any)[page]} expenses={fixtureCollections.campaignExpenses} fuelEntries={fixtureCollections.fuelEntries} vehicles={fixtureCollections.campaignVehicles} contractors={fixtureCollections.financeContractors} duplicateReviews={[]} settings={{phase1Budget:50000,phase2Budget:30000,personnelLimit:30,vehicleRentalPercentLimit:20,fuelLimit:5000}} profile={{id:'preview-operator',name:'Equipe do gabinete',role:'admin',mode:'mandato'}} tenantId="preview-local"/>;
 else if(page==='research')content=<LegislativeResearchView tenantId="preview-local"/>;
 else if(page==='legislative-monitoring')content=<LegislativeMonitoringView/>;
 else if(page==='reimbursements')content=<ReimbursementsView tenantId="preview-local" clientName="Gabinete parlamentar"/>;
 else if(page==='strategies')content=<StrategyView/>;
 else if(page==='election-results'||page==='my-results')content=<><ElectionResultsView mandate initialUf="sp" title={page==='my-results'?'Meu Resultado':'Resultado Eleições 2026'} personalized={page==='my-results'} initialCandidateNumber={page==='my-results'?'1000':undefined} candidateName="Candidatura A" campaignCost={240000}/>{page==='my-results' && <InstagramAnalyticsSettings mode="analytics" consoleView/>}</>;
 else if(page==='official-agenda')content=<MandateAgenda tenantId="preview-local" events={events} canCreate/>;
 else if(page==='official-news')content=<MandateAlerts tenantId="preview-local" initiallyExpanded/>;
 else if(page==='alerts')content=<AlertCenter tenantId="preview-local" userId="preview-operator"/>;
 else content=<BbPixSandboxView tenantId="preview-local" expenses={expenses}/>;
 return <MemoryRouter><div className="legacy-faithful" data-mode="mandato">{content}</div></MemoryRouter>;
}
