/** Local diagnostic evidence only; never proof of delivery or an authorization source. */
export type VerificationAttempt = {
  id: string; startedAt: string; durationMs?: number;
  status: 'requesting' | 'accepted' | 'failed'; code?: string;
};
const key = 'mp-email-verification-diagnostics-v1';
const changed = 'mp-email-verification-diagnostics-changed';
let attempts: VerificationAttempt[] = [];
let initialized = false;
function initialize() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) || '[]');
    if (Array.isArray(saved)) attempts = saved.slice(-20).filter(item =>
      item && typeof item.id === 'string' && /^[a-f0-9-]{36}$/.test(item.id) &&
      typeof item.startedAt === 'string' && Number.isFinite(Date.parse(item.startedAt)) &&
      ['requesting','accepted','failed'].includes(item.status)
    ).map(item => ({ id: item.id, startedAt: item.startedAt, status: item.status,
      ...(Number.isFinite(item.durationMs) ? { durationMs: item.durationMs } : {}),
      ...(typeof item.code === 'string' && /^auth\/[a-z-]+$/.test(item.code) ? { code: item.code } : {}),
    }));
  } catch { /* Storage may be disabled. In-memory diagnostics remain available. */ }
}
export function readVerificationAttempts() { initialize(); return attempts; }
export function observeVerificationAttempts(listener: () => void) {
  window.addEventListener(changed, listener);
  return () => window.removeEventListener(changed, listener);
}
export function recordVerificationAttempt(attempt: VerificationAttempt) {
  initialize();
  attempts = [...attempts.filter(item => item.id !== attempt.id), attempt].slice(-20);
  try { sessionStorage.setItem(key, JSON.stringify(attempts)); } catch { /* Best effort only. */ }
  console.info('[email-verification]', attempt);
  window.dispatchEvent(new Event(changed));
}
