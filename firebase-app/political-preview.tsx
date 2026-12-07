import { PermissionsPreview } from '../app/governance/permissions-preview';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, CalendarDays, Camera, ChevronLeft, ClipboardList, UsersRound } from 'lucide-react';
import '../components/prime/tokens.css';
import { ThemeSwitch } from '../components/prime/auth-template';
import '../app/legacy-preview/preview-utilities.css';
import { PoliticalScreens, type PoliticalScreen } from '../app/political-screens';
import { EventScreens, type EventScreen } from '../app/event-screens';
import './political-preview.css';
import { LegacyPreview } from '../app/legacy-preview';
import { legacyPages, type LegacyPage, type PreviewModule } from '../app/legacy-preview/catalog';

type Page = PoliticalScreen | EventScreen | LegacyPage | 'permissions';
const pages: Array<{ id: Page; label: string; icon: typeof UsersRound }> = [
  { id: 'directory', label: 'Carômetro', icon: UsersRound },
  { id: 'reception', label: 'Recepção', icon: UsersRound },
  { id: 'agenda', label: 'Agenda e eventos', icon: CalendarDays },
  { id: 'qrcode', label: 'QR Code Avulso', icon: ClipboardList },
];
const eventSubpages: Array<{ id: EventScreen | LegacyPage; label: string; icon: typeof UsersRound }> = [
  { id: 'official-agenda', label: 'Agenda oficial', icon: CalendarDays },
  { id: 'check-in', label: 'Portaria', icon: ClipboardList },
  { id: 'gallery', label: 'Álbum de fotos', icon: Camera },
  { id: 'territory', label: 'Território', icon: UsersRound },
  { id: 'reports', label: 'Relatórios', icon: ClipboardList },
  { id: 'communications', label: 'Pesquisas', icon: ClipboardList },
];
const labels: Record<string, string> = {
  permissions: 'Equipe e permissões',
  communications: 'Pesquisas', 'campaign-detail': 'Campanha',
  directory: 'Carômetro', 'new-leader': 'Cadastro de pessoa ou organização', profile: 'Dossiê do relacionamento',
  reception: 'Recepção', agenda: 'Agenda e eventos', 'event-detail': 'Detalhe do evento',
  'check-in': 'Portaria', gallery: 'Álbum de fotos', territory: 'Território',
  qrcode: 'QR Code Avulso', 'event-qr': 'QR do evento', reports: 'Relatórios',
  ...Object.fromEntries(legacyPages.map(item => [item.id,item.label])),
};
const politicalPages: PoliticalScreen[] = ['directory', 'new-leader', 'profile', 'reception'];

function Preview() {
  const [module, setModule] = useState<PreviewModule>('political');
  const [page, setPage] = useState<Page>('directory');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.getAttribute('data-mp-theme');
    const previousPreview = root.getAttribute('data-prime-preview');
    const hadDark = root.classList.contains('dark');
    const hadTheme = root.classList.contains('mp-theme');
    root.classList.add('mp-theme');
    root.classList.toggle('dark', theme === 'dark');
    root.setAttribute('data-mp-theme', theme);
    root.setAttribute('data-prime-preview', 'true');
    return () => {
      root.classList.toggle('dark', hadDark);
      root.classList.toggle('mp-theme', hadTheme);
      if(previousTheme===null)root.removeAttribute('data-mp-theme');else root.setAttribute('data-mp-theme',previousTheme);
      if(previousPreview===null)root.removeAttribute('data-prime-preview');else root.setAttribute('data-prime-preview',previousPreview);
    };
  }, [theme]);
  const [leaderId, setLeaderId] = useState<string>();
  const [selectedEventId, setSelectedEventId] = useState<string>();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>();
  const [collapsed, setCollapsed] = useState(false);
  const [history, setHistory] = useState<Array<{ page: Page; leaderId?: string; eventId?: string; campaignId?: string }>>([]);
  const navigate = (next: Page, id?: string, campaignId?: string) => {
    setHistory(items => [...items, { page, leaderId, eventId: selectedEventId, campaignId: selectedCampaignId }]);
    setPage(next);
    if (politicalPages.includes(next as PoliticalScreen)) {
      if (id) setLeaderId(id);
    } else if (id) setSelectedEventId(id);
    if (campaignId) setSelectedCampaignId(campaignId);
  };
  const moduleLabels = {office:'Gestão do Gabinete',legislative:'Legislativo',budget:'Orçamento',political:'Atuação Política'};
  const visiblePages = module === 'political' ? [...pages,...legacyPages.filter(item=>item.module===module && item.id !== 'official-agenda').map(item=>({...item,icon:ClipboardList}))] : [...(module==='office'?[{id:'permissions' as const,label:'Equipe e permissões',icon:UsersRound}]:[]),...legacyPages.filter(item=>item.module===module).map(item=>({...item,icon:ClipboardList}))];
  const switchModule = (next: PreviewModule) => { setModule(next); navigate(next==='political'?'directory':next==='office'?'permissions':legacyPages.find(item=>item.module===next)!.id); };
  const goBack = () => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(items => items.slice(0, -1));
    setPage(previous.page);
    setModule(previous.page==='permissions'?'office':legacyPages.find(item=>item.id===previous.page)?.module ?? 'political');
    setLeaderId(previous.leaderId);
    setSelectedEventId(previous.eventId);
    setSelectedCampaignId(previous.campaignId);
  };
  const goToHistory = (index: number) => {
    const target = history[index];
    if (!target) return;
    setHistory(items => items.slice(0, index));
    setPage(target.page);
    setModule(target.page === 'permissions' ? 'office' : legacyPages.find(item => item.id === target.page)?.module ?? 'political');
    setLeaderId(target.leaderId);
    setSelectedEventId(target.eventId);
    setSelectedCampaignId(target.campaignId);
  };
  const isPolitical = politicalPages.includes(page as PoliticalScreen);
  const Icon = pages.find(item => item.id === page)?.icon ?? UsersRound;
  return <div className="mp-theme mp-console mp-political-preview" data-mp-theme={theme}>
    <header className="mp-preview-global">
      <a className="mp-preview-brand" href="#inicio" aria-label="Mandato Prime">
        <span className="mp-preview-brand-icon"><UsersRound size={18} /></span>
        <span><strong>Mandato Prime</strong><small>Gestão parlamentar</small></span>
      </a>
      <nav className="mp-preview-macroareas" aria-label="Macroáreas">
        {(Object.entries(moduleLabels) as [PreviewModule,string][]).map(([id,label])=><button key={id} type="button" aria-current={module===id?'page':undefined} onClick={()=>switchModule(id)}>{label}</button>)}
      </nav>
      <div className="mp-preview-global-actions">
        <span className="mp-preview-beta">Beta · Atualizado em <time dateTime="2026-12-07T08:29:13-03:00">07/12/2026 às 08:29</time></span>
        <span className="mp-preview-account"><span>EV</span><span><strong>Dep. Elena Vance</strong><small>Gabinete parlamentar</small></span></span>
        <ThemeSwitch theme={theme} onChange={setTheme}/>
      </div>
    </header>
    <div className="mp-preview-context"><button className="mp-preview-back" type="button" onClick={goBack} disabled={!history.length} aria-label="Voltar para a página anterior" title="Voltar"><ArrowLeft size={17} /></button><span className="mp-preview-context-dot" /><strong>{moduleLabels[module]}</strong><nav className="mp-preview-trail" aria-label="Histórico de navegação">{history.slice(-3).map((item, offset) => <span key={`${history.length - Math.min(history.length, 3) + offset}-${item.page}`}><span aria-hidden="true">/</span><button type="button" onClick={() => goToHistory(history.length - Math.min(history.length, 3) + offset)}>{labels[item.page] ?? item.page}</button></span>)}<span aria-hidden="true">/</span><span aria-current="page">{labels[page]}</span></nav></div>
    <div className="mp-preview-workspace">
      <aside className={`mp-preview-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="Páginas do módulo">
        <div className="mp-preview-sidebar-heading">
          <span className="mp-preview-sidebar-title">{moduleLabels[module]}</span>
          <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}><ChevronLeft size={17} /></button>
        </div>
        <nav className="mp-preview-page-list" aria-label="Páginas">
          {visiblePages.map(item => {
            const PageIcon = item.icon;
            if (item.id === 'agenda' && module === 'political') {
              return <div className="mp-preview-nav-group" key={item.id}>
                <button type="button" className="mp-preview-nav-parent" aria-current={page === item.id ? 'page' : undefined} title={item.label} aria-label={item.label} onClick={() => navigate(item.id)}>
                  <PageIcon size={17} aria-hidden="true" /><span>{item.label}</span>
                </button>
                <div className="mp-preview-nav-submenu" aria-label="Telas de eventos">
                  {eventSubpages.map(subpage => {
                    const SubpageIcon = subpage.icon;
                    return <button key={subpage.id} type="button" aria-current={page === subpage.id ? 'page' : undefined} title={subpage.label} aria-label={subpage.label} onClick={() => navigate(subpage.id)}>
                      <SubpageIcon size={15} aria-hidden="true" /><span>{subpage.label}</span>
                    </button>;
                  })}
                </div>
              </div>;
            }
            return <button key={item.id} type="button" aria-current={page === item.id ? 'page' : undefined} title={item.label} aria-label={item.label} onClick={() => navigate(item.id)}>
              <PageIcon size={17} aria-hidden="true" /><span>{item.label}</span>
            </button>;
          })}
        </nav>
        <div className="mp-preview-sidebar-foot"><span className="mp-preview-sidebar-foot-icon"><Icon size={16} /></span><span><strong>{labels[page]}</strong><small>Página selecionada</small></span></div>
      </aside>
      <main className="mp-preview-content" id="conteudo">
        {page==='permissions' ? <PermissionsPreview/> : legacyPages.some(item=>item.id===page) ? <LegacyPreview key={page} page={page as LegacyPage} onNavigate={next=>navigate(next)}/> : isPolitical
          ? <PoliticalScreens preview screen={page as PoliticalScreen} leaderId={leaderId} onNavigate={(next, id) => navigate(next, id)} onEventNavigate={(next, eventId) => navigate(next, eventId)} />
          : <EventScreens screen={page as EventScreen} selectedEventId={selectedEventId} selectedCampaignId={selectedCampaignId} onNavigate={(next, eventId, campaignId) => navigate(next, eventId, campaignId)} theme={theme} />}
      </main>
    </div>
  </div>;
}

createRoot(document.getElementById('political-preview-root')!).render(<Preview />);
