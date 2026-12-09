import { useState } from "react";
import { createRoot } from "react-dom/client";
import { WorkspacePreview } from "./mandato-workspace";
import { createBudgetFixture } from "./mandato-budget-source";
import { createTrackingFixture } from "./mandato-tracking-source";
import { createIntegrationsFixture } from "./mandato-integrations-source";
import "../../app/globals.css";
const params = new URLSearchParams(location.search), fixture = createBudgetFixture(params.get("scenario") || ""), tracking = createTrackingFixture(), integrations = createIntegrationsFixture();
function Fixture() {
  const [uid, setUid] = useState("synthetic-budget-user"), [tenantId, setTenant] = useState("synthetic-budget-office"), [identityKey, setIdentity] = useState("synthetic-budget-identity"), [canRead, setRead] = useState(true);
  return <><WorkspacePreview budgetSource={fixture.source} budgetScope={{ uid, tenantId, identityKey, canRead, years: [2026, 2025] }} trackingSource={tracking.source} trackingScope={{ uid, tenantId, identityKey, canRead, canManage: true, years: [tracking.currentYear] }} integrationSource={integrations.source} integrationScope={{ uid, tenantId, canRead, canManage: true }} />
    {params.has("controls") && <aside aria-label="Controles da fixture C05"><button onClick={() => setUid(v => `${v}-next`)}>Trocar usuário C05</button><button onClick={() => setTenant(v => `${v}-next`)}>Trocar gabinete C05</button><button onClick={() => setIdentity(v => `${v}-next`)}>Trocar autoria C05</button><button onClick={() => setRead(false)}>Revogar leitura C05</button></aside>}
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
