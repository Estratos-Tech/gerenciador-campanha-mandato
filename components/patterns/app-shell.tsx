import { useSyncExternalStore, type ReactNode } from 'react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import '@/app/biblioteca-2.css';

/** Presentation only: the authenticated caller owns routes, menus and actions. */
export function AppShell({ compactSidebar = false, children }: { compactSidebar?: boolean; children: ReactNode }) {
  return <div className={`b2-shell min-h-screen bg-background text-foreground ${compactSidebar ? 'mandate-shell' : ''}`}><a className="b2-skip-link" href="#main-content">Ir para o conteúdo</a>{children}</div>;
}

function subscribeMobile(listener: () => void) {
  const query = window.matchMedia('(max-width: 1023px)');
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

export function ShellSidebar({ compact = false, open, onOpenChange, children }: { compact?: boolean; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const mobile = useSyncExternalStore(subscribeMobile, () => window.matchMedia('(max-width: 1023px)').matches, () => false);
  if (mobile) return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent id="primary-sidebar" side="left" aria-label="Navegação principal" className="b2 b2-shell-chrome campaign-sidebar w-[272px] p-4 sm:max-w-none" finalFocus={() => document.querySelector<HTMLButtonElement>('[aria-controls="primary-sidebar"]')}>{children}</SheetContent></Sheet>;
  return <aside id="primary-sidebar" className={`b2 b2-shell-chrome campaign-sidebar fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-sidebar-border bg-sidebar p-4 transition-transform lg:translate-x-0 ${compact ? 'mandate-sidebar' : ''} ${open ? 'translate-x-0' : '-translate-x-full'}`}>{children}</aside>;
}

export function ShellMain({ compactSidebar = false, children }: { compactSidebar?: boolean; children: ReactNode }) {
  return <main className={`min-h-screen ${compactSidebar ? 'lg:pl-[72px]' : 'lg:pl-[272px]'}`}>{children}</main>;
}

export function ShellHeader({ amendments = false, children }: { amendments?: boolean; children: ReactNode }) {
  return <header className={`b2 b2-shell-chrome sticky top-0 z-20 flex h-[72px] items-center border-b px-4 backdrop-blur-xl sm:px-7 ${amendments ? 'amendments-shell-header' : 'bg-background/88'}`}>{children}</header>;
}
