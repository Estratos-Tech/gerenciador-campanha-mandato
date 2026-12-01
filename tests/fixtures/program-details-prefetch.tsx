import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {TransferProgramsView,type TransferProgram} from '../../app/transfer-programs-view';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '../../components/ui/dialog';
import '../../app/globals.css';
import '../../app/amendments-dashboard.css';
import '../../app/amendments-neural.css';
import '../../app/amendments-beneficiary-modal.css';
import '../../app/amendments-beneficiary-profile.css';

const program:TransferProgram={
  id:'program-1',sourceId:'12345',code:'12345678',name:'Programa piloto',year:2026,
  ministryCode:'1',ministry:'Ministério fictício',executor:'Órgão executor',budgetAction:'Ação',actionCode:'1',instrument:'Convênio',
  eligibilities:[],states:['RO'],qualification:'',callForProjects:false,rps:['RP6'],rpEvidence:'RP6 publicado',
  matchedAmendments:[],matches:[],windowKind:'amendment',windowLabel:'Emenda parlamentar',
  startDate:'2026-11-01',endDate:'2026-12-31',status:'open',daysToDeadline:30,sourceUrl:'https://example.test',
};

function Fixture(){
  const [tenantId,setTenantId]=useState('tenant-a');
  const [profileOpen,setProfileOpen]=useState(false);
  return <main className="amendments-prototype" style={{padding:24}}>
    <button type="button" onClick={()=>setTenantId('tenant-b')}>Mudar tenant</button>
    <button type="button" onClick={()=>setProfileOpen(true)}>Abrir perfil longo</button>
    <TransferProgramsView tenantId={tenantId} uf="RO" monitor={null} programs={[program]} notifications={[]} loading={false} markingRead={false} mode="programs" onRead={()=>{}} onPeriodChange={()=>{}}/>
    <Dialog open={profileOpen} onOpenChange={setProfileOpen}><DialogContent className="amendments-beneficiary-modal amendments-beneficiary-full-modal amendments-neural">
      <DialogHeader><DialogTitle>Perfil longo</DialogTitle></DialogHeader>
      <div className="amendments-beneficiary-modal-scroll">{Array.from({length:80},(_,index)=><p key={index}>Registro publicado {index+1}</p>)}</div>
    </DialogContent></Dialog>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Fixture/>);
