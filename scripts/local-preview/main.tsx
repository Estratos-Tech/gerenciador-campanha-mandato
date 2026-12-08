import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LegislativeResearchView } from '../../app/legislative-research-view';
import { MandateCommunication, MandateLegislativeActivity } from '../../app/mandate-content';
import { localQuery } from './real-panels';
import '../../app/globals.css';

const local = { publicName: '' };
(window as any).__previewInvoke = async (name: string, data: any) => {
  if (name === 'createPerson' && data.action === 'legislativeResearch') {
    const response = await fetch('/__preview/research', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    const result = await response.json() as { error?: string }; if (!response.ok) throw new Error(result.error || 'A consulta não concluiu.'); return result;
  }
  if (name === 'mandatePublicData') return localQuery({ ...data, name: data.name || local.publicName });
  throw new Error('Ação indisponível nesta prévia de consultas sob demanda.');
};
const originalFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url, location.href);
  if (url.origin !== location.origin) return Promise.reject(new Error('Rede externa bloqueada na prévia.'));
  return originalFetch(input, init);
};
const originalOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function(method: string, url: string | URL, ...rest: any[]) {
  if (new URL(url.toString(), location.href).origin !== location.origin) throw new Error('Rede externa bloqueada na prévia.');
  return (originalOpen as any).call(this, method, url, ...rest);
};
function App() {
  const [view, setView] = useState('candidate');
  const [dark, setDark] = useState(false);
  const [publicName, setPublicName] = useState('');
  const nav = [['candidate', 'Área do candidato — pesquisa'], ['communication', 'Comunicação'], ['legislative', 'Atividade legislativa']];
  return <div className={`${dark ? 'dark ' : ''}min-h-screen bg-background text-foreground`}>
    <div className="border-b bg-amber-50 px-5 py-3 text-center text-sm font-semibold text-amber-950" role="status">Prévia local · fontes reais · resultados temporários · sem banco ou envio de e-mail</div>
    <header className="border-b bg-card"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5"><div className="text-xl font-black text-primary">Mandato Prime</div><div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-full border px-4 py-2 text-sm" onClick={() => setDark(value => !value)}>{dark ? 'Usar tema claro' : 'Usar tema escuro'}</button><button className="min-h-11 rounded-full border px-4 py-2 text-sm" onClick={() => location.reload()}>Reiniciar tela</button></div></div></header>
    <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8"><nav aria-label="Telas da prévia" className="mb-7 flex flex-wrap gap-2">{nav.map(([id, label]) => <button key={id} aria-pressed={view === id} onClick={() => setView(id)} className={`rounded-full border px-5 py-3 text-sm font-bold ${view === id ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>{label}</button>)}</nav>
      <main key={view}>
        {view === 'candidate' && <LegislativeResearchView tenantId="local-preview-only" />}
        {view === 'communication' && <div className="space-y-5"><label className="grid gap-1 rounded-2xl border bg-white p-5 text-sm font-semibold">Nome público<input className="min-h-11 rounded-xl border px-3 py-2" value={publicName} onChange={e => { setPublicName(e.target.value); local.publicName = e.target.value; }} maxLength={150} /></label><MandateCommunication name={publicName} tenantId="local-preview-only" /></div>}
        {view === 'legislative' && <MandateLegislativeActivity />}
      </main>
      <p className="mt-8 text-xs leading-relaxed text-muted-foreground">O servidor consulta fontes oficiais e processa as respostas em memória. Não há arquivo de documentos, histórico, coleta agendada, boletim automático, autenticação Firebase ou banco nesta prévia. Falhas e cobertura parcial aparecem na consulta. Esta tela não certifica cobertura integral nem a integração em homologação.</p>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
