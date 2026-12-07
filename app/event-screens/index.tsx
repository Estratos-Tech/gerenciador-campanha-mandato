import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Bold, CalendarDays, Camera, Check, ChevronRight,
  Heading2, List as ListIcon, MapPin, Plus, QrCode, Search, Upload, X,
} from 'lucide-react';
import QRCode from 'react-qr-code';
import { EventSelectors } from './event-selectors';
import { CampaignDetailPreview, CommunicationPreview, EventCampaigns } from './communication-preview';
import { readPreviewCampaigns } from './campaign-preview-store';
import '../../components/prime/console.css';
import './event-screens.css';
import { readPoliticalEventPhotos, writePoliticalEventPhotos, type PoliticalEventPhoto } from '../political-screens/event-photos';

export type EventScreen = 'agenda' | 'event-detail' | 'check-in' | 'gallery' | 'territory' | 'reports' | 'qrcode' | 'event-qr' | 'communications' | 'campaign-detail';
export type EventRecord = { id: string; title: string; date: string; place: string; status: string; description: string };
export const eventRecords: EventRecord[] = [
  { id: 'event-regional-saude', title: 'Encontro Regional de Saúde', date: '18 jun 2026 · 14h', place: 'Campinas, SP', status: 'Publicado', description: 'Encontro com lideranças locais para tratar das demandas e prioridades de saúde da região.' },
  { id: 'event-liderancas', title: 'Roda de conversa com lideranças', date: '22 jun 2026 · 9h', place: 'Sorocaba, SP', status: 'Rascunho', description: 'Conversa aberta sobre prioridades e encaminhamentos do território.' },
  { id: 'event-bairros', title: 'Agenda nos bairros', date: '28 jun 2026 · 10h', place: 'Jundiaí, SP', status: 'Publicado', description: 'Agenda de escuta e acompanhamento das demandas locais.' },
];

type EventRegistrant = { id: string; eventId: string; name: string; email: string; initials: string; portraitUrl?: string; state: 'registered' | 'withdrawn'; consentedToImage: boolean; consentedToRoster: boolean };
const previewPortrait = (background: string, shirt: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${background}"/><path d="M8 64c2-15 11-22 24-22s22 7 24 22" fill="${shirt}"/><ellipse cx="32" cy="27" rx="13" ry="16" fill="#e7b894"/><path d="M19 26c0-13 7-19 15-19 11 0 17 8 14 22-2-5-6-8-10-10-5 5-11 7-19 7z" fill="#382b28"/><circle cx="27" cy="28" r="1" fill="#382b28"/><circle cx="37" cy="28" r="1" fill="#382b28"/><path d="M28 35q4 3 8 0" fill="none" stroke="#995f53" stroke-width="1.5" stroke-linecap="round"/></svg>`)}`;
// Preview-only event roster. Production C08 must return only active registrations
// whose current, purpose-specific consents allow the private roster projection.
const eventRegistrations: EventRegistrant[] = [
  { id: 'reg-campinas-001', eventId: 'event-regional-saude', name: 'Marina Souza', email: 'marina.souza@email.com', initials: 'MS', portraitUrl: previewPortrait('#e8d8f4','#8a6ca4'), state: 'registered', consentedToImage: true, consentedToRoster: true },
  { id: 'reg-campinas-002', eventId: 'event-regional-saude', name: 'João Pereira', email: 'joao.pereira@email.com', initials: 'JP', portraitUrl: previewPortrait('#d8e9e9','#587f80'), state: 'registered', consentedToImage: true, consentedToRoster: true },
  { id: 'reg-campinas-003', eventId: 'event-regional-saude', name: 'Lívia Martins', email: 'livia.martins@email.com', initials: 'LM', portraitUrl: previewPortrait('#f2e1d5','#a97960'), state: 'registered', consentedToImage: false, consentedToRoster: true },
  { id: 'reg-campinas-004', eventId: 'event-regional-saude', name: 'Carlos Mendes', email: 'carlos.mendes@email.com', initials: 'CM', portraitUrl: previewPortrait('#e0e7f4','#667da9'), state: 'withdrawn', consentedToImage: true, consentedToRoster: true },
  { id: 'reg-sorocaba-001', eventId: 'event-liderancas', name: 'Fernanda Lima', email: 'fernanda.lima@email.com', initials: 'FL', portraitUrl: previewPortrait('#f3dfd7','#b47869'), state: 'registered', consentedToImage: true, consentedToRoster: true },
  { id: 'reg-sorocaba-002', eventId: 'event-liderancas', name: 'Pedro Alves', email: 'pedro.alves@email.com', initials: 'PA', portraitUrl: previewPortrait('#dbe9dd','#668669'), state: 'registered', consentedToImage: true, consentedToRoster: true },
  { id: 'reg-jundiai-001', eventId: 'event-bairros', name: 'Aline Costa', email: 'aline.costa@email.com', initials: 'AC', portraitUrl: previewPortrait('#e4e0f2','#7668a4'), state: 'registered', consentedToImage: true, consentedToRoster: true },
];

export function EventScreens({ screen, onNavigate, theme = 'light', selectedEventId, selectedCampaignId }: {
  screen: EventScreen;
  onNavigate: (screen: EventScreen, eventId?: string, campaignId?: string) => void;
  theme?: 'light' | 'dark';
  selectedEventId?: string;
  selectedCampaignId?: string;
}) {
  const [notice, setNotice] = useState('');
  const [profileRegistrationId, setProfileRegistrationId] = useState<string | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [markPhotoId, setMarkPhotoId] = useState<string>('');
  const [historyByEvent, setHistoryByEvent] = useState<Record<string, string[]>>({});
  const [query, setQuery] = useState('');
  const [newEventOpen, setNewEventOpen] = useState(false);
  const [notesByEvent, setNotesByEvent] = useState<Record<string, string>>({});
  const [savedNotesByEvent, setSavedNotesByEvent] = useState<Record<string, boolean>>({});
  const [photosByEvent, setPhotosByEvent] = useState<Record<string, PoliticalEventPhoto[]>>(() => readPoliticalEventPhotos().reduce<Record<string, PoliticalEventPhoto[]>>((groups, photo) => ({ ...groups, [photo.eventId]: [...(groups[photo.eventId] ?? []), photo] }), {}));
  const selectedEvent = eventRecords.find(event => event.id === selectedEventId) ?? eventRecords[0];
  const selectedCampaign = readPreviewCampaigns().find(campaign => campaign.id === selectedCampaignId);
  const publicFormUrl = useMemo(() => {
    const url = new URL('/public-registration-preview.html', window.location.origin);
    url.searchParams.set('event', selectedEvent.id);
    return url.toString();
  }, [selectedEvent.id]);
  const notes = notesByEvent[selectedEvent.id] ?? '## Assunto tratado\n\n\n## Compromissos firmados\n\n\n## Outros pontos definidos pela assessoria\n\n';
  const canShowPhoto = (photo: PoliticalEventPhoto) => (photo.registrationIds ?? []).every(id => eventRegistrations.some(person => person.id === id && person.eventId === photo.eventId && person.state === 'registered' && person.consentedToImage && person.consentedToRoster));
  const eventPhotos = (photosByEvent[selectedEvent.id] ?? []).filter(canShowPhoto);
  const shell = (eyebrow: string, title: string, sub: string, children: ReactNode, action?: ReactNode) => <main className="mp-theme mp-console mp-console-surface mp-event-app" data-mp-theme={theme}><header className="mp-console-intro"><div><p className="mp-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{sub}</p></div>{action}</header>{notice && <p className="mp-event-notice" role="status">{notice}</p>}{children}</main>;
  const button = (label: string, fn: () => void, primary = false) => <button className={primary ? 'mp-console-primary' : 'mp-console-secondary'} onClick={fn} type="button">{primary && <Plus size={16} />}{label}</button>;
  const panel = (title: string, children: ReactNode) => <><section className="mp-console-panel mp-event-panel"><h2>{title}</h2>{children}</section>{title === 'Descrição do evento' && screen === 'event-detail' && <EventCampaigns eventId={selectedEvent.id} eventTitle={selectedEvent.title} onCreate={() => onNavigate('communications', selectedEvent.id)} onOpen={campaignId => onNavigate('campaign-detail', selectedEvent.id, campaignId)}/>}</>;
  const field = (label: string, hint?: string) => <label className="mp-console-field"><span>{label}</span><input placeholder={hint ?? label}/></label>;
  const navigateToEvent = (id = selectedEvent.id) => onNavigate('event-detail', id);
  function updateNotes(value: string) {
    setNotesByEvent(items => ({ ...items, [selectedEvent.id]: value }));
    setSavedNotesByEvent(items => ({ ...items, [selectedEvent.id]: false }));
  }
  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const added = await Promise.all(Array.from(files).map(async file => ({
      id: `${file.name}-${crypto.randomUUID()}`, eventId: selectedEvent.id, eventTitle: selectedEvent.title,
      eventDate: selectedEvent.date, eventPlace: selectedEvent.place, eventDescription: selectedEvent.description,
      registrationIds: [], personId: '', fileName: file.name, dataUrl: await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file); }),
    })));
    setHistoryByEvent(items => ({ ...items, [selectedEvent.id]: [`${added.length} foto(s) adicionada(s) nesta sessão`, ...(items[selectedEvent.id] ?? [])] }));
    setPhotosByEvent(items => {
      const next = { ...items, [selectedEvent.id]: [...(items[selectedEvent.id] ?? []), ...added] };
      if (!writePoliticalEventPhotos(Object.values(next).flat())) setNotice('O tamanho das fotos ultrapassa o espaço disponível nesta sessão.');
      return next;
    });
  }
  function togglePhotoRegistrant(photoId: string, registrationId: string) {
    setHistoryByEvent(items => ({ ...items, [selectedEvent.id]: [`Vínculo de inscrição em foto alterado nesta sessão`, ...(items[selectedEvent.id] ?? [])] }));
    setPhotosByEvent(items => {
      const next = { ...items, [selectedEvent.id]: (items[selectedEvent.id] ?? []).map(photo => {
        if (photo.id !== photoId) return photo;
        const registrationIds = photo.registrationIds ?? [];
        const updated = registrationIds.includes(registrationId)
          ? registrationIds.filter(id => id !== registrationId)
          : [...registrationIds, registrationId];
        return { ...photo, registrationIds: updated, personId: '' };
      }) };
      writePoliticalEventPhotos(Object.values(next).flat());
      return next;
    });
  }
  const profileRegistration = eventRegistrations.find(person => person.id === profileRegistrationId && person.eventId === selectedEvent.id && person.state === 'registered' && person.consentedToRoster && person.consentedToImage);
  const selectedPhoto = eventPhotos.find(photo => photo.id === selectedPhotoId);
  const eligibleRegistrants = eventRegistrations.filter(person => person.eventId === selectedEvent.id && person.state === 'registered' && person.consentedToImage && person.consentedToRoster);
  const eventModal = newEventOpen && <div className="mp-event-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setNewEventOpen(false); }}><section className="mp-console-panel mp-event-modal" role="dialog" aria-modal="true" aria-labelledby="mp-event-modal-title"><header><button type="button" className="mp-event-modal-back" onClick={() => setNewEventOpen(false)}><ArrowLeft size={17}/>Voltar</button><button type="button" className="mp-event-modal-close" aria-label="Fechar modal" onClick={() => setNewEventOpen(false)}><X size={18}/></button></header><h2 id="mp-event-modal-title">Novo evento</h2><p>Informe os dados básicos para preparar o cadastro do evento.</p><form onSubmit={event => { event.preventDefault(); setNotice('Prévia concluída. Os dados não foram enviados nem gravados.'); setNewEventOpen(false); }}><div className="mp-event-fields"><label className="mp-console-field"><span>Nome do evento</span><input required placeholder="Ex.: Encontro regional"/></label><label className="mp-console-field"><span>Data e horário</span><input required type="datetime-local"/></label><label className="mp-console-field"><span>Município e local</span><input required placeholder="Local · Cidade, UF"/></label><label className="mp-console-field"><span>Responsável do gabinete</span><input placeholder="Nome do responsável"/></label></div><EventSelectors/><label className="mp-console-field"><span>Descrição</span><textarea placeholder="Contexto e informações públicas do encontro"/></label><footer><button type="button" className="mp-console-secondary" onClick={() => setNewEventOpen(false)}>Cancelar</button><button type="submit" className="mp-console-primary"><Check size={16}/>Preparar cadastro</button></footer></form></section></div>;

  if (screen === 'agenda') return shell('Atuação política · Agenda', 'Agenda e gestão de eventos', 'Organize encontros, atividades e o contexto do gabinete. Prévia com dados demonstrativos.', <><div className="mp-event-toolbar"><label className="mp-event-search"><Search size={17}/><input placeholder="Buscar evento ou cidade" value={query} onChange={event=>setQuery(event.target.value)}/></label><button className="mp-console-secondary" type="button" onClick={()=>onNavigate('check-in', selectedEvent.id)}><QrCode size={16}/> Portaria e check-in</button></div><div className="mp-event-two-col"><section className="mp-console-panel mp-event-panel"><h2>Eventos</h2><div className="mp-event-list">{eventRecords.filter(event=>`${event.title} ${event.place}`.toLowerCase().includes(query.toLowerCase())).map(event=><button type="button" className="mp-console-secondary" key={event.id} onClick={()=>onNavigate('agenda',event.id)} aria-pressed={selectedEvent.id===event.id}><span>{event.title}<small>{event.date} · {event.place} · {event.status}</small></span></button>)}</div></section>{panel(selectedEvent.title,<><p><CalendarDays size={16}/>{selectedEvent.date}</p><p><MapPin size={16}/>{selectedEvent.place}</p><p>{selectedEvent.description}</p><div className="mp-event-actions"><button className="mp-console-secondary" type="button" onClick={()=>navigateToEvent()}>Preparação e contexto <ChevronRight size={16}/></button><button className="mp-console-secondary" type="button" onClick={()=>onNavigate('check-in',selectedEvent.id)}>Abrir portaria</button></div></>)}</div>{eventModal}</>, button('Novo evento',()=>setNewEventOpen(true),true));

  if (screen === 'event-detail') return shell(
    'Atuação política · Agenda',
    selectedEvent.title,
    `${selectedEvent.date} · ${selectedEvent.place}`,
    <>
      <div className="mp-event-tabs">
        <button type="button" onClick={() => onNavigate('event-qr', selectedEvent.id)}>QR Code do evento</button>
      </div>
      {panel('Descrição do evento', <>
        <p className="mp-event-description">{selectedEvent.description}</p>
        <div className="mp-event-people">
          <h3>Pessoas marcadas no evento</h3>
          <div className="mp-event-selected-registrants">
            {Array.from(new Set(eventPhotos.flatMap(photo => photo.registrationIds ?? [])))
              .map(id => eligibleRegistrants.find(person => person.id === id))
              .filter((person): person is EventRegistrant => Boolean(person))
              .map(person => <button type="button" key={person.id} onClick={() => setProfileRegistrationId(person.id)}>{person.name}</button>)}
            {!eventPhotos.some(photo => (photo.registrationIds ?? []).some(id => eligibleRegistrants.some(person => person.id === id))) && <span>Nenhuma inscrição marcada.</span>}
          </div>
          <details className="mp-event-registrant-picker">
            <summary>Marcar outras pessoas</summary>
            <div className="mp-event-registrant-options">
              <label className="mp-console-field"><span>Foto do evento</span><select value={eventPhotos.some(photo => photo.id === markPhotoId) ? markPhotoId : (eventPhotos[0]?.id ?? '')} onChange={event => setMarkPhotoId(event.target.value)}><option value="" disabled>Selecione uma foto</option>{eventPhotos.map(photo => <option value={photo.id} key={photo.id}>{photo.fileName}</option>)}</select></label>
              {eventPhotos.length ? eligibleRegistrants.map(person => {
                const photo = eventPhotos.find(item => item.id === (eventPhotos.some(item => item.id === markPhotoId) ? markPhotoId : eventPhotos[0].id));
                return <label className="mp-event-registrant-option" key={person.id}><input type="checkbox" checked={(photo?.registrationIds ?? []).includes(person.id)} onChange={() => { if (photo) togglePhotoRegistrant(photo.id, person.id); }}/><span>{person.name}</span></label>;
              }) : <p className="mp-event-registrant-empty">Adicione uma foto antes de marcar pessoas. A marcação usa inscrições, sem criar pessoa no diretório.</p>}
            </div>
          </details>
        </div>
        <label className="mp-event-photo-upload" htmlFor="mp-event-photo-files"><Upload size={17}/>Adicionar fotos</label>
        <input id="mp-event-photo-files" className="mp-event-file-input" type="file" accept="image/png,image/jpeg" multiple onChange={event => { void addPhotos(event.currentTarget.files); event.currentTarget.value = ''; }}/>
        <span className="mp-event-upload-hint">Selecione várias imagens de uma vez. Associe inscrições ativas deste evento a cada foto.</span>
        {eventPhotos.length > 0 && <div className="mp-event-upload-grid">{eventPhotos.map(photo => {
          const visible = eligibleRegistrants.filter(person => (photo.registrationIds ?? []).includes(person.id));
          return <article className="mp-event-uploaded-photo" key={photo.id}><button type="button" className="mp-event-uploaded-thumbnail" onClick={() => setSelectedPhotoId(photo.id)} aria-label={`Abrir foto ${photo.fileName}`}><img src={photo.dataUrl} alt={photo.fileName}/></button><strong title={photo.fileName}>{photo.fileName}</strong>{visible.length > 0 && <div className="mp-event-selected-registrants" aria-label="Pessoas vinculadas">{visible.map(person => <button type="button" key={person.id} onClick={() => setProfileRegistrationId(person.id)}>{person.name}</button>)}</div>}</article>;
        })}</div>}
        <div className="mp-event-history"><h3>Histórico</h3><ul>{(historyByEvent[selectedEvent.id] ?? []).map((entry, index) => <li key={`${entry}-${index}`}>{entry}</li>)}{!(historyByEvent[selectedEvent.id] ?? []).length && <li>Nenhuma alteração registrada nesta sessão.</li>}</ul></div>
      </>)}
      {panel('Registro do encontro', <>
        <p>Organize o que foi tratado, os compromissos e as observações da assessoria.</p>
        <div className="mp-markdown-toolbar" aria-label="Ferramentas de formatação"><button type="button" title="Negrito" onClick={() => updateNotes(`${notes}**texto em negrito**`)}><Bold size={16}/></button><button type="button" title="Título" onClick={() => updateNotes(`${notes}\n## Novo tópico\n`)}><Heading2 size={16}/></button><button type="button" title="Lista" onClick={() => updateNotes(`${notes}\n- Item da lista\n`)}><ListIcon size={16}/></button></div>
        <label className="mp-markdown-label" htmlFor="mp-event-notes">Anotações em Markdown</label><textarea id="mp-event-notes" className="mp-event-markdown" value={notes} onChange={event => updateNotes(event.target.value)} spellCheck="true"/>
        <div className="mp-event-editor-footer"><span>Markdown · edição livre para a assessoria</span><button className="mp-console-primary" type="button" onClick={() => {setSavedNotesByEvent(items => ({...items, [selectedEvent.id]: true})); setHistoryByEvent(items => ({...items, [selectedEvent.id]: ['Anotações salvas nesta sessão', ...(items[selectedEvent.id] ?? [])]}));}}>Salvar anotações</button></div>
        {savedNotesByEvent[selectedEvent.id] && <p className="mp-event-success" role="status"><Check size={16}/>Anotações mantidas nesta sessão; ainda não foram sincronizadas.</p>}
      </>)}
      <div className="mp-event-actions">{button('Abrir portaria', () => onNavigate('check-in', selectedEvent.id))}</div>
      {profileRegistration && <div className="mp-event-modal-backdrop" onMouseDown={event => {if (event.target === event.currentTarget) setProfileRegistrationId(null);}}><section className="mp-console-panel mp-event-modal mp-event-registrant-profile" role="dialog" aria-modal="true" aria-labelledby="mp-registrant-title"><header><span>Perfil da inscrição</span><button type="button" className="mp-event-modal-close" aria-label="Fechar perfil" onClick={() => setProfileRegistrationId(null)}><X size={18}/></button></header><div className="mp-event-registrant-avatar">{profileRegistration.portraitUrl ? <img src={profileRegistration.portraitUrl} alt=""/> : profileRegistration.initials}</div><h2 id="mp-registrant-title">{profileRegistration.name}</h2><p>Inscrição ativa em {selectedEvent.title}. Identidade autodeclarada, separada do diretório político.</p><small>E-mail exibido nesta prévia conforme consentimento específico de lista.</small><p>{profileRegistration.email}</p></section></div>}
      {selectedPhoto && <div className="mp-event-modal-backdrop" onMouseDown={event => {if (event.target === event.currentTarget) setSelectedPhotoId(null);}}><section className="mp-console-panel mp-event-modal mp-event-photo-viewer" role="dialog" aria-modal="true" aria-label={`Foto ${selectedPhoto.fileName}`}><header><strong>{selectedEvent.title}</strong><button type="button" className="mp-event-modal-close" aria-label="Fechar foto" onClick={() => setSelectedPhotoId(null)}><X size={18}/></button></header><img src={selectedPhoto.dataUrl} alt={selectedPhoto.fileName}/><div className="mp-event-selected-registrants">{eligibleRegistrants.filter(person => (selectedPhoto.registrationIds ?? []).includes(person.id)).map(person => <button type="button" key={person.id} onClick={() => {setSelectedPhotoId(null); setProfileRegistrationId(person.id);}}>{person.name}</button>)}</div></section></div>}
    </>,
  );

  if (screen === 'communications') return <CommunicationPreview events={eventRecords} selectedEventId={selectedEventId} onNavigate={onNavigate}/>;

if (screen === 'campaign-detail') return <CampaignDetailPreview campaign={selectedCampaign} events={eventRecords} onBack={() => onNavigate('communications', selectedEventId)}/>;

if (screen === 'check-in') return shell('Atuação política · Portaria', 'Credenciamento e leitura de entrada', `${selectedEvent.title} · Prévia local`, <><div className="mp-event-two-col">{panel('Validar QR de entrada', <><div className="mp-event-callout"><QrCode size={19}/>Leitura e validação de QR indisponíveis nesta prévia.</div>{field('Código da credencial', 'Leia ou digite o código')}<button className="mp-console-primary" disabled type="button">Confirmar entrada</button></>)}{panel('QR de inscrição no evento', <><div className="mp-event-qr"><QRCode value={publicFormUrl} size={180} bgColor="transparent" fgColor="currentColor"/></div><p>Link de prévia para {selectedEvent.title}.</p></>)}</div>{panel('Lista de inscritos e check-in manual', <><label className="mp-event-search"><Search size={17}/><input placeholder="Filtrar inscrito por nome" value={query} onChange={event=>setQuery(event.target.value)}/></label><div className="mp-event-list">{eventRegistrations.filter(person=>person.eventId===selectedEvent.id && person.state==='registered' && person.name.toLowerCase().includes(query.toLowerCase())).map(person=><span key={person.id}>{person.name}<small>Inscrição de demonstração · check-in indisponível</small></span>)}</div></>)}</>);

  if (screen === 'gallery') return shell('Atuação política · Álbum de fotos', 'Álbum de fotos', 'Fotos organizadas por evento, com acesso e uso de imagem sujeitos às permissões vigentes.', <>{eventRecords.map(event=><section className="mp-event-album-group" key={event.id}><header><div><h2>{event.title}</h2><p>{event.date} · {event.place}</p></div><span>{(photosByEvent[event.id] ?? []).filter(canShowPhoto).length} fotos</span></header><div className="mp-event-gallery-grid">{(photosByEvent[event.id] ?? []).filter(canShowPhoto).map(photo=><button type="button" key={photo.id} onClick={()=>navigateToEvent(event.id)} aria-label={`Abrir evento ${event.title} e foto ${photo.fileName}`}><img src={photo.dataUrl} alt={photo.fileName}/></button>)}{!(photosByEvent[event.id] ?? []).filter(canShowPhoto).length && <button type="button" className="mp-event-thumbnail mp-event-thumbnail-wide" onClick={()=>navigateToEvent(event.id)} aria-label={`Abrir evento ${event.title}`}><Camera size={25}/></button>}</div></section>)}</>);

  if (screen === 'territory') return shell('Atuação política · Território', 'Resumo territorial', 'Visão por localidade, mantendo atividades e confirmações oficiais separadas.', <><div className="mp-event-toolbar"><select aria-label="Período"><option>Mandato 2023–2026</option><option>2026</option></select><select aria-label="Município"><option>Todos os municípios</option><option>Campinas</option></select><button className="mp-console-secondary" onClick={()=>setNotice('Filtros locais aplicados.')}>Aplicar recorte</button></div><div className="mp-event-grid mp-event-kpis">{[['Eventos','184'],['Municípios com eventos','42'],['Check-ins internos','1.920'],['Fotos no acervo','148']].map(([label,value])=><div className="mp-console-panel mp-event-panel" key={label}><span>{label}</span><strong className="mp-event-number">{value}</strong></div>)}</div>{panel('Eventos por território',<div className="mp-event-list"><span>Campinas, SP <small>12 eventos</small></span><span>Sorocaba, SP <small>8 eventos</small></span></div>)}</>);

  if (screen === 'qrcode') return shell('Atuação política · Captação', 'QR Code Avulso', 'Prévia de captação por assessor, independente de eventos.', <div className="mp-event-qr-layout">{panel('Cadastro por assessor', <><div className="mp-event-callout"><QrCode size={19}/>A emissão de credenciais está indisponível nesta prévia.</div><p>O QR de cadastro será gerado a partir de uma credencial do assessor. A origem será definida pelo servidor.</p><button className="mp-console-primary" type="button" disabled>Gerar QR Code</button></>)}</div>);

  if (screen === 'event-qr') return shell('Atuação política · Cadastro', `QR Code · ${selectedEvent.title}`, 'Este QR Code abre o cadastro público vinculado a este evento.', <div className="mp-event-qr-layout">{panel('Cadastro público do evento',<><div className="mp-event-qr"><QRCode value={publicFormUrl} size={232} bgColor="transparent" fgColor="currentColor"/></div><p>{selectedEvent.title} · {selectedEvent.date}</p><a className="mp-event-public-link" href={publicFormUrl}>{publicFormUrl}</a><div className="mp-event-actions"><a className="mp-console-primary mp-event-link-button" href={publicFormUrl} target="_blank" rel="noreferrer">Abrir cadastro público <ChevronRight size={16}/></a><button className="mp-console-secondary" type="button" onClick={()=>{void navigator.clipboard?.writeText(publicFormUrl);setNotice('Link copiado.');}}>Copiar link</button></div><small>O formulário público abre sem autenticação.</small></>)}</div>);

  return shell('Atuação política · Relatórios', 'Retrospectiva e relatórios', 'Filtros e indicadores por período, território e pauta. Dados financeiros e entregas mantêm evidências separadas.', <>{panel('Recortes do relatório',<div className="mp-event-fields">{field('Período','Mandato 2023–2026')}{field('Município','Todos os municípios')}{field('Pauta','Todas as pautas')}{button('Aplicar recorte',()=>setNotice('Recorte aplicado.'))}</div>)}<div className="mp-event-kpis mp-event-grid">{[['Eventos','184'],['Municípios','42'],['Participações registradas','1.920'],['Fotos no acervo','148']].map(([label,value])=><div key={label} className="mp-console-panel mp-event-panel"><span>{label}</span><strong className="mp-event-number">{value}</strong></div>)}</div>{panel('Relatório executivo',<><p>Dados financeiros e confirmação de entrega não foram carregados nesta tela.</p><div className="mp-event-list"><span>Campinas · Saúde <small>Valores e etapas oficiais não carregados</small></span><span>Sorocaba · Educação <small>Entrega não confirmada por esta tela</small></span></div>{button('Exportar relatório',()=>setNotice('Exportação indisponível.'))}</>)}</>);
}
