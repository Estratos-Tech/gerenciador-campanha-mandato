'use client';

import { useEffect, useMemo, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  ArrowLeft,
  BarChart3,
  Check,
  ExternalLink,
  Lightbulb,
  LoaderCircle,
  MessageCircle,
  Plus,
  Save,
  Search,
  Send,
  Sparkles,
  Target,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { functions } from '@/lib/firebase';
import { strategyErrorMessage } from '@/lib/strategy-error-message.mjs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type CandidateProfile = {
  name: string;
  candidateNumber?: string;
  uf?: string;
  context?: string;
};

type Post = {
  id: string;
  type: string;
  caption: string;
  permalink: string;
  timestamp: string;
  thumbnailUrl?: string;
  likes: number;
  comments: number;
  interactions: number;
};

type Strategy = {
  id: string;
  title: string;
  objective: string;
  context: string;
  scripts: string;
  status: string;
  selectedPosts: Post[];
  updatedAt?: string;
};

type ChatMessage = {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
};

type CampaignIntelligence = {
  election?: { candidate?: { votes?: number; status?: string; elected?: boolean }; regions?: Array<{ name: string; votes: number }> } | null;
  finance?: { campaignCost?: number; paid?: number; pending?: number; costPerVote?: number | null } | null;
  instagram?: {
    account?: { followers?: number; followersGained?: number | null };
    totals?: { likes?: number; comments?: number; posts?: number; reels?: number; stories?: number };
  } | null;
};

const numberFormat = new Intl.NumberFormat('pt-BR');
const moneyFormat = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const knownNumber = (value: number | null | undefined) =>
  value == null || !Number.isFinite(Number(value)) ? '—' : numberFormat.format(Number(value));
const knownMoney = (value: number | null | undefined) =>
  value == null || !Number.isFinite(Number(value)) ? '—' : moneyFormat.format(Number(value));

function emptyStrategy(): Strategy {
  return { id: '', title: '', objective: '', context: '', scripts: '', status: 'active', selectedPosts: [] };
}

function MessageContent({ content }: { content: string }) {
  const parts = content.split(/(https?:\/\/[^\s)\]]+)/g);
  return <>{parts.map((part, index) => part.startsWith('http')
    ? <a key={index} href={part.replace(/[.,;:]$/, '')} target="_blank" rel="noreferrer" className="break-all font-semibold underline">{part}</a>
    : <span key={index}>{part}</span>)}</>;
}

export function StrategyView() {
  const routeStrategyId = () => {
    if (typeof window === 'undefined') return '';
    const match = window.location.pathname.match(/^\/estrategias\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : '';
  };
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [candidateContext, setCandidateContext] = useState('');
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [postsLoaded, setPostsLoaded] = useState(false);
  const [current, setCurrent] = useState<Strategy>(emptyStrategy());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [overviewMessages, setOverviewMessages] = useState<ChatMessage[]>([]);
  const [overviewMessage, setOverviewMessage] = useState('');
  const [intelligence, setIntelligence] = useState<CampaignIntelligence | null>(null);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [detailMode, setDetailMode] = useState(() => Boolean(routeStrategyId()));
  const [busy, setBusy] = useState<'load' | 'profile' | 'save' | 'chat' | 'research' | 'overview' | 'messages' | 'posts' | 'clear-overview' | 'clear-chat' | ''>('load');
  const [notice, setNotice] = useState('');
  const campaignCall = httpsCallable(functions, 'bootstrapAdmin');
  const call = (payload: Record<string, unknown>) => campaignCall({ namespace: 'strategy', ...payload });

  useEffect(() => {
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const requestedId = routeStrategyId();
    if (!requestedId && detailMode) {
      setDetailMode(false);
      setCurrent(emptyStrategy());
      setPosts([]);
      setMessages([]);
      return;
    }
    if (requestedId === 'nova' && (!detailMode || current.id)) {
      setDetailMode(true);
      setCurrent(emptyStrategy());
      void loadStrategyPosts();
      setMessages([]);
      return;
    }
    if (requestedId && requestedId !== 'nova' && current.id !== requestedId) {
      const requested = strategies.find((item) => item.id === requestedId);
      if (requested) {
        setDetailMode(true);
        void selectStrategy(requested);
      }
    }
  }, [detailMode, strategies, current.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    setBusy('load');
    setNotice('');
    setLoadFailed(false);
    try {
      const response: any = await call({ action: 'bootstrap' });
      setProfile(response.data.profile);
      setCandidateContext(response.data.profile?.context || '');
      setStrategies(response.data.strategies || []);
      setOverviewMessages(response.data.overviewMessages || []);
      setIntelligence(response.data.intelligence || null);
      setOverviewLoaded(true);
      const requestedId = routeStrategyId();
      if (requestedId === 'nova') {
        setCurrent(emptyStrategy());
        setDetailMode(true);
        await loadStrategyPosts();
      } else if (requestedId) {
        const requested = (response.data.strategies || []).find((item: Strategy) => item.id === requestedId);
        if (requested) {
          setDetailMode(true);
          await selectStrategy(requested);
        } else {
          setDetailMode(false);
          window.history.replaceState({}, '', '/estrategias');
          setNotice('A estratégia solicitada não foi encontrada.');
        }
      }
    } catch (error: any) {
      setLoadFailed(true);
      setNotice(strategyErrorMessage(error, 'Não foi possível carregar as estratégias. Atualize a página e tente novamente.'));
    } finally {
      setBusy('');
    }
  }

  async function saveCandidateContext() {
    setBusy('profile');
    setNotice('');
    try {
      await call({ action: 'saveCandidateContext', candidateContext });
      setProfile((value) => value ? { ...value, context: candidateContext } : value);
      setNotice('Perfil estratégico do candidato salvo. Ele será usado nas conversas com a IA.');
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'Não foi possível salvar o perfil do candidato.'));
    } finally {
      setBusy('');
    }
  }

  async function selectStrategy(strategy: Strategy) {
    setCurrent(strategy);
    setPosts([]);
    setPostsLoaded(false);
    setMessages([]);
    setMessagesLoaded(false);
    if (!strategy.id) return;
    setBusy('messages');
    try {
      const response: any = await call({ action: 'strategyMessages', strategyId: strategy.id });
      const recentPosts = (response.data.posts || []) as Post[];
      const refreshed = {
        ...strategy,
        selectedPosts: strategy.selectedPosts.map((selected) => recentPosts.find((post) => post.id === selected.id) || selected),
      };
      setCurrent(refreshed);
      setStrategies((items) => items.map((item) => item.id === refreshed.id ? refreshed : item));
      setPosts(recentPosts);
      setPostsLoaded(true);
      setMessages(response.data.messages || []);
      setMessagesLoaded(true);
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'Não foi possível abrir o histórico desta estratégia.'));
    } finally {
      setBusy('');
    }
  }

  async function loadStrategyPosts() {
    setPosts([]);
    setPostsLoaded(false);
    setBusy('posts');
    try {
      const response: any = await call({ action: 'strategyPosts' });
      setPosts(response.data.posts || []);
      setPostsLoaded(true);
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'Não foi possível carregar os posts para vinculação.'));
    } finally {
      setBusy('');
    }
  }

  async function saveStrategy(showNotice = true) {
    if (!current.title.trim()) {
      setNotice('Dê um nome para a estratégia antes de salvar.');
      return null;
    }
    setBusy('save');
    setNotice('');
    try {
      const response: any = await call({
        action: 'saveStrategy',
        strategyId: current.id || undefined,
        title: current.title,
        objective: current.objective,
        context: current.context,
        scripts: current.scripts,
        selectedPosts: current.selectedPosts,
      });
      const saved = response.data.strategy as Strategy;
      setCurrent(saved);
      setStrategies((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
      if (!current.id) {
        setMessagesLoaded(true);
        window.history.replaceState({}, '', `/estrategias/${encodeURIComponent(saved.id)}`);
      }
      if (showNotice) setNotice('Estratégia salva com o contexto e os posts selecionados.');
      return saved;
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'Não foi possível salvar a estratégia.'));
      return null;
    } finally {
      setBusy('');
    }
  }

  function togglePost(post: Post) {
    setCurrent((value) => {
      const selected = value.selectedPosts.some((item) => item.id === post.id);
      return {
        ...value,
        selectedPosts: selected
          ? value.selectedPosts.filter((item) => item.id !== post.id)
          : [...value.selectedPosts, post].slice(0, 100),
      };
    });
  }

  async function sendMessage(forcedMessage?: string) {
    const text = (forcedMessage || message).trim();
    if (!text || busy) return;
    let strategy = current;
    if (!strategy.id) {
      const saved = await saveStrategy(false);
      if (!saved) return;
      strategy = saved;
    } else {
      const saved = await saveStrategy(false);
      if (saved) strategy = saved;
    }
    setMessage('');
    setMessages((items) => [...items, { role: 'user', content: text }]);
    setBusy('chat');
    setNotice('');
    try {
      const response: any = await call({ action: 'strategyChat', strategyId: strategy.id, message: text });
      setMessages((items) => [...items, { role: 'assistant', content: response.data.answer }]);
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'A IA não conseguiu responder agora.'));
    } finally {
      setBusy('');
    }
  }

  async function sendOverviewMessage(forcedMessage?: string) {
    const text = (forcedMessage || overviewMessage).trim();
    if (!text || busy) return;
    setOverviewMessage('');
    setOverviewMessages((items) => [...items, { role: 'user', content: text }]);
    setBusy('overview');
    setNotice('');
    try {
      const response: any = await call({ action: 'strategyOverviewChat', message: text });
      setOverviewMessages((items) => [...items, { role: 'assistant', content: response.data.answer }]);
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'A IA geral não conseguiu analisar as estratégias agora.'));
    } finally {
      setBusy('');
    }
  }

  async function clearOverviewConversation() {
    if (!overviewMessages.length || busy) return;
    if (!window.confirm('Apagar todo o histórico da IA geral das estratégias? Os dados e as estratégias não serão alterados.')) return;
    setBusy('clear-overview');
    setNotice('');
    try {
      await call({ action: 'clearStrategyOverviewMessages' });
      setOverviewMessages([]);
      setOverviewMessage('');
      setNotice('Histórico da IA geral apagado. A próxima conversa começará sem o contexto antigo.');
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'Não foi possível apagar o histórico da IA geral.'));
    } finally {
      setBusy('');
    }
  }

  async function clearStrategyConversation() {
    if (!current.id || !messages.length || busy) return;
    if (!window.confirm('Apagar todo o histórico da IA desta estratégia? A estratégia, os roteiros e os posts vinculados serão preservados.')) return;
    setBusy('clear-chat');
    setNotice('');
    try {
      await call({ action: 'clearStrategyMessages', strategyId: current.id });
      setMessages([]);
      setMessage('');
      setNotice('Histórico desta estratégia apagado. A próxima conversa começará sem as mensagens antigas.');
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'Não foi possível apagar o histórico desta estratégia.'));
    } finally {
      setBusy('');
    }
  }

  async function researchContent() {
    if (busy) return;
    let strategy = current;
    const saved = await saveStrategy(false);
    if (!saved) return;
    strategy = saved;
    const userText = 'Pesquisar vídeos, notícias e comentários públicos recentes relacionados a esta estratégia.';
    setMessages((items) => [...items, { role: 'user', content: userText }]);
    setBusy('research');
    setNotice('');
    try {
      const response: any = await call({ action: 'researchStrategyContent', strategyId: strategy.id });
      setMessages((items) => [...items, { role: 'assistant', content: response.data.answer }]);
    } catch (error: any) {
      setNotice(strategyErrorMessage(error, 'A pesquisa de conteúdos recentes não pôde ser concluída agora.'));
    } finally {
      setBusy('');
    }
  }

  async function openStrategy(strategy: Strategy) {
    window.history.pushState({}, '', `/estrategias/${encodeURIComponent(strategy.id)}`);
    setDetailMode(true);
    setNotice('');
    await selectStrategy(strategy);
  }

  function newStrategy() {
    window.history.pushState({}, '', '/estrategias/nova');
    setCurrent(emptyStrategy());
    setMessages([]);
    setMessagesLoaded(false);
    void loadStrategyPosts();
    setDetailMode(true);
    setNotice('');
  }

  function backToOverview() {
    window.history.pushState({}, '', '/estrategias');
    setDetailMode(false);
    setCurrent(emptyStrategy());
    setPosts([]);
    setMessages([]);
    setNotice('');
  }

  const selectedIds = useMemo(() => new Set(current.selectedPosts.map((item) => item.id)), [current.selectedPosts]);
  const canUseStrategyChat = overviewLoaded && (!current.id || messagesLoaded);
  const linkedPosts = useMemo(() => current.selectedPosts.map((selected) => posts.find((post) => post.id === selected.id) || selected), [current.selectedPosts, posts]);
  const overviewStats = useMemo(() => {
    const linked = new Map<string, Post>();
    strategies.forEach((strategy) => strategy.selectedPosts.forEach((post) => linked.set(post.id, post)));
    const uniquePosts = [...linked.values()];
    return {
      strategies: strategies.length,
      posts: uniquePosts.length,
      interactions: uniquePosts.every((post) => post.interactions != null && Number.isFinite(Number(post.interactions)))
        ? uniquePosts.reduce((sum, post) => sum + Number(post.interactions), 0)
        : null,
    };
  }, [strategies]);

  return (
    <div className="space-y-7">
      <div>
        <p className="eyebrow">{detailMode ? 'ESTRATÉGIA ESPECÍFICA' : 'PLANEJAMENTO COM IA'}</p>
        <h1 className="mt-2 text-3xl font-black">{detailMode ? (current.title || 'Nova estratégia') : 'Estratégias'}</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          {detailMode
            ? 'A IA enxerga toda a campanha, mas responde com foco no objetivo, nos roteiros, nos posts e nos resultados desta estratégia.'
            : 'Registre o perfil do candidato, acompanhe o conjunto das estratégias e use a IA para comparar resultados e definir prioridades.'}
        </p>
      </div>

      {notice && <div className="mandate-strategy-notice flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/40 p-4 text-sm"><p role={loadFailed ? 'alert' : 'status'}>{notice}</p>{loadFailed && <Button variant="outline" disabled={Boolean(busy)} onClick={() => void load()}>Tentar carregar novamente</Button>}</div>}

      {detailMode && <div className="flex flex-wrap items-center justify-between gap-3"><Button variant="outline" onClick={backToOverview}><ArrowLeft /> Voltar para todas as estratégias</Button>{profile && <Badge variant="outline">Perfil compartilhado: {profile.name}{profile.candidateNumber ? ` · ${profile.candidateNumber}` : ''}</Badge>}</div>}

      {!detailMode && <>
      <section className="mandate-strategy-panel rounded-3xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-black"><Target className="text-primary" />Perfil estratégico do candidato</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Este conhecimento será usado aqui e nas conversas de Meu Resultado.
            </p>
          </div>
          {profile && <Badge variant="outline">{profile.name}{profile.candidateNumber ? ` · ${profile.candidateNumber}` : ''}</Badge>}
        </div>
        <Textarea
          className="mt-4 min-h-32"
          disabled={!overviewLoaded || Boolean(busy)}
          value={candidateContext}
          onChange={(event) => setCandidateContext(event.target.value)}
          placeholder="Biografia, valores, bandeiras, público prioritário, tom de voz, diferenciais, limitações e objetivos do candidato..."
        />
        <div className="mt-3 flex justify-end">
          <Button onClick={saveCandidateContext} disabled={!overviewLoaded || Boolean(busy)}>
            {busy === 'profile' ? <LoaderCircle className="animate-spin" /> : <Save />} Salvar perfil do candidato
          </Button>
        </div>
      </section>

      <section className="mandate-strategy-panel rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-black"><Sparkles className="text-primary" />IA geral das estratégias</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Conhece o perfil do candidato, todas as estratégias, seus roteiros e somente os resultados dos posts já vinculados. Compara o conjunto e mantém memória da conversa geral.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={clearOverviewConversation} disabled={Boolean(busy) || !overviewMessages.length}>
              {busy === 'clear-overview' ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Limpar só esta conversa
            </Button>
            <Button variant="outline" onClick={() => void sendOverviewMessage('Analise todas as estratégias atuais, compare seus resultados, identifique o que está funcionando, o que deve ser corrigido e proponha as três prioridades gerais da campanha.')} disabled={!overviewLoaded || Boolean(busy)}>
              <BarChart3 /> Analisar todas
            </Button>
          </div>
        </div>
        <div className="mandate-strategy-stats mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Estratégias</p><p className="mt-1 text-2xl font-black">{overviewLoaded ? numberFormat.format(overviewStats.strategies) : '—'}</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Posts vinculados</p><p className="mt-1 text-2xl font-black">{overviewLoaded ? numberFormat.format(overviewStats.posts) : '—'}</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Interações observadas</p><p className="mt-1 text-2xl font-black">{overviewLoaded ? knownNumber(overviewStats.interactions) : '—'}</p></div>
        </div>
        <div className="mandate-strategy-stats mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Votos recebidos</p><p className="mt-1 text-2xl font-black">{knownNumber(intelligence?.election?.candidate?.votes)}</p><p className="mt-1 text-xs text-muted-foreground">{intelligence?.election?.candidate?.status || (intelligence?.election?.candidate ? 'Situação eleitoral não informada' : 'Dados eleitorais indisponíveis')}</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Valor da campanha</p><p className="mt-1 text-2xl font-black">{knownMoney(intelligence?.finance?.campaignCost)}</p><p className="mt-1 text-xs text-muted-foreground">Mesma base financeira de Meu Resultado</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Custo por voto</p><p className="mt-1 text-2xl font-black">{knownMoney(intelligence?.finance?.costPerVote)}</p><p className="mt-1 text-xs text-muted-foreground">Valor da campanha ÷ votos</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Seguidores</p><p className="mt-1 text-2xl font-black">{knownNumber(intelligence?.instagram?.account?.followers)}</p><p className="mt-1 text-xs text-muted-foreground">{intelligence?.instagram?.account ? 'Conta do Instagram conectada' : 'Dados do Instagram indisponíveis'}</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Ganhos no período</p><p className="mt-1 text-2xl font-black">{knownNumber(intelligence?.instagram?.account?.followersGained)}</p><p className="mt-1 text-xs text-muted-foreground">Período atual do Instagram</p></div>
          <div className="rounded-2xl border bg-background/80 p-4"><p className="text-xs font-bold uppercase text-muted-foreground">Interações no Instagram</p><p className="mt-1 text-2xl font-black">{intelligence?.instagram?.totals?.likes != null && intelligence.instagram.totals.comments != null ? knownNumber(Number(intelligence.instagram.totals.likes) + Number(intelligence.instagram.totals.comments)) : '—'}</p><p className="mt-1 text-xs text-muted-foreground">Curtidas + comentários</p></div>
        </div>
        <div className="mandate-strategy-chat mt-4 max-h-[440px] space-y-3 overflow-y-auto rounded-2xl border bg-background p-4">
          {overviewMessages.map((item, index) => (
            <div key={item.id || index} className={`max-w-[92%] whitespace-pre-wrap rounded-2xl p-3 text-sm leading-relaxed ${item.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted'}`}><MessageContent content={item.content} /></div>
          ))}
          {!overviewMessages.length && busy !== 'overview' && busy !== 'load' && <p role="status" className="py-7 text-center text-sm text-muted-foreground">{overviewLoaded ? 'Crie estratégias e vincule posts. A IA geral poderá compará-las e acompanhar seus resultados em conjunto.' : 'Não foi possível carregar a conversa geral.'}</p>}
          {busy === 'overview' && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />A IA está comparando todas as estratégias...</p>}
        </div>
        <div className="mt-3 flex gap-2">
          <Textarea className="min-h-20" disabled={!overviewLoaded || Boolean(busy)} value={overviewMessage} onChange={(event) => setOverviewMessage(event.target.value)} placeholder="Pergunte sobre o conjunto das estratégias, prioridades, resultados ou padrões..." onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendOverviewMessage(); } }} />
          <Button className="self-stretch px-5" onClick={() => void sendOverviewMessage()} disabled={!overviewLoaded || Boolean(busy) || !overviewMessage.trim()} aria-label="Enviar mensagem para a IA geral"><Send /></Button>
        </div>
      </section>
      </>}

      <div className={detailMode ? 'space-y-6' : ''}>
        <aside className={detailMode ? 'hidden' : 'mandate-strategy-panel rounded-3xl border bg-card p-5 sm:p-6'}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">Estratégias criadas</h2><p className="mt-1 text-sm text-muted-foreground">Clique em uma estratégia para abrir sua página própria.</p></div><Button onClick={newStrategy} disabled={!overviewLoaded || Boolean(busy)}>
            <Plus /> Nova estratégia
          </Button></div>
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {strategies.map((strategy) => (
              <button
                key={strategy.id}
                onClick={() => void openStrategy(strategy)}
                className="mandate-strategy-card w-full rounded-2xl border p-4 text-left transition hover:border-primary hover:bg-primary/5"
              >
                <p className="font-bold">{strategy.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{strategy.objective || 'Sem objetivo informado'}</p>
                <p className="mt-2 text-[11px] text-muted-foreground">{strategy.selectedPosts.length} post(s) vinculado(s){strategy.scripts ? ' · roteiro cadastrado' : ''}</p>
              </button>
            ))}
            {!strategies.length && busy !== 'load' && <p role="status" className="mandate-strategy-empty col-span-full rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{overviewLoaded ? 'Nenhuma estratégia criada.' : 'Não foi possível carregar as estratégias.'}</p>}
            {busy === 'load' && <p role="status" className="mandate-strategy-empty col-span-full flex items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Carregando...</p>}
          </div>
        </aside>

        <main className={detailMode ? 'space-y-6' : 'hidden'}>
          <section className="mandate-strategy-panel rounded-3xl border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-xl font-black">Contexto da estratégia</h2><p className="text-sm text-muted-foreground">Quanto mais concreto o contexto, mais útil será a análise.</p></div>
              <Button onClick={() => void saveStrategy()} disabled={Boolean(busy)} variant="outline">
                {busy === 'save' ? <LoaderCircle className="animate-spin" /> : <Save />} Salvar
              </Button>
            </div>
            <div className="mt-5 grid gap-4">
              <label className="grid gap-1.5 text-sm font-bold">Nome da estratégia<Input value={current.title} onChange={(event) => setCurrent((value) => ({ ...value, title: event.target.value }))} placeholder="Ex.: Presença nas paróquias de Taguatinga" /></label>
              <label className="grid gap-1.5 text-sm font-bold">Objetivo<Input value={current.objective} onChange={(event) => setCurrent((value) => ({ ...value, objective: event.target.value }))} placeholder="Qual resultado esta estratégia precisa produzir?" /></label>
              <label className="grid gap-1.5 text-sm font-bold">Contexto completo<Textarea className="min-h-40" value={current.context} onChange={(event) => setCurrent((value) => ({ ...value, context: event.target.value }))} placeholder="Cenário, público, mensagem, canais, recursos, calendário, riscos, dúvidas e hipóteses..." /></label>
              <label className="grid gap-1.5 text-sm font-bold">Roteiros e peças da estratégia<Textarea className="min-h-52" value={current.scripts} onChange={(event) => setCurrent((value) => ({ ...value, scripts: event.target.value }))} placeholder="Cole aqui todos os roteiros, textos, sequências de vídeo, chamadas, legendas planejadas e variações desta estratégia..." /></label>
            </div>
          </section>

          {linkedPosts.length > 0 && <section className="mandate-strategy-panel rounded-3xl border border-primary/20 bg-primary/5 p-5 sm:p-6">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-black"><BarChart3 className="text-primary" />Resultados dos posts desta estratégia</h2>
              <p className="mt-1 text-sm text-muted-foreground">Somente os posts vinculados aqui aparecem neste resumo.</p>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {linkedPosts.map((post) => (
                <a key={post.id} href={post.permalink} target="_blank" rel="noreferrer" className="mandate-strategy-card overflow-hidden rounded-2xl border bg-background transition hover:border-primary">
                  {post.thumbnailUrl ? <img src={post.thumbnailUrl} alt={post.caption || 'Post vinculado'} className="aspect-video w-full object-cover" /> : <span className="grid aspect-video w-full place-items-center bg-muted"><Lightbulb className="size-8 text-muted-foreground" /></span>}
                  <span className="block p-4">
                    <span className="flex items-center justify-between gap-2"><Badge variant="outline">{post.type}</Badge><ExternalLink className="size-4 text-muted-foreground" /></span>
                    <span className="mt-3 line-clamp-2 block text-sm">{post.caption || 'Conteúdo sem legenda'}</span>
                    <span className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <span className="rounded-xl bg-muted/70 p-2"><span className="block text-lg font-black">{numberFormat.format(post.likes)}</span><span className="text-[10px] uppercase text-muted-foreground">Curtidas</span></span>
                      <span className="rounded-xl bg-muted/70 p-2"><span className="block text-lg font-black">{numberFormat.format(post.comments)}</span><span className="text-[10px] uppercase text-muted-foreground">Comentários</span></span>
                      <span className="rounded-xl bg-muted/70 p-2"><span className="block text-lg font-black">{numberFormat.format(post.interactions)}</span><span className="text-[10px] uppercase text-muted-foreground">Interações</span></span>
                    </span>
                  </span>
                </a>
              ))}
            </div>
          </section>}

          <section className="mandate-strategy-panel rounded-3xl border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="flex items-center gap-2 text-xl font-black"><BarChart3 className="text-primary" />Vincular posts à estratégia</h2><p className="mt-1 text-sm text-muted-foreground">Esta lista só é carregada dentro da estratégia. Selecione os conteúdos cujos resultados devem fazer parte dela.</p></div>
              <Badge>{current.selectedPosts.length} selecionado(s)</Badge>
            </div>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {posts.map((post) => {
                const selected = selectedIds.has(post.id);
                return (
                  <button key={post.id} aria-pressed={selected} onClick={() => togglePost(post)} className={`mandate-strategy-post flex gap-3 rounded-2xl border p-3 text-left transition ${selected ? 'border-primary bg-primary/10' : 'hover:bg-muted/40'}`}>
                    {post.thumbnailUrl ? <img src={post.thumbnailUrl} alt="" className="size-20 shrink-0 rounded-xl object-cover" /> : <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-muted"><Lightbulb /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2"><Badge variant="outline">{post.type}</Badge>{selected && <Check className="size-4 text-primary" />}</span>
                      <span className="mt-2 line-clamp-2 block text-sm">{post.caption || 'Conteúdo sem legenda'}</span>
                      <span className="mt-2 flex gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><ThumbsUp className="size-3" />{numberFormat.format(post.likes)}</span><span className="flex items-center gap-1"><MessageCircle className="size-3" />{numberFormat.format(post.comments)}</span></span>
                    </span>
                  </button>
                );
              })}
              {!posts.length && busy !== 'load' && busy !== 'posts' && busy !== 'messages' && <div className="mandate-strategy-empty col-span-full rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{postsLoaded ? <p role="status">Nenhum post disponível para vincular. Verifique a conexão do Instagram em Configurações.</p> : <><p role="alert">Não foi possível carregar os posts desta estratégia.</p><Button variant="outline" className="mt-3" disabled={Boolean(busy)} onClick={() => void loadStrategyPosts()}>Tentar novamente</Button></>}</div>}
              {(busy === 'posts' || busy === 'messages') && <p role="status" className="mandate-strategy-empty col-span-full flex items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Carregando posts desta estratégia...</p>}
            </div>
          </section>

          <section className="mandate-strategy-panel rounded-3xl border border-primary/20 bg-primary/5 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="flex items-center gap-2 text-xl font-black"><Sparkles className="text-primary" />IA desta estratégia</h2><p className="mt-1 text-sm text-muted-foreground">Cada estratégia tem sua própria conversa e memória. A IA recebe automaticamente o perfil geral do candidato, o contexto, todos os roteiros e os posts vinculados aqui.</p></div>
              <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={clearStrategyConversation} disabled={Boolean(busy) || !messages.length}>{busy === 'clear-chat' ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Limpar só esta conversa</Button><Button variant="outline" onClick={() => void researchContent()} disabled={!canUseStrategyChat || Boolean(busy) || !current.title.trim()}>{busy === 'research' ? <LoaderCircle className="animate-spin" /> : <Search />} Pesquisar conteúdos recentes</Button><Button variant="outline" onClick={() => void sendMessage('Analise esta estratégia, identifique pontos fortes, riscos, lacunas e proponha os próximos três testes mensuráveis.')} disabled={!canUseStrategyChat || Boolean(busy) || !current.title.trim()}><Sparkles /> Analisar estratégia</Button></div>
            </div>
            <div className="mandate-strategy-chat mt-5 max-h-[520px] space-y-3 overflow-y-auto rounded-2xl border bg-background p-4">
              {messages.map((item, index) => (
                <div key={item.id || index} className={`max-w-[92%] whitespace-pre-wrap rounded-2xl p-3 text-sm leading-relaxed ${item.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted'}`}><MessageContent content={item.content} /></div>
              ))}
              {!messages.length && busy !== 'messages' && (current.id && !messagesLoaded ? <div className="mandate-strategy-empty rounded-2xl border p-4 text-center text-sm text-muted-foreground"><p role="alert">Não foi possível carregar a conversa desta estratégia.</p><Button variant="outline" className="mt-3" disabled={Boolean(busy)} onClick={() => void selectStrategy(current)}>Tentar carregar conversa</Button></div> : <p role="status" className="py-8 text-center text-sm text-muted-foreground">{current.id ? 'Ainda não há mensagens nesta estratégia. Peça uma análise ou faça uma pergunta.' : 'Salve a estratégia e peça uma análise ou faça uma pergunta.'}</p>)}
              {(busy === 'chat' || busy === 'research' || busy === 'messages') && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />{busy === 'research' ? 'A IA está pesquisando vídeos, notícias e comentários públicos recentes...' : busy === 'chat' ? 'A IA está analisando...' : 'Carregando conversa...'}</p>}
            </div>
            <div className="mt-3 flex gap-2">
              <Textarea className="min-h-20" disabled={!canUseStrategyChat || Boolean(busy)} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Pergunte, conteste uma recomendação ou acrescente novo contexto..." onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} />
              <Button className="self-stretch px-5" onClick={() => void sendMessage()} disabled={!canUseStrategyChat || Boolean(busy) || !message.trim()} aria-label="Enviar mensagem"><Send /></Button>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
