import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useLocation, useNavigate } from "react-router-dom";
import { MandateNavigationBoundary } from "../../components/prime/mandate-navigation-boundary";
import { TeamProfilesV2 } from "../../app/governance/team-profiles";
import { createGovernanceV2Fixture, v2ImplementedPaths } from "./mandato-governance-v2-source";
import { mandateDestinations } from "../../lib/mandato-navigation-v2";
import "../../app/globals.css";
function Fixture() {
  const location = useLocation(),
    navigate = useNavigate(),
    params = new URLSearchParams(location.search),
    [session, setSession] = useState("synthetic-v2-user"),
    [tenant, setTenant] = useState("synthetic-v2-office"),
    fixture = useMemo(
      () => createGovernanceV2Fixture(params.get("scenario") ?? "", tenant, session),
      [session, tenant],
    );
  const source = useMemo(
    () =>
      params.has("remote-fixture")
        ? {
            async request(input: Parameters<typeof fixture.source.request>[0]) {
              fixture.calls.push(structuredClone(input));
              const response = await fetch("/__fixture/v2", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(input),
              });
              const value = await response.json();
              if (value.error) throw Object.assign(Error("Synthetic fixture error"), value.error);
              return value.data;
            },
          }
        : fixture.source,
    [fixture],
  );
  Object.assign(window, { __mandatoV2Calls: fixture.calls });
  function go(path: string) {
    navigate(params.has('operational') ? `${path}?operational=1` : path);
    window.dispatchEvent(new Event("prime:navigate"));
  }
  const denied = () => window.dispatchEvent(new Event("prime:authorization-denied"));
  return (
    <>
      <MandateNavigationBoundary
        key={session}
        source={source}
        uid={session}
        tenantId={tenant}
        path={location.pathname}
        implementedPaths={v2ImplementedPaths}
        onNavigate={go}
        shell={params.has('operational') ? 'operational' : 'preview'}
        operationalContext={params.has('operational') ? { workspaceLabel: tenant, onSignOut: () => setSession('signed-out') } : undefined}
        displayName="Assessora de teste"
      >
        {(context) =>
          location.pathname === "/gabinete/equipe" ? (
            <TeamProfilesV2
              actorUid={session}
              source={source}
              context={context}
              onDenied={denied}
            />
          ) : (
            <section className="mp-console-panel mp-work-section">
              <p className="mp-eyebrow">Fixture exclusiva do shell C02 v2</p>
              <h1>
                {
                  [...mandateDestinations]
                    .sort((a, b) => b[3].length - a[3].length)
                    .find(
                      (d) => location.pathname === d[3] || location.pathname.startsWith(d[3] + "/"),
                    )?.[2]
                }
              </h1>
              <p>
                Conteúdo de navegação sintético. Nenhum listener ou operação real deste domínio é
                iniciado.
              </p>
              {context.effectivePermissionIds.includes("orcamento.relatorios.export") &&
                location.pathname.startsWith("/emendas") && (
                  <p>
                    Exportação autorizada na projeção; o contrato da ação será verificado pela
                    página de destino.
                  </p>
                )}
            </section>
          )
        }
      </MandateNavigationBoundary>
      {params.has("controls") && (
        <aside className="mp-v2-fixture-controls" aria-label="Controles C02 v2">
          <button
            onClick={() => {
              fixture.setMode("dual");
              denied();
            }}
          >
            Aplicar perfil combinado
          </button>
          <button
            onClick={() => {
              fixture.setMode("single");
              denied();
            }}
          >
            Manter uma área
          </button>
          <button
            onClick={() => {
              fixture.setMode("none");
              denied();
            }}
          >
            Remover destinos
          </button>
          <button
            onClick={() => {
              fixture.revoke();
              denied();
            }}
          >
            Revogar C02 v2
          </button>
          <button
            onClick={() => {
              fixture.setMode("policy-error");
              denied();
            }}
          >
            Falhar revalidação
          </button>
          <button
            onClick={() => {
              fixture.setMode("unknown");
              denied();
            }}
          >
            Destino desconhecido
          </button>
          <button onClick={() => setTenant((t) => t + "-next")}>Trocar gabinete v2</button>
          <button onClick={() => setSession((x) => x + "-next")}>Trocar sessão v2</button>
        </aside>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Fixture />
  </BrowserRouter>,
);
