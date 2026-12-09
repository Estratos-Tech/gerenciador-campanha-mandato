import { MandateAreaNavigation } from "./mandate-area-navigation";
import type { NavigationModule } from "@/lib/prime-navigation";
import "./mandate-shell.css";
import { useSyncExternalStore, useState, useRef, type ReactNode } from "react";
import { Building2, ChevronRight, FlaskConical, ShieldCheck } from "lucide-react";
import { PrimeBrand, ThemeSwitch } from "./auth-template";
import { ModuleSelector } from "./module-selector";
import { availablePrimeModules, activePrimeNavigation } from "@/lib/prime-navigation";
import { activeMandatoNavigation } from "@/lib/mandato-navigation-v2";
import "./console.css";
import { releaseControlSpring, releaseKeyboardSpring } from "./motion";

export function ConsoleTemplate({
  children,
  theme,
  onThemeChange,
  area = "platform",
  navigationPaths,
  navigationModel,
  onNavigate,
  operationalContext,
}: {
  area?: "platform" | "integrations" | "tracking" | "budget" | "legislative" | "workspace";
  navigationPaths?: readonly string[];
  navigationModel?: readonly NavigationModule[];
  onNavigate?: (path: string) => void;
  operationalContext?: { workspaceLabel: string; onSignOut: () => void };
  children: ReactNode;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
}) {
  const integrations = area !== "platform";
  const legislative = area === "legislative";
  const workspace = area === "workspace";
  const budget = area === "budget";
  const tracking = area === "tracking";
  const homePath = navigationModel ? navigationModel[0]?.pages[0]?.path ?? "#mp-console-content" : workspace ? navigationPaths?.includes("/emendas") ? "/emendas" : navigationPaths?.[0] ?? "/propostas" : legislative ? "/propostas" : budget ? "/emendas" : tracking ? "/emendas/acompanhamento" : integrations ? "/integracoes" : "/administracao-plataforma";
  const pathname = useSyncExternalStore(subscribeNavigation, () => window.location.pathname, () => "/");
  const [mobileOpen,setMobileOpen]=useState(false),menuToggle=useRef<HTMLButtonElement>(null);
  const modules = navigationModel ?? availablePrimeModules(navigationPaths ?? [homePath]);
  const selected = navigationModel ? activeMandatoNavigation(pathname, modules) : activePrimeNavigation(pathname, modules);
  const navigate = (path:string) => {setMobileOpen(false);if(onNavigate)onNavigate(path);else window.location.assign(path);};
  return (
    <main className="mp-theme mp-console mp-console-surface" data-mp-theme={theme} data-mandate-v2={navigationModel?"true":undefined} data-menu-open={mobileOpen?"true":"false"} onKeyDown={e=>{if(navigationModel&&mobileOpen&&e.key==="Escape"){setMobileOpen(false);menuToggle.current?.focus();}}}
      onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
      <a href="#mp-console-content" className="mp-skip-link">
        {workspace ? "Ir para o conteúdo" : legislative ? "Ir para a produção legislativa" : budget ? "Ir para o resumo orçamentário" : tracking ? "Ir para o acompanhamento" : integrations ? "Ir para as integrações" : "Ir para os gabinetes"}
      </a>
      <aside id="mp-context-menu" className="mp-console-sidebar" aria-label={workspace ? "Espaço do gabinete" : legislative ? "Legislativo do gabinete" : budget || tracking ? "Emendas do gabinete" : integrations ? "Configurações do gabinete" : "Administração da plataforma"}>
        <PrimeBrand href={homePath} />
        <div className="mp-platform-workspace">
          <span className="mp-platform-icon">
            <ShieldCheck aria-hidden="true" />
          </span>
          <div>
            <strong>{operationalContext ? operationalContext.workspaceLabel : integrations ? "Gabinete de exemplo" : "Administração"}</strong>
            <small>{workspace ? "Espaço do gabinete" : legislative ? "Legislativo do gabinete" : budget || tracking ? "Emendas do gabinete" : integrations ? "Configurações do gabinete" : "Visão da plataforma"}</small>
          </div>
        </div>
        <p className="mp-eyebrow">Seu espaço</p>
        <nav aria-label={selected ? `Menu de ${selected.module.label}` : "Menu do módulo"}>
          {selected?.module.pages.map((page) => <a key={page.path} href={page.path}
            aria-current={selected.page.path === page.path ? "page" : undefined}
            onClick={onNavigate ? (event) => { event.preventDefault(); navigate(page.path); } : undefined}>
            <Building2 aria-hidden="true" /><span>{page.label}</span><ChevronRight aria-hidden="true" />
          </a>)}
          {!selected && <p className="mp-field-hint">Nenhuma página disponível neste contexto.</p>}
        </nav>
        <div className="mp-console-sidebar-bottom">
          <ShieldCheck aria-hidden="true" />
          <strong>{operationalContext ? "Equipe e permissões" : integrations ? "Fontes e evidências" : "Acesso de plataforma"}</strong>
          <p>{operationalContext ? "O acesso à equipe e a cada operação depende da autorização atual." : integrations ? "Acompanhe cada fonte sem confundir falhas com ausência de dados." : "Administração global de gabinetes e convites de ativação."}</p>
          <span className="mp-role-tag">{operationalContext ? "Gabinete" : integrations ? "Gabinete" : "Superadmin"}</span>
        </div>
        <p className="mp-console-copyright">
          Mandato Prime
          <br />
          Gestão com propósito.
        </p>
      </aside>
      <div className="mp-console-main">
        <header className="mp-console-topbar">
          {navigationModel&&<div className="mp-stitch-brand"><PrimeBrand href={homePath}/><small>{operationalContext?.workspaceLabel ?? "Gabinete de exemplo"}</small></div>}
          <div className="mp-console-breadcrumb">
            {integrations ? "Gabinete" : "Plataforma"}
            <ChevronRight aria-hidden="true" />
            <span>{selected?.page.label ?? (workspace ? "Espaço do gabinete" : legislative ? "Produção legislativa" : budget ? "Resumo executivo" : tracking ? "Acompanhamento" : integrations ? "Integrações" : "Gabinetes")}</span>
          </div>
          <div className="mp-console-mobile-brand">
            <PrimeBrand href={homePath} />
          </div>
          {navigationModel?<><button ref={menuToggle} className="mp-area-menu-toggle mp-console-secondary" aria-label="Menu da área" aria-controls="mp-context-menu" aria-expanded={mobileOpen} onClick={()=>setMobileOpen(v=>!v)}>Menu</button><MandateAreaNavigation modules={modules} active={selected?.module.id??null} onNavigate={navigate}/></>:<ModuleSelector modules={modules} activeModule={selected?.module.id ?? null} onSelect={navigate} />}
          <ThemeSwitch theme={theme} onChange={onThemeChange} />
          {operationalContext && <button type="button" className="mp-console-secondary" onClick={operationalContext.onSignOut}>Sair</button>}
          <nav hidden={!!navigationModel} className="mp-module-mobile-nav" aria-label="Páginas do módulo no celular">
            {selected?.module.pages.map((page) => <a key={page.path} href={page.path}
              aria-current={selected.page.path === page.path ? "page" : undefined}
              onClick={onNavigate ? (event) => { event.preventDefault(); navigate(page.path); } : undefined}>{page.label}</a>)}
          </nav>
        </header>
        {!operationalContext && <div className="mp-design-notice">
          <FlaskConical aria-hidden="true" />
          <span>
            <strong>Prévia de design</strong> · {workspace ? "Acesso simulado, sem login Firebase. Dados sintéticos; operações sem efeito real." : legislative ? "Produção legislativa sintética. Nenhuma consulta ou protocolo real será realizado." : budget ? "Resumo sintético. Valores ilustrativos, sem conexão com fontes reais." : tracking ? "Emendas e anotações sintéticas. Nenhuma alteração real será realizada." : integrations ? "Dados sintéticos. Use somente credenciais fictícias. Nenhuma conexão real será realizada." : "Dados sintéticos. Nenhum convite real será enviado."}
          </span>
        </div>}
        <div id="mp-console-content" tabIndex={-1}>
          {children}
        </div>
        <footer className="mp-console-footer">
          <span>Mandato Prime · {workspace ? "Espaço do gabinete" : legislative ? "Produção legislativa" : budget ? "Resumo executivo orçamentário" : tracking ? "Acompanhamento de emendas" : integrations ? "Integrações do gabinete" : "Administração da plataforma"}</span>
          <span>Conexões que transformam.</span>
        </footer>
      </div>
    </main>
  );
}

function subscribeNavigation(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener("prime:navigate", notify);
  return () => { window.removeEventListener("popstate", notify); window.removeEventListener("prime:navigate", notify); };
}
