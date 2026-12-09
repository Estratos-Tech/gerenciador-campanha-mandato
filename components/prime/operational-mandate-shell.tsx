import { useEffect, useState, type ReactNode } from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ModuleSelector } from './module-selector';
import type { NavigationModule } from '@/lib/prime-navigation';
import { Banknote, CircleGauge, ClipboardCheck, LogOut, Menu, Moon, Settings2, Sun, UsersRound, X } from 'lucide-react';
import { activeMandatoNavigation } from '@/lib/mandato-navigation-v2';

/** Uses the operational sidebar and header while C02 supplies their authorized pages. */
export function OperationalMandateShell({ modules, path, onNavigate, onSignOut, displayName, children }: {
  modules: readonly NavigationModule[];
  path: string;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
  displayName: string;
  children: ReactNode;
}) {
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.systemMode = 'mandate';
    const saved = localStorage.getItem('gc-theme') || localStorage.getItem('ulissis-theme');
    const next = saved === 'dark';
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    return () => { delete document.documentElement.dataset.systemMode; };
  }, []);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('gc-theme', next ? 'dark' : 'light');
  }
  const destination = activeMandatoNavigation(path, modules);
  const activeModule = destination?.module;
  const icons = { office: Settings2, legislative: ClipboardCheck, budget: Banknote, political: UsersRound };
  const Icon = activeModule ? icons[activeModule.id as keyof typeof icons] ?? CircleGauge : CircleGauge;
  function navigate(next: string) {
    onNavigate(next);
    setMobile(false);
  }
  return <div className="mandate-shell mp-theme min-h-screen bg-background text-foreground" data-mp-theme={dark ? 'dark' : 'light'}>
    {mobile && <button aria-label="Fechar menu" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMobile(false)} />}
    <aside className={`campaign-sidebar mandate-sidebar fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-sidebar-border bg-sidebar p-4 transition-transform lg:translate-x-0 ${mobile ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex items-center gap-3 p-2">
        <img src="/mandato-prime/simbolo-v2.png" alt="Mandato Prime" className="size-11 shrink-0 object-contain" />
        <div className="mandate-sidebar-copy"><p className="font-black">Mandato Prime</p><p className="text-xs text-muted-foreground">Gestão de mandato</p></div>
        <Button size="icon-sm" variant="ghost" className="ml-auto lg:hidden" onClick={() => setMobile(false)} aria-label="Fechar menu"><X /></Button>
      </div>
      <nav aria-label={activeModule ? `Menu de ${activeModule.label}` : 'Menu do módulo'} className="mt-6 space-y-1">
        {activeModule?.pages.map(page => <button key={page.path} type="button" onClick={() => navigate(page.path)}
          aria-current={destination?.page.path === page.path ? 'page' : undefined}
          aria-label={page.label}
          className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${destination?.page.path === page.path ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent'}`}>
          <Icon className="size-[18px] shrink-0" />
          <span className="mandate-sidebar-label">{page.label}</span>
        </button>)}
      </nav>
      <div className="mt-auto rounded-2xl border border-sidebar-border p-3">
        <div className="flex items-center gap-3"><Avatar><AvatarFallback>{displayName.trim().slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
          <p className="mandate-sidebar-account-copy min-w-0 truncate text-sm font-bold">{displayName}</p>
          <Button size="icon-sm" variant="ghost" className="mandate-sidebar-exit ml-auto" onClick={onSignOut} aria-label="Sair"><LogOut /></Button>
        </div>
      </div>
    </aside>
    <main className="min-h-screen lg:pl-[72px]">
      <header className="sticky top-0 z-20 flex h-[72px] items-center border-b bg-background/88 px-4 backdrop-blur-xl sm:px-7">
        <Button className="lg:hidden" size="icon" variant="outline" onClick={() => setMobile(true)} aria-label="Abrir menu"><Menu /></Button>
        <div className="ml-2 min-w-0 flex-1 sm:ml-4"><ModuleSelector modules={modules} activeModule={activeModule?.id ?? null} onSelect={navigate} /></div>
        <Button className="ml-2" size="icon" variant="outline" onClick={toggleTheme} aria-label={dark ? 'Tema claro' : 'Tema escuro'}>{dark ? <Sun /> : <Moon />}</Button>
      </header>
      <div className="mx-auto max-w-[1480px] px-4 py-8 sm:px-7 lg:px-9">{children}</div>
    </main>
  </div>;
}
