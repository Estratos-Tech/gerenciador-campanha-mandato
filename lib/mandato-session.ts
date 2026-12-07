import type { MandatoAccessContext } from './mandato-access-contract';

export type SessionPhase = 'restoring-session' | 'signed-out' | 'signing-in' | 'resolving-access' | 'ready-workspace' | 'ready-platform' | 'blocked' | 'unavailable';
export interface MandatoSessionState {
  phase: SessionPhase;
  uid: string | null;
  access: MandatoAccessContext | null;
  message: string;
}
export interface SessionDependencies {
  observe: (listener: (user: { uid: string } | null) => void, error: () => void) => () => void;
  authenticate: (email: string, password: string) => Promise<unknown>;
  resolve: () => Promise<unknown>;
  signOut: () => Promise<void>;
}

const reasons: Record<string, string> = {
  AUTH_REQUIRED: 'Sua sessão expirou. Saia e entre novamente.',
  INVALID_REQUEST: 'Não foi possível validar esta solicitação de acesso. Contate a administração.',
  PROFILE_UNAVAILABLE: 'Seu acesso ainda não está liberado. Contate a administração do gabinete.',
  PROFILE_UNSUPPORTED: 'Seu perfil precisa ser revisado pela administração do gabinete.',
  TENANT_UNBOUND: 'Sua conta precisa ser vinculada a um gabinete. Contate a administração.',
  TENANT_FORBIDDEN: 'O acesso a este gabinete não está autorizado.',
  TENANT_UNAVAILABLE: 'O gabinete está indisponível para acesso. Contate a administração.',
};
const unavailable = 'Não foi possível verificar seu acesso agora. Tente novamente em instantes.';

/** Validate the transport before opening the shell; this is never an operational grant. */
export function validateMandatoAccess(value: unknown, uid: string): MandatoAccessContext | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as MandatoAccessContext;
  const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
  if (data.version !== 1 || data.uid !== uid || typeof data.platformAdmin !== 'boolean' ||
    !(data.linkedTenantId === null || id(data.linkedTenantId)) ||
    !data.legacy || !['admin', 'leader'].includes(data.legacy.role) ||
    !['full', 'territory_agenda'].includes(data.legacy.accessScope) ||
    !Array.isArray(data.capabilities) || !data.capabilities.length ||
    data.capabilities.some(c => !['workspace.enter', 'platform.enter'].includes(c)) ||
    new Set(data.capabilities).size !== data.capabilities.length) return null;
  const workspace = data.capabilities.includes('workspace.enter');
  const platform = data.capabilities.includes('platform.enter');
  if (workspace !== (data.workspace !== null)) return null;
  if (workspace && (!data.workspace || !id(data.workspace.tenantId) || !['campaign', 'mandate'].includes(data.workspace.systemMode))) return null;
  if (!data.platformAdmin && data.workspace?.systemMode === 'mandate' &&
    data.workspace.authorizationMode !== 'legacy' && data.workspace.authorizationMode !== 'c02-v2') return null;
  if (data.platformAdmin) {
    if (!platform || data.legacy.role !== 'admin' || data.legacy.accessScope !== 'full') return null;
  } else if (platform || !workspace || !data.linkedTenantId || data.linkedTenantId !== data.workspace?.tenantId) return null;
  return data;
}

export function usesMandatoV2Workspace(access: MandatoAccessContext) {
  return !access.platformAdmin && access.workspace?.systemMode === 'mandate' &&
    access.workspace.authorizationMode === 'c02-v2';
}

/** Memory-only session state. Every async result is tied to its generation and UID. */
export function createMandatoSession(deps: SessionDependencies) {
  let state: MandatoSessionState = { phase: 'restoring-session', uid: null, access: null, message: '' };
  let generation = 0;
  let stop: (() => void) | undefined;
  let running = false;
  const listeners = new Set<() => void>();
  const publish = (next: MandatoSessionState) => { state = next; listeners.forEach(fn => fn()); };
  const update = (phase: SessionPhase, uid: string | null, message = '', access: MandatoAccessContext | null = null) => publish({ phase, uid, message, access });
  async function resolve(uid: string) {
    const current = ++generation;
    update('resolving-access', uid);
    try {
      const raw = await deps.resolve();
      if (!running || current !== generation || uid !== state.uid) return;
      const access = validateMandatoAccess(raw, uid);
      if (!access) return update('unavailable', uid, unavailable);
      update(access.capabilities.includes('platform.enter') ? 'ready-platform' : 'ready-workspace', uid, '', access);
    } catch (error) {
      if (!running || current !== generation || uid !== state.uid) return;
      const e = error as { code?: string; details?: { reason?: string } };
      const code = e?.code?.replace(/^functions\//, '');
      const reason = e?.details?.reason;
      const validCodes: Record<string, string> = { AUTH_REQUIRED: 'unauthenticated', INVALID_REQUEST: 'invalid-argument', PROFILE_UNAVAILABLE: 'permission-denied', PROFILE_UNSUPPORTED: 'permission-denied', TENANT_UNBOUND: 'failed-precondition', TENANT_FORBIDDEN: 'permission-denied', TENANT_UNAVAILABLE: 'failed-precondition' };
      if (reason && validCodes[reason] === code) update('blocked', uid, reasons[reason]);
      else update('unavailable', uid, unavailable);
    }
  }
  return {
    getSnapshot: () => state,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    start() {
      if (running) return;
      running = true;
      update('restoring-session', null);
      stop = deps.observe(user => {
        if (!running) return;
        ++generation;
        if (user) void resolve(user.uid);
        else update('signed-out', null);
      }, () => { if (running) { ++generation; update('unavailable', null, unavailable); } });
    },
    stop() { running = false; ++generation; stop?.(); stop = undefined; },
    async signIn(email: string, password: string) {
      if (!running || !['signed-out'].includes(state.phase)) return;
      const current = ++generation;
      update('signing-in', null);
      try { await deps.authenticate(email.trim(), password); }
      catch (error) {
        if (!running || current !== generation) return;
        const code = (error as { code?: string })?.code;
        const message = code === 'auth/network-request-failed'
          ? 'Não foi possível conectar. Confira sua conexão e tente novamente.'
          : code === 'auth/too-many-requests'
            ? 'Muitas tentativas de acesso. Aguarde um pouco e tente novamente.'
            : 'Não foi possível entrar. Confira seu e-mail e sua senha.';
        update('signed-out', null, message);
      }
    },
    retry() {
      if (['unavailable', 'ready-workspace', 'ready-platform'].includes(state.phase) && state.uid) void resolve(state.uid);
    },
    async signOut() {
      const current = ++generation;
      update('resolving-access', null, 'Encerrando sua sessão…');
      try { await deps.signOut(); if (running && current === generation) update('signed-out', null); }
      catch { if (running && current === generation) update('unavailable', null, 'Não foi possível encerrar sua sessão. Tente sair novamente.'); }
    },
  };
}
export type MandatoSession = ReturnType<typeof createMandatoSession>;
