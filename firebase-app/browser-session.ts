import { browserSessionPersistence, onAuthStateChanged, setPersistence, signOut, type Auth } from 'firebase/auth';

const tabLock = 'mandato-prime:open-panel';
const startLock = 'mandato-prime:initialize-panel';
const reloadKey = 'mandato-prime:reload-user';

export function isPublicPanelRoute(path: string): boolean {
  return /^\/(?:a|grupo|completar)\//.test(path) ||
    /^\/(?:completar|ativar-mandato|politica-de-privacidade|exclusao-de-dados)\/?$/.test(path);
}

export async function initializeBrowserSession(auth: Auth): Promise<void> {
  await auth.authStateReady();

  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const sameUserReload = navigation?.type === 'reload' &&
    !!auth.currentUser && sessionStorage.getItem(reloadKey) === auth.currentUser.uid;

  if (navigator.locks) {
    // Serialize tab startup so simultaneous first visits cannot adopt a stale session.
    await navigator.locks.request(startLock, async () => {
      const { held } = await navigator.locks.query();
      const openTab = held?.some(({ name }) => name === tabLock);
      if (!openTab && !sameUserReload && auth.currentUser) await signOut(auth);

      let releaseTab!: () => void;
      const holdTab = new Promise<void>((resolve) => { releaseTab = resolve; });
      window.addEventListener('pagehide', releaseTab, { once: true });

      await new Promise<void>((resolve, reject) => {
        void navigator.locks.request(tabLock, { mode: 'shared' }, () => {
          resolve();
          return holdTab;
        }).catch(reject);
      });
    });
  } else {
    // Browsers without Web Locks fall back to the individual tab's Firebase session.
    await setPersistence(auth, browserSessionPersistence);
    if (!sameUserReload && auth.currentUser) await signOut(auth);
  }

  onAuthStateChanged(auth, (user) => {
    if (user) sessionStorage.setItem(reloadKey, user.uid);
    else sessionStorage.removeItem(reloadKey);
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    // A page restored from history must prove it still belongs to an open session.
    sessionStorage.removeItem(reloadKey);
    window.location.reload();
  });
}
