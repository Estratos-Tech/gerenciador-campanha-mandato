import type { ReactNode } from "react";
import { Building2, ChevronRight, FlaskConical, ShieldCheck } from "lucide-react";
import { PrimeBrand, ThemeSwitch } from "./auth-template";
import "./tokens.css";
import "./console.css";
import { releaseControlSpring, releaseKeyboardSpring } from "./motion";

export function ConsoleTemplate({
  children,
  theme,
  onThemeChange,
}: {
  children: ReactNode;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
}) {
  return (
    <main className="mp-theme mp-console mp-console-surface" data-mp-theme={theme}
      onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
      <a href="#mp-console-content" className="mp-skip-link">
        Ir para os gabinetes
      </a>
      <aside className="mp-console-sidebar" aria-label="Administração da plataforma">
        <PrimeBrand href="/administracao-plataforma" />
        <div className="mp-platform-workspace">
          <span className="mp-platform-icon">
            <ShieldCheck aria-hidden="true" />
          </span>
          <div>
            <strong>Administração</strong>
            <small>Visão da plataforma</small>
          </div>
        </div>
        <p className="mp-eyebrow">Seu espaço</p>
        <nav aria-label="Console">
          <a href="#mp-console-content" aria-current="page">
            <Building2 aria-hidden="true" />
            Gabinetes
            <ChevronRight aria-hidden="true" />
          </a>
        </nav>
        <div className="mp-console-sidebar-bottom">
          <ShieldCheck aria-hidden="true" />
          <strong>Acesso de plataforma</strong>
          <p>Administração global de gabinetes e convites de ativação.</p>
          <span className="mp-role-tag">Superadmin</span>
        </div>
        <p className="mp-console-copyright">
          Mandato Prime
          <br />
          Gestão com propósito.
        </p>
      </aside>
      <div className="mp-console-main">
        <header className="mp-console-topbar">
          <div className="mp-console-breadcrumb">
            Plataforma
            <ChevronRight aria-hidden="true" />
            <span>Gabinetes</span>
          </div>
          <div className="mp-console-mobile-brand">
            <PrimeBrand href="/administracao-plataforma" />
          </div>
          <ThemeSwitch theme={theme} onChange={onThemeChange} />
        </header>
        <div className="mp-design-notice">
          <FlaskConical aria-hidden="true" />
          <span>
            <strong>Prévia de design</strong> · Dados sintéticos. Nenhum convite real será enviado.
          </span>
        </div>
        <div id="mp-console-content" tabIndex={-1}>
          {children}
        </div>
        <footer className="mp-console-footer">
          <span>Mandato Prime · Administração da plataforma</span>
          <span>Conexões que transformam.</span>
        </footer>
      </div>
    </main>
  );
}
