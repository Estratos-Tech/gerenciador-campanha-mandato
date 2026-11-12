import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import Home from '../app/page';
import '../app/globals.css';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
          <section className="w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-xl">
            <p className="eyebrow">Falha temporária</p>
            <h1 className="mt-3 text-2xl font-black">
              Não foi possível carregar o painel
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Atualize a página para tentar novamente. Se continuar, informe a
              equipe responsável.
            </p>
            <button
              className="mt-6 rounded-xl bg-primary px-5 py-3 font-bold text-primary-foreground"
              onClick={() => window.location.reload()}
            >
              Atualizar página
            </button>
          </section>
        </main>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <Home />
      </BrowserRouter>
    </AppErrorBoundary>
  </React.StrictMode>,
);
