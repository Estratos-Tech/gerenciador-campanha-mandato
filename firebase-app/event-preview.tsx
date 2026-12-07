import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Moon, Sun } from 'lucide-react';
import '../components/prime/tokens.css';
import '../app/mandate-soft-premium.css';
import { EventScreens, type EventScreen } from '../app/event-screens';

function Preview() {
  const [screen, setScreen] = useState<EventScreen>('agenda');
  const [eventId, setEventId] = useState<string>();
  const [campaignId, setCampaignId] = useState<string>();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const items: Array<[EventScreen, string]> = [['agenda','Agenda'],['event-detail','Evento'],['check-in','Portaria'],['gallery','Álbum de fotos'],['territory','Território'],['qrcode','QR Code'],['communications','Pesquisas e feedback'],['reports','Relatórios']];
  return <div className="mp-theme mp-console" data-mp-theme={theme} style={{minHeight:'100vh'}}><nav style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,padding:12,background:'var(--mp-solid)',borderBottom:'1px solid var(--mp-border)'}}>{items.map(([key,label])=><button key={key} onClick={()=>setScreen(key)} style={{padding:'8px 11px',border:'1px solid var(--mp-border)',borderRadius:9,background:screen===key?'var(--mp-selected)':'var(--mp-control)',color:'var(--mp-ink)'}}>{label}</button>)}<button onClick={()=>setTheme(theme==='light'?'dark':'light')} style={{marginLeft:'auto',display:'inline-flex',alignItems:'center',gap:6,padding:'8px 11px',border:'1px solid var(--mp-border)',borderRadius:9,background:'var(--mp-control)',color:'var(--mp-ink)'}}>{theme==='light'?<Moon size={15}/>:<Sun size={15}/>}Tema {theme==='light'?'escuro':'claro'}</button></nav><EventScreens screen={screen} selectedEventId={eventId} selectedCampaignId={campaignId} onNavigate={(next,id,nextCampaignId)=>{setScreen(next);if(id)setEventId(id);if(nextCampaignId)setCampaignId(nextCampaignId);}} theme={theme}/></div>;
}
createRoot(document.getElementById('event-preview-root')!).render(<Preview/>);
