"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Landmark, LogOut, Moon, Shield, Sun } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useMandato } from "@/components/MandatoProvider";
import { ALL_SCREENS } from "@/lib/navigation";
import { leadershipRead } from "@/lib/backend/political-directory";
import { leadershipWrite } from "@/lib/backend/leader-registration";
import { DiretorioLiderancasView } from "@/components/screens/LeaderDirectoryViews";
import { PerfilLiderancaView } from "@/components/screens/LeaderProfileView";
import { CadastroLiderancaView, LeaderCreationReceipt } from "@/components/screens/LeaderRegistrationView";
import { GlassPanel } from "@/components/ui/SpatialPrimitives";
import {
  AcompanhamentoKanbanView,
  BeneficiariosEntidadesView,
  ConsultaEmendasView,
  ConsultaProgramasView,
  DashboardExecutivoView,
  DetalheEmendaView,
  PosicaoCamaraView,
  RestosAPagarView,
} from "@/components/screens/BudgetCoreViews";
import {
  AlertasExecucaoView,
  AlertasProgramasView,
  CertificadoApisView,
  EmpenhosOrdensView,
  FinanceiroView,
  PagamentosView,
  ReembolsosView,
  RegistrosManuaisView,
} from "@/components/screens/FinanceAndOpsViews";
import {
  CadastroProposicaoView,
  MonitoramentoLegislativoView,
  ProducaoLegislativaView,
  PropostasView,
} from "@/components/screens/LegislativeViews";
import {
  MapaTerritorialView,
  MeuResultadoView,
  Resultados2026View,
} from "@/components/screens/ResultsAndMapViews";
import {
  AgendaEventosView,
  AgendaOficialView,
  AnotacoesEventoView,
  CadastroEventoView,
  CartaoQrAssessorView,
  DetalheEventoView,
  InscricaoPublicaView,
  ModoRecepcaoView,
  PortariaCheckinView,
} from "@/components/screens/EventsAndAgendaViews";
import {
  AcervoFotosView,
  ComunicacaoSegmentadaView,
  EstrategiasView,
  ResumoTerritorialDiscursoView,
  RetrospectivaRelatoriosView,
} from "@/components/screens/OutreachAndCommsViews";
import {
  AiMandatoCoachView,
  AppShellC02View,
  GestaoAcessosView,
  LoginMandatoView,
  MeuPerfilView,
  OnboardingMandatoView,
  SuperadminConsoleView,
} from "@/components/screens/CabinetAndSystemViews";

function GestaoAcessosEntry({ workspace, support }: { workspace: boolean; support: boolean }) {
  const searchParams = useSearchParams();
  const inviteTeamToken = searchParams.get("conviteEquipe");
  const { user, authReady, accessLoading, accessError, darkMode, toggleDarkMode, logOut } = useMandato();
  const invitation = Boolean(inviteTeamToken && /^[A-Za-z0-9_-]{43}$/.test(inviteTeamToken));

  if (!invitation && (!authReady || accessLoading)) return <AccessStatus />;
  if (!invitation && accessError) return <AccessStatus failed />;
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
              className="inline-flex shrink-0 items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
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
  "inscricao-publica", "cartao-qr-assessor", "portaria-checkin", "modo-recepcao",
  "agenda-eventos", "cadastro-evento", "detalhe-evento", "anotacoes-evento",
  "acervo-fotos", "comunicacao-segmentada",
  "financeiro", "pagamentos", "reembolsos",
  "meu-resultado", "meu-resultado-dark", "meu-resultado-estados", "meu-resultado-mobile",
  "resultados-2026", "mapa-territorial", "resumo-territorial-discurso",
  "producao-legislativa", "registros-manuais", "consulta-programas",
  "acompanhamento-kanban", "ai-mandato-coach", "estrategias",
]);

function AccessStatus({ failed = false }: { failed?: boolean }) {
  const { accessError, refreshSessionContext } = useMandato();
  const denied = accessError?.code === "permission-denied";
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <GlassPanel className="w-full max-w-lg p-6">
        <h1 className="font-headline text-headline-md">
          {failed ? (denied ? "Acesso indisponível" : "Não foi possível verificar seu acesso") : "Verificando acesso ao gabinete…"}
        </h1>
        {failed ? (
          <div className="mt-3 flex flex-col gap-4">
            <p role="alert" className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {denied ? accessError?.message : "A consulta da sessão ou das permissões falhou. Tente novamente."}
            </p>
            <button type="button" onClick={() => void refreshSessionContext()} className="self-start rounded prime-gradient px-4 py-2 text-label-sm text-light-on-primary">
              Tentar novamente
            </button>
            <Link href="/entrar" className="underline text-body-sm">Voltar à entrada</Link>
          </div>
        ) : <p role="status" className="mt-3 text-body-sm">Carregando sessão e permissões...</p>}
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

export function ScreenRouter({
  slug,
  routeParams,
}: {
  slug: string;
  routeParams?: Record<string, string>;
}) {
  const { user, authReady, accessLoading, accessError, accessContext, navigationContext, supportToken, leaderRegistration } = useMandato();
  const verified = Boolean(user && accessContext?.uid === user.uid);
  const platform = verified && accessContext?.platformAdmin && accessContext.capabilities.includes("platform.enter");
  const screen = ALL_SCREENS.find(item => item.id === slug);
  const workspace = Boolean(verified && accessContext?.workspace?.authorizationMode === "c02-v2" &&
    accessContext.capabilities.includes("workspace.enter") &&
    accessContext.workspace.tenantId === navigationContext?.tenantId &&
    screen && (slug === "meu-perfil" || (screen.destinationId ? navigationContext?.destinationIds.includes(screen.destinationId) : slug === "app-shell")));

  switch (slug) {
    case "entrar":
    case "login-mandato":
      return <LoginMandatoView />;
    case "ativar-mandato":
    case "onboarding-mandato":
      return <OnboardingMandatoView />;
    case "gestao-acessos":
      return (
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center p-8 text-body-sm text-light-outline">
              Carregando gestão de equipe e convites...
            </div>
          }
        >
          <GestaoAcessosEntry workspace={workspace} support={Boolean(platform && supportToken)} />
        </Suspense>
      );
    case "superadmin-console":
      return <SuperadminConsoleView key={user?.uid ?? "anonymous"} initialTab={routeParams?.tab} />;
  }

  if (pendingScreens.has(slug)) return <UnavailableScreen />;
  if (!authReady || accessLoading) return <AccessStatus />;
  if (accessError) return <AccessStatus failed />;
  const isLeadershipRoute = slug === "diretorio-liderancas" || slug === "perfil-lideranca";
  const isRegistration = slug === "cadastro-lideranca";
  if (!workspace) return <UnavailableScreen denied
    signIn={!user && (isRegistration || isLeadershipRoute)
      ? `/entrar?destino=${isRegistration ? "cadastro-lideranca" : "diretorio-liderancas"}` : undefined} />;
  const canWriteLeadership = Boolean(navigationContext?.effectivePermissionIds.includes(leadershipWrite));
  const canReadLeadership = Boolean(navigationContext?.effectivePermissionIds.includes(leadershipRead));
  const receipt = leaderRegistration.current.receipt;
  const ownReceipt = canWriteLeadership && receipt?.resourceId === routeParams?.leaderId ? receipt : null;
  if (isRegistration && !canWriteLeadership || isLeadershipRoute && !canReadLeadership &&
      (slug !== "perfil-lideranca" || !ownReceipt)) return <UnavailableScreen denied />;

  // Telas internas dentro do AppShell
  const content = (() => {
    switch (slug) {
      case "dashboard":
      case "dashboard-executivo":
        return <DashboardExecutivoView />;
      case "posicao-camara":
        return <PosicaoCamaraView />;
      case "consulta-emendas":
        return <ConsultaEmendasView />;
      case "detalhe-emenda":
        return <DetalheEmendaView />;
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
      case "producao-legislativa":
        return <ProducaoLegislativaView />;
      case "cadastro-proposicao":
        return <CadastroProposicaoView />;
      case "monitoramento-legislativo":
        return <MonitoramentoLegislativoView />;
      case "propostas":
        return <PropostasView />;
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
        return <AgendaOficialView />;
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
          : <Link className="underline" href="/diretorio-liderancas">Escolha uma liderança no diretório</Link>;
      case "acervo-fotos":
        return <AcervoFotosView />;
      case "comunicacao-segmentada":
        return <ComunicacaoSegmentadaView />;
      case "resumo-territorial-discurso":
        return <ResumoTerritorialDiscursoView />;
      case "retrospectiva-relatorios":
        return <RetrospectivaRelatoriosView />;
      case "estrategias":
        return <EstrategiasView />;
      case "meu-perfil":
        return <MeuPerfilView />;
      case "ai-mandato-coach":
        return <AiMandatoCoachView />;
      case "app-shell":
        return <AppShellC02View />;
      default:
        return <UnavailableScreen />;
    }
  })();

  return <AppShell>{content}</AppShell>;
}
