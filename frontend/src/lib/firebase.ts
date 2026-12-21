"use client";

import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import {
  indexedDBLocalPersistence,
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type Auth,
} from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, type Functions } from "firebase/functions";

export const FUNCTIONS_REGION =
  process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION || "southamerica-east1";

const useEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true" ||
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
const useFunctionsEmulator = useEmulators || process.env.NEXT_PUBLIC_USE_FUNCTIONS_EMULATOR === "true";

const rawConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || (useEmulators ? "demo-api-key" : ""),
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
    (useEmulators ? "demo-mandato-prime.firebaseapp.com" : ""),
  projectId:
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (useEmulators ? "demo-mandato-prime" : ""),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || (useEmulators ? "1:123456:web:demo" : ""),
};

const REQUIRED_KEYS: Array<keyof typeof rawConfig> = [
  "apiKey",
  "authDomain",
  "projectId",
  "appId",
];

export const missingFirebaseKeys = REQUIRED_KEYS.filter((key) => !rawConfig[key]);
export const isFirebaseConfigured = missingFirebaseKeys.length === 0;

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedFunctions: Functions | null = null;
let emulatorsConnected = false;
let persistenceConfigured = false;

function ensureApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null;
  if (cachedApp) return cachedApp;
  const options: FirebaseOptions = {
    apiKey: rawConfig.apiKey,
    authDomain: rawConfig.authDomain,
    projectId: rawConfig.projectId,
    ...(rawConfig.storageBucket ? { storageBucket: rawConfig.storageBucket } : {}),
    ...(rawConfig.messagingSenderId ? { messagingSenderId: rawConfig.messagingSenderId } : {}),
    appId: rawConfig.appId,
  };
  cachedApp = getApps().length ? getApp() : initializeApp(options);
  return cachedApp;
}

function connectEmulatorsOnce(authInst: Auth, dbInst: Firestore, fnInst: Functions) {
  if (!useFunctionsEmulator || emulatorsConnected || typeof window === "undefined") return;

  if (useEmulators) {
    const authUrl = process.env.NEXT_PUBLIC_AUTH_EMULATOR_URL || "http://127.0.0.1:9099";
    connectAuthEmulator(authInst, authUrl, { disableWarnings: true });
    const [host, port] = (process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
    connectFirestoreEmulator(dbInst, host, Number(port || 8080));
  }

  const [host, legacyPort] = (process.env.NEXT_PUBLIC_FUNCTIONS_EMULATOR_HOST || "127.0.0.1").split(":");
  const port = Number(process.env.NEXT_PUBLIC_FUNCTIONS_EMULATOR_PORT || legacyPort || 5001);
  connectFunctionsEmulator(fnInst, host, port);
  emulatorsConnected = true;
}

export function getFirebaseServices(): {
  configured: boolean;
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
  functions: Functions | null;
  googleProvider: GoogleAuthProvider;
} {
  const googleProvider = new GoogleAuthProvider();
  const app = ensureApp();
  if (!app) {
    return {
      configured: false,
      app: null,
      auth: null,
      db: null,
      functions: null,
      googleProvider,
    };
  }

  if (!cachedAuth) cachedAuth = getAuth(app);
  if (!cachedDb) {
    const dbId = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;
    cachedDb = dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
  if (!cachedFunctions) cachedFunctions = getFunctions(app, FUNCTIONS_REGION);

  if (typeof window !== "undefined") {
    if (!persistenceConfigured) {
      persistenceConfigured = true;
      void setPersistence(cachedAuth, indexedDBLocalPersistence).then(async () => {
        if (!("serviceWorker" in navigator)) return;
        const params = new URLSearchParams({ key: rawConfig.apiKey, project: rawConfig.projectId, app: rawConfig.appId });
        if (useEmulators) params.set("emulator", process.env.NEXT_PUBLIC_AUTH_EMULATOR_URL || "http://127.0.0.1:9099");
        await navigator.serviceWorker.register("/budget-session.js?" + params);
      }).catch(() => {
        // Ignore persistence restriction in private browsing
      });
    }
    connectEmulatorsOnce(cachedAuth, cachedDb, cachedFunctions);
  }

  return {
    configured: true,
    app,
    auth: cachedAuth,
    db: cachedDb,
    functions: cachedFunctions,
    googleProvider,
  };
}

export const firebaseEnvironment = {
  configured: isFirebaseConfigured,
  missingKeys: missingFirebaseKeys,
  region: FUNCTIONS_REGION,
  usingEmulators: useEmulators,
  iamAdminEnabled: process.env.NEXT_PUBLIC_ENABLE_IAM_ADMIN === "true",
};
