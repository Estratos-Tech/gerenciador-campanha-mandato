import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MandateNavigationBoundary } from '@/components/prime/mandate-navigation-boundary';
import { firebaseTeamSourceV2 } from '@/lib/firebase-team-v2';
import type { MandatoAccessContext } from '@/lib/mandato-access-contract';
import type { UserProfile } from '@/lib/campaign-types';
import { TeamProfilesV2 } from './team-profiles';
import { PoliticalScreens, type PoliticalScreen } from '@/app/political-screens';
import { mandateAreas, mandateDestinationForPath, mandateDestinations } from '@/lib/mandato-navigation-v2';

const implementedPaths = mandateDestinations.map(([, , , path]) => path);

export function MandateTeamPage({ access, profile, onSignOut }: { access: MandatoAccessContext; profile: UserProfile; onSignOut: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const destination = mandateDestinationForPath(location.pathname);
  const politicalRoute = resolvePoliticalRoute(location.pathname);
  const tenantId = access.workspace?.systemMode === 'mandate' &&
    access.workspace.tenantId === access.linkedTenantId && !access.platformAdmin
      ? access.workspace.tenantId
      : '';
  return (
    <MandateNavigationBoundary
      source={firebaseTeamSourceV2}
      uid={access.uid}
      tenantId={tenantId}
      path={location.pathname}
      implementedPaths={implementedPaths}
      onNavigate={(path) => { navigate(path, { replace: location.pathname === '/' }); window.dispatchEvent(new Event('prime:navigate')); }}
      operationalContext={{ workspaceLabel: `Gabinete ${tenantId}`, onSignOut }}
      shell="operational"
      displayName={profile.name}
    >
      {(context) => (
        location.pathname.replace(/\/$/, '') === '/gabinete/equipe' ? <TeamProfilesV2
          source={firebaseTeamSourceV2}
          context={context}
          actorUid={access.uid}
          onDenied={() => window.dispatchEvent(new Event('prime:authorization-denied'))}
        /> : politicalRoute ? <PoliticalWorkspace
          initialScreen={politicalRoute.screen}
          leaderId={politicalRoute.leaderId}
          canLeaders={context.destinationIds.includes('political.leaders')}
          canReception={context.destinationIds.includes('political.reception')}
        /> : <section className="rounded-2xl border bg-card p-6">
          <p className="text-sm text-muted-foreground">{mandateAreas.find((area) => area.id === destination?.[1])?.label}</p>
          <h1>{destination?.[2] ?? 'Página do gabinete'}</h1>
          <p className="mt-3 text-muted-foreground">Conteúdo em preparação.</p>
        </section>
      )}
    </MandateNavigationBoundary>
  );
}

function PoliticalWorkspace({ initialScreen, leaderId, canLeaders, canReception }: {
  initialScreen: PoliticalScreen;
  leaderId?: string;
  canLeaders: boolean;
  canReception: boolean;
}) {
  const [screen, setScreen] = useState(initialScreen);
  const [activeLeaderId, setActiveLeaderId] = useState(leaderId);
  const [accessNotice, setAccessNotice] = useState('');
  const leadersSelected = screen !== 'reception';
  function navigate(next: PoliticalScreen, nextLeaderId?: string) {
    if (next === 'reception' && canReception) {
      setScreen(next);
      setAccessNotice('');
    }
    else if (next !== 'reception' && canLeaders) {
      setScreen(next);
      setActiveLeaderId(nextLeaderId);
      setAccessNotice('');
    } else {
      setAccessNotice(next === 'reception'
        ? 'Seu acesso atual não inclui a seção Recepção.'
        : 'Seu acesso atual não inclui a seção Lideranças.');
    }
  }
  return <div>
    <header className="mb-5">
      <p className="text-sm font-semibold text-muted-foreground">Mandato Prime · Módulo</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">Atuação Política</h1>
      <p className="mt-1 text-sm text-muted-foreground">Lideranças e atendimento na mesma área de trabalho.</p>
    </header>
    <nav aria-label="Seções de Atuação Política" className="mb-5 flex w-fit max-w-full gap-1 rounded-xl border bg-card p-1">
      {canLeaders && <button type="button" aria-current={leadersSelected ? 'page' : undefined} onClick={() => navigate('directory')}
        className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors ${leadersSelected ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
        Lideranças
      </button>}
      {canReception && <button type="button" aria-current={!leadersSelected ? 'page' : undefined} onClick={() => navigate('reception')}
        className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors ${!leadersSelected ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
        Recepção
      </button>}
    </nav>
    {accessNotice && <p role="status" className="mb-4 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">{accessNotice}</p>}
    <PoliticalScreens screen={screen} leaderId={activeLeaderId} onNavigate={navigate} />
  </div>;
}

function resolvePoliticalRoute(pathname: string): { screen: PoliticalScreen; leaderId?: string } | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/liderancas') return { screen: 'directory' };
  if (path === '/liderancas/nova') return { screen: 'new-leader' };
  if (path.startsWith('/liderancas/')) {
    const leaderId = path.slice('/liderancas/'.length);
    if (leaderId && leaderId !== 'nova') {
      try {
        return { screen: 'profile', leaderId: decodeURIComponent(leaderId) };
      } catch {
        return null;
      }
    }
  }
  if (path === '/recepcao') return { screen: 'reception' };
  return null;
}

