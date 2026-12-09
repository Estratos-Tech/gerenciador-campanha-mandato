import { createMandatoSession } from '../../lib/mandato-session';
import type { MandatoAccessContext } from '../../lib/mandato-access-contract';
export const auth: { currentUser: { uid: string } | null } = { currentUser: null };
export const db = {};
export const metrics = { mounted: 0, cleaned: 0, profiles: 0 };
let revision = 0;
const listeners = new Set<() => void>();
export const subscribeMetrics = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getRevision = () => revision;
export const updateMetrics = () => { ++revision; listeners.forEach(fn => fn()); };
export function doc(_db: unknown, _collection: string, uid: string) { return uid; }
export async function getDoc(uid: string) {
  ++metrics.profiles; updateMetrics();
  if (scenario === 'profile-pending') await new Promise(() => {});
  if (scenario === 'profile-unavailable') throw Error('controlled offline profile');
  return { id: uid, exists: () => true, data: () => ({ active: scenario !== 'profile-revoked', role: 'admin', tenantId: scenario === 'platform' ? undefined : 'fixture-office', ...(scenario === 'platform' ? {platformRole:'platform_admin'} : {}) }) };
}
const params = new URLSearchParams(location.search);
const scenario = params.get('scenario') || 'login';
const context = (uid = 'fixture-user', authorizationMode: 'legacy' | 'c02-v2' = 'legacy'): MandatoAccessContext => ({ version: 1, uid, linkedTenantId: 'fixture-office', platformAdmin: false, legacy: { role: 'admin', accessScope: 'full' }, capabilities: ['workspace.enter'], workspace: { tenantId: 'fixture-office', systemMode: 'mandate', authorizationMode } });
let observer: (user: { uid: string } | null) => void = () => {};
let requests = 0;
const pending: Array<(value: unknown) => void> = [];
const codes: Record<string, string> = { AUTH_REQUIRED: 'unauthenticated', INVALID_REQUEST: 'invalid-argument', PROFILE_UNAVAILABLE: 'permission-denied', PROFILE_UNSUPPORTED: 'permission-denied', TENANT_UNBOUND: 'failed-precondition', TENANT_FORBIDDEN: 'permission-denied', TENANT_UNAVAILABLE: 'failed-precondition' };
export const session = createMandatoSession({
  observe(fn) {
    observer = user => { auth.currentUser = user; fn(user); };
    const timer = setTimeout(() => {
      if (scenario !== 'restoring') observer(scenario === 'login' || scenario === 'credentials' || scenario === 'signing-in' ? null : { uid: 'fixture-user' });
    }, 60);
    return () => clearTimeout(timer);
  },
  async authenticate() {
    if (scenario === 'credentials') throw { code: 'auth/invalid-credential' };
    if (scenario === 'signing-in') return new Promise(() => {});
    observer({ uid: 'fixture-user' });
  },
  async resolve() {
    ++requests;
    if (['pending', 'race'].includes(scenario)) return new Promise(resolve => pending.push(resolve));
    await new Promise(resolve => setTimeout(resolve, 120));
    if (codes[scenario]) throw { code: `functions/${codes[scenario]}`, details: { reason: scenario }, message: 'DO NOT EXPOSE' };
    if (scenario === 'unavailable' && requests === 1) throw { code: 'functions/not-found' };
    if (scenario === 'unknown-version') return { ...context(), version: 2 };
    if (scenario === 'mismatched-uid') return context('other-user');
    if (scenario === 'platform') return { ...context(), platformAdmin: true, linkedTenantId: null, workspace: null, capabilities: ['platform.enter'] };
    return context('fixture-user', scenario === 'c02-v2' ? 'c02-v2' : 'legacy');
  },
  async signOut() { observer(null); },
});

export function createFirebaseMandatoSession() { return session; }
export function changeUser(uid: string) { observer({uid}); }
export function finishOld() { pending.shift()?.(context()); }
export function finishNew() { pending.shift()?.(context('other-user')); }
export function requestCount() { return requests; }
