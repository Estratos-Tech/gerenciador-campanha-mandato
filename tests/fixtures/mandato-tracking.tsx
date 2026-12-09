import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { WorkspacePreview } from "./mandato-workspace";
import { createIntegrationsFixture } from "./mandato-integrations-source";
import { createTrackingFixture } from "./mandato-tracking-source";
import "../../app/globals.css";
const params = new URLSearchParams(location.search), scenario = params.get("scenario") || "";
const fixture = createTrackingFixture(scenario);
const integrationFixture = createIntegrationsFixture();
function Fixture() {
  const [tenantId, setTenant] = useState("synthetic-tracking-office"), [uid, setUid] = useState("synthetic-tracking-user"), [identityKey, setIdentity] = useState("synthetic-identity-1"), [canRead, setRead] = useState(true);
  useSyncExternalStore(fixture.subscribe, fixture.snapshot);
  const counts = fixture.metrics();
  return <><WorkspacePreview integrationSource={integrationFixture.source} integrationScope={{ uid, tenantId, canRead, canManage: scenario !== "reader" }} trackingSource={fixture.source} trackingScope={{ uid, tenantId, identityKey, canRead, canManage: scenario !== "reader", years: [fixture.currentYear, fixture.currentYear - 1] }} />
    {params.has("controls") && <aside aria-label="Controles da fixture C04" style={{ position: "relative", zIndex: 1, background: "white", color: "black", padding: 16 }}><p data-testid="tracking-metrics">Páginas: {counts.pages} · Alterações: {counts.mutations} · Recibos: {counts.inspections} · Notas: {counts.noteWrites}</p><button onClick={() => setTenant((value) => `${value}-changed`)}>Trocar gabinete C04</button><button onClick={() => setUid((value) => `${value}-changed`)}>Trocar usuário C04</button><button onClick={() => setIdentity((value) => `${value}-changed`)}>Trocar autoria C04</button><button onClick={() => setRead(false)}>Revogar leitura C04</button></aside>}
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
