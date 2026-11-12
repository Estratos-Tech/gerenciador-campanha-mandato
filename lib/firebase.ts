import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

const localFrontend =
  typeof window !== 'undefined' &&
  ['127.0.0.1', 'localhost', '::1'].includes(window.location.hostname);
const useEmulators =
  import.meta.env.VITE_USE_EMULATORS !== 'false' && (import.meta.env.DEV || localFrontend);
const firebaseConfig = {
  apiKey: 'AIzaSyAm6thIcL_AvfpGuvZu8_2U8oF7jo6iIjY',
  authDomain: 'campanha-ulissis-lima.firebaseapp.com',
  projectId: useEmulators ? 'demo-campanha-local' : 'campanha-ulissis-lima',
  storageBucket: 'campanha-ulissis-lima.firebasestorage.app',
  messagingSenderId: '682289196715',
  appId: '1:682289196715:web:36f8d6f6f5baabafa011ee',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const functions = getFunctions(firebaseApp, 'southamerica-east1');

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}
