import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AmendmentsBeneficiariesPage } from '@/app/amendments-beneficiary-profile';
import { AmendmentsTrackingPage } from '@/app/amendments-tracking-page';
import { AlertCenter } from '@/app/alert-center';
import { AmendmentsDashboard } from '@/app/amendments-dashboard';
import { Dashboard, RadialCampaignTree } from '@/app/campaign-overview';
import { campaignGroups, campaignPeople, campaignProfile, campaignSources } from '@/tests/fixtures/biblioteca-2-campaign';
import { PresentationScope } from '@/components/ui/presentation-scope';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/patterns/presentation';
import { Button } from '@/components/ui/button';
import { AppShell, ShellHeader, ShellMain, ShellSidebar } from '@/components/patterns/app-shell';
import { PageHeader, Surface } from '@/components/patterns/presentation';
import '../app/globals.css';
import '../app/biblioteca-2.css';

// Keep synthetic scenarios out of each other's production session cache.
const fixtureScenario = new URLSearchParams(location.search).get('scenario') || 'default';
const fixtureTenantId = `b2-fixture-${fixtureScenario}`;

function Scenarios() {
  const [view, setView] = useState<'tracking' | 'beneficiary' | 'shell' | 'alerts' | 'dashboard' | 'campaign' | 'network' | 'overlays'>('tracking');
  const [dark, setDark] = useState(document.documentElement.classList.contains('dark'));
  function toggleTheme() { document.documentElement.classList.toggle('dark', !dark); setDark(!dark); }
  return <MemoryRouter>{view === 'shell'
    ? <ShellScenario onBack={() => setView('tracking')} onTheme={toggleTheme} />
    : <main className="b2" style={{ padding: 20, background: 'var(--b2-page-surface)' }}>
      <p className="b2-helper">Fluxos reais com transporte fictício em memória. Nenhuma operação chega ao Firebase.</p>
      <nav aria-label="Cenários locais" className="flex flex-wrap gap-3 my-5">
        {([['tracking', 'Acompanhamento'], ['beneficiary', 'Beneficiários'], ['shell', 'Shell'], ['alerts', 'Central de Alertas'], ['dashboard', 'Dashboard'], ['campaign', 'Campanha'], ['network', 'Rede'], ['overlays', 'Formulário longo']] as const).map(([id, label]) => <Button key={id} aria-pressed={view === id} onClick={() => setView(id)}>{label}</Button>)}
        <Button variant="outline" onClick={toggleTheme}>{dark ? 'Tema claro' : 'Tema escuro'}</Button>
      </nav>
      {view === 'tracking' ? <AmendmentsTrackingPage tenantId={fixtureTenantId} />
        : view === 'alerts' ? <AlertCenter tenantId={fixtureTenantId} userId="biblioteca-2-fixture" />
        : view === 'dashboard' ? <AmendmentsDashboard tenantId={fixtureTenantId} defaultName="Parlamentar fictício" cacheUserId="biblioteca-2-fixture" />
        : view === 'campaign' ? <Dashboard people={campaignPeople} sources={campaignSources} groups={campaignGroups} profile={campaignProfile} canCreate={false} onNew={() => {}} />
        : view === 'network' ? <RadialCampaignTree people={campaignPeople} sources={campaignSources} />
        : view === 'overlays' ? <PresentationScope><Dialog><DialogTrigger render={<Button />}>Abrir formulário longo</DialogTrigger><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>Formulário de revisão fictício</DialogTitle></DialogHeader><form onSubmit={event => event.preventDefault()} className="grid gap-4">{Array.from({ length: 15 }, (_, index) => <Field key={index} label={`Campo ${index + 1}`}><Input /></Field>)}<DialogFooter><Button type="submit">Salvar revisão fictícia</Button></DialogFooter></form></DialogContent></Dialog></PresentationScope>
        : <AmendmentsBeneficiariesPage tenantId={fixtureTenantId} />}
    </main>}</MemoryRouter>;
}

function ShellScenario({ onBack, onTheme }: { onBack: () => void; onTheme: () => void }) {
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('Emendas');
  return <AppShell compactSidebar={compact}>
    <ShellSidebar compact={compact} open={open} onOpenChange={setOpen}>
      <div className="p-2 font-bold"><span className={compact ? 'mandate-sidebar-copy' : ''}>Cliente fictício</span></div>
      <nav aria-label="Navegação principal" className="mt-5 grid gap-2">{['Emendas', 'Agenda', 'Alertas'].map(label => <button key={label} aria-label={label} aria-current={active === label ? 'page' : undefined} className="flex items-center gap-3 rounded-xl p-3 text-left" onClick={() => { setActive(label); setOpen(false); }}><span aria-hidden="true">◈</span><span className={compact ? 'mandate-sidebar-label' : ''}>{label}</span></button>)}</nav>
    </ShellSidebar>
    <ShellMain compactSidebar={compact}>
      <ShellHeader><Button className="lg:hidden" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="primary-sidebar">Abrir navegação</Button><Button className="ml-auto" onClick={onTheme}>Alternar tema</Button></ShellHeader>
      <div id="main-content" tabIndex={-1} className="b2 grid gap-5 p-6"><PageHeader title={active} description="Navegação fictícia com os componentes reais do shell." /><Surface><div className="flex flex-wrap gap-3"><Button onClick={() => setCompact(!compact)}>{compact ? 'Mostrar Campanha' : 'Mostrar Mandato'}</Button><Button variant="outline" onClick={onBack}>Voltar aos cenários</Button></div></Surface></div>
    </ShellMain>
  </AppShell>;
}

const root = createRoot(document.getElementById('root')!);
root.render(<Scenarios />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
