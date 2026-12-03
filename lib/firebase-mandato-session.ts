import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from './firebase';
import { createMandatoSession } from './mandato-session';
import type { MandatoAccessRequest, MandatoAccessContext } from './mandato-access-contract';

export function createFirebaseMandatoSession() {
  return createMandatoSession({
    observe: (listener, error) => onAuthStateChanged(auth, listener, error),
    authenticate: (email, password) => signInWithEmailAndPassword(auth, email, password),
    resolve: async () => (await httpsCallable<MandatoAccessRequest, MandatoAccessContext>(functions, 'getMandatoAccess')({})).data,
    signOut: () => signOut(auth),
  });
}
