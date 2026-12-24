"use client";
import { SpatialButton } from "@/design-system";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Ocorreu um erro inesperado na aplicação.",
    };
  }

  override componentDidCatch(error: Error) {
    console.error("ErrorBoundary caught error:", error);
  }

  override render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.operationType) {
          friendly = `Falha de permissão ou validação no Firestore (${parsed.operationType} em ${parsed.path || "coleção"}). Verifique sua sessão e tente novamente.`;
        }
      } catch {
        // Not JSON
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg bg-light-surface dialog-surface p-6 shadow-soft-premium atomic-border flex flex-col items-center text-center gap-4">
            <span className="w-12 h-12 rounded-full bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </span>
            <h2 className="font-headline text-headline-md">Algo precisa de atenção</h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {friendly}
            </p>
            <SpatialButton variant="primary"
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              <RotateCcw className="w-4 h-4" />
              Tentar novamente
            </SpatialButton>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
