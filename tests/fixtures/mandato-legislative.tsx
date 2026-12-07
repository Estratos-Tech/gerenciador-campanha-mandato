import { useMemo, useState } from "react";
import { createContractFixture, allWorkbenchGrants } from "./mandato-contract-source";
import { scopeKey } from "../../lib/mandato-workbench";
import { createRoot } from "react-dom/client";
import { WorkspacePreview } from "./mandato-workspace";
import { createLegislativeFixture } from "./mandato-legislative-source";
import { createBudgetFixture } from "./mandato-budget-source";
import { createTrackingFixture } from "./mandato-tracking-source";
import { createIntegrationsFixture } from "./mandato-integrations-source";
import "../../app/globals.css";
const params = new URLSearchParams(location.search), house = params.get("house") === "senado" ? "senado" : "camara", scenario = params.get("scenario") || "";
const fixture = createLegislativeFixture(scenario, house), budget = createBudgetFixture(), tracking = createTrackingFixture(), integrations = createIntegrationsFixture();
function Fixture() {
  const [uid, setUid] = useState("synthetic-legislative-user"), [tenantId, setTenant] = useState("synthetic-legislative-office"), [identityKey, setIdentity] = useState("synthetic-legislative-identity"), [canRead, setRead] = useState(scenario !== "no-grant");
  const [grants,setGrants]=useState(scenario === "reception-only" ? ["politica.recepcao.read","politica.atendimentos.create"] : scenario === "read-only" ? allWorkbenchGrants.filter(g=>!g.endsWith("write")&&!g.endsWith("manage")&&!g.endsWith("send")&&!g.endsWith("export")&&!g.endsWith("create")) : allWorkbenchGrants);
  const contractScope={uid,tenantId,identityKey,permissions:canRead?grants:[],years:[2026,2025]};
  const contract=useMemo(()=>createContractFixture(contractScope,scenario),[scopeKey(contractScope)]);
  Object.assign(window,{__mandatoContractAudit:contract.audit});
  return <><WorkspacePreview contractSource={contract.source} contractScope={contractScope} legislativeSource={fixture.source} legislativeScope={{ uid, tenantId, identityKey, house, parliamentarianId: "12345", permissions: canRead ? ["legislativo.proposicoes.read"] : [], years: [2026, 2025] }} budgetSource={budget.source} budgetScope={{ uid, tenantId, identityKey, canRead, years: [2026, 2025] }} trackingSource={tracking.source} trackingScope={{ uid, tenantId, identityKey, canRead, canManage: true, years: [tracking.currentYear] }} integrationSource={integrations.source} integrationScope={{ uid, tenantId, canRead, canManage: true }} />
    {params.has("controls") && <aside aria-label="Controles da fixture C06"><button onClick={() => setUid(v => `${v}-next`)}>Trocar usuário C06</button><button onClick={() => setTenant(v => `${v}-next`)}>Trocar gabinete C06</button><button onClick={() => setIdentity(v => `${v}-next`)}>Trocar autoria C06</button><button onClick={() => setGrants(["politica.recepcao.read","politica.atendimentos.create"])}>Restringir à recepção</button><button onClick={() => setRead(false)}>Revogar leitura C06</button></aside>}
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
