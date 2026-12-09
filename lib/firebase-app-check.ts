import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { firebaseApp, useFunctionsEmulator } from './firebase';

let appCheckReady = false;

/** Initialize the browser provider once before calling App Check protected Functions. */
export function ensureAppCheck() {
  if (appCheckReady) return;
  const siteKey = import.meta.env.VITE_APP_CHECK_SITE_KEY;
  if (!siteKey && !useFunctionsEmulator) {
    throw new Error('App Check não configurado para este ambiente.');
  }
  if (siteKey) {
    initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }
  appCheckReady = true;
}
