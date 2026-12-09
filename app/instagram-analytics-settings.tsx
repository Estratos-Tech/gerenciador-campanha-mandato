'use client';

import { useEffect, useMemo, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  BarChart3,
  CalendarRange,
  ExternalLink,
  LoaderCircle,
  MessageCircle,
  Send,
  Sparkles,
  ThumbsUp,
  Trash2,
  TrendingUp,
  UsersRound,
  Video,
} from 'lucide-react';
import { functions } from '@/lib/firebase';
import { strategyErrorMessage } from '@/lib/strategy-error-message.mjs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';

type Status = {
  connected: boolean;
  username?: string;
  accountType?: string;
  profilePictureUrl?: string;
};

type Metrics = {
  period: { start: string; end: string };
  account: {
    username: string;
    followers: number;
    followersGained: number | null;
    profilePictureUrl?: string;
  };
  totals: {
    posts: number;
    reels: number;
    stories: number;
    likes: number;
    comments: number;
  };
  topContent: Array<{
    id: string;
    type: string;
    caption: string;
    permalink: string;
    timestamp: string;
    likes: number;
    comments: number;
    interactions: number;
  }>;
  byType: Array<{
    type: string;
    count: number;
    totalInteractions: number;
    averageInteractions: number;
  }>;
  notes: { stories: string; interactions: string; followers?: string };
};

type AiMessage = { id?: string; role: 'user' | 'assistant'; content: string };

const numberFormat = new Intl.NumberFormat('pt-BR');

function InstagramMark({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>;
}

function localIso(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function InstagramAnalyticsSettings({ mode = 'full', consoleView = false }: {
  mode?: 'full' | 'connection' | 'analytics';
  consoleView?: boolean;
}) {
  const today = useMemo(() => new Date(), []);
  const defaultStart = useMemo(() => {
    const value = new Date(today);
    value.setDate(value.getDate() - 29);
    return value;
  }, [today]);
  const [start, setStart] = useState(localIso(defaultStart));
  const [end, setEnd] = useState(localIso(today));
  const [status, setStatus] = useState<Status | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [analysis, setAnalysis] = useState('');
  const [candidateMessages, setCandidateMessages] = useState<AiMessage[]>([]);
  const [candidateMessage, setCandidateMessage] = useState('');
  const [candidateProfileReady, setCandidateProfileReady] = useState(false);
  const [candidateChatLoaded, setCandidateChatLoaded] = useState(false);
  const [candidateChatLoading, setCandidateChatLoading] = useState(mode === 'analytics');
  const [candidateChatError, setCandidateChatError] = useState('');
  const [statusFailed, setStatusFailed] = useState(false);
  const [metricsFailed, setMetricsFailed] = useState(false);
  const [busy, setBusy] = useState<'status' | 'connect' | 'metrics' | 'analysis' | 'disconnect' | ''>('status');
  const [chatBusy, setChatBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const campaignAdminCall = httpsCallable(functions, 'bootstrapAdmin');
  const call = (payload: Record<string, unknown>) =>
    campaignAdminCall({ namespace: 'instagram', ...payload });
  const strategyCall = (payload: Record<string, unknown>) =>
    campaignAdminCall({ namespace: 'strategy', ...payload });
  const showMessage = (text: string, isError = false) => {
    setMessage(text);
    setMessageIsError(isError);
  };

  async function loadStatus(loadAfter = true) {
    setBusy('status');
    setStatusFailed(false);
    showMessage('');
    try {
      const response: any = await call({ action: 'status' });
      setStatus(response.data);
      if (!response.data.connected) setMetrics(null);
      if (response.data.connected && loadAfter && mode !== 'connection') await loadMetrics();
    } catch (error: any) {
      setStatus(null);
      setStatusFailed(true);
      showMessage(strategyErrorMessage(error, 'Não foi possível consultar a conexão do Instagram.'), true);
    } finally {
      setBusy('');
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    if (code && state) {
      setBusy('connect');
      showMessage('Concluindo a conexão segura com o Instagram...');
      void call({ action: 'completeOauth', code, state })
        .then(() => {
          window.history.replaceState({}, '', '/configuracoes?instagram=connected');
          showMessage('Instagram conectado com sucesso.');
          return loadStatus();
        })
        .catch((error: any) => {
          window.history.replaceState({}, '', '/configuracoes?instagram=error');
          showMessage(strategyErrorMessage(error, 'Não foi possível conectar o Instagram.'), true);
          setBusy('');
        });
      return;
    }
    if (params.get('instagram') === 'connected') showMessage('Instagram conectado com sucesso.');
    if (params.get('instagram') === 'error') showMessage('Não foi possível conectar o Instagram.', true);
    if (mode === 'analytics') void loadCandidateChat();
    void loadStatus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadCandidateChat() {
    setCandidateChatLoading(true);
    setCandidateChatError('');
    try {
      const response: any = await strategyCall({ action: 'candidateChatBootstrap' });
      setCandidateMessages(response.data.messages || []);
      setCandidateProfileReady(Boolean(response.data.profile?.context));
      setCandidateChatLoaded(true);
    } catch (error: any) {
      setCandidateChatLoaded(false);
      setCandidateChatError(strategyErrorMessage(error, 'Não foi possível carregar a conversa sobre o candidato.'));
    } finally {
      setCandidateChatLoading(false);
    }
  }

  async function connect() {
    setBusy('connect');
    showMessage('');
    try {
      const response: any = await call({ action: 'beginOauth' });
      window.location.assign(response.data.url);
    } catch (error: any) {
      showMessage(strategyErrorMessage(error, 'Não foi possível iniciar a conexão.'), true);
      setBusy('');
    }
  }

  async function loadMetrics() {
    setBusy('metrics');
    setMetricsFailed(false);
    showMessage('');
    setAnalysis('');
    try {
      const response: any = await call({ action: 'metrics', start, end });
      setMetrics(response.data);
    } catch (error: any) {
      setMetricsFailed(true);
      showMessage(strategyErrorMessage(error, 'Não foi possível carregar as métricas.'), true);
    } finally {
      setBusy('');
    }
  }

  async function analyze() {
    setBusy('analysis');
    showMessage('');
    try {
      const response: any = await call({ action: 'analyze', start, end });
      setMetrics(response.data.metrics);
      setAnalysis(response.data.analysis);
      setMetricsFailed(false);
    } catch (error: any) {
      showMessage(strategyErrorMessage(error, 'Não foi possível gerar a análise estratégica.'), true);
    } finally {
      setBusy('');
    }
  }

  async function sendCandidateMessage() {
    const text = candidateMessage.trim();
    if (!text || chatBusy || !candidateChatLoaded) return;
    setChatBusy(true);
    setCandidateChatError('');
    try {
      const response: any = await strategyCall({ action: 'candidateChat', message: text, start, end });
      setCandidateMessages((items) => [...items, { role: 'user', content: text }, { role: 'assistant', content: response.data.answer }]);
      setCandidateMessage('');
      setCandidateProfileReady(Boolean(response.data.profile?.context));
    } catch (error: any) {
      setCandidateChatError(strategyErrorMessage(error, 'Não foi possível conversar com a IA agora.'));
    } finally {
      setChatBusy(false);
    }
  }

  async function clearCandidateConversation() {
    if (!candidateMessages.length || chatBusy) return;
    if (!window.confirm('Apagar todo o histórico da IA de Meu Resultado? Os dados do candidato, das estratégias e do Instagram não serão alterados.')) return;
    setChatBusy(true);
    setCandidateChatError('');
    try {
      await strategyCall({ action: 'clearCandidateMessages' });
      setCandidateMessages([]);
      setCandidateMessage('');
      showMessage('Histórico da IA de Meu Resultado apagado. A próxima conversa começará sem as mensagens antigas.');
    } catch (error: any) {
      setCandidateChatError(strategyErrorMessage(error, 'Não foi possível apagar o histórico da IA.'));
    } finally {
      setChatBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm('Desconectar esta conta do Instagram do software da campanha?')) return;
    setBusy('disconnect');
    try {
      await call({ action: 'disconnect' });
      setStatus({ connected: false });
      setMetrics(null);
      setAnalysis('');
      showMessage('Conta desconectada.');
    } catch (error: any) {
      showMessage(strategyErrorMessage(error, 'Não foi possível desconectar a conta.'), true);
    } finally {
      setBusy('');
    }
  }

  return (
    <section className={consoleView ? 'mp-console-panel mp-result-panel mp-result-social mt-7 space-y-5' : 'mandate-surface mt-7 space-y-5 rounded-3xl border bg-card p-5 sm:p-6'}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="mp-result-social-mark grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-fuchsia-600 via-pink-600 to-amber-500 text-white">
            <InstagramMark className="size-6" />
          </span>
          <div>
            <h2 className="text-xl font-black">{mode === 'connection' ? 'Conexão com o Instagram' : 'Desempenho no Instagram'}</h2>
            <p className="text-sm text-muted-foreground">
              {mode === 'connection'
                ? 'Conecte a conta profissional exclusiva desta campanha.'
                : 'Indicadores, evolução e análise estratégica da conta desta campanha.'}
            </p>
          </div>
        </div>
        {mode === 'analytics' ? (
          status?.connected ? <Badge className="mp-result-connected bg-emerald-600">@{status.username} conectado</Badge> : null
        ) : status?.connected ? (
          <div className="flex items-center gap-2">
            <Badge className="bg-emerald-600">Conectado</Badge>
            <Button variant="outline" size="sm" onClick={disconnect} disabled={Boolean(busy)}>
              {busy === 'disconnect' && <LoaderCircle className="animate-spin" />} Desconectar
            </Button>
          </div>
        ) : status ? (
          <Button onClick={connect} disabled={Boolean(busy)}>
            {busy === 'connect' ? <LoaderCircle className="animate-spin" /> : <InstagramMark className="size-4" />}
            Conectar Instagram
          </Button>
        ) : null}
      </div>

      {busy === 'status' && !status && (
        <div className="flex items-center gap-2 rounded-xl border p-4 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Conferindo conexão...
        </div>
      )}
      {message && <p role={messageIsError ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${messageIsError ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'border-border bg-muted'}`}>{message}</p>}
      {statusFailed && <Button variant="outline" disabled={Boolean(busy)} onClick={() => void loadStatus()}>Tentar carregar conexão novamente</Button>}

      {mode === 'analytics' && status && !status.connected && (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Conecte a conta profissional do Instagram em Configurações para visualizar os resultados.
        </p>
      )}

      {status?.connected && mode !== 'connection' && (
        <>
          <div className="mp-result-social-period flex flex-wrap items-center gap-4 rounded-2xl border bg-muted/30 p-4">
            {status.profilePictureUrl ? (
              <img src={status.profilePictureUrl} alt="Perfil do Instagram" className="size-14 rounded-full border object-cover" />
            ) : (
              <span className="grid size-14 place-items-center rounded-full border bg-background"><InstagramMark className="size-6" /></span>
            )}
            <div>
              <p className="font-black">@{status.username}</p>
              <p className="text-xs text-muted-foreground">{status.accountType || 'Conta profissional'}</p>
            </div>
            <div className="ml-auto flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-xs font-bold">
                Data inicial
                <Input type="date" value={start} max={end} onChange={(event) => setStart(event.target.value)} />
              </label>
              <label className="grid gap-1 text-xs font-bold">
                Data final
                <Input type="date" value={end} min={start} max={localIso(today)} onChange={(event) => setEnd(event.target.value)} />
              </label>
              <Button variant="outline" onClick={loadMetrics} disabled={Boolean(busy)}>
                {busy === 'metrics' ? <LoaderCircle className="animate-spin" /> : <CalendarRange />} Aplicar período
              </Button>
            </div>
          </div>

          {metricsFailed && metrics && <p role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Exibindo as últimas métricas carregadas ({metrics.period.start} a {metrics.period.end}). A consulta do período selecionado falhou.</p>}
          {metricsFailed && !metrics && <Button variant="outline" disabled={Boolean(busy)} onClick={() => void loadMetrics()}>Tentar carregar métricas novamente</Button>}

          {metrics && (
            <>
              <div className="mp-result-social-metrics grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
                <Metric icon={UsersRound} label="Seguidores" value={metrics.account.followers} />
                <Metric icon={TrendingUp} label="Ganhos no período" value={metrics.account.followersGained} unavailable="Coletando histórico" />
                <Metric icon={BarChart3} label="Posts" value={metrics.totals.posts} />
                <Metric icon={Video} label="Reels" value={metrics.totals.reels} />
                <Metric icon={ThumbsUp} label="Curtidas" value={metrics.totals.likes} />
                <Metric icon={MessageCircle} label="Comentários" value={metrics.totals.comments} />
              </div>
              <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
                <article className="mp-result-social-panel rounded-2xl border p-5">
                  <h3 className="font-black">Conteúdo por formato</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Inclui {numberFormat.format(metrics.totals.stories)} story(s) registrado(s) no período.</p>
                  <div className="mt-4 space-y-3">
                    {metrics.byType.map((item) => (
                      <div key={item.type} className="rounded-xl bg-muted/40 p-3">
                        <div className="flex justify-between gap-3"><b>{item.type}</b><span>{item.count} conteúdo(s)</span></div>
                        <p className="mt-1 text-xs text-muted-foreground">{numberFormat.format(item.totalInteractions || 0)} interações no total · média de {numberFormat.format(item.averageInteractions)} por conteúdo</p>
                      </div>
                    ))}
                  </div>
                </article>
                <article className="mp-result-social-panel rounded-2xl border p-5">
                  <h3 className="font-black">Conteúdos com maior resultado</h3>
                  <div className="mt-4 space-y-2">
                    {metrics.topContent.slice(0, 5).map((item) => (
                      <a key={item.id} href={item.permalink} target="_blank" rel="noreferrer" className="block rounded-xl border p-3 transition hover:border-primary/40 hover:bg-muted/30">
                        <div className="flex items-center justify-between gap-3"><Badge variant="outline">{item.type}</Badge><ExternalLink className="size-4 text-muted-foreground" /></div>
                        <p className="mt-2 line-clamp-2 text-sm">{item.caption || 'Conteúdo sem legenda'}</p>
                        <p className="mt-2 text-xs text-muted-foreground">{numberFormat.format(item.likes)} curtidas · {numberFormat.format(item.comments)} comentários</p>
                      </a>
                    ))}
                    {!metrics.topContent.length && <p className="text-sm text-muted-foreground">Nenhum conteúdo publicado no período.</p>}
                  </div>
                </article>
              </div>
              <article className="mp-result-social-panel rounded-2xl border border-primary/20 bg-primary/5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="flex items-center gap-2 font-black"><Sparkles className="text-primary" />Análise estratégica com IA</h3><p className="mt-1 text-sm text-muted-foreground">Compara formatos e conteúdos usando somente as métricas agregadas deste período.</p></div>
                  <Button onClick={analyze} disabled={Boolean(busy)}>{busy === 'analysis' ? <LoaderCircle className="animate-spin" /> : <Sparkles />}Analisar resultados</Button>
                </div>
                {analysis && <div className="mt-4 whitespace-pre-wrap rounded-xl bg-background p-4 text-sm leading-relaxed">{analysis}</div>}
              </article>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>{metrics.notes.interactions}</p><p>{metrics.notes.stories}</p>{metrics.notes.followers && <p>{metrics.notes.followers}</p>}
              </div>
            </>
          )}
        </>
      )}
      {mode === 'analytics' && (
        <article className={consoleView ? 'mp-result-social-panel p-5' : 'mandate-surface rounded-2xl border bg-card p-5'}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 font-black"><MessageCircle className="text-primary" />Converse com a IA sobre o candidato</h3>
              <p className="mt-1 text-sm text-muted-foreground">A conversa considera o perfil, os votos, as regiões, o financeiro e as estratégias. Inclui métricas do Instagram quando disponíveis.</p>
              {candidateChatLoaded && !candidateProfileReady && <p className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">Complete o perfil estratégico do candidato na aba Estratégias para respostas mais personalizadas.</p>}
            </div>
            <Button variant="outline" onClick={clearCandidateConversation} disabled={chatBusy || candidateChatLoading || !candidateMessages.length}>
              {chatBusy ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Limpar só esta conversa
            </Button>
          </div>
          {candidateChatError && <p role="alert" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{candidateChatError}</p>}
          {!candidateChatLoaded && !candidateChatLoading && <Button variant="outline" className="mt-3" onClick={() => void loadCandidateChat()}>Tentar carregar conversa</Button>}
          <div className="mt-4 max-h-[460px] space-y-3 overflow-y-auto rounded-2xl border bg-background p-4">
            {candidateMessages.map((item, index) => (
              <div key={item.id || index} className={`max-w-[92%] whitespace-pre-wrap rounded-2xl p-3 text-sm leading-relaxed ${item.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted'}`}>{item.content}</div>
            ))}
            {!candidateMessages.length && candidateChatError && !candidateChatLoaded && !candidateChatLoading && <p role="status" className="py-6 text-center text-sm text-muted-foreground">O histórico da conversa está indisponível. Tente carregar novamente.</p>}
            {!candidateMessages.length && candidateChatLoaded && !chatBusy && <p role="status" className="py-6 text-center text-sm text-muted-foreground">Pergunte como os resultados devem orientar as estratégias, os roteiros e as próximas decisões da campanha.</p>}
            {candidateChatLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Carregando conversa...</p>}
            {chatBusy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />A IA está analisando o contexto...</p>}
          </div>
          <div className="mt-3 flex gap-2">
            <Textarea aria-label="Mensagem sobre o candidato" className="min-h-20" disabled={!candidateChatLoaded || candidateChatLoading || chatBusy} value={candidateMessage} onChange={(event) => setCandidateMessage(event.target.value)} placeholder="Ex.: Com base no perfil do candidato e nos posts recentes, qual deve ser nossa prioridade nesta semana?" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendCandidateMessage(); } }} />
            <Button className="self-stretch px-5" onClick={() => void sendCandidateMessage()} disabled={!candidateChatLoaded || candidateChatLoading || chatBusy || !candidateMessage.trim()} aria-label="Enviar mensagem"><Send /></Button>
          </div>
        </article>
      )}
    </section>
  );
}

function Metric({ icon: Icon, label, value, unavailable }: { icon: any; label: string; value: number | null; unavailable?: string }) {
  return <article className="rounded-2xl border bg-card p-4"><Icon className="size-5 text-primary" /><p className="mt-3 text-xs font-bold uppercase text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-black">{value === null ? '—' : numberFormat.format(value)}</p>{value === null && unavailable && <p className="mt-1 text-[11px] text-muted-foreground">{unavailable}</p>}</article>;
}
