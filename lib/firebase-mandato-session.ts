import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from './firebase';
import { ensureAppCheck } from './firebase-app-check';
import { resolveAccessWithActivation } from './mandato-login-recovery.mjs';
import { createMandatoSession } from './mandato-session';
import type { MandatoAccessRequest, MandatoAccessContext } from './mandato-access-contract';

export function createFirebaseMandatoSession() {
  return createMandatoSession({
    observe: (listener, error) => onAuthStateChanged(auth, listener, error),
    authenticate: (email, password) => signInWithEmailAndPassword(auth, email, password),
    resolve: () => resolveAccessWithActivation({
      readAccess: async () => (await httpsCallable<MandatoAccessRequest, MandatoAccessContext>(functions, 'getMandatoAccess')({})).data,
      currentUser: () => auth.currentUser,
      resumeActivation: async () => {
        ensureAppCheck();
        await httpsCallable(functions, 'mandatoDeploymentActivation')({ version: 1, action: 'resume', operationId: crypto.randomUUID() });
      },
    }),
    signOut: () => signOut(auth),
  });
}
