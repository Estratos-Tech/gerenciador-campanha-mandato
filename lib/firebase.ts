import { initializeApp } from 'firebase/app';
import { getAuth,connectAuthEmulator } from 'firebase/auth';
import { getFirestore,connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions,connectFunctionsEmulator } from 'firebase/functions';
import { getStorage,connectStorageEmulator } from 'firebase/storage';
import { resolveFirebaseConfig, verifyFirebaseAuthProject } from './firebase-config.mjs';

const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
const { firebaseConfig,useEmulators } = resolveFirebaseConfig(import.meta.env, hostname);
export const assistantEmulator=useEmulators;
if(!useEmulators)await verifyFirebaseAuthProject(firebaseConfig);
export const firebaseApp = useEmulators?initializeApp(firebaseConfig,'assistant-local-emulator'):initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const functions = getFunctions(firebaseApp, 'southamerica-east1');
export const storage = getStorage(firebaseApp);
if(useEmulators){
 connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
 connectFirestoreEmulator(db,'127.0.0.1',8180);
 connectFunctionsEmulator(functions,'127.0.0.1',5175);
 connectStorageEmulator(storage,'127.0.0.1',9199);
}
