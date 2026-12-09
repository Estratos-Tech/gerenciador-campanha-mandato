import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useLocation, useNavigate } from "react-router-dom";
import { ConsoleTemplate } from "../../components/prime/console-template";
import { activePrimeNavigation, availablePrimeModules } from "../../lib/prime-navigation";
import "../../app/globals.css";

function NavigationFixture() {
  const location = useLocation(), navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [allowed, setAllowed] = useState(params.has("empty") ? [] : ["/mapa-territorial", "/agenda", "/configuracoes", "/integracoes"]);
  const modules = availablePrimeModules(allowed);
  const active = activePrimeNavigation(location.pathname, modules);
  const route = (path: string) => {
    navigate(path);
    window.dispatchEvent(new Event("prime:navigate"));
  };
  return <><ConsoleTemplate area="integrations" theme={theme} onThemeChange={setTheme} navigationPaths={allowed} onNavigate={route}>
    <section className="mp-console-panel mp-console-empty"><h1>{active?.page.label ?? "Página indisponível"}</h1><p>Fixture exclusiva de navegação. Nenhum recurso de negócio é executado.</p></section>
  </ConsoleTemplate>
    <aside style={{ position: "relative", zIndex: 1, background: "white", color: "black", padding: 16 }} aria-label="Controles de navegação">
      <button onClick={() => setAllowed(["/integracoes"])}>Restringir a integrações</button>
      <button onClick={() => setAllowed([])}>Revogar páginas</button>
    </aside></>;
}
createRoot(document.getElementById("root")!).render(<BrowserRouter><NavigationFixture /></BrowserRouter>);
