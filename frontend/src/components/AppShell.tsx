"use client";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAlertAccess } from "@/lib/backend/alerts";
import { AlertBell } from "./AlertCenter";
import { OfficialSourceHealth } from "./OfficialSourceHealth";
import { usePageRefresh } from "./PageRefreshProvider";
import { useBudgetPdfExport } from "./BudgetPdfExportProvider";
import { useWorkspaceNavigationPrefetch } from "./useWorkspaceNavigationPrefetch";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  BellRing,
  Bot,
  Building2,
  CalendarDays,
  CalendarRange,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  CreditCard,
  Eye,
  FileEdit,
  FilePlus2,
  FileText,
  FolderX,
  GitBranch,
  History,
  Kanban,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Lightbulb,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Mail,
  Megaphone,
  Menu,
  Mic,
  Moon,
  Newspaper,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCircle2,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  ALL_SCREENS,
  MACRO_AREAS,
  MacroAreaId,
  getScreenByRoute,
} from "@/lib/navigation";
import { FiscalYear, useMandato } from "./MandatoProvider";
import { Modal } from "./ui/SpatialPrimitives";

interface SidebarItem {
  label: string;
  route: string;
  icon: React.ComponentType<{ className?: string }>;
  destinationId?: string;
  requiredPerm?: string;
  group?: string;
  disabled?: boolean;
  separated?: boolean;
  active?: boolean;
  children?: SidebarItem[];
}

const SIDEBAR_BY_MACRO: Record<MacroAreaId, SidebarItem[]> = {
  orcamento: [
    { label: "Dashboard Executivo", route: "/dashboard", group: "Visão geral", icon: LayoutDashboard, destinationId: "budget.dashboard" },
    { label: "Consulta & Filtros", route: "/consulta-emendas", group: "Emendas", icon: Search, destinationId: "budget.amendments" },
    { label: "Assistente Factual", route: "/emendas/assistente", group: "Emendas", icon: Bot, destinationId: "budget.assistant" },
    { label: "Consulta de Programas", route: "/consulta-programas", group: "Programas e convênios", icon: GitBranch, destinationId: "budget.programs" },
    { label: "Acompanhamento (Kanban)", route: "/acompanhamento-kanban", group: "Emendas", icon: Kanban, destinationId: "budget.tracking" },
    { label: "Beneficiários & Entidades", route: "/beneficiarios-entidades", group: "Emendas", icon: Building2, destinationId: "budget.beneficiaries" },
    { label: "Financeiro do Gabinete", route: "/financeiro", group: "Financeiro do gabinete", icon: Wallet, requiredPerm: "orcamento.financeiro.read" },
    { label: "Pagamentos & Remessas", route: "/pagamentos", group: "Financeiro do gabinete", icon: CreditCard, requiredPerm: "orcamento.financeiro.read" },
    { label: "Reembolsos & Notas", route: "/reembolsos", group: "Financeiro do gabinete", icon: ReceiptText, requiredPerm: "orcamento.financeiro.read" },
    { label: "Registros Manuais", route: "/registros-manuais", group: "Emendas", icon: FileEdit, disabled: true },
  ],
  legislativo: [
    { label: "Pesquisa Legislativa", group: "Pesquisa e produção", route: "/pesquisa-legislativa", icon: Search, destinationId: "legislative.research" },
    { label: "Minutas de Proposição", group: "Pesquisa e produção", route: "/cadastro-proposicao", icon: FilePlus2, destinationId: "legislative.drafts" },
    { label: "Monitoramento Legislativo", group: "Pesquisa e produção", route: "/monitoramento-legislativo", icon: Eye, destinationId: "legislative.monitors" },
    { label: "Posição na Câmara", group: "Câmara e propostas", route: "/posicao-camara", icon: Landmark, destinationId: "budget.housePosition", separated: true },
    { label: "Comparar Propostas", group: "Câmara e propostas", route: "/propostas", icon: Lightbulb, destinationId: "legislative.electoralPlans" },
  ],
  politica: [
    { label: "Meu Resultado", group: "Resultados e território", route: "/meu-resultado", icon: BarChart3, destinationId: "political.myResult" },
    { label: "Recepção e Carômetro", group: "Lideranças e atendimento", route: "/diretorio-liderancas", icon: Users, destinationId: "political.leaders", requiredPerm: "politica.liderancas.read" },
    { label: "Captação QR (Assessor)", group: "Lideranças e atendimento", route: "/cartao-qr-assessor", icon: QrCode, destinationId: "political.leaders" },
    { label: "Agenda Oficial", group: "Agendas", route: "/agenda-oficial", icon: CalendarDays, destinationId: "political.officialAgenda" },
    { label: "Agenda de Eventos", group: "Eventos", route: "/agenda-eventos", icon: CalendarRange, destinationId: "political.events" },
    { label: "Anotações do Evento", group: "Eventos", route: "/anotacoes-evento", icon: FileEdit, destinationId: "political.events", requiredPerm: "politica.eventos.ata.read" },
    { label: "Acervo de Fotos", group: "Eventos", route: "/acervo-fotos", icon: Camera, destinationId: "political.events" },
    { label: "Comunicação de Eventos", group: "Eventos", route: "/comunicacao-segmentada", icon: Megaphone, destinationId: "political.communications" },
    { label: "Notícias e Falas", group: "Comunicação e estratégia", route: "/comunicacao", icon: Newspaper, destinationId: "political.officialNews" },
    { label: "Discurso Territorial", group: "Comunicação e estratégia", route: "/resumo-territorial-discurso", icon: Mic, destinationId: "political.reports" },
    { label: "Retrospectiva & Relatórios", group: "Comunicação e estratégia", route: "/retrospectiva-relatorios", icon: History, destinationId: "political.reports" },
    { label: "Estratégias do Mandato", group: "Comunicação e estratégia", route: "/estrategias", icon: Compass, destinationId: "political.strategies" },
    { label: "Portaria & Check-in", group: "Eventos", route: "/portaria-checkin", icon: QrCode, destinationId: "political.eventCheckIn" },
    { label: "Mapa Territorial", group: "Resultados e território", route: "/mapa-territorial", icon: MapPin, destinationId: "political.territory" },
    { label: "Resultados 2026 (TSE)", group: "Resultados e território", route: "/resultados-2026", icon: BarChart3, destinationId: "political.territory" },
  ],
  gestao: [
    { label: "Gestão de Acessos", group: "Acessos e gabinetes", route: "/gestao-acessos", icon: ShieldCheck, destinationId: "office.team" },
    {
      label: "Guarda-Chuva", group: "Acessos e gabinetes",
      route: "/guarda-chuva",
      icon: Shield,
      destinationId: "office.umbrella",
      children: [
        { label: "Gabinetes", route: "/guarda-chuva?aba=gabinetes", icon: Building2, active: false },
        { label: "Convites", route: "/guarda-chuva?aba=convites", icon: Mail, active: false },
        { label: "Cobranças", route: "/guarda-chuva?aba=cobrancas", icon: ReceiptText, active: false },
      ],
    },
    { label: "Meu Perfil", group: "Perfil e integrações", route: "/meu-perfil", icon: UserCircle2, destinationId: "office.self" },
    { label: "Certificado A1 & APIs", group: "Perfil e integrações", route: "/certificado-apis", icon: Settings, destinationId: "office.integrations" },
    { label: "Permissões e Diagnóstico", group: "Assistentes e diagnóstico", route: "/app-shell", icon: Layers },
  ],
  sistema: [
    { label: "Console Superadmin", route: "/superadmin-console", icon: Shield },
    { label: "Gestão de Acessos", route: "/gestao-acessos", icon: ShieldCheck, destinationId: "office.team" },
    { label: "Login (/entrar)", route: "/entrar", icon: LogIn },
    { label: "Ativar Mandato", route: "/ativar-mandato", icon: Sparkles },
  ],
};

import {SpatialIconButton} from '@/design-system';
import shellStyles from './navigation/figma-shell.module.css';
import { FigmaNavigationList } from './navigation/FigmaNavigationList';
import {ResearchDesignIcon} from './screens/legislative-research/ResearchDesignIcon';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pageRefresh = usePageRefresh();
  const budgetPdfExport = useBudgetPdfExport();
  const workspaceNavigation = useWorkspaceNavigationPrefetch();
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const routeQuery = useSearchParams();
  const umbrellaTab = routeQuery.get("aba") ?? "gabinetes";
  const eventId = routeQuery.get("event");
  const agendaQuery = new URLSearchParams();
  for (const key of ["after", "trail"]) {
    const value = routeQuery.get(key);
    if (value) agendaQuery.set(key, value);
  }
  const agendaHref = agendaQuery.size ? `/eventos?${agendaQuery}` : "/eventos";
  const isUmbrellaRoute = pathname === "/guarda-chuva";
  const umbrellaSection = umbrellaTab === "convites" ? "Convites" : umbrellaTab === "cobrancas" ? "Cobranças" : "Gabinetes";
  const currentScreen = useMemo(() => getScreenByRoute(pathname), [pathname]);
  const researchLayout = currentScreen.id === "pesquisa-legislativa";

  const {
    darkMode,
    toggleDarkMode,
    fiscalYear,
    setFiscalYear,
    scenario,
    setScenario,
    showToast,
    setAiDrawerOpen,
    catalogOpen,
    setCatalogOpen,
    refreshSnapshot,
    firebaseConfigured,
    user,
    authReady,
    accessLoading,
    accessContext,
    navigationContext,
    accessError,
    sessionRevoked,
    signInWithGoogle,
    refreshSessionContext,
    logOut,
    hasDestination,
    hasPermission,
  } = useMandato();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  const activeMacro: MacroAreaId = currentScreen.macro;
  const socialProfile = currentScreen.id === "perfil-lideranca" && pathname.startsWith("/liderancas/") && !sessionRevoked && hasPermission("politica.liderancas.read");
  const leadershipView = ["diretorio-liderancas", "perfil-lideranca", "cadastro-lideranca"].includes(currentScreen.id);
  const politicalScreen = leadershipView || currentScreen.macro === "politica" && ["acervo-fotos","agenda-oficial","agenda-eventos","cadastro-evento","detalhe-evento","anotacoes-evento","cartao-qr-assessor","modo-recepcao"].includes(currentScreen.id);
  const budgetView = currentScreen.macro === "orcamento";
  const sidebarItems = SIDEBAR_BY_MACRO[activeMacro] ?? SIDEBAR_BY_MACRO.orcamento;

  const sidebarItemsWithActiveUmbrella = useMemo(() => sidebarItems.map(item => {
    if (item.route === "/diretorio-liderancas") {
      if (!hasPermission("politica.liderancas.read") && hasDestination("political.reception") && hasPermission("politica.recepcao.read")) {
        return { ...item, route: "/recepcao", destinationId: "political.reception", requiredPerm: "politica.recepcao.read", active: currentScreen.id === "modo-recepcao" || undefined };
      }
      return { ...item, active: ["cadastro-lideranca", "perfil-lideranca", "modo-recepcao"].includes(currentScreen.id) || undefined };
    }
    if (item.route === "/agenda-eventos" && ["cadastro-evento", "detalhe-evento"].includes(currentScreen.id)) {
      return { ...item, active: true };
    }
    if (item.route !== "/guarda-chuva" || !item.children) return item;
    return {
      ...item,
      children: item.children.map(child => ({
        ...child,
        active: isUmbrellaRoute && child.route.endsWith(`aba=${umbrellaTab}`),
      })),
    };
  }), [currentScreen.id, hasDestination, hasPermission, isUmbrellaRoute, sidebarItems, umbrellaTab]);

  const isSidebarItemVisible = (item: SidebarItem) => {
    if (scenario === "leitura" || scenario === "duas_areas") {
      if (item.requiredPerm) return false;
    }
    if (item.requiredPerm && !hasPermission(item.requiredPerm)) return false;
    if (!item.destinationId) return true;
    if (!accessContext) return false;
    if (!hasDestination(item.destinationId) && !(item.destinationId === "legislative.research" && hasDestination("legislative.production"))) return false;
    return true;
  };

  const sidebarGroups = Array.from(
    sidebarItemsWithActiveUmbrella.filter(isSidebarItemVisible).sort((a,b) => Number(b.route === "/pesquisa-legislativa") - Number(a.route === "/pesquisa-legislativa")).reduce((groups, item) => {
      const label = item.group ?? "";
      const items = groups.get(label) ?? [];
      items.push(item);
      groups.set(label, items);
      return groups;
    }, new Map<string, SidebarItem[]>()),
    ([label, items]) => ({ label, items }),
  );

  const isAreaVisible = (id: MacroAreaId) => {
    if (scenario === "leitura") return id === "orcamento";
    if (scenario === "duas_areas") return id === "orcamento" || id === "politica";
    const areaItems = SIDEBAR_BY_MACRO[id] ?? [];
    const receptionOnly = id === "politica" &&
      !hasPermission("politica.liderancas.read") &&
      hasDestination("political.reception") &&
      hasPermission("politica.recepcao.read");
    return receptionOnly || areaItems.some((item) => !item.disabled && isSidebarItemVisible(item));
  };

  const areaRoute = (id: MacroAreaId, fallback: string) => {
    if (id === "politica" && !hasPermission("politica.liderancas.read") &&
        hasDestination("political.reception") && hasPermission("politica.recepcao.read")) {
      return "/recepcao";
    }
    return SIDEBAR_BY_MACRO[id].find(item => !item.disabled && isSidebarItemVisible(item))?.route || fallback;
  };

  function handleRefresh() {
    if (pageRefresh) {
      if (!pageRefresh.busy && !pageRefresh.disabled) void pageRefresh.refresh();
      return;
    }
    if (refreshing) return;
    setRefreshing(true);
    void refreshSessionContext().then(context => {
      if (!context) return;
      refreshSnapshot();
      showToast(leadershipView ? "Contexto do gabinete atualizado." : `Contexto e exercício ${fiscalYear} atualizados.`, "success");
    }).finally(() => {
      setRefreshing(false);
    });
  }

  const filteredCatalog = useMemo(() => {
    const visibleScreens = ALL_SCREENS.filter((s) => !s.menuHidden);
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return visibleScreens;
    return visibleScreens.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.macroLabel.toLowerCase().includes(q) ||
        s.route.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [catalogSearch]);

  const workspace = accessContext?.workspace ?? null;
  const isC02V2 = workspace?.authorizationMode === "c02-v2";
  const hasAnyDestinations =
    !isC02V2 || (navigationContext?.destinationIds?.length ?? 0) > 0;
  const isRouteDeniedByProjection =
    Boolean(workspace) &&
    isC02V2 &&
    Boolean(currentScreen.destinationId) &&
    !hasDestination(currentScreen.destinationId!) &&
    !(currentScreen.id === "pesquisa-legislativa" && hasDestination("legislative.production")) &&
    currentScreen.route !== "/meu-perfil" &&
    currentScreen.route !== "/app-shell";

  const alertAccess = useAlertAccess();
  const platformAlerts = currentScreen.id === "central-alertas" && alertAccess.origins.length > 0 && user?.uid === accessContext?.uid && authReady && !accessLoading && !accessError && !sessionRevoked;
  const isWorkspaceBlocked = !platformAlerts && (
    !authReady ||
    accessLoading ||
    !user ||
    sessionRevoked ||
    !workspace ||
    !accessContext?.capabilities.includes("workspace.enter") ||
    scenario === "carregando" ||
    scenario === "revogado" ||
    scenario === "expirada" ||
    scenario === "sem_paginas" ||
    !hasAnyDestinations);

  const tenantLabel = workspace
    ? `Gabinete ${workspace.tenantId} · ${
        workspace.authorizationMode === "c02-v2" ? "Mandato" : "Legado"
      }`
    : accessContext?.platformAdmin
      ? "Acesso Plataforma (sem gabinete ativo)"
      : "Vínculo pendente";

  const userDisplay = user?.displayName || user?.email || "Usuário";
  const initials =
    userDisplay
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "MP";

  if (isWorkspaceBlocked) {
    const isDeniedTenant = Boolean(user && accessError);
    return (
      <div className="flex flex-col frosted-screen-container min-h-screen">
        <header className="sticky top-0 z-30 h-16 bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-xl border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80 px-gutter-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
              <Landmark className="w-4 h-4" />
            </span>
            <div className="flex flex-col">
              <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface leading-none">
                Mandato Prime
              </span>
              <span className="font-label text-label-sm text-light-outline dark:text-dark-outline leading-none mt-0.5">
                Resolução de Acesso
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {accessContext?.platformAdmin && (
              <Link
                href="/superadmin-console"
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-label-sm"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Console Superadmin</span>
              </Link>
            )}
            {user && (
              <button
                type="button"
                onClick={() => void logOut()}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm text-light-on-surface-variant hover:text-light-error"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Ativar modo claro" : "Alternar modo escuro"}
              className="inline-flex shrink-0 items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant hover:text-light-on-surface transition-colors duration-state-change"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-gutter-lg">
          <section className="max-w-lg w-full rounded-lg bg-light-surface/85 card-surface backdrop-blur-xl p-gutter-xl shadow-soft-premium atomic-border flex flex-col items-center text-center gap-4">
            {authReady && !accessLoading && scenario !== "carregando" && <span className="w-12 h-12 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
              {sessionRevoked || scenario === "revogado" ? (
                <ShieldAlert className="w-5 h-5" />
              ) : !hasAnyDestinations || scenario === "sem_paginas" ? (
                <FolderX className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </span>}

            {!authReady || accessLoading || scenario === "carregando" ? (
              <>
                <LoadingIndicator>Verificando sessão e acesso ao gabinete…</LoadingIndicator>
                <p className="text-body-sm text-light-on-surface-variant">
                  O conteúdo permanece fechado até a confirmação das suas permissões de acesso no servidor.
                </p>
              </>
            ) : !user || scenario === "expirada" ? (
              <>
                <h1 className="font-headline text-headline-md">
                  {scenario === "expirada" ? "Sessão expirada" : "Autenticação Obrigatória"}
                </h1>
                <p className="text-body-sm text-light-on-surface-variant">
                  {!firebaseConfigured
                    ? "Configure as variáveis NEXT_PUBLIC_FIREBASE_* (ou ative os emuladores) para autenticar com o Firebase Auth."
                    : "Entre com sua conta institucional para consultar suas permissões e liberar o gabinete."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                  <Link
                    href="/entrar"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Entrar (/entrar)</span>
                  </Link>
                  {firebaseConfigured && (
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>Entrar com Google</span>
                    </button>
                  )}
                  <Link
                    href="/ativar-mandato"
                    className="px-4 py-2.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant text-label-sm"
                  >
                    Tenho um convite
                  </Link>
                </div>
              </>
            ) : sessionRevoked || scenario === "revogado" ? (
              <>
                <h1 className="font-headline text-headline-md">
                  Acesso revogado ou encerrado
                </h1>
                <p className="text-body-sm text-light-on-surface-variant">
                  {accessError?.message ||
                    "As informações do contexto anterior foram removidas imediatamente desta sessão."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    href="/entrar"
                    className="px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    Entrar novamente
                  </Link>
                  {scenario === "revogado" && (
                    <button
                      type="button"
                      onClick={() => setScenario("real")}
                      className="px-3.5 py-2.5 rounded bg-light-surface-variant border border-light-outline-variant text-label-sm"
                    >
                      Restaurar contexto real
                    </button>
                  )}
                </div>
              </>
            ) : isDeniedTenant ? (
              <>
                <h1 className="font-headline text-headline-md">
                  Vínculo com gabinete indisponível
                </h1>
                <p className="text-body-sm text-light-on-surface-variant">
                  {accessError?.message}
                  {accessError?.reason ? ` (${accessError.reason})` : ""}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                  <Link
                    href="/ativar-mandato"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    <span>Ativar Mandato / Retomar Convite</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void refreshSessionContext()}
                    className="px-3.5 py-2.5 rounded bg-light-surface-variant border border-light-outline-variant text-label-sm"
                  >
                    Revalidar acesso
                  </button>
                </div>
              </>
            ) : accessContext?.platformAdmin && !workspace ? (
              <>
                <h1 className="font-headline text-headline-md">
                  Conta Superadmin sem gabinete operacional vinculado
                </h1>
                <p className="text-body-sm text-light-on-surface-variant">
                  Sua conta possui autorização de plataforma (<code>platform.enter</code>). Acesse o Console Superadmin para implantar gabinetes, gerir planos e faturas ou criar sessões temporárias de suporte.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                  <Link
                    href="/superadmin-console"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Abrir Console Superadmin</span>
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h1 className="font-headline text-headline-md">
                  Nenhuma página disponível para o seu perfil
                </h1>
                <p className="text-body-sm text-light-on-surface-variant">
                  Você está autenticado em <strong>{workspace?.tenantId}</strong>, mas nenhum destino foi liberado para o seu perfil atual.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScenario("real");
                      void refreshSessionContext();
                    }}
                    className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
                  >
                    Atualizar permissões
                  </button>
                </div>
              </>
            )}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className={`flex flex-col mp-shell frosted-screen-container ${shellStyles.shell} ${leadershipView ? "leadership-stitch-shell" : ""} ${isUmbrellaRoute ? "umbrella-stitch-shell" : ""}`} data-research-design={researchLayout ? "figma-22-853" : undefined} data-monitor-layout={pathname === "/monitoramento-legislativo" ? "true" : undefined}>
      <header className="sticky top-0 z-30 h-16 bg-light-surface/85 dark:bg-dark-surface/85 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant px-gutter-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-gutter-md min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Abrir navegação"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
            className="lg:hidden shrink-0 cursor-pointer inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-variant transition-colors duration-state-change"
          >
            <Menu className="w-4 h-4" />
          </button>

          <Link href="/dashboard" onMouseEnter={() => workspaceNavigation.prepare("/dashboard")} onMouseLeave={workspaceNavigation.cancel} onFocus={() => workspaceNavigation.prepare("/dashboard")} onBlur={workspaceNavigation.cancel} className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <span className="w-8 h-8 rounded prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
              <ResearchDesignIcon name="brand" />
            </span>
            <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface leading-none whitespace-nowrap">
              Mandato Prime
              <small className={shellStyles.brandSubtitle}>{pathname === "/monitoramento-legislativo" ? "Legislativo" : "Gestão Parlamentar"}</small>
            </span>
          </Link>

          <nav aria-label="Macroáreas" className="hidden lg:flex items-center gap-1 shrink-0">
            {MACRO_AREAS.map((macro) => {
              if (!isAreaVisible(macro.id)) return null;
              const isActive = activeMacro === macro.id;
              return (
                <Link
                  key={macro.id}
                  href={areaRoute(macro.id, macro.defaultRoute)}
                  onMouseEnter={() => workspaceNavigation.prepare(areaRoute(macro.id, macro.defaultRoute))} onMouseLeave={workspaceNavigation.cancel}
                  onFocus={() => workspaceNavigation.prepare(areaRoute(macro.id, macro.defaultRoute))} onBlur={workspaceNavigation.cancel}
                  aria-current={isActive ? "page" : undefined}
                  className={shellStyles.macroAreaItem}
                >
                  {macro.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!currentScreen.id.startsWith("meu-resultado") && !politicalScreen && <label className={shellStyles.year}><ResearchDesignIcon name="calendar" /><select aria-label="Exercício do gabinete" value={fiscalYear} disabled={pageRefresh?.busy} onChange={event => setFiscalYear(event.target.value as FiscalYear)}>{["2024","2025","2026"].map(year => <option key={year} value={year}>Exercício {year}</option>)}</select></label>}
          <AlertBell />

          <SpatialIconButton variant="outline" aria-label={darkMode ? "Ativar modo claro" : "Alternar modo escuro"} onClick={toggleDarkMode} icon={<ResearchDesignIcon name="theme" />} />

          <div className="hidden xl:flex shrink-0 items-center gap-2 pl-2 border-l border-light-outline-variant dark:border-dark-outline-variant">
            <Link href="/meu-perfil" onMouseEnter={() => workspaceNavigation.prepare("/meu-perfil")} onMouseLeave={workspaceNavigation.cancel} onFocus={() => workspaceNavigation.prepare("/meu-perfil")} onBlur={workspaceNavigation.cancel} className="flex items-center gap-2 hover:opacity-90">
              <span className="w-8 h-8 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center font-headline text-label-sm font-bold">
                {initials}
              </span>
              <div className="flex flex-col">
                <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface leading-none truncate max-w-[160px]">
                  {userDisplay}
                </span>
                <span className="text-label-sm text-light-outline dark:text-dark-outline leading-none mt-0.5 truncate max-w-[180px]">
                  {tenantLabel}
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => void logOut()}
              title="Encerrar sessão"
              aria-label="Encerrar sessão"
              className="ml-1 inline-flex items-center justify-center w-8 h-8 rounded hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant text-light-outline hover:text-light-error transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className={`sticky top-16 z-20 bg-light-surface/90 dark:bg-dark-surface/90 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant ${isUmbrellaRoute ? "px-gutter-sm py-2 lg:px-gutter-md lg:py-2.5" : "px-gutter-md py-2.5"} flex flex-wrap items-center justify-between gap-3`}>
        {socialProfile && !isRouteDeniedByProjection ? <section id="leader-context" className="contents" /> : <>
        <div className={`${isUmbrellaRoute ? "flex-nowrap gap-2" : "flex-wrap gap-2.5"} flex items-center min-w-0`}>
          {currentScreen.id === "detalhe-evento" || currentScreen.id === "anotacoes-evento" ? (
            <Link className="inline-flex items-center gap-1.5 shrink-0 rounded px-3 py-1.5 text-label-sm bg-light-surface dark:bg-dark-surface-variant atomic-border shadow-soft-btn"
              href={currentScreen.id === "anotacoes-evento" && eventId ? `/eventos/detalhe?event=${encodeURIComponent(eventId)}` : agendaHref}>
              <ArrowLeft className="w-4 h-4" />
              {currentScreen.id === "anotacoes-evento" && eventId ? "Voltar ao evento" : "Voltar à agenda"}
            </Link>
          ) : <button
            type="button"
            onClick={() => router.back()}
            aria-label="Voltar para página anterior"
            className="inline-flex items-center justify-center w-8 h-8 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-variant shadow-soft-btn shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>}

          <nav aria-label="Histórico de navegação" className={shellStyles.breadcrumb}>
            <i aria-hidden="true" /><span>{currentScreen.macroLabel}</span><span>/</span>
            <strong aria-current="page">{currentScreen.title}</strong>
            {researchLayout && <span className={shellStyles.sourceBadge}>Fontes oficiais</span>}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pathname === "/monitoramento-legislativo" ? <div id="monitor-tabs-slot" /> : <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || pageRefresh?.busy || pageRefresh?.disabled}
            className="inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-variant text-label-sm whitespace-nowrap transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing || pageRefresh?.busy ? "motion-safe:animate-spin" : ""}`} />
            <span>{pageRefresh?.busy ? "Atualizando…" : "Atualizar"}</span>
          </button>}
          {budgetView && budgetPdfExport && <button
            type="button"
            disabled={budgetPdfExport.disabled}
            onClick={budgetPdfExport.open}
            title="Exportar relatório orçamentário em PDF"
            className="inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded prime-gradient text-light-on-primary shadow-soft-btn text-label-sm whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Exportar PDF</span>
          </button>}
        </div>
        </>}
      </div>

      {pageRefresh?.busy && <div role="status" aria-live="polite" className="border-b border-light-outline-variant bg-light-surface/80 px-gutter-md py-2 text-label-sm text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface/80 dark:text-dark-on-surface-variant">
        <progress
          aria-label="Progresso da atualização do retrato"
          value={pageRefresh.completed ?? undefined}
          max={Math.max(1, pageRefresh.total ?? 1)}
          className="block h-1.5 w-full accent-light-primary dark:accent-dark-primary"
        />
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
          <span>{pageRefresh.detail}</span>
          {pageRefresh.completed !== null && pageRefresh.total !== null && <span className="tabular-nums">{pageRefresh.completed} de {pageRefresh.total} etapas</span>}
        </div>
      </div>}
      {pageRefresh?.error && <p role="alert" className="px-gutter-md py-3 text-body-sm text-light-error dark:text-dark-error">{pageRefresh.error}</p>}

      {/* CORPO */}
      <div className={`flex-1 flex items-start gap-gutter-md p-gutter-md ${shellStyles.body}`}>
        {<aside
          className={`hidden lg:flex sticky top-32 ${
            sidebarCollapsed ? "w-16" : "w-60"
          } shrink-0 min-h-[600px] max-h-[calc(100vh-160px)] overflow-y-auto rounded-lg bg-light-surface/75 card-surface backdrop-blur-xl shadow-soft-premium atomic-border flex-col justify-between p-3 transition-all duration-menu-open`}
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between px-2 py-2 mb-1">
              {!sidebarCollapsed && (
                <span className="text-label-sm text-light-outline dark:text-dark-outline truncate">
                  {activeMacro === "legislativo" ? "Área legislativa" : currentScreen.macroLabel}
                </span>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={sidebarCollapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
                className="inline-flex items-center justify-center w-7 h-7 rounded hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant text-light-outline"
              >
                {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
            </div>

            <FigmaNavigationList groups={sidebarGroups} label={currentScreen.macroLabel} pathname={currentScreen.route} collapsed={sidebarCollapsed} />
          </div>

          <div className="pt-3 mt-3 flex flex-col gap-1">
            <button type="button" className={shellStyles.navigationItem} title="Abrir Assistentes Oficiais" aria-label="Abrir Assistentes Oficiais" onClick={() => setAiDrawerOpen(true)}><ResearchDesignIcon name="ai" />{!sidebarCollapsed && <span>Assistentes</span>}</button>
            {activeMacro !== "gestao" && activeMacro !== "sistema" && hasDestination("office.team") && <Link href="/gestao-acessos" onMouseEnter={() => workspaceNavigation.prepare("/gestao-acessos")} onMouseLeave={workspaceNavigation.cancel} onFocus={() => workspaceNavigation.prepare("/gestao-acessos")} onBlur={workspaceNavigation.cancel} className={shellStyles.navigationItem}><ResearchDesignIcon name="team" />{!sidebarCollapsed && <span>Equipe &amp; Permissões</span>}</Link>}
            {hasDestination("office.integrations") && (
              <Link
                href="/certificado-apis"
                onMouseEnter={() => workspaceNavigation.prepare("/certificado-apis")} onMouseLeave={workspaceNavigation.cancel}
                onFocus={() => workspaceNavigation.prepare("/certificado-apis")} onBlur={workspaceNavigation.cancel}
                className={shellStyles.navigationItem}
              >
                <Settings className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">Certificado A1 &amp; APIs</span>}
              </Link>
            )}
            {accessContext?.platformAdmin && (
              <Link
                href="/superadmin-console"
                className={shellStyles.navigationItem}
              >
                <Shield className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">Console Superadmin</span>}
              </Link>
            )}
          </div>
        </aside>}

        <div className="relative flex-1 self-stretch flex flex-col justify-between min-w-0 gap-gutter-lg">
          <main className="mx-auto flex w-full max-w-7xl flex-1 self-stretch flex-col justify-between min-w-0 gap-gutter-lg">
            {isRouteDeniedByProjection ? (
              <section className="rounded-lg bg-light-surface/85 card-surface p-gutter-xl shadow-soft-premium atomic-border flex flex-col items-center text-center gap-3">
                <Lock className="w-10 h-10 text-light-error dark:text-dark-error" />
                <h1 className="font-headline text-headline-md">
                  Página não liberada para o seu perfil
                </h1>
                <p className="text-body-sm text-light-on-surface-variant max-w-lg">
                  O perfil atribuído à sua conta neste gabinete não inclui acesso a{" "}
                  <strong>{currentScreen.title}</strong>.
                </p>
                <Link
                  href="/app-shell"
                  className="px-4 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
                >
                  Consultar permissões efetivas
                </Link>
              </section>
            ) : (
              children
            )}
          </main>

          {socialProfile ? <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-light-outline-variant bg-light-surface/85 px-gutter-lg py-3 backdrop-blur-md dark:border-dark-outline-variant dark:bg-dark-surface/85">
            <span className="text-label-sm uppercase text-light-outline dark:text-dark-on-surface-variant">Saúde das Fontes Oficiais</span>
            <span className="text-body-sm">Não consultada neste perfil</span>
          </footer> : !researchLayout && pathname !== "/cadastro-proposicao" && pathname !== "/monitoramento-legislativo" && <footer className="absolute inset-x-0 bottom-0 mt-[100px] rounded-lg bg-light-surface/85 card-surface atomic-border backdrop-blur-md px-gutter-lg py-3 text-label-sm text-light-outline dark:text-dark-outline">
            {pathname==="/consulta-emendas" && !isRouteDeniedByProjection && !sessionRevoked && hasPermission("orcamento.emendas.read") && pageRefresh?.sourceHealth && (
              <div className="mb-3 border-b border-light-outline-variant pb-3 dark:border-dark-outline-variant">
                <OfficialSourceHealth {...pageRefresh.sourceHealth}/>
              </div>
            )}
            {budgetView && <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-3 dark:border-dark-outline-variant">
              <span className="text-label-sm uppercase">Saúde das Fontes Oficiais</span>
              {!pageRefresh?.sourceHealth && <span className="text-body-sm">Saúde não consultada neste recorte</span>}
            </div>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>Mandato Prime · {!leadershipView && <>Exercício {fiscalYear} · </>}{tenantLabel}</span>
              <div className="flex items-center gap-4">
                <Link href="/meu-perfil" onMouseEnter={() => workspaceNavigation.prepare("/meu-perfil")} onMouseLeave={workspaceNavigation.cancel} onFocus={() => workspaceNavigation.prepare("/meu-perfil")} onBlur={workspaceNavigation.cancel} className="hover:underline">Meu Perfil</Link>
                <Link href="/app-shell" className="hover:underline">Permissões</Link>
              </div>
            </div>
          </footer>}
        </div>
      </div>

      {leadershipView && <button
        type="button"
        onClick={() => setAiDrawerOpen(true)}
        aria-label="Abrir AI Mandato Coach"
        className={`fixed bottom-16 right-6 z-40 hidden sm:inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-label-lg shadow-soft-premium hover:opacity-95 ${socialProfile ? "max-sm:hidden bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary" : "prime-gradient text-light-on-primary"}`}
      >
        {socialProfile ? <Sparkles size={18}/> : <ResearchDesignIcon name="ai" />}
        <span className="hidden sm:inline">AI Mandato Coach</span>
      </button>}

      {/* MOBILE NAVIGATION DRAWER */}
      {mounted &&
        mobileMenuOpen &&
        createPortal(
          <div
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu de navegação"
            className="fixed inset-0 z-[70] flex bg-black/45 backdrop-blur-sm"
          >
            <div className="w-72 max-w-[85vw] h-[100dvh] bg-light-surface dialog-surface border-r border-light-outline-variant dark:border-dark-outline-variant shadow-soft-premium p-4 overflow-y-auto flex flex-col gap-3">
              <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant">
                <span className="font-headline text-title-md">Mandato Prime</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-light-surface-variant"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {!currentScreen.id.startsWith("meu-resultado") && !politicalScreen && <label className="flex items-center gap-2 px-2 text-label-sm"><ResearchDesignIcon name="calendar" /><select aria-label="Exercício do gabinete no menu" value={fiscalYear} disabled={pageRefresh?.busy} onChange={event => setFiscalYear(event.target.value as FiscalYear)}>{["2024", "2025", "2026"].map(year => <option key={year} value={year}>Exercício {year}</option>)}</select></label>}
              {leadershipView && <button type="button" className={shellStyles.navigationItem} onClick={()=>{setMobileMenuOpen(false);setAiDrawerOpen(true);}}><Sparkles size={18}/>AI Mandato Coach</button>}
              <div className="flex flex-col gap-1">
                <span className="text-label-sm text-light-outline px-2">Macroáreas</span>
                {MACRO_AREAS.map((m) => {
                  if (!isAreaVisible(m.id)) return null;
                  return (
                    <Link
                      key={m.id}
                      href={areaRoute(m.id, m.defaultRoute)}
                      onMouseEnter={() => workspaceNavigation.prepare(areaRoute(m.id, m.defaultRoute))} onMouseLeave={workspaceNavigation.cancel}
                      onFocus={() => workspaceNavigation.prepare(areaRoute(m.id, m.defaultRoute))} onBlur={workspaceNavigation.cancel}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={activeMacro === m.id ? "page" : undefined}
                      className={shellStyles.navigationItem}
                    >
                      {m.label}
                    </Link>
                  );
                })}
              </div>
              <div className="flex flex-col gap-1 pt-2 border-t border-light-outline-variant">
                <span className="text-label-sm text-light-outline px-2">{currentScreen.macroLabel}</span>
                <FigmaNavigationList groups={sidebarGroups} label={currentScreen.macroLabel} pathname={currentScreen.route} onNavigate={() => setMobileMenuOpen(false)} />
              </div>
              <button type="button" className={shellStyles.navigationItem} aria-label="Abrir Assistentes Oficiais" onClick={() => {setMobileMenuOpen(false); setAiDrawerOpen(true);}}><ResearchDesignIcon name="ai" /><span>Assistentes</span></button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setCatalogOpen(true);
                }}
                className="mt-2 px-3 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
              >
                Navegação Completa
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void logOut();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-light-surface-variant text-label-sm"
              >
                <LogOut className="w-4 h-4" />
                <span>Encerrar Sessão</span>
              </button>
            </div>
            <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
          </div>,
          document.body,
        )}

      {/* MODAL NAVEGAÇÃO COMPLETA */}
      <Modal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title="Mapa de Destinos Mandato Prime"
        subtitle="Acesso respeitando as permissões ativas e os vínculos do usuário."
        maxWidth="max-w-4xl"
      >
        <div className="flex flex-col gap-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-outline" />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Buscar por nome, módulo ou rota..."
              className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-variant/70 dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" aria-label="Buscar por nome, módulo ou rota..."
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
            {filteredCatalog.map((screen) => {
              const allowed =
                (!screen.destinationId || hasDestination(screen.destinationId));
              if (screen.disabled || !allowed) {
                return (
                  <div
                    key={screen.id}
                    aria-disabled="true"
                    className="p-3 rounded-md bg-light-surface-variant/60 atomic-border opacity-60 cursor-not-allowed flex flex-col justify-between gap-1.5"
                  >
                    <div className="text-[11px] text-light-outline">
                      {screen.macroLabel} · {screen.route}
                    </div>
                    <div className="font-headline text-title-md text-light-outline">
                      {screen.title}
                    </div>
                    <p className="text-[12px] text-light-outline line-clamp-2">
                      {screen.disabled ? "Indisponível neste módulo" : "Sem permissão para este perfil"}
                    </p>
                  </div>
                );
              }
              return (
                <Link
                  key={screen.id}
                  href={screen.route}
                  onClick={() => setCatalogOpen(false)}
                  className="p-3 rounded-md bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 atomic-border hover:border-light-primary transition-colors flex flex-col justify-between gap-1.5"
                >
                  <div className="text-[11px] text-light-outline">
                    {screen.macroLabel} · {screen.route}
                  </div>
                  <div className="font-headline text-title-md">{screen.title}</div>
                  <p className="text-[12px] text-light-on-surface-variant line-clamp-2">
                    {screen.description}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}
