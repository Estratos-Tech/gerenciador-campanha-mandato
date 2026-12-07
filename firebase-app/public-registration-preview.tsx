import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, CheckCircle2, Trash2, UsersRound } from 'lucide-react';
import { localProfileKey, readLocalPublicProfile, readPreviewCampaigns, recordPreviewResponse, saveLocalPublicProfile } from '../app/event-screens/campaign-preview-store';
import '../components/prime/tokens.css';
import '../components/prime/console.css';
import '../app/mandate-soft-premium.css';
import './public-registration-preview.css';

const events: Record<string, { name: string; date: string; place: string }> = {
  'event-regional-saude': { name: 'Encontro Regional de Saúde', date: '18 de junho · 14h', place: 'Campinas, SP' },
  'event-liderancas': { name: 'Roda de conversa com lideranças', date: '22 de junho · 9h', place: 'Sorocaba, SP' },
  'event-bairros': { name: 'Agenda nos bairros', date: '28 de junho · 10h', place: 'Jundiaí, SP' },
};
function PublicRegistrationPreview() {
  const params = new URLSearchParams(window.location.search);
  const event = events[params.get('event') ?? ''];
  const campaign = readPreviewCampaigns().find(item => item.id === params.get('campaign'));
  const savedProfile = readLocalPublicProfile();
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState(savedProfile?.name ?? '');
  const [email, setEmail] = useState(savedProfile?.email ?? '');
  const [phone, setPhone] = useState(savedProfile?.phone ?? '');
  const [answer, setAnswer] = useState('');
  const [consents, setConsents] = useState({ response: false, email: false, whatsapp: false });
  const [message, setMessage] = useState('');
  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const stored = saveLocalPublicProfile({ name: name.trim(), email: email.trim(), phone: phone.trim() });
    if (campaign) recordPreviewResponse(campaign.id, { email: consents.email, whatsapp: consents.whatsapp });
    setSubmitted(true);
    setMessage(stored
      ? campaign
        ? 'Resposta salva nesta prévia. Os dados ficam neste navegador até você limpá-los.'
        : 'Inscrição simulada concluída. Os dados ficam neste navegador até você limpá-los.'
      : 'Prévia concluída; o navegador não permitiu guardar os dados localmente.');
  }
  function clearSavedData() {
    localStorage.removeItem(localProfileKey);
    setName(''); setEmail(''); setPhone('');
    setMessage('Dados locais removidos deste navegador.');
  }
  return <main className="mp-theme mp-console mp-public-registration" data-mp-theme="light">
    <header className="mp-public-brand"><span><UsersRound size={20}/></span><div><strong>Mandato Prime</strong><small>{campaign ? 'Pesquisa' : 'Inscrição em evento'}</small></div></header>
    <section className="mp-console-panel mp-public-card">
      <p className="mp-eyebrow">FORMULÁRIO PÚBLICO · PRÉVIA LOCAL</p>
      {(event || campaign) ? <>
        <div className="mp-public-event-banner"><span><CalendarDays size={22}/></span><div><small>{campaign ? 'PESQUISA' : 'INSCRIÇÃO NO EVENTO'}</small><strong>{campaign?.title ?? event?.name}</strong><p>{event ? <>{event.date}<i/> {event.place}</> : 'Mandato Participativo'}</p></div></div>
        {!submitted ? <>
          {campaign?.question && <section className="mp-google-question"><span>Pergunta da pesquisa</span><h1>{campaign.question}</h1><small>Obrigatória <b>*</b></small></section>}
          <h2>{campaign ? 'Sua resposta' : 'Seus dados para credenciamento'}</h2>
          <p>Preencha os campos abaixo. Esta prévia não envia dados ao gabinete.</p>
          <form onSubmit={submit}>
            <label className="mp-console-field"><span>Nome completo <b>*</b></span><input required autoComplete="name" maxLength={200} value={name} onChange={e => setName(e.target.value)} placeholder="Sua resposta"/></label>
            <label className="mp-console-field"><span>E-mail <b>*</b></span><input required autoComplete="email" type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@exemplo.com"/></label>
            <label className="mp-console-field"><span>Telefone <b>*</b></span><input required autoComplete="tel" type="tel" inputMode="tel" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} placeholder="(00) 00000-0000"/></label>
            {campaign && <label className="mp-console-field mp-google-answer"><span>Resposta <b>*</b></span><textarea required rows={5} maxLength={2000} value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Sua resposta"/></label>}
            <div className="mp-google-consents"><p>{campaign ? 'Consentimento para a resposta' : 'Consentimento para a inscrição'}</p><label className="mp-event-consent"><input type="checkbox" required checked={consents.response} onChange={e => setConsents(v => ({ ...v, response: e.target.checked }))}/><span>{campaign ? 'Concordo com o uso dos dados informados para registrar minha resposta a esta pesquisa.' : 'Concordo com o uso dos dados informados para organizar minha inscrição neste evento.'}</span></label>{campaign && <><p className="mp-google-consents-optional-title">Autorizações opcionais para comunicações futuras</p><label className="mp-event-consent"><input type="checkbox" checked={consents.email} onChange={e => setConsents(v => ({ ...v, email: e.target.checked }))}/><span>Aceito receber comunicações por e-mail.</span></label><label className="mp-event-consent"><input type="checkbox" checked={consents.whatsapp} onChange={e => setConsents(v => ({ ...v, whatsapp: e.target.checked }))}/><span>Aceito receber comunicações por WhatsApp.</span></label></>}</div>
            <p className="mp-google-memory-note">{savedProfile ? 'Seus dados foram preenchidos a partir do perfil salvo neste dispositivo. Você pode editá-los.' : 'Após concluir, nome, e-mail e telefone ficarão salvos neste dispositivo sem prazo de expiração.'}</p>
            <div className="mp-google-form-actions"><button className="mp-console-primary" type="submit">{campaign ? 'Enviar resposta da prévia' : 'Concluir inscrição simulada'}</button>{savedProfile && <button type="button" className="mp-console-secondary" onClick={clearSavedData}><Trash2 size={15}/>Limpar meus dados salvos</button>}</div>
          </form>
        </> : <div className="mp-public-status" role="status"><CheckCircle2 size={20}/><span>{message}</span></div>}
      </> : <><h1>{campaign ? 'Campanha não encontrada' : 'Evento não identificado'}</h1><p>Use o link ou QR Code da prévia correspondente.</p></>}
    </section>
    <p className="mp-public-footnote">Prévia local: respostas e envios não são transmitidos. Os dados salvos podem ser removidos pelo participante neste navegador.</p>
  </main>;
}
createRoot(document.getElementById('public-registration-root')!).render(<PublicRegistrationPreview/>);
