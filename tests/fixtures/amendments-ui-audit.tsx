import React from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router-dom";
import {AmendmentsDashboard} from "../../app/amendments-dashboard";
import {AmendmentsBeneficiariesPage} from "../../app/amendments-beneficiary-profile";
import {AmendmentsBeneficiaryModal} from "../../app/amendments-beneficiary-modal";
import "../../app/globals.css";

const seed=(window as typeof window&{__acceptance:{page?:string}}).__acceptance;
document.documentElement.dataset.systemMode = 'mandate';
function AuditFixture(){
  return <main style={{maxWidth:1540,margin:"0 auto",padding:16}}>
    {seed.page==="beneficiaries"
      ? <><AmendmentsBeneficiariesPage tenantId="audit-tenant"/><AmendmentsBeneficiaryModal tenantId="audit-tenant"/></>
      : <AmendmentsDashboard tenantId="audit-tenant" defaultName="Parlamentar fictício" cacheUserId="audit-user"/>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<MemoryRouter><AuditFixture/></MemoryRouter>);
