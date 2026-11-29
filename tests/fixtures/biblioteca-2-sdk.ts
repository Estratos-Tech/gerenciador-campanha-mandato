/** Offline page preview only. Production Vite never aliases the Firebase SDK. */
import { campaignGroups, campaignPeople, campaignProfile, campaignSources } from './biblioteca-2-campaign';

const fixtureParameters = new URLSearchParams(location.search);
const parameters = () => fixtureParameters;
const identity = () => ({ ...campaignProfile, role: parameters().get('profile') === 'leader' ? 'leader' : 'admin', platformRole: parameters().get('profile') === 'platform' ? 'platform_admin' : 'tenant_admin', leaderId: 'source-a' });
export const fixtureUser = { uid: campaignProfile.id, email: campaignProfile.email };
export const db = {};
type Reference = { path: string; kind: 'document' | 'collection'; constraints?: unknown[] };
export const collection = (_db: unknown, ...parts: string[]): Reference => ({ path: parts.join('/'), kind: 'collection' });
export const doc = (_db: unknown, ...parts: string[]): Reference => ({ path: parts.join('/'), kind: 'document' });
export const where = (...values: unknown[]) => values;
export const orderBy = (...values: unknown[]) => values;
export const limit = (value: number) => value;
export const query = (reference: Reference, ...constraints: unknown[]): Reference => ({ ...reference, constraints });
export class Timestamp {
  constructor(private milliseconds: number) {}
  static now() { return new Timestamp(Date.now()); }
  static fromDate(value: Date) { return new Timestamp(value.getTime()); }
  toMillis() { return this.milliseconds; }
  toDate() { return new Date(this.milliseconds); }
}
const tenant = () => ({ id: 'b2-fixture', clientName: 'Cliente fictício', personType: 'PF', status: parameters().get('tenant') === 'paused' ? 'paused' : 'active', serviceValue: 0, systemMode: parameters().get('mode') === 'mandate' ? 'mandate' : 'campaign', branding: { displayName: 'Cliente fictício', shortName: 'Cliente fictício', publicTheme: 'generic' } });
const snapshot = (reference: Reference) => {
  const rows: Record<string, unknown[]> = { sources: campaignSources, people: campaignPeople, groups: campaignGroups, users: [identity()] };
  const value = reference.path.startsWith('users/') ? identity() : reference.path.startsWith('tenants/') ? tenant() : undefined;
  return { id: reference.path.split('/').at(-1), exists: () => value !== undefined, data: () => value, docs: reference.kind === 'collection' ? (rows[reference.path] || []).map((row: any) => ({ id: row.id, data: () => row })) : [], empty: !rows[reference.path]?.length };
};
export const getDoc = async (reference: Reference) => snapshot(reference);
export function onSnapshot(reference: Reference, callback: (value: ReturnType<typeof snapshot>) => void) {
  let active = true;
  queueMicrotask(() => { if (active) callback(snapshot(reference)); });
  return () => { active = false; };
}
const unavailable = async () => { throw new Error('Gravação indisponível nesta prévia visual offline.'); };
export const addDoc = unavailable, setDoc = unavailable, updateDoc = unavailable, runTransaction = unavailable;
export const serverTimestamp = () => Timestamp.now();
export const arrayUnion = (...values: unknown[]) => values;
export const writeBatch = () => ({ set: () => {}, update: () => {}, commit: unavailable });
export const EmailAuthProvider = { credential: () => ({}) };
export const signInWithEmailAndPassword = unavailable, reauthenticateWithCredential = unavailable, sendPasswordResetEmail = unavailable;
export const signOut = unavailable;
export function onAuthStateChanged(_auth: unknown, callback: (user: typeof fixtureUser | null) => void) {
  let active = true;
  queueMicrotask(() => { if (active) callback(parameters().get('profile') === 'visitor' ? null : fixtureUser); });
  return () => { active = false; };
}
