import { useEffect, useRef, useState, type ReactNode } from "react";
import { ConsoleTemplate } from "./console-template";
import { OperationalMandateShell } from "./operational-mandate-shell";
import { usePrimeTheme } from "./use-prime-theme";
import {
  activeMandatoNavigation,
  mandateCanonicalPath,
  mandateNavigation,
  validNavigationContext,
  type TeamSourceV2,
  type NavigationContextV2,
} from "@/lib/mandato-navigation-v2";
export function MandateNavigationBoundary({
  source,
  uid,
  tenantId,
  path,
  implementedPaths,
  onNavigate,
  operationalContext,
  shell = "preview",
  displayName = "Gabinete",
  children,
}: {
  source: TeamSourceV2;
  uid: string;
  tenantId: string;
  path: string;
  implementedPaths: readonly string[];
  onNavigate: (path: string) => void;
  operationalContext?: { workspaceLabel: string; onSignOut: () => void };
  shell?: "preview" | "operational";
  displayName?: string;
  children: (context: NavigationContextV2) => ReactNode;
}) {
  const { theme, changeTheme } = usePrimeTheme(),
    [projection, setProjection] = useState<NavigationContextV2 | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    acceptedScope = useRef<{
      uid: string;
      tenantId: string;
      source: TeamSourceV2;
      path: string;
    } | null>(null),
    validatedPath = useRef<string | null>(null),
    generation = useRef(0),
    live = useRef(true);
  async function validate(next?: string) {
    const id = ++generation.current;
    setProjection(null);
    setError("");
    setBusy(true);
    try {
      const value = await source.request({ version: 2, action: "getNavigationContext" });
      if (!live.current || id !== generation.current) return;
      if (!uid || !validNavigationContext(value, tenantId)) throw Error();
      const modules = mandateNavigation(value, implementedPaths);
      const firstDestination = modules[0]?.pages[0]?.path;
      const requestedPath = next ?? (path === "/" ? firstDestination : mandateCanonicalPath(path));
      const allowedPath = requestedPath && activeMandatoNavigation(requestedPath, modules) ? requestedPath : path;
      acceptedScope.current = { uid, tenantId, source, path: allowedPath };
      setProjection(value);
      if (allowedPath !== path) {
        validatedPath.current = allowedPath;
        onNavigate(allowedPath);
      }
    } catch {
      if (live.current && id === generation.current)
        setError("Não foi possível confirmar o acesso atual. O conteúdo privado foi fechado.");
    } finally {
      if (live.current && id === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    live.current = true;
    if (validatedPath.current === path) {
      validatedPath.current = null;
      setBusy(false);
    } else void validate();
    const refresh = () => {
      if (document.visibilityState === "visible") void validate();
    };
    const denied = () => void validate();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("prime:authorization-denied", denied);
    const timer = setInterval(refresh, 60000);
    return () => {
      live.current = false;
      ++generation.current;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("prime:authorization-denied", denied);
    };
  }, [source, uid, tenantId, path]);
  const scoped =
    projection &&
    acceptedScope.current?.uid === uid &&
    acceptedScope.current.tenantId === tenantId &&
    acceptedScope.current.source === source &&
    acceptedScope.current.path === path
      ? projection
      : null;
  const modules = scoped ? mandateNavigation(scoped, implementedPaths) : [],
    selected = activeMandatoNavigation(path, modules);
  const panelClass = shell === "operational" ? "rounded-2xl border bg-card p-6" : "mp-console-panel mp-console-empty";
  const content = busy || (!!projection && !scoped) ? (
    <p role="status">Verificando acesso ao gabinete…</p>
  ) : error ? (
    <section className={panelClass} role="alert">
      <h1>Acesso não confirmado</h1>
      <p>{error}</p>
      <button className={shell === "operational" ? "mt-4" : "mp-console-secondary"} onClick={() => void validate()}>Verificar novamente</button>
    </section>
  ) : !modules.length ? (
    <section className={panelClass}><h1>Nenhum destino disponível</h1><p>A sessão não possui páginas autorizadas e implementadas neste ambiente.</p></section>
  ) : !selected ? (
    <section className={panelClass}><h1>Página indisponível</h1><p>Este endereço não está autorizado. Escolha uma área disponível para continuar.</p></section>
  ) : scoped ? (
    <div key={`${uid}:${tenantId}:${scoped.policyRevision}:${scoped.memberRevision}:${path}`}>
      {children(scoped)}
    </div>
  ) : null;
  if (shell === "operational" && operationalContext) return (
    <OperationalMandateShell modules={modules} path={path} onNavigate={(next) => void validate(next)}
      onSignOut={operationalContext.onSignOut} displayName={displayName}>
      {content}
    </OperationalMandateShell>
  );
  return (
    <ConsoleTemplate
      area="workspace"
      theme={theme}
      onThemeChange={changeTheme}
      navigationModel={modules}
      navigationPaths={modules.flatMap((m) => m.pages.map((p) => p.path))}
      onNavigate={(next) => void validate(next)}
      operationalContext={operationalContext}
    >
      {content}
    </ConsoleTemplate>
  );
}
