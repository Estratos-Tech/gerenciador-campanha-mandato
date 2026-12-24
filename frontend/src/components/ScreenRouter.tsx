"use client";
import { SpatialButton } from "@/design-system";

import { AlertCenter } from "./AlertCenter";
import { useAlertAccess } from "@/lib/backend/alerts";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { leadershipRead } from "@/lib/backend/political-directory";
import { leadershipWrite } from "@/lib/backend/leader-registration";
import { FinanceLegacyPreview } from "@/components/screens/FinanceLegacyPreview";
import { CadastroLiderancaView, LeaderCreationReceipt } from "./screens/LeaderRegistrationView";
import React, { Suspense } from "react";
import { UmbrellaView, UmbrellaInvitationView } from "@/components/screens/UmbrellaView";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Landmark, LogOut, Moon, Shield, Sun } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConsultaProgramasView, AlertasProgramasView } from "@/components/screens/ProgramsViews";
import { useMandato } from "@/components/MandatoProvider";
import { ALL_SCREENS } from "@/lib/navigation";
import { GlassPanel } from "@/components/ui/SpatialPrimitives";
import {
  AiMandatoCoachView,
  AppShellC02View,
  GestaoAcessosView,
  LoginMandatoView,
  MeuPerfilView,
  OnboardingMandatoView,
  SuperadminConsoleView,
} from "@/components/screens/CabinetAndSystemViews";
import { ComponentLibraryView } from "@/components/screens/ComponentLibraryView";
import { AtomsShowcaseView, ButtonsShowcaseView, CardsShowcaseView, FormsShowcaseView, ModalShowcaseView } from "@/components/screens/SpatialShowcaseViews";

const DiretorioLiderancasView = React.lazy(() => import("./screens/LeaderDirectoryViews").then(m => ({ default: m.DiretorioLiderancasView })));
const PerfilLiderancaView = React.lazy(() => import("./screens/LeaderProfileView").then(m => ({ default: m.PerfilLiderancaView })));
const StrategyView = React.lazy(() => import("@/components/screens/StrategyView").then(m => ({ default: m.StrategyView })));
const ElectoralPlansPanel = React.lazy(() => import("@/components/integration/ElectoralPlansPanel").then(m => ({ default: m.ElectoralPlansPanel })));
const DashboardExecutivoView = React.lazy(() => import("@/components/screens/BudgetCoreViews").then(m => ({ default: m.DashboardExecutivoView })));
const PosicaoCamaraView = React.lazy(() => import("@/components/screens/BudgetCoreViews").then(m => ({ default: m.PosicaoCamaraView })));
const RestosAPagarView = React.lazy(() => import("@/components/screens/BudgetCoreViews").then(m => ({ default: m.RestosAPagarView })));
const BeneficiariosEntidadesView = React.lazy(() => import("@/components/screens/BeneficiariesView").then(m => ({ default: m.BeneficiariosEntidadesView })));
const AcompanhamentoKanbanView = React.lazy(() => import("@/components/screens/AmendmentTrackingView").then(m => ({ default: m.AcompanhamentoKanbanView })));
const ConsultaEmendasConnectedView = React.lazy(() => import("@/components/screens/AmendmentsConnectedViews").then(m => ({ default: m.ConsultaEmendasConnectedView })));
const DetalheEmendaConnectedView = React.lazy(() => import("@/components/screens/AmendmentsConnectedViews").then(m => ({ default: m.DetalheEmendaConnectedView })));
const AlertasExecucaoView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.AlertasExecucaoView })));
const CertificadoApisView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.CertificadoApisView })));
const EmpenhosOrdensView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.EmpenhosOrdensView })));
const FinanceiroView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.FinanceiroView })));
const PagamentosView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.PagamentosView })));
const ReembolsosView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.ReembolsosView })));
const RegistrosManuaisView = React.lazy(() => import("@/components/screens/FinanceAndOpsViews").then(m => ({ default: m.RegistrosManuaisView })));
const CadastroProposicaoView = React.lazy(() => import("@/components/screens/LegislativeDraftsView").then(m => ({ default: m.CadastroProposicaoView })));
const MonitoramentoLegislativoView = React.lazy(() => import("@/components/screens/LegislativeOfficialViews").then(m => ({ default: m.MonitoramentoLegislativoView })));
const LegislativeResearchView = React.lazy(() => import("@/components/screens/LegislativeResearchView").then(m => ({ default: m.LegislativeResearchView })));
const MapaTerritorialView = React.lazy(() => import("@/components/screens/ResultsAndMapViews").then(m => ({ default: m.MapaTerritorialView })));
const MeuResultadoView = React.lazy(() => import("@/components/screens/ResultsAndMapViews").then(m => ({ default: m.MeuResultadoView })));
const Resultados2026View = React.lazy(() => import("@/components/screens/ResultsAndMapViews").then(m => ({ default: m.Resultados2026View })));
const AgendaEventosView = React.lazy(() => import("@/components/screens/EventsAndAgendaViews").then(m => ({ default: m.AgendaEventosView })));
const OfficialAgendaConnectedView = React.lazy(() => import("@/components/screens/OfficialAgendaConnectedView").then(m => ({ default: m.OfficialAgendaConnectedView })));
const InscricaoPublicaView = React.lazy(() => import("@/components/screens/EventsAndAgendaViews").then(m => ({ default: m.InscricaoPublicaView })));
const AdvisorIntakeView = React.lazy(() => import("@/components/screens/PoliticalIntakeViews").then(m => ({ default: m.AdvisorIntakeView })));
const PublicIntakeView = React.lazy(() => import("@/components/screens/PoliticalIntakeViews").then(m => ({ default: m.PublicIntakeView })));
const ReceptionView = React.lazy(() => import("@/components/screens/PoliticalReceptionView").then(m => ({ default: m.ReceptionView })));
const AnotacoesEventoView = React.lazy(() => import("@/components/screens/EventsAndAgendaViews").then(m => ({ default: m.AnotacoesEventoView })));
const CadastroEventoView = React.lazy(() => import("@/components/screens/EventsAndAgendaViews").then(m => ({ default: m.CadastroEventoView })));
const DetalheEventoView = React.lazy(() => import("@/components/screens/EventsAndAgendaViews").then(m => ({ default: m.DetalheEventoView })));
const PortariaNominalView = React.lazy(() => import("@/components/screens/EventOperations").then(m => ({ default: m.PortariaNominalView })));
const AcervoFotosView = React.lazy(() => import("@/components/screens/EventOperations").then(m => ({ default: m.AcervoFotosView })));
const ComunicacaoSegmentadaView = React.lazy(() => import("@/components/screens/OutreachAndCommsViews").then(m => ({ default: m.ComunicacaoSegmentadaView })));
const ResumoTerritorialDiscursoView = React.lazy(() => import("@/components/screens/OutreachAndCommsViews").then(m => ({ default: m.ResumoTerritorialDiscursoView })));
const RetrospectivaRelatoriosView = React.lazy(() => import("@/components/screens/OutreachAndCommsViews").then(m => ({ default: m.RetrospectivaRelatoriosView })));
const OfficialNewsView = React.lazy(() => import("@/components/screens/OfficialNewsView"));

function GestaoAcessosEntry({ workspace, support }: { workspace: boolean; support: boolean }) {
  const searchParams = useSearchParams();
  const inviteTeamToken = searchParams.get("conviteEquipe");
  const { user, authReady, accessLoading, accessError, darkMode, toggleDarkMode, logOut } = useMandato();
  const invitation = Boolean(inviteTeamToken && /^[A-Za-z0-9_-]{43}$/.test(inviteTeamToken));

  if (!invitation && (!authReady || accessLoading)) return <WorkspaceLoading />;
  if (!invitation && accessError) return <AccessStatus />;
  if (!invitation && !workspace && !support) return <UnavailableScreen denied />;

  if (invitation || (support && !workspace)) {
    return (
      <div className="min-h-screen flex flex-col frosted-screen-container">
        <header className="sticky top-0 z-30 h-16 bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-xl border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80 px-gutter-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
              <Landmark className="w-4 h-4" />
            </span>
            <div className="flex flex-col">
              <span className="font-headline text-title-md leading-none">Mandato Prime</span>
              <span className="text-label-sm text-light-outline leading-none mt-0.5">
                {support && !invitation ? "Suporte Auditado (Somente Leitura)" : "Convite de Equipe"}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {support && !invitation && (
              <Link
                href="/superadmin-console"
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <Shield className="w-3.5 h-3.5" />
                <span>Console Superadmin</span>
              </Link>
            )}
            {(!support || invitation) && (
              <Link
                href="/entrar"
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm"
              >
                <span>Ir para Login</span>
              </Link>
            )}
            {user && (
              <SpatialButton variant="outline"
                type="button"
                onClick={() => void logOut()}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm text-light-on-surface-variant hover:text-light-error"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </SpatialButton>
            )}
            <SpatialButton variant="outline"
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? "Ativar modo claro" : "Alternar modo escuro"}
              className="inline-flex shrink-0 items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </SpatialButton>
          </div>
        </header>
        <main className="flex-1 max-w-5xl w-full mx-auto p-gutter-lg">
          <GestaoAcessosView key={user?.uid ?? "visitante"} invitationOnly={invitation} />
        </main>
      </div>
    );
  }

  return (
    <AppShell>
      <GestaoAcessosView key={user?.uid} />
    </AppShell>
  );
}

// The imported screens that still use fixtures or lack a compatible API remain
// available in source for their integration stages.
const pendingScreens = new Set([
  "comunicacao-segmentada",
  "financeiro", "pagamentos", "reembolsos",
  "resumo-territorial-discurso",
  "registros-manuais",
  "ai-mandato-coach",
]);

function WorkspaceLoading() {
  return <LoadingIndicator fullScreen>Carregando sessão e permissões…</LoadingIndicator>;
}

function AccessStatus() {
  const { accessError, refreshSessionContext } = useMandato();
  const denied = accessError?.code === "permission-denied";
  const expired = accessError?.code === "unauthenticated";
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <GlassPanel className="w-full max-w-lg p-6">
        <h1 className="font-headline text-headline-md">
          {expired ? "Sessão expirada" : denied ? "Acesso indisponível" : "Não foi possível verificar seu acesso"}
        </h1>
        <div className="mt-3 flex flex-col gap-4">
          <p role="alert" className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {expired ? "Entre novamente para acessar o gabinete." : denied ? accessError?.message : "A consulta da sessão ou das permissões falhou. Tente novamente."}
          </p>
          {accessError?.source && (
            <details className="text-body-sm">
              <summary className="cursor-pointer">Detalhes para suporte</summary>
              <p className="mt-2">
                Consulta: {accessError.source === "navigation" ? "permissões de navegação" : "acesso da conta"}.
                {" "}Código: <span className="font-mono">{[
                  "unauthenticated", "permission-denied", "failed-precondition", "unavailable",
                  "deadline-exceeded", "internal", "unknown", "invalid-argument", "resource-exhausted",
                ].includes(accessError.code) ? accessError.code : "unknown"}</span>.
                {accessError.reason && /^[A-Z_]{1,64}$/.test(accessError.reason) && <> Motivo: <span className="font-mono">{accessError.reason}</span>.</>}
              </p>
            </details>
          )}
          {!expired && <SpatialButton variant="primary" type="button" onClick={() => void refreshSessionContext()} className="self-start rounded prime-gradient px-4 py-2 text-label-sm text-light-on-primary">
            Tentar novamente
          </SpatialButton>}
          <Link href="/entrar" className="underline text-body-sm">{expired ? "Ir para o login" : "Voltar à entrada"}</Link>
        </div>
      </GlassPanel>
    </main>
  );
}

function UnavailableScreen({ denied = false, signIn = "/entrar" }: { denied?: boolean; signIn?: string }) {
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <GlassPanel className="w-full max-w-lg p-6">
        <h1 className="font-headline text-headline-md">{denied ? "Acesso indisponível" : "Tela em integração"}</h1>
        <Link className="mt-4 inline-block underline" href={signIn}>Voltar à entrada</Link>
      </GlassPanel>
    </main>
  );
}

function IntegrationScreen() {
  return (
    <section className="flex min-h-[45vh] items-center justify-center p-4">
      <GlassPanel className="w-full max-w-lg p-6">
        <h1 className="font-headline text-headline-md">Tela em integração</h1>
        <Link className="mt-4 inline-block underline" href="/dashboard">Ir ao Dashboard</Link>
      </GlassPanel>
    </section>
  );
}

export function ScreenRouter({
  slug,
  routeParams,
}: {
  slug: string;
  routeParams?: Record<string, string>;
}) {
  const { user, authReady, accessLoading, accessError, accessContext, navigationContext, supportToken, leaderRegistration } = useMandato();
  const alerts = useAlertAccess();
  const verified = Boolean(user && accessContext?.uid === user.uid);
  const platform = verified && accessContext?.platformAdmin && accessContext.capabilities.includes("platform.enter");
  const screen = ALL_SCREENS.find(item => item.id === slug);
  const destinationAllowed = Boolean(screen && (
    (screen.destinationId && navigationContext?.destinationIds.includes(screen.destinationId)) ||
    (slug === "pesquisa-legislativa" && navigationContext?.destinationIds.includes("legislative.production"))
  ));
  const workspace = Boolean(verified && accessContext?.workspace?.authorizationMode === "c02-v2" &&
    accessContext.capabilities.includes("workspace.enter") &&
    accessContext.workspace.tenantId === navigationContext?.tenantId &&
    screen && (slug === "meu-perfil" || destinationAllowed || slug === "app-shell"));

  switch (slug) {
    case "biblioteca-componentes":
      return <ComponentLibraryView />;
    case "biblioteca-atomos":
    case "biblioteca-atomos-1":
    case "biblioteca-atomos-2":
      return <AtomsShowcaseView />;
    case "biblioteca-botoes":
    case "biblioteca-botoes-1":
    case "biblioteca-botoes-2":
      return <ButtonsShowcaseView />;
    case "biblioteca-formularios":
    case "biblioteca-formularios-1":
      return <FormsShowcaseView />;
    case "biblioteca-modais":
      return <ModalShowcaseView />;
    case "biblioteca-cards":
      return <CardsShowcaseView />;
    case "entrar":
    case "login-mandato":
      return <LoginMandatoView />;
    case "ativar-mandato":
    case "onboarding-mandato":
      return <OnboardingMandatoView />;
    case "gestao-acessos":
      return (
        <Suspense
          fallback={<LoadingIndicator fullScreen>Carregando página…</LoadingIndicator>}
        >
          <GestaoAcessosEntry
            workspace={workspace}
            support={Boolean(platform && supportToken)}
          />
        </Suspense>
      );
    case "superadmin-console":
      return (
        <SuperadminConsoleView
          key={user?.uid ?? "anonymous"}
          initialTab={routeParams?.tab}
        />
      );
  }

  if (slug === "inscricao-publica")
    return <Suspense fallback={<WorkspaceLoading />}><InscricaoPublicaView key={routeParams?.token} token={routeParams?.token} /></Suspense>;
  if (slug === "cartao-qr-assessor" && routeParams?.token)
    return <Suspense fallback={<WorkspaceLoading />}><PublicIntakeView key={routeParams.token} token={routeParams.token} /></Suspense>;
  if (slug === "ativar-guarda-chuva") return <UmbrellaInvitationView/>;
  if (slug === "central-alertas") {
    if (!authReady || accessLoading) return <WorkspaceLoading />;
    if (accessError) return <AccessStatus />;
    if (!verified || !alerts.origins.length) return <UnavailableScreen denied />;
    return <AppShell><AlertCenter /></AppShell>;
  }

  if (slug === "financeiro") {
    if (!authReady || accessLoading) return <WorkspaceLoading />;
    if (accessError) return <AccessStatus />;
    if (!verified || !accessContext?.workspace || accessContext.workspace.authorizationMode !== "c02-v2" ||
        !accessContext.capabilities.includes("workspace.enter") || accessContext.workspace.tenantId !== navigationContext?.tenantId ||
        !navigationContext?.effectivePermissionIds.includes("orcamento.financeiro.read"))
      return <UnavailableScreen denied />;
    return <AppShell><FinanceLegacyPreview /></AppShell>;
  }

  if (!authReady || accessLoading) return <WorkspaceLoading />;
  if (accessError) return <AccessStatus />;
  const isLeadershipRoute = slug === "diretorio-liderancas" || slug === "perfil-lideranca";
  const isRegistration = slug === "cadastro-lideranca";
  if (!workspace) return <UnavailableScreen denied
    signIn={!user && (isRegistration || isLeadershipRoute)
      ? `/entrar?destino=${isRegistration ? "cadastro-lideranca" : "diretorio-liderancas"}` : undefined} />;
  const canWriteLeadership = Boolean(navigationContext?.effectivePermissionIds.includes(leadershipWrite));
  const canReadLeadership = Boolean(navigationContext?.effectivePermissionIds.includes(leadershipRead));
  const receipt = leaderRegistration.current.receipt;
  const ownReceipt = canWriteLeadership && receipt?.resourceId === routeParams?.leaderId ? receipt : null;
  if ((isRegistration && !canWriteLeadership) || (isLeadershipRoute && !canReadLeadership &&
      (slug !== "perfil-lideranca" || !ownReceipt))) return <UnavailableScreen denied />;
  const requiredAction: Record<string, string> = {
    "cadastro-evento": "politica.eventos.write",
    "anotacoes-evento": "politica.eventos.ata.read",
    "cartao-qr-assessor": canWriteLeadership ? leadershipWrite : leadershipRead,
    pagamentos: "orcamento.financeiro.read",
    reembolsos: "orcamento.financeiro.read",
  };
  if (requiredAction[slug] && !navigationContext?.effectivePermissionIds.includes(requiredAction[slug]))
    return <UnavailableScreen denied />;
  if (pendingScreens.has(slug)) return <AppShell><IntegrationScreen /></AppShell>;

  // Telas internas dentro do AppShell
  const content = (() => {
    switch (slug) {
      case "guarda-chuva":
        return <UmbrellaView key={`${user?.uid ?? "anonymous"}:${navigationContext?.tenantId ?? "none"}`} />;
      case "dashboard":
      case "dashboard-executivo":
        return <DashboardExecutivoView />;
      case "posicao-camara":
        return <PosicaoCamaraView />;
      case "consulta-emendas":
        return <ConsultaEmendasConnectedView />;
      case "detalhe-emenda":
        return <DetalheEmendaConnectedView />;
      case "consulta-programas":
        return <ConsultaProgramasView />;
      case "restos-a-pagar":
        return <RestosAPagarView />;
      case "acompanhamento-kanban":
        return <AcompanhamentoKanbanView />;
      case "beneficiarios-entidades":
        return <BeneficiariosEntidadesView />;
      case "empenhos-ordens":
        return <EmpenhosOrdensView />;
      case "registros-manuais":
        return <RegistrosManuaisView />;
      case "alertas-execucao":
        return <AlertasExecucaoView />;
      case "alertas-programas":
        return <AlertasProgramasView />;
      case "financeiro":
        return <FinanceiroView />;
      case "pagamentos":
        return <PagamentosView />;
      case "reembolsos":
        return <ReembolsosView />;
      case "certificado-apis":
        return <CertificadoApisView />;
      case "comunicacao-noticias":
        return <Suspense fallback={<LoadingIndicator fullScreen>Carregando página…</LoadingIndicator>}><OfficialNewsView /></Suspense>;
      case "pesquisa-legislativa":
        return <LegislativeResearchView key={`${user?.uid}:${accessContext?.workspace?.tenantId}`} />;
      case "cadastro-proposicao":
        return <Suspense fallback={<LoadingIndicator fullScreen>Carregando minuta…</LoadingIndicator>}><CadastroProposicaoView key={`${user?.uid}:${accessContext?.workspace?.tenantId}`} /></Suspense>;
      case "monitoramento-legislativo":
        return <MonitoramentoLegislativoView />;
      case "propostas":
        return <Suspense fallback={<LoadingIndicator fullScreen>Carregando página…</LoadingIndicator>}><ElectoralPlansPanel /></Suspense>;
      case "meu-resultado":
        return <MeuResultadoView />;
      case "meu-resultado-dark":
        return <MeuResultadoView initialDark />;
      case "meu-resultado-estados":
        return <MeuResultadoView showStatesBar />;
      case "meu-resultado-mobile":
        return <MeuResultadoView initialMobile />;
      case "resultados-2026":
        return <Resultados2026View />;
      case "mapa-territorial":
        return <MapaTerritorialView />;
      case "agenda-oficial":
        return <OfficialAgendaConnectedView />;
      case "cartao-qr-assessor":
        return <AdvisorIntakeView />;
      case "modo-recepcao":
        return canReadLeadership ? <DiretorioLiderancasView initialReceptionOpen /> : <ReceptionView compact />;

      case "agenda-eventos":
        return <AgendaEventosView />;
      case "cadastro-evento":
        return <CadastroEventoView />;
      case "detalhe-evento":
        return <DetalheEventoView />;
      case "anotacoes-evento":
        return <AnotacoesEventoView />;
      case "diretorio-liderancas":
        return <DiretorioLiderancasView />;
      case "cadastro-lideranca":
        return <CadastroLiderancaView />;
      case "perfil-lideranca":
        if (!canReadLeadership && ownReceipt) return <LeaderCreationReceipt receipt={ownReceipt} />;
        return routeParams?.leaderId
          ? <PerfilLiderancaView key={routeParams.leaderId} leaderId={routeParams.leaderId} />
          : <DiretorioLiderancasView />;
      case "acervo-fotos":
        return <AcervoFotosView />;
      case "portaria-checkin":
        return <Suspense fallback={<WorkspaceLoading />}><PortariaNominalView /></Suspense>;
      case "comunicacao-segmentada":
        return <ComunicacaoSegmentadaView />;
      case "resumo-territorial-discurso":
        return <ResumoTerritorialDiscursoView />;
      case "retrospectiva-relatorios":
        return <RetrospectivaRelatoriosView />;
      case "estrategias":
        return <StrategyView mode={routeParams?.mode} strategyId={routeParams?.strategyId} />;
      case "meu-perfil":
        return <MeuPerfilView />;
      case "ai-mandato-coach":
        return <AiMandatoCoachView />;
      case "app-shell":
        return <AppShellC02View />;
      default:
        return <IntegrationScreen />;
    }
  })();

  return (
    <AppShell>
      <Suspense fallback={<LoadingIndicator>Carregando página…</LoadingIndicator>}>
        {content}
      </Suspense>
    </AppShell>
  );
}
