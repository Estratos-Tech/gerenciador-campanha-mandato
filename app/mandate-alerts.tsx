import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';

type Alert = { id: string; source: string; category: 'official' | 'news'; title: string; summary: string;
  relation: string; evidence: string; url: string; publishedAt: string; observedAt: string; read: boolean; baseline: boolean };
type Source = { source: string; status: string; baselineComplete: boolean; lastSuccessAt: string | null;
  message: string; warnings: string[]; unavailable: unknown[] };
type State = { unread: number; preferences: { emailOfficial: boolean; emailNews: boolean };
  sources: Source[]; events: Alert[]; emailDeliveries: { id: string; status: string; eventId: string; createdAt: string; error: string }[] };
const labels: Record<string, string> = { camara: 'Câmara', senado: 'Senado', stf: 'STF', news: 'Notícias na web' };
const date = (value: string | null) => value ? /^\d{4}-\d{2}-\d{2}$/.test(value)
  ? value.split('-').reverse().join('/')
  : new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Ainda não concluída';

export function MandateAlerts({ tenantId }: { tenantId?: string }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  async function call(action = 'state', extra: Record<string, unknown> = {}) {
    if (!tenantId) return;
    const result = await httpsCallable<Record<string, unknown>, State>(functions, 'manageMandateAlerts')({ tenantId, action, ...extra });
    setState(result.data);
  }
  useEffect(() => {
    let active = true;
    setState(null); setError('');
    if (!tenantId) return;
    setLoading(true);
    httpsCallable<Record<string, unknown>, State>(functions, 'manageMandateAlerts')({ tenantId, action: 'state' })
      .then(result => { if (active) setState(result.data); })
      .catch(reason => { if (active) setError(String(reason?.code || '').includes('permission-denied') ? 'Alertas disponíveis para administradores do tenant.' : 'Não foi possível carregar os alertas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId]);
  async function update(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setError(''); setNotice('');
    try { await call(action, extra); if (action === 'runNow') setNotice('Leitura de hoje agendada. O progresso aparecerá após a execução das fontes.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar a alteração.'); }
    finally { setBusy(false); }
  }
  if (!tenantId) return null;
  return <section className="rounded-2xl border bg-card p-5 space-y-4" aria-label="Alertas de Comunicação e Notícias">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="eyebrow">Monitoramento diário</p><h2 className="text-xl font-bold">Alertas de Comunicação e Notícias <span className="text-primary">{state?.unread ? `· ${state.unread} novos` : ''}</span></h2></div>
      <button type="button" className="rounded-full border px-4 py-2 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Fechar alertas' : 'Ver alertas'}</button>
    </div>
    {loading && <p role="status">Carregando alertas…</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {notice && <p role="status" className="text-primary">{notice}</p>}
    {expanded && state && <div className="space-y-5 border-t pt-4">
      <p className="text-sm text-muted-foreground">A primeira leitura de cada fonte estabelece a linha de base e não envia ocorrências anteriores. Notícias vêm somente dos metadados do Google News RSS; falhas e cobertura parcial ficam identificadas abaixo.</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={state.preferences.emailOfficial} onChange={event => void update('savePreferences', { ...state.preferences, emailOfficial: event.target.checked })}/> E-mail: falas e menções oficiais</label>
        <label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={state.preferences.emailNews} onChange={event => void update('savePreferences', { ...state.preferences, emailNews: event.target.checked })}/> E-mail: notícias pelo nome</label>
      </div>
      <p className="text-sm text-muted-foreground">O WhatsApp é autorizado por contato nas configurações do assistente. O e-mail exige remetente e provedor configurados pela plataforma.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => void update('runNow')}>Agendar leitura de hoje</button>
        <button type="button" disabled={busy} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => void update('state')}>Atualizar</button>
        <button type="button" disabled={busy || !state.unread} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => void update('readAll')}>Marcar todos como lidos</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {state.sources.map(source => <div className="rounded-xl border p-3 text-sm" key={source.source}><strong>{labels[source.source] || source.source}</strong><p>{source.status === 'complete' ? 'Consulta concluída' : source.status === 'partial' ? 'Cobertura parcial' : source.status === 'queued' ? 'Leitura agendada' : 'Falha na última consulta'}</p><p>Última coleta completa: {date(source.lastSuccessAt)}</p>{source.message && <p className="text-amber-700 dark:text-amber-300">{source.message}</p>}{source.unavailable.length > 0 && <p className="text-amber-700 dark:text-amber-300">{source.unavailable.length} item(ns) indisponíveis</p>}</div>)}
      </div>
      {!state.sources.length && <p>Primeira leitura diária ainda não realizada.</p>}
      {!!state.emailDeliveries?.length && <details className="rounded-xl border p-4 text-sm"><summary className="cursor-pointer font-bold">Últimas entregas por e-mail</summary><ul className="mt-3 space-y-2">{state.emailDeliveries.map(delivery => <li key={delivery.id} className="border-t pt-2">{date(delivery.createdAt)} · {delivery.status === 'accepted' ? 'Aceito pelo provedor' : delivery.status === 'blocked_configuration' ? 'Aguardando configuração' : delivery.status === 'delivery_unknown' ? 'Envio sem confirmação' : delivery.status === 'failed' ? 'Falha na entrega' : delivery.status === 'cancelled' ? 'Cancelado' : 'Na fila'}{delivery.error ? ` · ${delivery.error}` : ''}</li>)}</ul></details>}
      <div className="space-y-3">
        {state.events.filter(event => !event.baseline).map(event => <article key={event.id} className="rounded-xl border border-l-4 border-l-primary p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-primary">{event.category === 'news' ? 'Notícia pelo nome · Google News RSS' : `Comunicação oficial · ${labels[event.source] || event.source}`}</span><span className="text-sm">Publicado em {date(event.publishedAt)}</span></div>
          <h3 className="font-bold text-lg">{event.title}</h3>
          {event.summary && <p>{event.summary}</p>}
          <p className="text-sm text-muted-foreground">{event.relation} · {event.evidence}</p>
          <div className="flex flex-wrap justify-between gap-3"><a className="font-bold text-primary underline" href={event.url} target="_blank" rel="noopener noreferrer">Abrir na fonte ↗</a>{!event.read && <button type="button" disabled={busy} className="rounded-full border px-3 py-1 text-sm font-bold" onClick={() => void update('read', { id: event.id })}>Marcar como lido</button>}</div>
        </article>)}
        {!state.events.some(event => !event.baseline) && <p>Nenhum alerta novo. A ausência de alertas não confirma ausência de publicações nas fontes.</p>}
      </div>
    </div>}
  </section>;
}
