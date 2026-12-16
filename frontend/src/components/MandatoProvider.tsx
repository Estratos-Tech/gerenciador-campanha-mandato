"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Sparkles, X } from "lucide-react";
import Link from "next/link";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { getFirebaseServices, isFirebaseConfigured } from "@/lib/firebase";
import {
  BackendCallableError,
  callCallable,
  generateOperationId,
  mapReasonToPtBr,
  mapFirebaseAuthErrorToPtBr,
} from "@/lib/backend/callables";

export type ShellScenario =
  | "real"
  | "admin"
  | "leitura"
  | "duas_areas"
  | "carregando"
  | "revogado"
  | "expirada"
  | "sem_paginas";

export type FiscalYear = "2024" | "2025" | "2026";

export interface MandatoAccessContextDto {
  version: 1;
  uid: string;
  linkedTenantId: string | null;
  platformAdmin: boolean;
  legacy: { role: "admin" | "leader"; accessScope: "full" | "territory_agenda" };
  capabilities: Array<"workspace.enter" | "platform.enter">;
  workspace: {
    tenantId: string;
    systemMode: "campaign" | "mandate";
    authorizationMode?: "legacy" | "c02-v2";
  } | null;
}

export interface NavigationContextDto {
  version: 2;
  tenantId: string;
  policyRevision: number;
  memberRevision: number;
  destinationIds: string[];
  effectivePermissionIds: string[];
}

export interface SessionAccessError {
  code: string;
  reason: string | null;
  message: string;
  isUncertain?: boolean;
  source?: "access" | "navigation";
}

interface ToastItem {
  id: string;
  message: string;
  variant?: "success" | "warning" | "info";
}

interface MandatoContextValue {
  darkMode: boolean;
  toggleDarkMode: () => void;
  setDarkMode: (val: boolean) => void;
  fiscalYear: FiscalYear;
  setFiscalYear: (y: FiscalYear) => void;
  scenario: ShellScenario;
  setScenario: (sc: ShellScenario) => void;
  showToast: (message: string, variant?: "success" | "warning" | "info") => void;
  aiDrawerOpen: boolean;
  setAiDrawerOpen: (open: boolean) => void;
  pdfPreviewOpen: boolean;
  setPdfPreviewOpen: (open: boolean) => void;
  catalogOpen: boolean;
  setCatalogOpen: (open: boolean) => void;
  selectedOrganKey: string;
  setSelectedOrganKey: (key: string) => void;
  snapshotTimestamp: number;
  refreshSnapshot: () => void;
  // Real Auth + C01 + C02 v2 state
  firebaseConfigured: boolean;
  user: User | null;
  authReady: boolean;
  accessLoading: boolean;
  accessContext: MandatoAccessContextDto | null;
  navigationContext: NavigationContextDto | null;
  accessError: SessionAccessError | null;
  sessionRevoked: boolean;
  supportToken: string | null;
  setSupportToken: (token: string | null, expiresAt?: string) => void;
  signInWithGoogle: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (email: string, password: string, options?: { sendVerification?: boolean }) => Promise<User | null>;
  sendVerification: () => Promise<void>;
  reloadCurrentUser: () => Promise<User | null>;
  refreshSessionContext: (tenantIdOverride?: string) => Promise<MandatoAccessContextDto | null>;
  markSessionRevoked: (reason?: string) => void;
  logOut: () => Promise<void>;
  hasDestination: (destinationId: string) => boolean;
  hasPermission: (permissionId: string) => boolean;
}

const MandatoContext = createContext<MandatoContextValue | undefined>(undefined);

export function useMandato() {
  const ctx = useContext(MandatoContext);
  if (!ctx) {
    throw new Error("useMandato deve ser usado dentro de MandatoProvider");
  }
  return ctx;
}

export function MandatoProvider({ children }: { children: React.ReactNode }) {
  const [darkMode, setDarkModeState] = useState(false);
  const [fiscalYear, setFiscalYear] = useState<FiscalYear>("2026");
  const [scenario, setScenario] = useState<ShellScenario>("real");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [selectedOrganKey, setSelectedOrganKey] = useState<string>("all");
  const [snapshotTimestamp, setSnapshotTimestamp] = useState<number>(() => Date.now());

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessContext, setAccessContext] = useState<MandatoAccessContextDto | null>(null);
  const [navigationContext, setNavigationContext] = useState<NavigationContextDto | null>(null);
  const [accessError, setAccessError] = useState<SessionAccessError | null>(null);
  const [sessionRevoked, setSessionRevoked] = useState(false);
  const [supportSession, setSupportSession] = useState<{ token: string; expiresAt: number } | null>(null);
  const setSupportToken = useCallback((token: string | null, expiresAt?: string) => {
    const expiration = Date.parse(expiresAt ?? "");
    setSupportSession(token && expiration > Date.now() ? { token, expiresAt: expiration } : null);
  }, []);
  const supportToken = supportSession?.token ?? null;
  useEffect(() => {
    if (!supportSession) return;
    const timer = setTimeout(() => setSupportSession(null), Math.max(0, supportSession.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [supportSession]);

  const refreshSnapshot = useCallback(() => {
    setSnapshotTimestamp(Date.now());
  }, []);

  const handleSetFiscalYear = useCallback((year: FiscalYear) => {
    setFiscalYear(year);
    setSelectedOrganKey("all");
  }, []);

  const showToast = useCallback(
    (message: string, variant: "success" | "warning" | "info" = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const accessGeneration = useRef(0);
  const confirmedAccess = useRef<MandatoAccessContextDto | null>(null);
  const resetAccess = useCallback(() => {
    confirmedAccess.current = null;
    setAccessContext(null);
    setNavigationContext(null);
    setSupportToken(null);
  }, []);
  const clearAuthorizedState = useCallback(() => {
    accessGeneration.current++;
    resetAccess();
  }, [resetAccess]);

  const refreshSessionContext = useCallback(
    async (tenantIdOverride?: string): Promise<MandatoAccessContextDto | null> => {
      const services = getFirebaseServices();
      const currentUser = services.auth?.currentUser ?? null;
      if (!currentUser) {
        clearAuthorizedState();
        setAccessLoading(false);
        setAccessError(null);
        return null;
      }

      const previous = confirmedAccess.current;
      let keepWorkspace = Boolean(
        previous?.uid === currentUser.uid &&
        previous.workspace?.authorizationMode === "c02-v2" &&
        previous.capabilities.includes("workspace.enter") &&
        (tenantIdOverride === undefined || tenantIdOverride === previous.workspace.tenantId),
      );
      if (!keepWorkspace) resetAccess();

      const generation = ++accessGeneration.current;
      const isCurrent = () => generation === accessGeneration.current &&
        services.auth?.currentUser?.uid === currentUser.uid;
      let source: SessionAccessError["source"] = "access";
      setAccessLoading(!keepWorkspace);
      setAccessError(null);
      setSessionRevoked(false);

      try {
        const payload = tenantIdOverride ? { tenantId: tenantIdOverride } : {};
        const ctx = await callCallable<typeof payload, MandatoAccessContextDto>("getMandatoAccess", payload);
        if (!isCurrent()) return null;
        if (ctx?.version !== 1 || ctx.uid !== currentUser.uid ||
            typeof ctx.platformAdmin !== "boolean" || !Array.isArray(ctx.capabilities)) {
          throw new BackendCallableError("failed-precondition", "Contexto de acesso incompatível.", "INVALID_REQUEST");
        }

        if (keepWorkspace && (
          previous?.workspace?.tenantId !== ctx.workspace?.tenantId ||
          previous?.workspace?.authorizationMode !== ctx.workspace?.authorizationMode ||
          previous?.workspace?.systemMode !== ctx.workspace?.systemMode ||
          previous?.linkedTenantId !== ctx.linkedTenantId ||
          previous?.platformAdmin !== ctx.platformAdmin ||
          ctx.capabilities.length !== previous?.capabilities.length ||
          !previous?.capabilities.every(capability => ctx.capabilities.includes(capability))
        )) {
          keepWorkspace = false;
          resetAccess();
          setAccessLoading(true);
        }

        let nav: NavigationContextDto | null = null;
        if (ctx.workspace?.authorizationMode === "c02-v2" && ctx.capabilities.includes("workspace.enter")) {
          source = "navigation";
          nav = await callCallable<{ version: 2; action: "getNavigationContext" }, NavigationContextDto>(
            "mandatoTeam",
            { version: 2, action: "getNavigationContext" },
          );
          if (!isCurrent()) return null;
          if (nav?.version !== 2 || nav.tenantId !== ctx.workspace.tenantId ||
              !Number.isSafeInteger(nav.policyRevision) || !Number.isSafeInteger(nav.memberRevision) ||
              !Array.isArray(nav.destinationIds) || !Array.isArray(nav.effectivePermissionIds)) {
            throw new BackendCallableError("failed-precondition", "Contexto de navegação incompatível.");
          }
        }

        confirmedAccess.current = ctx;
        setAccessContext(ctx);
        setNavigationContext(nav);
        return ctx;
      } catch (err) {
        if (!isCurrent()) return null;
        const normalized = err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao verificar o acesso.");
        const expired = normalized.code === "unauthenticated" || normalized.reason === "AUTH_REQUIRED";
        const denied = normalized.code === "permission-denied" ||
          ["ACTION_FORBIDDEN", "PROFILE_UNAVAILABLE", "TENANT_UNAVAILABLE"].includes(normalized.reason ?? "");
        if (keepWorkspace && !expired && !denied &&
            (!normalized.reason || normalized.reason === "DEPENDENCY_UNAVAILABLE") &&
            ["unavailable", "deadline-exceeded", "resource-exhausted"].includes(normalized.code)) {
          showToast("Não foi possível atualizar seu acesso. Tente novamente.", "warning");
          return null;
        }

        resetAccess();
        setSessionRevoked(denied);
        setAccessError({
          source,
          code: expired ? "unauthenticated" : denied ? "permission-denied" : normalized.code,
          reason: normalized.reason,
          message: mapReasonToPtBr(normalized.reason,
            ["internal", "unknown"].includes(normalized.code)
              ? "O serviço de acesso não concluiu a verificação. Tente novamente."
              : normalized.message),
          isUncertain: normalized.isUncertain,
        });
        return null;
      } finally {
        if (isCurrent()) setAccessLoading(false);
      }
    },
    [clearAuthorizedState, resetAccess, showToast],
  );

  const markSessionRevoked = useCallback(
    (reason?: string) => {
      clearAuthorizedState();
      setAccessLoading(false);
      setSessionRevoked(true);
      setAccessError({
        code: "permission-denied",
        reason: reason ?? "ACTION_FORBIDDEN",
        message: "Seu acesso foi revogado ou a sessão foi encerrada no servidor.",
      });
    },
    [clearAuthorizedState],
  );

  useEffect(() => {
    const services = getFirebaseServices();
    if (!services.configured || !services.auth) {
      setUser(null);
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(services.auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void refreshSessionContext();
      } else {
        clearAuthorizedState();
        setAccessLoading(false);
        setAccessError(null);
        setSessionRevoked(false);
      }
    });
    return () => {
      unsubscribe();
      accessGeneration.current++;
    };
  }, [clearAuthorizedState, refreshSessionContext]);

  const signInWithGoogle = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services.configured || !services.auth) {
      showToast("Firebase Web SDK não configurado neste ambiente.", "warning");
      return null;
    }
    try {
      const cred = await signInWithPopup(services.auth, services.googleProvider);
      await refreshSessionContext();
      showToast("Autenticado via Google (Firebase Auth).", "success");
      return cred.user;
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Erro ao autenticar com Google.";
      if (!msg.includes("popup-closed-by-user")) {
        showToast("Falha na autenticação Google. Verifique pop-ups ou configuração Auth.", "warning");
      }
      return null;
    }
  }, [refreshSessionContext, showToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const services = getFirebaseServices();
      if (!services.configured || !services.auth) {
        throw new Error("Firebase Web SDK não configurado neste ambiente.");
      }
      const cred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
      await reload(cred.user);
      setUser(services.auth.currentUser);
      await refreshSessionContext();
      return services.auth.currentUser;
    },
    [refreshSessionContext],
  );

  const verificationOperation = useRef<{uid:string;email:string|null;payload:Record<string,unknown>}|null>(null);
  const requestVerificationEmail = useCallback(async (current: User) => {
    const pending=verificationOperation.current?.uid===current.uid&&verificationOperation.current.email===current.email?verificationOperation.current:null;
    const invitationToken=new URLSearchParams(window.location.hash.slice(1)).get('convite');
    const payload=pending?.payload??{version:1,action:'sendVerification',operationId:generateOperationId(),origin:window.location.origin,
      ...(window.location.pathname==='/meu-perfil'?{returnPath:'/meu-perfil'}:{}),
      ...(invitationToken?{invitationToken}:{})};
    verificationOperation.current={uid:current.uid,email:current.email,payload};
    type Receipt={status:string;deliveryState?:string;alreadyVerified?:boolean};
    let result: Receipt|undefined;
    if(pending)result=await callCallable('mandatoAccountEmail',{version:1,action:'inspectOperation',operationId:payload.operationId});
    if(!result||result.status==='unknown')result=await callCallable('mandatoAccountEmail',payload);
    if(result?.alreadyVerified||result?.deliveryState==='accepted'){verificationOperation.current=null;return;}
    if(result?.deliveryState==='failed'){
      verificationOperation.current=null;
      throw new Error('O e-mail de verificação não foi enviado. Confira a configuração do remetente e tente novamente.');
    }
    throw new Error('O resultado do envio da verificação é incerto. Tente consultar novamente antes de reenviar.');
  },[]);

  const registerWithEmail = useCallback(
    async (email: string, password: string, options?: { sendVerification?: boolean }) => {
      const services = getFirebaseServices();
      if (!services.configured || !services.auth) {
        throw new Error("Firebase Web SDK não configurado neste ambiente.");
      }
      const cred = await createUserWithEmailAndPassword(services.auth, email.trim().normalize("NFC").toLowerCase(), password);
      setUser(services.auth.currentUser);
      if (options?.sendVerification !== false) {
        try {
          await requestVerificationEmail(cred.user);
        } catch (error) {
          throw new Error(`A conta foi criada, mas o envio do e-mail de verificação não foi confirmado. ${mapFirebaseAuthErrorToPtBr(error)}`);
        }
      }
      return cred.user;
    },
    [requestVerificationEmail],
  );

  const sendVerification = useCallback(async () => {
    const services = getFirebaseServices();
    const current = services.auth?.currentUser;
    if (!current) throw new Error("Nenhuma conta autenticada.");
    await requestVerificationEmail(current);
  }, [requestVerificationEmail]);

  const reloadCurrentUser = useCallback(async () => {
    const services = getFirebaseServices();
    const current = services.auth?.currentUser;
    if (!current) return null;
    await reload(current);
    // Força a renovação do JWT para que `email_verified: true` chegue às Callables imediatamente
    await current.getIdToken(true);
    const refreshed = services.auth?.currentUser ?? current;
    setUser(refreshed);
    await refreshSessionContext();
    return refreshed;
  }, [refreshSessionContext]);

  const logOut = useCallback(async () => {
    verificationOperation.current=null;
    const services = getFirebaseServices();
    clearAuthorizedState();
    if (services.auth) {
      await signOut(services.auth);
    }
    setAccessError(null);
    setSessionRevoked(false);
    showToast("Sessão encerrada com segurança.", "info");
  }, [clearAuthorizedState, showToast]);

  const hasDestination = useCallback(
    (destinationId: string) => {
      if (!accessContext) return false;
      if (accessContext.workspace?.authorizationMode === "c02-v2") {
        return Boolean(navigationContext?.destinationIds.includes(destinationId));
      }
      return false;
    },
    [accessContext, navigationContext],
  );

  const hasPermission = useCallback(
    (permissionId: string) => {
      if (!accessContext) return false;
      if (accessContext.workspace?.authorizationMode === "c02-v2") {
        return Boolean(navigationContext?.effectivePermissionIds.includes(permissionId));
      }
      return false;
    },
    [accessContext, navigationContext],
  );

  useEffect(() => {
    const saved = window.localStorage.getItem("mp-theme");
    if (saved === "dark") {
      document.documentElement.classList.add("dark");
      setDarkModeState(true);
    }
  }, []);

  const setDarkMode = useCallback((val: boolean) => {
    setDarkModeState(val);
    if (val) {
      document.documentElement.classList.add("dark");
      window.localStorage.setItem("mp-theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      window.localStorage.setItem("mp-theme", "light");
    }
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode(!darkMode);
  }, [darkMode, setDarkMode]);

  return (
    <MandatoContext.Provider
      value={{
        darkMode,
        toggleDarkMode,
        setDarkMode,
        fiscalYear,
        setFiscalYear: handleSetFiscalYear,
        scenario,
        setScenario,
        showToast,
        aiDrawerOpen,
        setAiDrawerOpen,
        pdfPreviewOpen,
        setPdfPreviewOpen,
        catalogOpen,
        setCatalogOpen,
        selectedOrganKey,
        setSelectedOrganKey,
        snapshotTimestamp,
        refreshSnapshot,
        firebaseConfigured: isFirebaseConfigured,
        user,
        authReady,
        accessLoading,
        accessContext,
        navigationContext,
        accessError,
        sessionRevoked,
        supportToken,
        setSupportToken,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendVerification,
        reloadCurrentUser,
        refreshSessionContext,
        markSessionRevoked,
        logOut,
        hasDestination,
        hasPermission,
      }}
    >
      {children}

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-5 left-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-md bg-light-surface/95 dialog-surface backdrop-blur-xl shadow-soft-premium atomic-border text-body-sm text-light-on-surface dark:text-dark-on-surface"
          >
            {t.variant === "success" && (
              <CheckCircle2 className="w-4 h-4 text-light-secondary dark:text-dark-secondary shrink-0" />
            )}
            {t.variant === "warning" && (
              <AlertTriangle className="w-4 h-4 text-light-tertiary dark:text-dark-tertiary shrink-0" />
            )}
            {(!t.variant || t.variant === "info") && (
              <Info className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              aria-label="Fechar aviso"
              className="text-light-outline hover:text-light-on-surface dark:hover:text-dark-on-surface"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Quick Coach / Chat Entry Drawer */}
      {aiDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs">
          <div className="w-full max-w-md h-full bg-light-surface/95 dialog-surface backdrop-blur-2xl border-l border-light-outline-variant dark:border-dark-outline-variant shadow-soft-premium flex flex-col p-5 gap-4">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-md prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-headline text-title-md">Assistentes Oficiais</h2>
                  <p className="text-label-sm text-light-outline">
                    Consultas auditáveis com rastreio de evidências
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(false)}
                aria-label="Fechar painel"
                className="w-8 h-8 rounded flex items-center justify-center hover:bg-light-surface-variant"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-body-sm">
              <Link
                href="/emendas/assistente"
                onClick={() => setAiDrawerOpen(false)}
                className="p-4 rounded-md bg-light-primary-container/50 dark:bg-dark-primary-container/40 atomic-border hover:border-light-primary flex flex-col gap-1"
              >
                <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
                  Assistente Factual de Emendas
                </span>
                <span className="text-light-on-surface-variant">
                  Consulte emendas, valores e alertas com exibição de todas as evidências.
                </span>
              </Link>
              <Link
                href="/ai-mandato-coach"
                onClick={() => setAiDrawerOpen(false)}
                className="p-4 rounded-md bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 atomic-border hover:border-light-primary flex flex-col gap-1"
              >
                <span className="font-headline text-title-md">
                  AI Mandato Coach
                </span>
                <span className="text-light-on-surface-variant">
                  Briefing executivo guiado por exercício, UF/município e foco via Callable mandatoCoach.
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </MandatoContext.Provider>
  );
}
