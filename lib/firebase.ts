import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';
import { resolveFirebaseConfig, verifyFirebaseAuthProject } from './firebase-config.mjs';

const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
const { firebaseConfig, useFunctionsEmulator } = resolveFirebaseConfig(import.meta.env, hostname);
export { useFunctionsEmulator };
await verifyFirebaseAuthProject(firebaseConfig);
export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const functions = getFunctions(firebaseApp, 'southamerica-east1');
if (useFunctionsEmulator) connectFunctionsEmulator(functions, '127.0.0.1', 5011);
export const storage = getStorage(firebaseApp);
