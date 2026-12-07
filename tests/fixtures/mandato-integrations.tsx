import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { WorkspacePreview } from "./mandato-workspace";
import { createTrackingFixture } from "./mandato-tracking-source";
import { createIntegrationsFixture } from "./mandato-integrations-source";
import "../../app/globals.css";
const params = new URLSearchParams(location.search);
const scenario = params.get("scenario") || "";
const fixture = createIntegrationsFixture(scenario);
const trackingFixture = createTrackingFixture();
function Fixture() {
  const [uid, setUid] = useState("synthetic-integration-user");
  const [tenantId, setTenant] = useState("synthetic-gabinete");
  const [canRead, setRead] = useState(true);
  useSyncExternalStore(fixture.subscribe, fixture.snapshot);
  const counts = fixture.metrics();
  return <><WorkspacePreview trackingSource={trackingFixture.source} trackingScope={{ uid, tenantId, identityKey: "synthetic-identity-1", canRead, canManage: scenario !== "reader", years: [trackingFixture.currentYear] }} integrationSource={fixture.source} integrationScope={{ uid, tenantId, canRead, canManage: scenario !== "reader" }} />
    {params.has("controls") && <aside aria-label="Controles da fixture C03" style={{ position: "relative", zIndex: 1, padding: 16, color: "#111", background: "#fff" }}>
      <p data-testid="integration-metrics">Leituras: {counts.reads} · Gravações: {counts.saves} · Testes: {counts.tests}</p>
      <button onClick={() => setUid((value) => `${value}-changed`)}>Trocar usuário C03</button>
      <button onClick={() => setTenant((value) => `${value}-changed`)}>Trocar gabinete C03</button>
      <button onClick={() => setRead(false)}>Revogar leitura C03</button>
    </aside>}
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
