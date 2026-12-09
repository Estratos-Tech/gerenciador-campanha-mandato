import { useEffect, useState, type ReactNode } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { useLocation, useNavigate } from 'react-router-dom';
import { auth, db } from '@/lib/firebase';
import type { UserProfile } from '@/lib/campaign-types';
import type { MandatoAccessContext } from '@/lib/mandato-access-contract';
import { usesMandatoV2Workspace, type MandatoSessionState } from '@/lib/mandato-session';
import { createFirebaseMandatoSession } from '@/lib/firebase-mandato-session';
import { isPublicAppPath, sectionFromPath, sectionRoutes } from '@/lib/app-routes';
import { LoginPage } from './login-page';
import { useMandatoSession } from './use-mandato-session';

export function FirebaseLoginGate({ children }: { children: (user: User, profile: UserProfile, access: MandatoAccessContext, onSignOut: () => void) => ReactNode }) {
  const [session] = useState(createFirebaseMandatoSession);
  const state = useMandatoSession(session);
  const [loaded, setLoaded] = useState<{ access: MandatoAccessContext; profile: UserProfile } | null>(null);
  const [profileFailure, setProfileFailure] = useState<{ access: MandatoAccessContext; message: string } | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const context = state.access;
  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    setProfileFailure(null);
    if (!context) return;
    void getDoc(doc(db, 'users', context.uid)).then(snapshot => {
      if (cancelled || auth.currentUser?.uid !== context.uid) return;
      const profile = snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as UserProfile : null;
      // The legacy shell receives only the exact identity/scope resolved by C01.
      if (!profile || profile.active !== true || profile.role !== context.legacy.role ||
        (profile.accessScope || 'full') !== context.legacy.accessScope ||
        (profile.tenantId || null) !== context.linkedTenantId ||
        (profile.platformRole === 'platform_admin') !== context.platformAdmin) {
        setProfileFailure({ access: context, message: 'Seu perfil de acesso foi alterado. Tente verificar novamente ou contate a administração.' });
        return;
      }
      setLoaded({ access: context, profile });
    }).catch(() => {
      if (!cancelled) setProfileFailure({ access: context, message: 'Não foi possível carregar seu perfil agora. Tente novamente em instantes.' });
    });
    return () => { cancelled = true; };
  }, [context]);

  useEffect(() => {
    if (!context || loaded?.access !== context || usesMandatoV2Workspace(context) || isPublicAppPath(location.pathname)) return;
    const requested = sectionFromPath(location.pathname);
    const { profile } = loaded;
    const basic = ['Visão geral', 'Apoiadores', 'Rede e jornada', 'Mapa territorial', 'Agenda', 'Grupos'];
    const admin = ['Propostas', 'Comunicação', 'Alertas', 'Notas e reembolsos', 'Emendas', 'Pesquisa legislativa', 'Líderes / campanha', 'Financeiro', 'Pagamentos', 'Resultado Eleições 2026', 'Meu Resultado', 'Estratégias', 'Conformidade', 'Configurações'];
    const allowed = context.platformAdmin ? ['Administração da plataforma']
      : profile.accessScope === 'territory_agenda' ? ['Visão geral', 'Apoiadores', 'Mapa territorial', 'Agenda']
        : profile.role === 'admin' ? [...basic, ...admin] : basic;
    if (!requested || !allowed.includes(requested)) {
      navigate(sectionRoutes[context.platformAdmin ? 'Administração da plataforma' : 'Visão geral'], { replace: true });
    }
  }, [context, loaded, location.pathname, navigate]);
  const user = auth.currentUser;
  if (context && loaded?.access === context && user?.uid === context.uid) return children(user, loaded.profile, context, session.signOut);
  const failure = context && profileFailure?.access === context ? profileFailure : null;
  const displayState: MandatoSessionState = failure ? { ...state, phase: 'unavailable', message: failure.message, access: null }
    : context ? { ...state, phase: 'resolving-access', access: null } : state;
  const hostname = window.location.hostname;
  const homeUrl = hostname === 'login.mandatoprime.com.br' ? 'https://mandatoprime.com.br/'
    : ['localhost', '127.0.0.1'].includes(hostname) ? '/' : 'https://mandato-prime-public.web.app/';
  return <LoginPage state={displayState} homeUrl={homeUrl} onSignIn={session.signIn}
    onRetry={session.retry} onSignOut={session.signOut} />;
}
