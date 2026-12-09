import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ClipboardList, Mail, MessageCircle, UsersRound } from 'lucide-react';
import {
  addPreviewCampaign,
  readPreviewCampaigns,
  type CampaignChannel,
  type PreviewCampaign,
} from './campaign-preview-store';

type EventOption = { id: string; title: string; date: string; place: string };
type Contact = {
  id: string; name: string; email: string; phone: string; areas: string[]; eventIds: string[];
  consent: { email: boolean; whatsapp: boolean };
};
const interests = ['Saúde', 'Educação', 'Mobilidade', 'Assistência social', 'Cultura'];
// Local fixtures only. No real contact list is loaded by this page.
const contacts: Contact[] = [
  { id: 'preview-person-01', name: 'Marina Souza', email: 'marina.souza@example.test', phone: '+5511991112201', areas: ['Saúde', 'Assistência social'], eventIds: ['event-regional-saude'], consent: { email: true, whatsapp: true } },
  { id: 'preview-person-02', name: 'João Pereira', email: 'joao.pereira@example.test', phone: '+5511991112202', areas: ['Educação', 'Cultura'], eventIds: ['event-regional-saude', 'event-liderancas'], consent: { email: true, whatsapp: false } },
  { id: 'preview-person-03', name: 'Lívia Martins', email: 'livia.martins@example.test', phone: '+5511991112203', areas: ['Saúde', 'Mobilidade'], eventIds: ['event-bairros'], consent: { email: false, whatsapp: true } },
  { id: 'preview-person-04', name: 'Carlos Mendes', email: 'carlos.mendes@example.test', phone: '+5511991112204', areas: ['Mobilidade', 'Cultura'], eventIds: ['event-liderancas', 'event-bairros'], consent: { email: true, whatsapp: true } },
  { id: 'preview-person-05', name: 'Ana Oliveira', email: 'ana.oliveira@example.test', phone: '+5511991112205', areas: ['Assistência social'], eventIds: ['event-regional-saude'], consent: { email: true, whatsapp: true } },
  { id: 'preview-person-06', name: 'Rafael Costa', email: 'rafael.costa@example.test', phone: '+5511991112206', areas: ['Educação', 'Mobilidade'], eventIds: ['event-bairros'], consent: { email: true, whatsapp: false } },
];
const channelLabel: Record<CampaignChannel, string> = { whatsapp: 'WhatsApp', email: 'E-mail' };

export function CommunicationPreview({
  events,
  selectedEventId,
  onNavigate,
}: {
  events: EventOption[];
  selectedEventId?: string;
  onNavigate: (screen: 'campaign-detail' | 'event-detail', eventId?: string, campaignId?: string) => void;
}) {
  const [title, setTitle] = useState('Prioridades para o território');
  const [question, setQuestion] = useState('Qual deve ser a próxima prioridade do mandato?');
  const [eventId, setEventId] = useState(selectedEventId ?? '');
  const [eventFilter, setEventFilter] = useState(selectedEventId ?? 'all');
  const [areas, setAreas] = useState<string[]>([]);
  const [mode, setMode] = useState<'all' | 'individual'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [channels, setChannels] = useState<CampaignChannel[]>(['email', 'whatsapp']);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [campaigns, setCampaigns] = useState<PreviewCampaign[]>(() => readPreviewCampaigns());
  const [historyQuery, setHistoryQuery] = useState('');

  useEffect(() => {
    const refresh = () => setCampaigns(readPreviewCampaigns());
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('storage', refresh); window.removeEventListener('focus', refresh); };
  }, []);

  const filtered = useMemo(() => contacts.filter(person =>
    (eventFilter === 'all' || person.eventIds.includes(eventFilter)) &&
    (!areas.length || person.areas.some(area => areas.includes(area))) &&
    channels.some(channel => person.consent[channel]),
  ), [eventFilter, areas, channels]);
  const chosen = mode === 'all' ? filtered : filtered.filter(person => selectedIds.includes(person.id));
  const missing = !title.trim() ? 'Informe o título da pesquisa.' : !question.trim() ? 'Informe a pergunta principal.' : !channels.length ? 'Selecione pelo menos um canal.' : !chosen.length ? 'Selecione pelo menos um destinatário elegível ou ajuste os filtros.' : '';
  const campaignEvent = events.find(event => event.id === eventId);
  const toggleArea = (area: string) => setAreas(current => current.includes(area) ? current.filter(item => item !== area) : [...current, area]);
  const toggleRecipient = (id: string) => setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  const toggleChannel = (channel: CampaignChannel) => setChannels(current => current.includes(channel) ? current.filter(item => item !== channel) : [...current, channel]);
  const openReview = () => {
    if (missing) return;
    setNotice('');
    setConfirmOpen(true);
  };
  const prepare = () => {
    const id = crypto.randomUUID();
    const url = new URL('/public-registration-preview.html', window.location.origin);
    url.searchParams.set('campaign', id);
    if (eventId) url.searchParams.set('event', eventId);
    const campaign: PreviewCampaign = {
      id, kind: 'survey', title: title.trim(), question: question.trim() || null, eventId: eventId || null,
      state: 'prepared', publicUrl: url.toString(), sendCount: 0, responseCount: 0,
      emailConsentCount: 0, whatsappConsentCount: 0,
      interestAreas: [...areas], eventFilter, recipientMode: mode,
      recipientIds: chosen.map(person => person.id), recipientCount: chosen.length,
      channels: [...channels], createdAt: new Date().toISOString(),
    };
    if (!addPreviewCampaign(campaign)) {
      setNotice('Não foi possível guardar esta campanha neste navegador.');
      setConfirmOpen(false);
      return;
    }
    const next = readPreviewCampaigns();
    setCampaigns(next);
    setConfirmOpen(false);
    setNotice('Campanha preparada nesta prévia. Nenhum envio foi realizado; os canais ainda não estão configurados.');
    onNavigate('campaign-detail', campaign.eventId ?? undefined, campaign.id);
  };

  const visibleHistory = campaigns.filter(campaign => `${campaign.title} ${campaign.kind}`.toLowerCase().includes(historyQuery.toLowerCase()));
  return <div className="mp-console-surface mp-event-app mp-communication-preview">
    <header className="mp-console-intro"><div><p className="mp-eyebrow">Atuação política · Agenda e eventos</p><h1>Pesquisas</h1><p>Prepare formulários vinculados a um evento ou ao público do gabinete. Dados e ações desta tela são locais e demonstrativos.</p></div></header>
    <div className="mp-communication-grid">
      <section className="mp-console-panel mp-event-panel mp-campaign-builder">
        <h2><ClipboardList size={18}/> Preparar campanha</h2>
        <p className="mp-communication-preview-note">Esta prévia não dispara mensagens. O transporte por WhatsApp e e-mail não está configurado.</p>
        <label className="mp-console-field"><span>Título</span><input value={title} maxLength={160} onChange={event => setTitle(event.target.value)}/></label>
        <label className="mp-console-field"><span>Pergunta principal</span><textarea value={question} maxLength={1000} onChange={event => setQuestion(event.target.value)} rows={3}/></label>
        <label className="mp-console-field"><span>Vincular a evento <small>Opcional</small></span><select value={eventId} onChange={event => setEventId(event.target.value)}><option value="">Sem vínculo com evento</option>{events.map(event => <option value={event.id} key={event.id}>{event.title}</option>)}</select></label>
        <fieldset className="mp-campaign-filter-fieldset"><legend>Filtrar por evento</legend><select aria-label="Filtrar pessoas por participação em evento" value={eventFilter} onChange={event => {setEventFilter(event.target.value);setSelectedIds([]);}}><option value="all">Todos os eventos</option>{events.map(event => <option value={event.id} key={event.id}>{event.title}</option>)}</select></fieldset>
        <fieldset className="mp-campaign-filter-fieldset"><legend>Áreas de interesse</legend><div className="mp-campaign-interest-list">{interests.map(area => <label key={area}><input type="checkbox" checked={areas.includes(area)} onChange={() => toggleArea(area)}/>{area}</label>)}</div><small>Sem áreas selecionadas, todas as áreas entram no recorte.</small></fieldset>
        <fieldset className="mp-campaign-filter-fieldset"><legend>Destinatários</legend><div className="mp-campaign-recipient-mode"><label><input type="radio" name="campaign-recipient-mode" checked={mode === 'all'} onChange={() => setMode('all')}/>Todos os elegíveis</label><label><input type="radio" name="campaign-recipient-mode" checked={mode === 'individual'} onChange={() => setMode('individual')}/>Selecionar individualmente</label></div>
          <div className="mp-campaign-channels"><span>Canais desejados</span>{(['email','whatsapp'] as CampaignChannel[]).map(channel => <label key={channel}><input type="checkbox" checked={channels.includes(channel)} onChange={() => toggleChannel(channel)}/>{channel === 'email' ? <Mail size={15}/> : <MessageCircle size={15}/>} {channelLabel[channel]}</label>)}</div>
          <p className="mp-campaign-audience-count"><UsersRound size={16}/>{mode === 'all' ? filtered.length : chosen.length} destinatários elegíveis nesta prévia</p>
          {mode === 'individual' && <div className="mp-campaign-recipient-list">{filtered.map(person => <label key={person.id}><input type="checkbox" checked={selectedIds.includes(person.id)} onChange={() => toggleRecipient(person.id)}/><span><strong>{person.name}</strong><small>{person.email} · {person.phone}</small><small>Interesses: {person.areas.join(', ')}</small></span></label>)}{!filtered.length && <p>Nenhum contato fictício corresponde aos filtros e canais atuais.</p>}</div>}
        </fieldset>
        {notice && <p className="mp-event-notice" role="alert">{notice}</p>}
        {missing && <p id="campaign-missing" className="mp-event-notice" role="status">{missing}</p>}
        <div className="mp-event-actions"><button type="button" className="mp-console-primary" disabled={!!missing} aria-describedby={missing ? 'campaign-missing' : undefined} onClick={openReview}>Revisar campanha <ArrowRight size={16}/></button></div>
      </section>
      <aside className="mp-communication-history-column">
        <section className="mp-console-panel mp-event-panel mp-campaign-history">
          <header><div><p className="mp-eyebrow">Histórico local</p><h2>Campanhas preparadas</h2></div><span>{campaigns.length}</span></header>
          <label className="mp-event-search"><ClipboardList size={16}/><input aria-label="Pesquisar campanha" placeholder="Pesquisar campanha" value={historyQuery} onChange={event => setHistoryQuery(event.target.value)}/></label>
          {visibleHistory.length ? <div className="mp-campaign-history-list">{visibleHistory.map(campaign => <article key={campaign.id}><div className="mp-campaign-history-heading"><span className="mp-campaign-kind">Pesquisa</span><span className="mp-campaign-state">Preparada · prévia</span></div><h3>{campaign.title}</h3><p>{campaign.eventId ? events.find(event => event.id === campaign.eventId)?.title ?? 'Evento relacionado' : 'Sem evento vinculado'}</p><dl><div><dt>Selecionados</dt><dd>{campaign.recipientCount}</dd></div><div><dt>Enviados</dt><dd>{campaign.sendCount} <small>transporte indisponível</small></dd></div><div><dt>Respostas</dt><dd>{campaign.responseCount} <small>locais e simuladas</small></dd></div></dl><button type="button" className="mp-console-secondary" onClick={() => onNavigate('campaign-detail',campaign.eventId ?? undefined,campaign.id)}>Abrir página da campanha <ArrowRight size={15}/></button></article>)}</div> : <div className="mp-campaign-empty"><ClipboardList size={24}/><strong>Nenhuma campanha nesta prévia</strong><span>Crie e prepare uma pesquisa para vê-la aqui.</span></div>}
        </section>
        <section className="mp-console-panel mp-event-panel mp-campaign-channel-note"><h2>Envios e respostas</h2><p><strong>WhatsApp e e-mail:</strong> canais aparecem para planejamento; nenhum envio é realizado.</p><p>As respostas só aumentam quando uma pessoa envia o formulário público desta prévia no mesmo navegador.</p></section>
      </aside>
    </div>
    {confirmOpen && <div className="mp-event-modal-backdrop" onMouseDown={event => {if (event.target === event.currentTarget) setConfirmOpen(false);}}><section className="mp-console-panel mp-event-modal mp-campaign-review-modal" role="dialog" aria-modal="true" aria-labelledby="mp-campaign-review-title"><header><button type="button" className="mp-event-modal-back" onClick={() => setConfirmOpen(false)}><ArrowLeft size={16}/>Editar campanha</button><span className="mp-campaign-preview-pill">Prévia local</span></header><h2 id="mp-campaign-review-title">Confirmar preparação</h2><p>Confira filtros, canais e destinatários. A confirmação salva a campanha nesta prévia e não envia mensagens.</p><div className="mp-campaign-review-summary"><div><span>Formulário</span><strong>Pesquisa · {title}</strong></div><div><span>Evento</span><strong>{campaignEvent?.title ?? 'Sem vínculo'}</strong></div><div><span>Filtro de evento</span><strong>{eventFilter === 'all' ? 'Todos os eventos' : events.find(event => event.id === eventFilter)?.title}</strong></div><div><span>Áreas</span><strong>{areas.length ? areas.join(', ') : 'Todas'}</strong></div><div><span>Canais</span><strong>{channels.map(channel => channelLabel[channel]).join(' e ')}</strong></div><div><span>Público</span><strong>{mode === 'all' ? 'Todos os elegíveis' : 'Seleção individual'} · {chosen.length}</strong></div></div><h3>Destinatários da prévia ({chosen.length})</h3><div className="mp-campaign-review-recipients">{chosen.map(person => <div key={person.id}><strong>{person.name}</strong><span>{person.email} · {person.phone}</span><small>{person.areas.join(', ')} · canais autorizados na fixture: {channels.filter(channel => person.consent[channel]).map(channel => channelLabel[channel]).join(', ') || 'nenhum'}</small></div>)}</div><div className="mp-campaign-review-warning">Envios confirmados: 0. Transporte não configurado.</div><footer><button type="button" className="mp-console-secondary" onClick={() => setConfirmOpen(false)}>Voltar</button><button type="button" className="mp-console-primary" onClick={prepare}><Check size={16}/>Preparar campanha</button></footer></section></div>}
  </div>;
}

export function EventCampaigns({ eventId, eventTitle, onCreate, onOpen }: {
  eventId: string; eventTitle: string; onCreate: () => void;
  onOpen: (campaignId: string) => void;
}) {
  const campaigns = readPreviewCampaigns().filter(campaign => campaign.eventId === eventId);
  return <section className="mp-console-panel mp-event-panel mp-event-campaigns">
    <header><div><p className="mp-eyebrow">Comunicação</p><h2>Pesquisas</h2><p>Campanhas relacionadas a {eventTitle}.</p></div><button type="button" className="mp-console-secondary" onClick={onCreate}>Criar campanha</button></header>
    {campaigns.length ? <div className="mp-event-campaign-list">{campaigns.map(campaign => <article key={campaign.id}><div><span>Pesquisa</span><small>Preparada · prévia</small></div><strong>{campaign.title}</strong><p>Selecionados: {campaign.recipientCount} · enviados: 0 · respostas locais: {campaign.responseCount}</p><button type="button" className="mp-console-secondary" onClick={() => onOpen(campaign.id)}>Abrir campanha <ArrowRight size={15}/></button></article>)}</div> : <p>Nenhuma campanha vinculada ao evento nesta prévia.</p>}
  </section>;
}

export function CampaignDetailPreview({ campaign, events, onBack }: {
  campaign: PreviewCampaign | undefined; events: EventOption[]; onBack: () => void;
}) {
  const [current, setCurrent] = useState(campaign);
  useEffect(() => {
    const refresh = () => setCurrent(readPreviewCampaigns().find(item => item.id === campaign?.id));
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('storage', refresh); window.removeEventListener('focus', refresh); };
  }, [campaign?.id]);
  if (!current) return <main className="mp-theme mp-console mp-console-surface mp-event-app"><div className="mp-console-panel mp-event-panel"><h1>Campanha não encontrada</h1><p>Ela pode ter sido removida do armazenamento local do navegador.</p><button type="button" className="mp-console-secondary" onClick={onBack}>Voltar às pesquisas</button></div></main>;
  const event = events.find(item => item.id === current.eventId);
  return <main className="mp-theme mp-console mp-console-surface mp-event-app mp-campaign-detail">
    <header className="mp-console-intro"><div><p className="mp-eyebrow">Atuação política · Pesquisas</p><h1>{current.title}</h1><p>Pesquisa · {event?.title ?? 'Sem vínculo com evento'}</p></div><button type="button" className="mp-console-secondary" onClick={onBack}><ArrowLeft size={16}/>Voltar ao histórico</button></header>
    <div className="mp-event-grid mp-campaign-detail-metrics">{[['Situação','Preparada'],['Pessoas selecionadas',String(current.recipientCount)],['Envios confirmados',String(current.sendCount)],['Respostas na prévia',String(current.responseCount)]].map(([label,value])=><section className="mp-console-panel mp-event-panel" key={label}><span>{label}</span><strong>{value}</strong></section>)}</div>
    <section className="mp-console-panel mp-event-panel"><h2>Detalhes da campanha</h2><dl className="mp-campaign-detail-list"><div><dt>Pergunta pública</dt><dd>{current.question ?? 'Não definida'}</dd></div><div><dt>Canais planejados</dt><dd>{current.channels.map(channel => channelLabel[channel]).join(' e ')}</dd></div><div><dt>Áreas de interesse</dt><dd>{current.interestAreas.length ? current.interestAreas.join(', ') : 'Todas'}</dd></div><div><dt>Filtro de evento</dt><dd>{current.eventFilter === 'all' ? 'Todos os eventos' : events.find(item => item.id === current.eventFilter)?.title ?? 'Evento'}</dd></div><div><dt>Enviados</dt><dd>0 · transporte não configurado</dd></div><div><dt>Respostas</dt><dd>{current.responseCount} · enviadas por esta prévia local</dd></div><div><dt>Consentimentos para e-mail</dt><dd>{current.emailConsentCount}</dd></div><div><dt>Consentimentos para WhatsApp</dt><dd>{current.whatsappConsentCount}</dd></div></dl><a href={current.publicUrl} target="_blank" rel="noreferrer" className="mp-console-primary mp-campaign-public-link">Abrir formulário público <ArrowRight size={16}/></a></section>
    <p className="mp-communication-preview-note">Prévia local: respostas e dados do formulário não são enviados a um serviço. O armazenamento depende deste navegador.</p>
  </main>;
}
