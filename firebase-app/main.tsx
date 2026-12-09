import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import Home from '../app/page';
import { auth } from '../lib/firebase';
import { initializeBrowserSession, isPublicPanelRoute } from './browser-session';
import '../app/globals.css';

const DevPageSnapshotButton = import.meta.env.DEV
  ? React.lazy(async () => {
      const module = await import('../app/dev-page-snapshot-button');
      return { default: module.DevPageSnapshotButton };
    })
  : null;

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

const root = createRoot(document.getElementById('root')!);

async function startPanel() {
  if (!isPublicPanelRoute(window.location.pathname)) await initializeBrowserSession(auth);
  root.render(
    <React.StrictMode>
      <AppErrorBoundary>
        <BrowserRouter>
          <Home />
          {DevPageSnapshotButton && (
            <React.Suspense fallback={null}>
              <DevPageSnapshotButton />
            </React.Suspense>
          )}
        </BrowserRouter>
      </AppErrorBoundary>
    </React.StrictMode>,
  );
}

void startPanel().catch(() => {
  root.render(
    <main className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md rounded-2xl border bg-card p-6">
        <h1 className="text-xl font-bold">Não foi possível iniciar a sessão</h1>
        <p className="mt-3">Verifique se o armazenamento está disponível neste navegador e tente novamente.</p>
        <button className="mt-4 rounded-lg bg-primary px-4 py-2 text-primary-foreground" onClick={() => window.location.reload()}>Tentar novamente</button>
      </div>
    </main>,
  );
});
