"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Compass, Plus, Save, Search, Send, Sparkles, Trash2 } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { BackendCallableError, callCallable } from "@/lib/backend/callables";

type Post = { id: string; type?: string; caption?: string; permalink?: string; timestamp?: string; thumbnailUrl?: string; likes?: number; comments?: number; interactions?: number };
type Strategy = { id: string; title: string; objective: string; context: string; scripts: string; status: string; selectedPosts: Post[]; updatedAt?: string };
type Message = { id?: string; role: "user" | "assistant"; content: string };
type Bootstrap = {
  profile: { name?: string; candidateNumber?: string; context?: string } | null;
  strategies: Strategy[];
  overviewMessages: Message[];
  intelligence: { election?: { candidate?: { votes?: number; status?: string } } | null; finance?: { campaignCost?: number; costPerVote?: number | null } | null; instagram?: { account?: { followers?: number } } | null } | null;
};
type StrategyDetail = { messages: Message[]; posts: Post[]; postsAvailable: boolean };
const emptyStrategy = (): Strategy => ({ id: "", title: "", objective: "", context: "", scripts: "", status: "active", selectedPosts: [] });
const number = new Intl.NumberFormat("pt-BR");
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const known = (value: number | undefined | null, currency = false) => value == null || !Number.isFinite(value) ? "—" : (currency ? money : number).format(value);
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-label-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = `${button} bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface atomic-border hover:brightness-95`;
const primaryButton = `${button} prime-gradient text-light-on-primary shadow-soft-btn hover:brightness-110`;
const field = "w-full rounded-md atomic-border bg-light-surface/80 dark:bg-dark-surface/80 px-3 py-2 text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50";

async function strategyCall<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  return callCallable<Record<string, unknown>, T>("bootstrapAdmin", { namespace: "strategy", action, ...extra });
}
function errorText(error: unknown, fallback: string) {
  if (error instanceof BackendCallableError) {
    if (error.code === "permission-denied") return "Seu acesso a Estratégias foi alterado. Recarregue a sessão.";
    if (error.isUncertain) return `${fallback} O resultado da operação é incerto; atualize os dados antes de repetir.`;
    if (error.message && error.code !== "internal") return error.message;
  }
  return fallback;
}
function Conversation({ messages }: { messages: Message[] }) {
  return <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-lg atomic-border bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-4" aria-live="polite">
    {messages.length ? messages.map((item, index) => <div key={item.id ?? index} className={`max-w-[92%] whitespace-pre-wrap break-words rounded-lg p-3 text-body-sm ${item.role === "user" ? "ml-auto bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container" : "bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface"}`}>{item.content}</div>) : <p className="py-6 text-center text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Ainda não há mensagens.</p>}
  </div>;
}

export function StrategyView({ mode, strategyId }: { mode?: string; strategyId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, accessContext, navigationContext, hasPermission, markSessionRevoked } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const canRead = hasPermission("politica.estrategias.read");
  const canWrite = hasPermission("politica.estrategias.write");
  const canAnalyze = canWrite && hasPermission("politica.estrategias.analyze");
  const scope = [user?.uid, tenantId, navigationContext?.policyRevision, navigationContext?.memberRevision];
  const overviewKey = ["strategy", ...scope, "bootstrap"];
  const canLoad = Boolean(user && tenantId && canRead);
  const overview = useQuery({ queryKey: overviewKey, queryFn: () => strategyCall<Bootstrap>("bootstrap"), enabled: canLoad, staleTime: 30_000, retry: false });
  const detail = useQuery({ queryKey: ["strategy", ...scope, "detail", strategyId], queryFn: () => strategyCall<StrategyDetail>("strategyMessages", { strategyId }), enabled: Boolean(canLoad && strategyId), retry: false });
  const postQuery = useQuery({ queryKey: ["strategy", ...scope, "posts"], queryFn: () => strategyCall<{ posts: Post[] }>("strategyPosts"), enabled: Boolean(canLoad && mode === "new" && canWrite), retry: false, staleTime: 60_000 });
  const [draft, setDraft] = useState<Strategy>(emptyStrategy);
  const [context, setContext] = useState("");
  const [overviewMessages, setOverviewMessages] = useState<Message[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [overviewInput, setOverviewInput] = useState("");
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [postsAvailable, setPostsAvailable] = useState(true);
  const [selectedPosts, setSelectedPosts] = useState<Post[]>([]);
  const active = Boolean(mode === "new" || strategyId);
  const found = overview.data?.strategies.find(item => item.id === strategyId);
  useEffect(() => {
    if (!overview.data) return;
    setContext(overview.data.profile?.context ?? "");
    setOverviewMessages(overview.data.overviewMessages ?? []);
  }, [overview.data]);
  useEffect(() => {
    setDraft(mode === "new" ? emptyStrategy() : found ?? emptyStrategy());
    setSelectedPosts(mode === "new" ? [] : found?.selectedPosts ?? []);
    setNotice("");
  }, [mode, strategyId, overview.isSuccess]);
  useEffect(() => {
    setMessages([]);
    setPostsAvailable(true);
  }, [strategyId]);
  useEffect(() => {
    if (!detail.data) return;
    setMessages(detail.data.messages ?? []);
    setPostsAvailable(detail.data.postsAvailable !== false);
  }, [detail.data]);
  useEffect(() => {
    const error = overview.error ?? detail.error ?? postQuery.error;
    if (error instanceof BackendCallableError && (error.code === "permission-denied" || error.code === "unauthenticated")) markSessionRevoked();
  }, [overview.error, detail.error, postQuery.error, markSessionRevoked]);

  async function run(action: string, payload: Record<string, unknown>, onSuccess: (result: Record<string, unknown>) => void, fallback: string) {
    if (busy) return;
    setBusy(action);
    setNotice("");
    try { onSuccess(await strategyCall<Record<string, unknown>>(action, payload)); }
    catch (error) { setNotice(errorText(error, fallback)); }
    finally { setBusy(""); }
  }
  async function saveStrategy(): Promise<Strategy | null> {
    if (!draft.title.trim()) { setNotice("Informe o nome da estratégia."); return null; }
    if (!canWrite || busy) return null;
    setBusy("saveStrategy"); setNotice("");
    try {
      const result = await strategyCall<{ strategy: Strategy }>("saveStrategy", { strategyId: draft.id || undefined, title: draft.title, objective: draft.objective, context: draft.context, scripts: draft.scripts, selectedPosts });
      setDraft(result.strategy);
      await queryClient.invalidateQueries({ queryKey: overviewKey });
      if (!draft.id) router.replace(`/estrategias/${encodeURIComponent(result.strategy.id)}`);
      setNotice("Estratégia salva.");
      return result.strategy;
    } catch (error) { setNotice(errorText(error, "Não foi possível salvar a estratégia.")); return null; }
    finally { setBusy(""); }
  }
  async function sendChat(kind: "overview" | "strategy", forced?: string) {
    const text = (forced ?? (kind === "overview" ? overviewInput : input)).trim();
    if (!text || busy || !canAnalyze) return;
    if (kind === "strategy" && (!draft.id || !detail.isSuccess)) { setNotice("Salve a estratégia e carregue a conversa antes de consultar a IA."); return; }
    if (kind === "strategy" && !await saveStrategy()) return;
    await run(kind === "overview" ? "strategyOverviewChat" : "strategyChat", { message: text, ...(kind === "strategy" ? { strategyId: draft.id } : {}) }, result => {
      const turn: Message[] = [{ role: "user", content: text }, { role: "assistant", content: String(result.answer ?? "") }];
      if (kind === "overview") { setOverviewMessages(items => [...items, ...turn]); if (!forced) setOverviewInput(""); }
      else { setMessages(items => [...items, ...turn]); if (!forced) setInput(""); }
    }, "A IA não conseguiu responder agora.");
  }
  function togglePost(post: Post) {
    setSelectedPosts(items => items.some(item => item.id === post.id) ? items.filter(item => item.id !== post.id) : items.length < 100 ? [...items, post] : items);
  }
  async function research() {
    if (!draft.id || !detail.isSuccess || !await saveStrategy()) return;
    await run("researchStrategyContent", { strategyId: draft.id }, result => setMessages(items => [...items, { role: "user", content: "Pesquisar conteúdos públicos recentes relacionados a esta estratégia." }, { role: "assistant", content: String(result.answer ?? "") }]), "A pesquisa não pôde ser concluída.");
  }
  const posts = strategyId ? detail.data?.posts : postQuery.data?.posts;

  if (!canRead) return <GlassPanel className="p-gutter-lg"><p role="alert">Seu perfil não tem permissão para consultar Estratégias.</p></GlassPanel>;
  return <div className="flex flex-col gap-gutter-lg">
    <PageHeader eyebrow="Planejamento estratégico" title={active ? draft.title || "Nova estratégia" : "Estratégias do Mandato"} description={active ? "Defina objetivo, contexto e roteiros. A análise usa somente os dados disponíveis no gabinete." : "Organize o portfólio de estratégias e analise resultados com origem identificada."} actions={active ? <Link href="/estrategias" className={secondaryButton}><ArrowLeft className="size-4" /> Voltar</Link> : canWrite && overview.isSuccess ? <Link href="/estrategias/nova" className={primaryButton}><Plus className="size-4" /> Nova estratégia</Link> : undefined} />
    {notice && <GlassPanel className="p-4"><p role="alert" className="text-body-sm">{notice}</p></GlassPanel>}
    {overview.isPending && <GlassPanel className="p-gutter-lg" ><LoadingIndicator>Carregando estratégias…</LoadingIndicator></GlassPanel>}
    {overview.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{errorText(overview.error, "Não foi possível carregar as estratégias.")}</p><SpatialButton variant="secondary" className={`${secondaryButton} mt-3`} onClick={() => void overview.refetch()}>Tentar novamente</SpatialButton></GlassPanel>}
    {overview.isSuccess && !active && <>
      <div className="grid gap-gutter-md sm:grid-cols-3">
        {[["Estratégias", known(overview.data.strategies.length), "Registros do gabinete"], ["Votos", known(overview.data.intelligence?.election?.candidate?.votes), "Fonte eleitoral, quando disponível"], ["Custo da campanha", known(overview.data.intelligence?.finance?.campaignCost, true), "Fonte financeira, quando disponível"]].map(([label, value, source]) => <GlassPanel key={label} className="p-gutter-lg"><p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</p><p className="mt-2 font-headline text-headline-md tabular-nums">{value}</p><p className="mt-2 text-label-sm text-light-outline">{source}</p></GlassPanel>)}
      </div>
      <GlassPanel className="p-gutter-lg"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-headline text-headline-sm">Perfil estratégico do candidato</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{overview.data.profile?.name || "Candidato do gabinete"} · Contexto compartilhado com a IA</p></div>{canWrite && <SpatialButton variant="primary" className={primaryButton} disabled={Boolean(busy)} onClick={() => void run("saveCandidateContext", { candidateContext: context }, () => { setNotice("Perfil estratégico salvo."); void queryClient.invalidateQueries({ queryKey: overviewKey }); }, "Não foi possível salvar o perfil.")}><Save className="size-4" /> Salvar perfil</SpatialButton>}</div><label className="mt-4 block text-label-sm font-semibold" htmlFor="candidate-context">Biografia, bandeiras, público e objetivos</label><textarea id="candidate-context" className={`${field} mt-2 min-h-32`} value={context} onChange={event => setContext(event.target.value)} disabled={!canWrite || Boolean(busy)} maxLength={20000} /></GlassPanel>
      <GlassPanel className="p-gutter-lg"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-headline text-headline-sm">IA geral das estratégias</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Recomendações da IA; confira os dados e decida antes de agir.</p></div><div className="flex flex-wrap gap-2">{canAnalyze && <SpatialButton variant="secondary" className={secondaryButton} disabled={Boolean(busy)} onClick={() => void sendChat("overview", "Compare as estratégias cadastradas, identifique o que está funcionando e proponha três prioridades mensuráveis com base nos dados disponíveis.")}><Sparkles className="size-4" /> Analisar portfólio</SpatialButton>}{canWrite && overviewMessages.length > 0 && <SpatialButton variant="secondary" className={secondaryButton} disabled={Boolean(busy)} onClick={() => { if (window.confirm("Apagar somente a conversa geral?")) void run("clearStrategyOverviewMessages", {}, () => { setOverviewMessages([]); setNotice("Conversa geral apagada."); void queryClient.invalidateQueries({ queryKey: overviewKey }); }, "Não foi possível apagar a conversa."); }}><Trash2 className="size-4" /> Limpar conversa</SpatialButton>}</div></div><div className="mt-4"><Conversation messages={overviewMessages} /></div>{canAnalyze && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><textarea aria-label="Pergunta para a IA geral" className={`${field} min-h-20`} value={overviewInput} onChange={event => setOverviewInput(event.target.value)} disabled={Boolean(busy)} placeholder="Pergunte sobre prioridades e resultados..." /><SpatialButton variant="primary" className={primaryButton} disabled={Boolean(busy) || !overviewInput.trim()} onClick={() => void sendChat("overview")}><Send className="size-4" /> {busy === "strategyOverviewChat" ? "Analisando..." : "Enviar"}</SpatialButton></div>}</GlassPanel>
      <section><h2 className="font-headline text-headline-sm mb-4">Portfólio</h2>{overview.data.strategies.length ? <div className="grid gap-gutter-md md:grid-cols-2 xl:grid-cols-3">{overview.data.strategies.map(strategy => <GlassPanel key={strategy.id} className="p-gutter-lg flex flex-col gap-3"><div className="flex items-center justify-between"><Compass className="size-5 text-light-primary dark:text-dark-primary" /><Badge tone="primary">{strategy.status === "active" ? "Ativa" : strategy.status}</Badge></div><h3 className="font-headline text-title-md">{strategy.title}</h3><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-3">{strategy.objective || "Objetivo ainda não informado."}</p><p className="text-label-sm text-light-outline tabular-nums">{strategy.selectedPosts?.length ?? 0} posts vinculados</p><Link href={`/estrategias/${encodeURIComponent(strategy.id)}`} className={`${secondaryButton} mt-auto`}>Abrir estratégia</Link></GlassPanel>)}</div> : <GlassPanel className="p-gutter-lg"><p>Nenhuma estratégia cadastrada neste gabinete.</p>{canWrite && <Link href="/estrategias/nova" className={`${primaryButton} mt-4`}>Criar estratégia</Link>}</GlassPanel>}</section>
    </>}
    {overview.isSuccess && active && (!strategyId || found) && <>
      <GlassPanel className="p-gutter-lg space-y-4"><div className="flex flex-wrap justify-between gap-3"><h2 className="font-headline text-headline-sm">Plano da estratégia</h2>{canWrite && <SpatialButton variant="primary" className={primaryButton} disabled={Boolean(busy)} onClick={() => void saveStrategy()}><Save className="size-4" /> {busy === "saveStrategy" ? "Salvando..." : "Salvar estratégia"}</SpatialButton>}</div>{[["title", "Nome", 180], ["objective", "Objetivo", 4000], ["context", "Contexto", 20000], ["scripts", "Roteiros", 30000] ].map(([key, label, limit]) => <div key={key}><label htmlFor={`strategy-${key}`} className="text-label-sm font-semibold">{label}</label><textarea id={`strategy-${key}`} className={`${field} mt-1 ${key === "scripts" ? "min-h-36" : "min-h-16"}`} value={draft[key as keyof Pick<Strategy, "title" | "objective" | "context" | "scripts">]} onChange={event => setDraft(value => ({ ...value, [key]: event.target.value }))} maxLength={Number(limit)} disabled={!canWrite || Boolean(busy)} /></div>)}</GlassPanel>
      <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-headline-sm">Posts vinculados <span className="text-body-sm font-normal tabular-nums">({selectedPosts.length}/100)</span></h2><p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Posts disponíveis pelo Instagram autorizado. Métricas podem estar indisponíveis.</p>{(detail.isPending && strategyId || postQuery.isPending && mode === "new") && <LoadingIndicator>Carregando posts...</LoadingIndicator>}{(detail.isError || postQuery.isError || !postsAvailable) && <div className="mt-4"><p role="alert">Os posts não foram carregados. O histórico da conversa permanece disponível.</p><SpatialButton variant="secondary" className={`${secondaryButton} mt-2`} onClick={() => void (strategyId ? detail.refetch() : postQuery.refetch())}>Tentar novamente</SpatialButton></div>}{posts && postsAvailable && <div className="mt-4 grid gap-2 sm:grid-cols-2">{posts.length ? posts.map(post => <label key={post.id} className="flex gap-3 rounded-md atomic-border p-3 text-body-sm"><input type="checkbox" checked={selectedPosts.some(item => item.id === post.id)} disabled={!canWrite || Boolean(busy) || selectedPosts.length >= 100 && !selectedPosts.some(item => item.id === post.id)} onChange={() => togglePost(post)} /><span className="min-w-0"><span className="block line-clamp-2">{post.caption || `Post ${post.id}`}</span><span className="text-label-sm text-light-outline tabular-nums">Interações: {known(post.interactions)}</span></span></label>) : <p className="text-body-sm">Nenhum post disponível para vinculação.</p>}</div>}</GlassPanel>
      <GlassPanel className="p-gutter-lg"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-headline text-headline-sm">IA desta estratégia</h2>{canWrite && strategyId && messages.length > 0 && <SpatialButton variant="secondary" className={secondaryButton} disabled={Boolean(busy)} onClick={() => { if (window.confirm("Apagar somente a conversa desta estratégia?")) void run("clearStrategyMessages", { strategyId }, () => { setMessages([]); setNotice("Conversa apagada."); void detail.refetch(); }, "Não foi possível apagar a conversa."); }}><Trash2 className="size-4" /> Limpar conversa</SpatialButton>}</div>{detail.isError && <div className="mt-4"><p role="alert">Não foi possível carregar a conversa.</p><SpatialButton variant="secondary" className={`${secondaryButton} mt-2`} onClick={() => void detail.refetch()}>Tentar novamente</SpatialButton></div>}{(!strategyId || detail.isSuccess) && <div className="mt-4"><Conversation messages={messages} /></div>}{canAnalyze && strategyId && detail.isSuccess && <><div className="mt-3 flex flex-wrap gap-2"><SpatialButton variant="secondary" className={secondaryButton} disabled={Boolean(busy)} onClick={() => void sendChat("strategy", "Analise esta estratégia, identifique pontos fortes, riscos, lacunas e proponha os próximos três testes mensuráveis.")}><Sparkles className="size-4" /> Analisar estratégia</SpatialButton><SpatialButton variant="secondary" className={secondaryButton} disabled={Boolean(busy)} onClick={() => void research()}><Search className="size-4" /> Pesquisar conteúdos</SpatialButton></div><div className="mt-3 flex flex-col gap-2 sm:flex-row"><textarea aria-label="Mensagem para a IA desta estratégia" className={`${field} min-h-20`} value={input} onChange={event => setInput(event.target.value)} disabled={Boolean(busy)} placeholder="Pergunte ou acrescente contexto..." /><SpatialButton variant="primary" className={primaryButton} disabled={Boolean(busy) || !input.trim()} onClick={() => void sendChat("strategy")}><Send className="size-4" /> Enviar</SpatialButton></div></>}</GlassPanel>
    </>}
    {overview.isSuccess && strategyId && !found && <GlassPanel className="p-gutter-lg"><p role="alert">Estratégia não encontrada neste gabinete.</p><Link href="/estrategias" className={`${secondaryButton} mt-3`}>Voltar</Link></GlassPanel>}
  </div>;
}
