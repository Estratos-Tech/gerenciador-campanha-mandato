import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowRight, BadgeCheck, CalendarDays, Camera, Check, ChevronDown, Clock3,
  FileText, Grid2X2, List, MapPin, MessageSquareText, Plus, Search,
  ShieldCheck, SlidersHorizontal, Trash2, UsersRound, X, ChevronRight,
} from 'lucide-react';
import '../../components/prime/console.css';
import './political-screens.css';
import type { EventScreen } from '../event-screens';
import { exportDossierPdf, exportDossierPowerPoint, type DossierExportData } from './dossier-export';
import { readPoliticalEventPhotos } from './event-photos';

export type PoliticalScreen = 'directory' | 'new-leader' | 'profile' | 'reception';
export type PoliticalScreensProps = {
  screen: PoliticalScreen;
  onNavigate: (screen: PoliticalScreen, leaderId?: string) => void;
  onEventNavigate?: (screen: EventScreen, eventId?: string) => void;
  leaderId?: string;
  preview?: boolean;
};

type Leader = { id: string; name: string; office: string; city: string; uf: string; party: string; topics: string[]; initials: string; status: string; last: string };
type Visit = { id: number; leaderId: string; name: string; initials: string; detail: string; status: string; kind: string; time: string; removedReason?: string };
const queueStorageKey = 'mandato-political-reception-queue';
function readQueue(): Visit[] {
  try { const value = sessionStorage.getItem(queueStorageKey); return value ? JSON.parse(value) as Visit[] : []; } catch { return []; }
}
const demoLeaders: Leader[] = [
  { id: 'demo-ricardo', name: 'Ricardo Nogueira', office: 'Prefeito', city: 'Campinas', uf: 'SP', party: 'PSB', topics: ['Saúde', 'Mobilidade'], initials: 'RN', status: 'Ativa', last: 'Atendimento há 3 dias' },
  { id: 'demo-helena', name: 'Helena Prado', office: 'Liderança comunitária', city: 'Campinas', uf: 'SP', party: '—', topics: ['Saúde', 'Assistência'], initials: 'HP', status: 'Ativa', last: 'Visita ontem' },
  { id: 'demo-marcos', name: 'Marcos Tavares', office: 'Vereador', city: 'Sorocaba', uf: 'SP', party: 'PSD', topics: ['Educação', 'Cultura'], initials: 'MT', status: 'Ativa', last: 'Reunião há 1 semana' },
  { id: 'demo-ana', name: 'Ana Paula Ferreira', office: 'Associação Vida Nova', city: 'Jundiaí', uf: 'SP', party: '—', topics: ['Habitação', 'Saúde'], initials: 'AF', status: 'Ativa', last: 'Cadastro há 2 semanas' },
];
const tabs = ['Histórico', 'Emendas', 'Fotos', 'Eventos'] as const;
type ProfileTab = typeof tabs[number];

function ActionButton({ children, variant = 'secondary', ...props }: { children: ReactNode; variant?: 'primary' | 'secondary' | 'quiet'; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean }) {
  const consoleVariant = variant === 'primary' ? 'mp-console-primary' : variant === 'secondary' ? 'mp-console-secondary' : '';
  return <button className={`pol-button pol-button-${variant} ${consoleVariant}`} {...props}>{children}</button>;
}
function IconButton({ label, children, onClick }: { label: string; children: ReactNode; onClick?: () => void }) {
  return <button type="button" className="pol-icon-button" aria-label={label} title={label} onClick={onClick}>{children}</button>;
}
function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'accent' }) {
  return <span className={`pol-pill pol-pill-${tone}`}>{children}</span>;
}
function Avatar({ leader, size = 'md', label = 'pessoa', onClick }: { leader: Pick<Leader, 'initials'>; size?: 'md' | 'lg'; label?: string; onClick?: () => void }) {
  const avatar = <span className={`pol-avatar pol-avatar-${size}`} aria-hidden="true">{leader.initials}</span>;
  return onClick ? <button type="button" className="pol-avatar-button" aria-label={`Abrir perfil de ${label}`} onClick={onClick}>{avatar}</button> : avatar;
}
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="pol-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
function Header({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description: string; actions?: ReactNode }) {
  return <header className="pol-page-header mp-console-intro"><div><div className="pol-eyebrow"><span className="pol-eyebrow-dot" />{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="pol-header-actions">{actions}</div>}</header>;
}

export function PoliticalScreens({ screen, onNavigate, onEventNavigate, leaderId, preview = false }: PoliticalScreensProps) {
  const leader = demoLeaders.find((item) => item.id === leaderId) ?? demoLeaders[0];
  if (screen === 'directory') return <Directory onNavigate={onNavigate} />;
  if (screen === 'new-leader') return <NewLeader onNavigate={onNavigate} />;
  if (screen === 'profile') return <Profile key={leader.id} leader={leader} onNavigate={onNavigate} onEventNavigate={onEventNavigate} />;
  return <Reception onNavigate={onNavigate} leaderId={leaderId} preview={preview} />;
}

function Directory({ onNavigate }: Pick<PoliticalScreensProps, 'onNavigate'>) {
  const [query, setQuery] = useState('');
  const [office, setOffice] = useState('Todos os cargos');
  const [city, setCity] = useState('Todos os municípios');
  const [layout, setLayout] = useState<'cards' | 'list'>('cards');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtered = useMemo(() => demoLeaders.filter((item) =>
    `${item.name} ${item.office} ${item.city} ${item.party} ${item.topics.join(' ')}`.toLowerCase().includes(query.toLowerCase()) &&
    (office === 'Todos os cargos' || item.office === office) && (city === 'Todos os municípios' || item.city === city)), [query, office, city]);
  return <div className="pol-screen mp-console-surface">
<Header eyebrow="Atuação política · Relacionamento" title="Carômetro" description="Pessoas, organizações e representantes relacionados ao trabalho do gabinete." actions={<><ActionButton onClick={() => onNavigate('reception')}><Clock3 size={16} />Modo recepção</ActionButton><ActionButton variant="primary" onClick={() => onNavigate('new-leader')}><Plus size={16} />Novo cadastro</ActionButton></>} />
    <section className="pol-stat-row" aria-label="Resumo do diretório"><Stat label="Pessoas e organizações" value="128" note="no diretório" icon={<UsersRound />} /><Stat label="Ativas" value="116" note="relações ativas" icon={<BadgeCheck />} /><Stat label="Territórios" value="42" note="municípios relacionados" icon={<MapPin />} /><Stat label="Últimos 30 dias" value="34" note="interações registradas" icon={<CalendarDays />} /></section>
    <section className="pol-panel pol-directory-panel">
      <div className="pol-searchbar"><label className="pol-search"><Search size={17} /><input aria-label="Buscar pessoa ou organização" placeholder="Buscar por nome, cargo, município ou pauta" value={query} onChange={(e) => setQuery(e.target.value)} /><kbd>⌘ K</kbd></label><ActionButton onClick={() => setFiltersOpen((v) => !v)}><SlidersHorizontal size={16} />Filtros<ChevronDown size={15} /></ActionButton><div className="pol-view-toggle" aria-label="Modo de visualização"><IconButton label="Visualização em cartões" onClick={() => setLayout('cards')}><Grid2X2 size={17} /></IconButton><IconButton label="Visualização em lista" onClick={() => setLayout('list')}><List size={18} /></IconButton></div></div>
      {filtersOpen && <div className="pol-filter-row"><Field label="Cargo declarado"><select value={office} onChange={(e) => setOffice(e.target.value)}><option>Todos os cargos</option>{[...new Set(demoLeaders.map((x) => x.office))].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Município"><select value={city} onChange={(e) => setCity(e.target.value)}><option>Todos os municípios</option>{[...new Set(demoLeaders.map((x) => x.city))].map((x) => <option key={x}>{x}</option>)}</select></Field><ActionButton onClick={() => { setOffice('Todos os cargos'); setCity('Todos os municípios'); setQuery(''); }}>Limpar filtros</ActionButton></div>}
      <div className="pol-results-heading"><div><strong>{filtered.length} registros</strong></div><button type="button" className="pol-sort">Recentes <ChevronDown size={14} /></button></div>
      {filtered.length ? <div className={layout === 'cards' ? 'pol-leader-grid' : 'pol-leader-list'}>{filtered.map((item, index) => <LeaderCard key={item.id} leader={item} index={index} layout={layout} onOpen={() => onNavigate('profile', item.id)} />)}</div> : <Empty title="Nenhum registro encontrado">Ajuste sua busca ou os filtros para ver outros registros.</Empty>}
      <div className="pol-pagination"><span>Mostrando {filtered.length} registros</span><div><ActionButton disabled>Anterior</ActionButton><ActionButton disabled>Próxima página</ActionButton></div></div>
    </section>
  </div>;
}
function Stat({ label, value, note, icon }: { label: string; value: string; note: string; icon: ReactNode }) { return <article className="pol-stat"><span className="pol-stat-icon">{icon}</span><span className="pol-stat-label">{label}</span><strong>{value}</strong><small>{note}</small></article>; }
function LeaderCard({ leader, index, layout, onOpen }: { leader: Leader; index: number; layout: 'cards' | 'list'; onOpen: () => void }) {
  return <article className={`pol-leader-card pol-card-tone-${index % 4}`}><div className="pol-card-top"><Avatar leader={leader} label={leader.name} onClick={onOpen} /><button type="button" className="pol-more" aria-label={`Mais opções para ${leader.name}`}>···</button></div><div className="pol-leader-name-row"><h2>{leader.name}</h2><Pill tone="good">{leader.status}</Pill></div><p className="pol-leader-office">{leader.office} <span>·</span> {leader.party}</p><p className="pol-leader-location"><MapPin size={14} />{leader.city}, {leader.uf}</p><div className="pol-topic-row">{leader.topics.map((topic) => <Pill key={topic}>{topic}</Pill>)}</div><div className="pol-card-bottom"><span><Clock3 size={14} />{leader.last}</span><ActionButton variant="quiet" onClick={onOpen}>{layout === 'list' ? 'Abrir dossiê' : 'Ver perfil'}<ArrowRight size={15} /></ActionButton></div></article>;
}
function Empty({ title, children }: { title: string; children: ReactNode }) { return <div className="pol-empty"><span><Search size={20} /></span><strong>{title}</strong><p>{children}</p></div>; }

function NewLeader({ onNavigate }: Pick<PoliticalScreensProps, 'onNavigate'>) {
  const [submitted, setSubmitted] = useState(false);
  const [photo, setPhoto] = useState('');
  const [name, setName] = useState('');
  const [office, setOffice] = useState('');
  const [otherOffice, setOtherOffice] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setSubmitted(true); }
  return <div className="pol-screen pol-form-screen mp-console-surface"><Header eyebrow="Atuação política · Diretório" title="Cadastrar pessoa ou organização" description="Registre uma relação declarada pelo gabinete. O cadastro não cria conta nem confirma mandato ou vínculo oficial." />
    <form className="pol-form-layout" onSubmit={submit}>
      <div className="pol-form-main"><section className="pol-panel pol-form-section"><SectionHeading number="01" title="Identificação" subtitle="Informações básicas para reconhecer e organizar a relação." /><div className="pol-photo-row"><div className="pol-photo-preview">{photo ? <img src={photo} alt="Foto selecionada" /> : <UsersRound size={28} />}</div><div><strong>Foto para o carômetro</strong><p>Adicione uma imagem para identificar esta pessoa.</p><label className="pol-button pol-button-secondary pol-upload">Escolher imagem<input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ? URL.createObjectURL(e.target.files[0]) : '')} /></label></div></div><div className="pol-fields-grid"><Field label="Nome completo"><input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da pessoa ou organização" /></Field><Field label="Cargo ou atuação declarada"><select value={office} onChange={(e) => setOffice(e.target.value)}><option value="">Selecione uma opção</option><option value="Prefeito">Prefeito</option><option value="Vice-prefeito">Vice-prefeito</option><option value="Vereador">Vereador</option><option value="Deputado">Deputado</option><option value="Liderança comunitária">Liderança comunitária</option><option value="Outra atuação">Outra atuação</option></select></Field>{office === 'Outra atuação' && <Field label="Descreva a atuação"><input required value={otherOffice} onChange={(e) => setOtherOffice(e.target.value)} placeholder="Ex.: representante de associação" /></Field>}<Field label="Partido (opcional)"><input maxLength={20} placeholder="Ex.: PSB" /></Field><Field label="Status no diretório"><select defaultValue="Ativa"><option>Ativa</option><option>Inativa</option></select></Field><Field label="Telefone (opcional)" hint="Contato declarado, acesso sujeito a permissão."><input type="tel" placeholder="(00) 00000-0000" /></Field><Field label="E-mail (opcional)"><input type="email" placeholder="nome@exemplo.com" /></Field></div></section>
        <section className="pol-panel pol-form-section"><SectionHeading number="02" title="Território, organização e pautas" subtitle="Registre informações declaradas para contextualizar a relação." /><div className="pol-fields-grid"><Field label="Município declarado"><input placeholder="Digite o município" /></Field><Field label="UF"><select defaultValue=""><option value="" disabled>Selecione</option>{'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ').map((uf) => <option key={uf}>{uf}</option>)}</select></Field><Field label="Organização / entidade"><input placeholder="Nome da organização (opcional)" /></Field><Field label="Pautas de interesse"><input placeholder="Ex.: saúde, mobilidade" /></Field><Field label="Origem do registro"><select defaultValue=""><option value="" disabled>Selecione a origem</option><option>Atendimento na recepção</option><option>Indicação do gabinete</option><option>Contato em agenda</option><option>Outra origem declarada</option></select></Field><Field label="Assessor responsável"><select defaultValue=""><option value="" disabled>Selecione a pessoa responsável</option><option>Marina Costa</option><option>Carlos Mendes</option></select></Field></div></section></div>
      <aside className="pol-form-aside"><section className="pol-panel pol-form-section"><SectionHeading number="03" title="Consentimento e registro" subtitle="Registre somente o necessário para a finalidade informada." /><label className="pol-consent"><input type="checkbox" required /><span><strong>Confirmo a ciência sobre o uso dos dados</strong><small>A finalidade e o acesso devem seguir as regras do gabinete.</small></span></label><div className="pol-declaration"><ShieldCheck size={18} /><span><strong>Declaração do gabinete</strong><small>Cargo, partido e município são informações declaradas.</small></span></div><div className="pol-form-actions"><ActionButton type="button" onClick={() => onNavigate('directory')}>Cancelar</ActionButton><ActionButton type="submit" variant="primary"><Check size={16} />Revisar cadastro</ActionButton></div>{submitted && <div className="pol-success" role="status"><Check size={16} />Cadastro revisado.</div>}</section></aside>
    </form>
  </div>;
}
function SectionHeading({ number, title, subtitle }: { number: string; title: string; subtitle: string }) { return <div className="pol-section-heading"><span>{number}</span><div><h2>{title}</h2><p>{subtitle}</p></div></div>; }

function Profile({ leader, onNavigate, onEventNavigate }: { leader: Leader; onNavigate: PoliticalScreensProps['onNavigate']; onEventNavigate?: PoliticalScreensProps['onEventNavigate'] }) {
  const [tab, setTab] = useState<ProfileTab>('Histórico');
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [photoOpen, setPhotoOpen] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [updates, setUpdates] = useState<Array<{ text: string; date: string }>>([]);
  const [linked, setLinked] = useState<Record<string, number>>({ '2026-12340009': 250000 });
  const removedVisits = readQueue().filter(item => item.leaderId === leader.id && Boolean(item.removedReason));
  const uploadedPhotos = readPoliticalEventPhotos().filter(photo => photo.personId === leader.id);
  const dossierData: DossierExportData = {
    name: leader.name, office: leader.office, location: `${leader.city}, ${leader.uf}`, party: leader.party,
summary: { interactions: 8 + removedVisits.length, linkedAmendments: Object.keys(linked).length, relatedEvents: 5, lastContact: '3 dias atrás' },
    history: [
      ...updates.map(item => ({ title: 'Atualização do relacionamento', detail: item.text, date: item.date })),
      ...removedVisits.map(item => ({ title: 'Retirado da fila', detail: item.removedReason ?? 'Motivo não informado', date: `Hoje, ${item.time}` })),
      { title: 'Conversa sobre agenda regional', detail: 'Carlos Mendes · Assessoria', date: 'Hoje, 10:42' },
      { title: 'Demanda sobre custeio hospitalar', detail: 'Atualização registrada pelo gabinete', date: '12 jun, 15:18' },
      { title: 'Visita ao gabinete', detail: 'Registro administrativo', date: '09 jun, 11:30' },
      { title: 'Reunião de acompanhamento', detail: 'Marina Costa · Assessoria', date: '04 jun, 14:20' },
      { title: 'Encaminhamento para área técnica', detail: 'Registro administrativo do gabinete', date: '29 mai, 10:05' },
      { title: 'Participação em agenda pública', detail: 'Evento relacionado ao perfil', date: '22 mai, 16:00' },
    ],
    amendments: [{ number: '12340009', exercise: '2026', title: 'Custeio para atenção básica', status: 'Vinculada' }, { number: '12340027', exercise: '2026', title: 'Equipamentos para unidade de saúde', status: 'Disponível' }, { number: '12345002', exercise: '2025', title: 'Atenção especializada em saúde', status: 'Disponível' }],
    photos: uploadedPhotos.length ? uploadedPhotos.map(photo => ({ title: photo.eventTitle, detail: `${photo.eventPlace} · ${photo.eventDescription}`, date: photo.eventDate, image: photo.dataUrl })) : [
      { title: 'Encontro Regional de Saúde', detail: 'Campinas, SP · Encontro com lideranças locais para tratar das demandas e prioridades de saúde da região.', date: '18 jun 2026' },
      { title: 'Reunião com lideranças', detail: 'Sorocaba, SP · Conversa sobre prioridades e encaminhamentos do território.', date: '02 jun 2026' },
      { title: 'Visita ao gabinete', detail: 'Campinas, SP · Registro do atendimento.', date: '25 mai 2026' },
      { title: 'Agenda nos bairros', detail: 'Jundiaí, SP · Agenda de escuta e acompanhamento das demandas locais.', date: '10 mai 2026' },
    ],
    events: [{ title: 'Encontro Regional de Saúde', detail: 'Campinas, SP', date: '18 jun 2026' }, { title: 'Roda de conversa com lideranças', detail: 'Sorocaba, SP', date: '22 jun 2026' }],
  };
  async function exportDossier(format: 'pdf' | 'pptx') {
    setExporting(true);
    try { if (format === 'pdf') await exportDossierPdf(dossierData); else await exportDossierPowerPoint(dossierData); setExportOpen(false); }
    finally { setExporting(false); }
  }
return <div className="pol-screen mp-console-surface"><div className="pol-breadcrumb"><button type="button" onClick={() => onNavigate('directory')}>Carômetro</button><span>/</span><span>Dossiê do relacionamento</span></div><section className="pol-panel pol-profile-hero"><div className="pol-profile-ident"><Avatar leader={leader} size="lg" label={leader.name} onClick={() => onNavigate('profile', leader.id)} /><div><div className="pol-eyebrow"><span className="pol-eyebrow-dot" />PERFIL DE RELACIONAMENTO</div><div className="pol-profile-title"><h1>{leader.name}</h1><Pill tone="good">Relação ativa</Pill></div><p>{leader.office} · {leader.city}, {leader.uf}</p><div className="pol-profile-tags"><Pill>{leader.party === '—' ? 'Partido não informado' : `${leader.party} · declarado`}</Pill></div></div></div><div className="pol-profile-actions"><ActionButton onClick={() => onNavigate('reception', leader.id)}><CalendarDays size={16} />Registrar atendimento</ActionButton><ActionButton variant="primary" onClick={() => setExportOpen(true)}><FileText size={16} />Exportar dossiê</ActionButton></div></section>
<section className="pol-profile-metrics" aria-label="Indicadores do relacionamento"><div><span>Emendas ligadas</span><strong>{dossierData.summary.linkedAmendments}</strong></div><div><span>Total direcionado</span><strong>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Object.values(linked).reduce((sum, amount) => sum + amount, 0))}</strong></div><div><span>Fotos</span><strong>{dossierData.photos.length}</strong></div><div><span>Eventos</span><strong>{dossierData.events.length}</strong></div><div><span>Último contato</span><strong>{leader.last}</strong></div></section>
<main className="pol-panel pol-profile-feed"><div className="pol-tabbar" role="tablist" aria-label="Conteúdo do dossiê">{tabs.map((item) => <button type="button" key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'is-active' : ''} onClick={() => { setTab(item); setPage(1); }}>{item}{item === 'Histórico' && <span>{6 + removedVisits.length + updates.length}</span>}</button>)}</div>{tab === 'Histórico' && <form className="pol-profile-compose" onSubmit={event => { event.preventDefault(); if (!draft.trim()) return; setUpdates(items => [{ text: draft.trim(), date: new Date().toLocaleString('pt-BR') }, ...items]); setDraft(''); setPage(1); }}><Field label="Registrar atualização"><textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} maxLength={5000} placeholder="Registre uma atualização do relacionamento" /></Field><div className="pol-profile-compose-actions"><ActionButton onClick={() => { setTab('Emendas'); setPage(1); }}><FileText size={16}/>Vincular emenda</ActionButton><ActionButton type="submit" variant="primary" disabled={!draft.trim()}>Publicar no histórico</ActionButton></div></form>}<ProfileTabContent tab={tab} page={page} onPageChange={setPage} onEventNavigate={onEventNavigate} leaderId={leader.id} removedVisits={removedVisits} updates={updates} linked={linked} setLinked={setLinked} onPhotoOpen={setPhotoOpen} /></main>
    {photoOpen !== null && <div className="pol-photo-viewer" role="dialog" aria-modal="true" aria-label="Foto do evento" onClick={() => setPhotoOpen(null)}><button type="button" aria-label="Fechar foto" onClick={() => setPhotoOpen(null)}><X size={20}/></button><div className={`pol-instagram-photo pol-instagram-photo-${photoOpen % 4}`}>{dossierData.photos[photoOpen]?.image ? <img src={dossierData.photos[photoOpen].image} alt={dossierData.photos[photoOpen].title}/> : <Camera size={32}/>}</div><p>{dossierData.photos[photoOpen]?.detail}</p></div>}
    {exportOpen && <div className="pol-export-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !exporting) setExportOpen(false); }}><section className="pol-panel pol-export-dialog" role="dialog" aria-modal="true" aria-labelledby="pol-export-title"><button type="button" className="pol-export-close" aria-label="Fechar" onClick={() => setExportOpen(false)}><X size={18}/></button><span className="pol-export-icon"><FileText size={22}/></span><h2 id="pol-export-title">Exportar dossiê</h2><p>O arquivo reunirá o perfil, histórico, emendas, fotos e eventos relacionados.</p><div><button type="button" disabled={exporting} onClick={() => void exportDossier('pdf')}><FileText size={18}/><span><strong>PDF</strong><small>Documento paginado</small></span><ChevronRight size={17}/></button><button type="button" disabled={exporting} onClick={() => void exportDossier('pptx')}><FileText size={18}/><span><strong>PowerPoint</strong><small>Apresentação editável</small></span><ChevronRight size={17}/></button></div>{exporting && <p role="status">Preparando arquivo…</p>}</section></div>}
  </div>;
}
function ProfileTabContent({ tab, page, onPageChange, onEventNavigate, leaderId, removedVisits, updates, linked, setLinked, onPhotoOpen }: { tab: ProfileTab; page: number; onPageChange: (page: number) => void; onEventNavigate?: PoliticalScreensProps['onEventNavigate']; leaderId: string; removedVisits: Visit[]; updates: Array<{ text: string; date: string }>; linked: Record<string, number>; setLinked: React.Dispatch<React.SetStateAction<Record<string, number>>>; onPhotoOpen: (index: number) => void }) {
  const pageSize = 3;
  if (tab === 'Histórico') {
    const items = [
      ...updates.map(item => ['Atualização do relacionamento', item.text, item.date, 'Registro', <MessageSquareText />] as const),
      ...removedVisits.map(item => [`Retirado da fila`, `${item.name} · Motivo: ${item.removedReason ?? 'Não informado'}`, `Hoje, ${item.time}`, 'Retirado', <X />] as const),
      ['Conversa sobre agenda regional', 'Carlos Mendes · Assessoria', 'Hoje, 10:42', 'Atendimento', <MessageSquareText />],
      ['Demanda sobre custeio hospitalar', 'Atualização registrada pelo gabinete', '12 jun, 15:18', 'Demanda', <FileText />],
      ['Visita ao gabinete', 'Registro administrativo · sem confirmação externa', '09 jun, 11:30', 'Visita', <CalendarDays />],
      ['Reunião de acompanhamento', 'Marina Costa · Assessoria', '04 jun, 14:20', 'Atendimento', <MessageSquareText />],
      ['Encaminhamento para área técnica', 'Registro administrativo do gabinete', '29 mai, 10:05', 'Encaminhamento', <FileText />],
      ['Participação em agenda pública', 'Evento relacionado ao perfil', '22 mai, 16:00', 'Evento', <CalendarDays />],
    ] as const;
    return <><div className="pol-timeline"><div className="pol-feed-date">HISTÓRICO DO RELACIONAMENTO</div>{items.slice((page - 1) * pageSize, page * pageSize).map(([title, detail, time, tag, icon]) => <TimelineItem key={title} icon={icon} title={title} detail={detail} time={time} tag={tag} />)}</div><ProfilePagination page={page} total={Math.ceil(items.length / pageSize)} onChange={onPageChange} /></>;
  }
if (tab === 'Emendas') return <AmendmentsTab page={page} onPageChange={onPageChange} linked={linked} setLinked={setLinked} beneficiary={demoLeaders.find(item => item.id === leaderId)?.name ?? "beneficiário"} />;
  const data: Record<Exclude<ProfileTab, 'Histórico' | 'Emendas'>, { title: string; text: string; badge: string; eventId: string; image?: string }[]> = {
    Fotos: [
      { title: 'Encontro Regional de Saúde', text: 'Campinas, SP · Registro junto ao evento', badge: '18 jun 2026', eventId: 'event-regional-saude' },
      { title: 'Reunião com lideranças', text: 'Sorocaba, SP · Foto de agenda', badge: '02 jun 2026', eventId: 'event-liderancas' },
      { title: 'Visita ao gabinete', text: 'Campinas, SP · Registro do atendimento', badge: '25 mai 2026', eventId: 'event-regional-saude' },
      { title: 'Agenda nos bairros', text: 'Jundiaí, SP · Registro de atividade', badge: '10 mai 2026', eventId: 'event-bairros' },
    ],
    Eventos: [{ title: 'Agenda regional de saúde', text: 'Evento relacionado ao perfil.', badge: '18 jun', eventId: 'event-regional-saude' }, { title: 'Encontro com lideranças', text: 'Evento relacionado ao perfil.', badge: '02 jun', eventId: 'event-liderancas' }, { title: 'Visita à unidade de saúde', text: 'Acompanhamento de equipamento público.', badge: '25 mai', eventId: 'event-regional-saude' }, { title: 'Agenda nos bairros', text: 'Escuta e acompanhamento das demandas locais.', badge: '10 mai', eventId: 'event-bairros' }, { title: 'Reunião com representantes', text: 'Encaminhamentos de pauta regional.', badge: '04 mai', eventId: 'event-liderancas' }],
  };
  if (tab === 'Fotos' && readPoliticalEventPhotos().some(photo => photo.personId === leaderId)) {
    data.Fotos = readPoliticalEventPhotos().filter(photo => photo.personId === leaderId).map(photo => ({ title: photo.eventTitle, text: `${photo.eventPlace} · ${photo.eventDescription}`, badge: photo.eventDate, eventId: photo.eventId, image: photo.dataUrl }));
  }
  const items = data[tab];
  if (tab === 'Fotos') return <><div className="pol-instagram-grid">{items.slice((page - 1) * pageSize, page * pageSize).map((item, index) => { const photoIndex = (page - 1) * pageSize + index; return <article className="pol-instagram-post" key={`${item.title}-${photoIndex}`}><button type="button" className={`pol-instagram-photo pol-instagram-photo-${photoIndex % 4}`} onClick={() => onPhotoOpen(photoIndex)} aria-label={`Abrir foto: ${item.title}`}>{item.image ? <img src={item.image} alt={item.title}/> : <Camera size={24}/>}</button><div className="pol-instagram-caption"><strong>{leaderId === 'demo-ricardo' ? 'ricardo.nogueira' : 'perfil'} <span>{item.badge}</span></strong><p><b>{item.title}</b> · {item.text}</p><button type="button" onClick={() => onEventNavigate?.('event-detail', item.eventId)}>Ver evento <ArrowRight size={13}/></button></div></article>; })}</div><ProfilePagination page={page} total={Math.ceil(items.length / pageSize)} onChange={onPageChange} /></>;
  return <><div className="pol-tab-content">{items.slice((page - 1) * pageSize, page * pageSize).map((item) => <article key={item.title} className="pol-relation-card"><button type="button" className="pol-relation-icon pol-relation-icon-button" aria-label={`Abrir evento ${item.title}`} onClick={() => onEventNavigate?.('event-detail', item.eventId)} disabled={!onEventNavigate}><CalendarDays size={18} /></button><div><h3>{item.title}</h3><p>{item.text}</p></div><Pill>{item.badge}</Pill></article>)}</div><ProfilePagination page={page} total={Math.ceil(items.length / pageSize)} onChange={onPageChange} /></>;
}
function ProfilePagination({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  return <nav className="pol-profile-pagination" aria-label="Paginação do dossiê"><span>Página {page} de {total}</span><div><ActionButton disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</ActionButton><ActionButton disabled={page >= total} onClick={() => onChange(page + 1)}>Próxima</ActionButton></div></nav>;
}
function AmendmentsTab({ page, onPageChange, linked, setLinked, beneficiary }: { beneficiary: string; page: number; onPageChange: (page: number) => void; linked: Record<string, number>; setLinked: React.Dispatch<React.SetStateAction<Record<string, number>>> }) {
  const [exercise, setExercise] = useState('2026');
  const [number, setNumber] = useState('');
  const [pending, setPending] = useState<{ id: string; title: string; total: number } | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  // Fixture values are only for the local preview. C07 does not accept financial amounts.
  const available = [
    { exercise: '2026', number: '12340009', title: 'Custeio para atenção básica', total: 1200000 },
    { exercise: '2026', number: '12340027', title: 'Equipamentos para unidade de saúde', total: 800000 },
    { exercise: '2025', number: '12345002', title: 'Atenção especializada em saúde', total: 600000 },
  ].filter(item => item.exercise === exercise && item.number.includes(number));
  const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  function confirmLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) return;
    const value = Number(amount.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0 || value > pending.total) { setError(`Informe um valor maior que zero e até ${money(pending.total)}.`); return; }
    setLinked(items => ({ ...items, [pending.id]: value }));
    setPending(null); setAmount(''); setError('');
  }
return <div className="pol-tab-content pol-amendments-tab"><div className="pol-section-heading"><span><FileText size={17} /></span><div><h2>Emendas para vincular</h2><p>Selecione o exercício e pesquise pelo número para localizar uma emenda.</p></div></div><div className="pol-amendment-search"><Field label="Exercício"><select value={exercise} onChange={event => { setExercise(event.target.value); onPageChange(1); }}><option>2026</option><option>2025</option><option>2024</option></select></Field><Field label="Número da emenda"><input inputMode="numeric" value={number} onChange={event => { setNumber(event.target.value.replace(/\D/g, '')); onPageChange(1); }} placeholder="Digite o número" /></Field></div><div className="pol-amendment-list">{available.slice((page - 1) * 2, page * 2).map(item => { const id = `${item.exercise}-${item.number}`; const isLinked = id in linked; return <article key={id} className="pol-amendment-item"><span className="pol-relation-icon"><FileText size={18} /></span><div><h3>Emenda {item.number}</h3><p>{item.title} · exercício {item.exercise}</p><p>Total indicado · {money(item.total)}{isLinked ? ` · Direcionado ao beneficiário: ${money(linked[id])}` : ''}</p></div><ActionButton onClick={() => isLinked ? setLinked(items => { const next = { ...items }; delete next[id]; return next; }) : (setPending({ id, title: `Emenda ${item.number}`, total: item.total }), setAmount(''), setError(''))}>{isLinked ? 'Desvincular' : 'Vincular emenda'}</ActionButton></article>; })}{!available.length && <Empty title="Nenhuma emenda encontrada">Altere o exercício ou pesquise outro número.</Empty>}</div><ProfilePagination page={page} total={Math.max(1, Math.ceil(available.length / 2))} onChange={onPageChange} />{pending && <div className="pol-export-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPending(null); }}><form className="pol-panel pol-amendment-dialog" role="dialog" aria-modal="true" aria-labelledby="pol-link-amendment-title" onSubmit={confirmLink}><button type="button" className="pol-export-close" aria-label="Fechar" onClick={() => setPending(null)}><X size={18}/></button><h2 id="pol-link-amendment-title">Vincular {pending.title}</h2><p className="pol-amendment-total">Total indicado <strong>{money(pending.total)}</strong></p><Field label={`Valor direcionado para ${beneficiary} (R$)`}><input autoFocus required inputMode="decimal" value={amount} onChange={event => { setAmount(event.target.value); setError(''); }} placeholder="0,00" /></Field>{error && <p role="alert">{error}</p>}<small>Valor ilustrativo desta prévia; o contrato C07 ainda não grava valores financeiros.</small><footer><ActionButton type="button" onClick={() => setPending(null)}>Cancelar</ActionButton><ActionButton type="submit" variant="primary">Vincular nesta prévia</ActionButton></footer></form></div>}</div>;
}
function TimelineItem({ icon, title, detail, time, tag }: { icon: ReactNode; title: string; detail: string; time: string; tag: string }) { return <article className="pol-timeline-item"><span className="pol-timeline-icon">{icon}</span><div className="pol-timeline-copy"><div className="pol-timeline-meta"><Pill>{tag}</Pill><span>{time}</span></div><h3>{title}</h3><p>{detail}</p></div></article>; }

function Reception({ onNavigate, leaderId, preview }: Pick<PoliticalScreensProps, 'onNavigate' | 'leaderId' | 'preview'>) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Leader | null>(demoLeaders.find(item => item.id === leaderId) ?? null);
  const [kind, setKind] = useState('meeting');
  const [assignee, setAssignee] = useState('Recepção');
  const [advisor, setAdvisor] = useState('');
  const [subject, setSubject] = useState('');
  const [registrationError, setRegistrationError] = useState('');
const [details, setDetails] = useState<Record<number, { assignee: string; subject: string }>>({});
  const [queue, setQueue] = useState<Visit[]>(() => readQueue().length ? readQueue() : [
    { id: 4, leaderId: 'demo-ricardo', name: 'Ricardo Nogueira', initials: 'RN', detail: 'Prefeito · Campinas, SP', status: 'Aguardando', kind: 'meeting', time: '14:10' },
    { id: 3, leaderId: 'demo-helena', name: 'Helena Prado', initials: 'HP', detail: 'Liderança comunitária · Campinas, SP', status: 'Em atendimento', kind: 'visit', time: '13:40' },
    { id: 2, leaderId: 'demo-ana', name: 'Ana Paula Ferreira', initials: 'AF', detail: 'Campinas, SP', status: 'Concluído', kind: 'delivery', time: '11:15' },
    { id: 1, leaderId: 'demo-marcos', name: 'Marcos Tavares', initials: 'MT', detail: 'Vereador · Sorocaba, SP', status: 'Concluído', kind: 'meeting', time: '09:50' },
  ]);
  const [removeTarget, setRemoveTarget] = useState<number | null>(null);
  const [removeReason, setRemoveReason] = useState('');
  useEffect(() => { sessionStorage.setItem(queueStorageKey, JSON.stringify(queue)); }, [queue]);
  const matches = demoLeaders.filter((item) => `${item.name} ${item.city} ${item.office}`.toLowerCase().includes(search.toLowerCase()));
function register() { if (!selected) { setRegistrationError('Busque e selecione uma pessoa antes de registrar.'); return; } if (preview && assignee === 'Assessoria' && !advisor) { setRegistrationError('Selecione o assessor responsável.'); return; } setRegistrationError(''); const id = Date.now(); setQueue((items) => [{ id, leaderId: selected.id, name: selected.name, initials: selected.initials, detail: `${selected.office} · ${selected.city}, ${selected.uf}`, status: 'Aguardando', kind, time: new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date()) }, ...items]); if (preview) { setDetails(items => ({ ...items, [id]: { assignee: assignee === 'Assessoria' ? `Assessoria · ${advisor}` : assignee, subject: subject.trim() } })); setSubject(''); } }
  const kindLabel: Record<string, string> = { meeting: 'Reunião', visit: 'Visita', delivery: 'Entrega de documento' };
  return <div className="pol-screen mp-console-surface"><Header eyebrow="Atuação política · Operação" title="Recepção e registro de visitas" description="Identifique a pessoa e registre o atendimento em poucos passos." actions={<><ActionButton onClick={() => onNavigate('directory')}><UsersRound size={16} />Ver diretório</ActionButton><ActionButton variant="primary" onClick={() => onNavigate('new-leader')}><Plus size={16}/>Novo cadastro</ActionButton></>} />
    <section className="pol-panel pol-reception-search"><Field label="Identificar visitante"><span className="pol-search pol-reception-input"><Search size={17} /><input aria-label="Buscar pessoa na recepção" placeholder="Buscar por nome" value={search} onChange={(e) => setSearch(e.target.value)} /></span></Field>{search && <div className="pol-suggestions">{matches.slice(0, 4).map((item) => <div key={item.id} className="pol-suggestion-row"><Avatar leader={item} label={item.name} onClick={() => onNavigate('profile', item.id)} /><button type="button" className="pol-suggestion-pick" onClick={() => { setSelected(item); setSearch(''); }}><span><strong>{item.name}</strong><small>{item.office} · {item.city}, {item.uf}</small></span><ArrowRight size={15} /></button></div>)}{!matches.length && <p>Nenhuma pessoa encontrada.</p>}</div>}</section>
    <div className="pol-reception-layout"><main className="pol-reception-main"><section className="pol-panel pol-identified"><div className="pol-ident-summary"><Avatar leader={selected ?? demoLeaders[0]} size="lg" label={selected?.name ?? 'pessoa'} onClick={selected ? () => onNavigate('profile', selected.id) : undefined} /><div><div className="pol-ident-title"><h2>{selected?.name ?? 'Nenhuma pessoa selecionada'}</h2>{selected && <Pill tone="good">Identificada</Pill>}</div><p>{selected ? `${selected.office} · ${selected.city}, ${selected.uf}` : 'Busque pelo nome para identificar a pessoa.'}</p><small>{selected ? 'Contato disponível conforme as permissões do gabinete.' : 'Recepção não acessa o dossiê completo.'}</small></div></div></section>
<section className="pol-panel pol-visit-form"><div className="pol-form-title"><div><h2>Registrar atendimento</h2><p>Registre o tipo, a pessoa e o estado inicial da fila.</p></div><span className="pol-time-label"><Clock3 size={14} />Hoje · {new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date())}</span></div><Field label="Tipo de atendimento"><select value={kind} onChange={(e) => setKind(e.target.value)}><option value="meeting">Reunião</option><option value="visit">Visita</option><option value="delivery">Entrega</option></select></Field>{preview && <><Field label="Encaminhar para"><select value={assignee} onChange={event => { setAssignee(event.target.value); setAdvisor(''); }}><option>Recepção</option><option>Parlamentar</option><option>Assessoria</option></select></Field>{assignee === 'Assessoria' && <Field label="Assessor responsável"><select value={advisor} onChange={event => setAdvisor(event.target.value)} required><option value="">Selecione um assessor</option><option>Marina Costa</option><option>Carlos Mendes</option></select></Field>}<Field label="Assunto / demanda resumida"><textarea rows={3} maxLength={200} value={subject} onChange={event => setSubject(event.target.value)} /></Field><button type="button" className="pol-button pol-button-secondary" disabled><Camera size={16} />Anexar foto (indisponível)</button><small>Esses dados são apenas simulados nesta tela e não são salvos.</small></>}{!preview && <div className="pol-declaration"><ShieldCheck size={17} /><span><strong>Sem notas ou anexos na recepção</strong><small>A recepção não inclui contatos, documentos, dados financeiros ou notas privadas.</small></span></div>}{registrationError && <p role="alert" className="pol-registration-error">{registrationError}</p>}<div className="pol-form-actions"><ActionButton type="button" onClick={() => setSelected(null)}>Limpar seleção</ActionButton><ActionButton type="button" variant="primary" onClick={register}><Check size={16} />Registrar na fila</ActionButton></div></section></main>
<aside className="pol-panel pol-queue"><div className="pol-queue-heading"><div><h2>Fila de hoje</h2><p>{queue.length} atendimentos</p></div><Pill tone="accent"><span className="pol-live-dot" />Fila atual</Pill></div><div className="pol-queue-list">{queue.map((item) => <article key={item.id} className={`pol-queue-item${item.status === 'Retirado' ? ' is-removed' : ''}`}><Avatar leader={{ initials: item.initials }} label={item.name} onClick={() => onNavigate('profile', item.leaderId)} /><div className="pol-queue-copy"><div><strong>{item.name}</strong><Pill tone={item.status === 'Aguardando' ? 'accent' : item.status === 'Em atendimento' ? 'good' : 'neutral'}>{item.status}</Pill></div><small>{item.time} · {item.detail}</small><span>{kindLabel[item.kind]}</span>{preview && details[item.id] && <small>Encaminhado: {details[item.id].assignee}{details[item.id].subject && ` · ${details[item.id].subject}`}</small>}{item.status === 'Aguardando' && <button type="button" className="pol-queue-remove" onClick={() => { setRemoveTarget(item.id); setRemoveReason(''); }}><Trash2 size={13} />Retirar da fila</button>}{item.status === 'Retirado' && <><p className="pol-queue-removed-message" role="status">Retirado · {item.removedReason}</p><button type="button" className="pol-queue-restore" onClick={() => setQueue(items => items.map(entry => entry.id === item.id ? { ...entry, status: 'Aguardando' } : entry))}>Recolocar na fila</button></>}</div></article>)}</div><div className="pol-queue-footer"><ShieldCheck size={15} />Histórico da fila</div></aside></div>
    {removeTarget !== null && <div className="pol-export-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setRemoveTarget(null); }}><form className="pol-panel pol-remove-dialog" role="dialog" aria-modal="true" aria-labelledby="pol-remove-title" onSubmit={event => { event.preventDefault(); if (!removeReason.trim()) return; setQueue(items => items.map(entry => entry.id === removeTarget ? { ...entry, status: 'Retirado', removedReason: removeReason.trim() } : entry)); setRemoveTarget(null); }}><button type="button" className="pol-export-close" aria-label="Fechar" onClick={() => setRemoveTarget(null)}><X size={18}/></button><span className="pol-export-icon"><Trash2 size={21}/></span><h2 id="pol-remove-title">Retirar da fila</h2><p>Informe o motivo. Ele ficará registrado no histórico desta pessoa.</p><Field label="Motivo da retirada"><textarea autoFocus required minLength={3} value={removeReason} onChange={event => setRemoveReason(event.target.value)} placeholder="Descreva o motivo" rows={4}/></Field><footer><button type="button" className="pol-button pol-button-secondary" onClick={() => setRemoveTarget(null)}>Cancelar</button><button type="submit" className="pol-button pol-button-primary mp-console-primary">Confirmar retirada</button></footer></form></div>}
  </div>;
}
