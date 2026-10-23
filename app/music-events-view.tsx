'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query as firestoreQuery, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { CalendarDays, Camera, Check, Church, Clock3, ExternalLink, LoaderCircle, MapPin, Pencil, RefreshCw, Search, ShieldCheck, Sparkles, TriangleAlert, UsersRound, X } from 'lucide-react';
import { db, functions } from '@/lib/firebase';
import type { CampaignSource, Person, UserProfile } from '@/lib/campaign-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SuggestionsDialog } from '@/app/agenda-view';
import { SundayMassesView } from '@/app/sunday-masses-view';
import { WeekdayMassesView } from '@/app/weekday-masses-view';

type Venue = {
  id: string;
  name: string;
  type: 'parish' | 'chapel';
  city?: string;
  instagramUsername?: string | null;
  instagramUrl?: string | null;
  officialSourceUrl: string;
  verificationEvidenceUrl?: string;
  verificationStatus: 'verified_from_archdiocese' | 'verified_via_parent_parish' | 'verified_external_directory' | 'missing';
  performanceStatus?: 'performed' | 'not_performed';
  address?: string | null;
  customAddress?: string | null;
};

type Candidate = {
  id: string;
  title: string;
  venueName: string;
  venueType: 'parish' | 'chapel';
  city: string;
  startsAt: any;
  address?: string;
  eventType: string;
  summary: string;
  sourceUrl: string;
  confidence: number;
  status: 'pending' | 'accepted' | 'rejected';
  performanceStatus?: 'performed' | 'not_performed';
  mobilizationAssignments?: Array<{
    personId: string;
    personType: 'leader' | 'supporter';
    name: string;
    phone?: string;
    function: 'music' | 'instrument' | 'video' | 'general';
  }>;
};

export function MusicEventsView({ canManage = true, canAudit = false, people = [], sources = [], staff = [], tenantId }: { canManage?: boolean; canAudit?: boolean; people?: Person[]; sources?: CampaignSource[]; staff?: UserProfile[]; tenantId: string }) {
  const [view, setView] = useState<'sources' | 'events' | 'sunday' | 'weekday'>('events');
  const [items, setItems] = useState<Venue[]>([]);
  const [type, setType] = useState<'all' | 'parish' | 'chapel'>('all');
  const [verification, setVerification] = useState<'all' | 'verified' | 'missing'>('all');
  const [performance, setPerformance] = useState<'all' | 'performed' | 'not_performed'>('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('Carregando diretório oficial…');
  const [lastRun, setLastRun] = useState<any>(null);
  const [recentRuns, setRecentRuns] = useState<any[]>([]);
  const [addressVenue, setAddressVenue] = useState<Venue | null>(null);
  const [addressDraft, setAddressDraft] = useState('');

  useEffect(() => {
    const venuesQuery = firestoreQuery(collection(db, 'music_venues'), where('tenantId', '==', tenantId));
    return onSnapshot(venuesQuery, (snapshot) => {
      const venues = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as Venue)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      setItems(venues);
      setMessage(venues.length ? `${venues.length} locais conferidos no diretório oficial.` : 'Execute a auditoria para montar o diretório confirmado.');
    }, () => setMessage('Não foi possível carregar o diretório auditado.'));
  }, [tenantId]);

  useEffect(() => {
    if (!canAudit) {
      setRecentRuns([]);
      setLastRun(null);
      return;
    }
    const runsQuery = firestoreQuery(collection(db, 'music_monitor_runs'), where('tenantId', '==', tenantId), orderBy('startedAt', 'desc'), limit(12));
    return onSnapshot(runsQuery, (snapshot) => {
      const runs = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setRecentRuns(runs);
      setLastRun(runs[0] ?? null);
    });
  }, [canAudit, tenantId]);

  async function manage(action: string) {
    return httpsCallable(functions, 'createPerson')({ action: 'music', musicAction: action });
  }

  async function auditSources() {
    setBusy('audit');
    setMessage('Conferindo uma por uma as páginas oficiais das paróquias e capelas…');
    try {
      await manage('importDirectory');
      setMessage('Auditoria das fontes concluída. Nenhum perfil foi presumido.');
    } catch (error: any) {
      const code = String(error?.code || error?.message || '');
      setMessage(code.includes('deadline-exceeded') ? 'A conferência continua no servidor. O resumo aparecerá automaticamente quando terminar.' : error?.message || 'Não foi possível concluir a auditoria.');
    } finally { setBusy(null); }
  }

  async function auditPosts() {
    setBusy('posts');
    setMessage('Analisando os 5 posts mais recentes de cada perfil, inclusive eventos que já aconteceram…');
    try {
      const response: any = await manage('auditPostsInitial');
      const result = response?.data || {};
      setMessage(result.queued
        ? `Auditoria iniciada: ${result.profiles ?? 0} perfis divididos em ${result.totalBatches ?? 0} lotes. O histórico será atualizado até a conclusão.`
        : 'Auditoria concluída. Não há perfis pendentes para analisar.');
    } catch (error: any) {
      const code = String(error?.code || error?.message || '');
      setMessage(code.includes('deadline-exceeded')
        ? 'A auditoria continua no servidor. O resultado aparecerá automaticamente ao terminar.'
        : error?.message || 'Não foi possível concluir a auditoria dos posts.');
    } finally { setBusy(null); }
  }

  function openAddressEditor(venue: Venue) {
    setAddressVenue(venue);
    setAddressDraft(venue.customAddress || venue.address || '');
  }

  async function saveAddress() {
    if (!addressVenue) return;
    setBusy(`address-${addressVenue.id}`);
    try {
      await httpsCallable(functions, 'createPerson')({
        action: 'music',
        musicAction: 'updateVenueAddress',
        venueId: addressVenue.id,
        address: addressDraft,
      });
      setMessage(`Endereço de ${addressVenue.name} atualizado.`);
      setAddressVenue(null);
    } catch (error: any) {
      setMessage(error?.message || 'Não foi possível atualizar o endereço.');
    } finally { setBusy(null); }
  }

  const filtered = useMemo(() => items.filter((item) => {
    if (type !== 'all' && item.type !== type) return false;
    if (performance !== 'all' && item.performanceStatus !== performance) return false;
    const isVerified = item.verificationStatus !== 'missing';
    if (verification === 'verified' && !isVerified) return false;
    if (verification === 'missing' && isVerified) return false;
    return `${item.name} ${item.city || ''} ${item.instagramUsername || ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'));
  }), [items, performance, search, type, verification]);

  const parishes = items.filter((item) => item.type === 'parish').length;
  const chapels = items.filter((item) => item.type === 'chapel').length;
  const verified = items.filter((item) => item.verificationStatus !== 'missing').length;
  const missing = items.length - verified;
  const auditInProgress = lastRun?.status === 'preparing' || lastRun?.status === 'running';

  if (view === 'events') return <MusicCandidateEvents onBack={() => setView('sources')} onSunday={() => setView('sunday')} onWeekday={() => setView('weekday')} canManage={canManage} tenantId={tenantId} />;
  if (view === 'sunday') return <SundayMassesView canManage={canManage} onBack={() => setView('sources')} people={people} sources={sources} staff={staff} tenantId={tenantId} />;
  if (view === 'weekday') return <WeekdayMassesView canManage={canManage} onBack={() => setView('sources')} onSunday={() => setView('sunday')} tenantId={tenantId} />;

  return <>
    <Dialog open={Boolean(addressVenue)} onOpenChange={(open) => !open && setAddressVenue(null)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>Endereço da paróquia ou capela</DialogTitle><DialogDescription>{addressVenue?.name}. Este endereço será usado para calcular a equipe mais próxima e para os eventos aceitos.</DialogDescription></DialogHeader>
        <div className="space-y-2"><Label htmlFor="venue-address">Endereço completo</Label><Input id="venue-address" value={addressDraft} onChange={(event) => setAddressDraft(event.target.value)} placeholder="Rua, número, bairro, cidade/DF e CEP" /></div>
        <DialogFooter><Button variant="outline" onClick={() => setAddressVenue(null)}>Cancelar</Button><Button disabled={busy === `address-${addressVenue?.id}` || addressDraft.trim().length < 8} onClick={() => void saveAddress()}>{busy === `address-${addressVenue?.id}` ? <LoaderCircle className="animate-spin" /> : <Check />}Salvar endereço</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="eyebrow">Eventos Católicos · fontes oficiais</p>
        <h1 className="mt-2 text-3xl font-black">Auditoria de Instagram</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Os perfis são conferidos por fonte oficial, e o histórico de equipe é cruzado com o mapa da equipe: azul indica onde temos gente e vermelho onde ainda não temos.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setView('events')}><CalendarDays /> Ver eventos</Button>
        <Button variant="outline" onClick={() => setView('sunday')}><Church /> Missas dominicais</Button>
        <Button variant="outline" onClick={() => setView('weekday')}><Clock3 /> Missas durante a semana</Button>
        {canAudit && <Button variant="outline" onClick={auditSources} disabled={busy !== null}><RefreshCw className={busy === 'audit' ? 'animate-spin' : ''} /> Atualizar lista</Button>}
        {canAudit && <Button onClick={auditPosts} disabled={busy !== null || auditInProgress}><Sparkles className={busy === 'posts' || auditInProgress ? 'animate-pulse' : ''} /> {auditInProgress ? 'Auditoria em andamento' : 'Auditar 5 posts agora'}</Button>}
      </div>
    </div>

    <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric icon={<Church />} label="Paróquias" value={parishes} />
      <Metric icon={<MapPin />} label="Capelas" value={chapels} />
      <Metric icon={<ShieldCheck />} label="Com fonte confirmada" value={verified} tone="green" />
      <Metric icon={<TriangleAlert />} label="Não localizados" value={missing} tone="amber" />
    </section>

    <section className="mt-5 rounded-2xl border bg-card p-5 shadow-sm">
      <div className="grid gap-4 xl:grid-cols-[minmax(340px,1.5fr)_minmax(190px,0.75fr)_minmax(210px,0.85fr)_minmax(210px,0.85fr)] xl:items-end">
        <label className="grid gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Pesquisar local</span>
          <div className="relative"><Search className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" /><Input className="h-12 rounded-xl pl-11 text-base" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar paróquia, capela ou Instagram" /></div>
        </label>
        <div className="grid gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Tipo de local</span>
          <Select value={type} onValueChange={(value) => setType(value as typeof type)}><SelectTrigger className="h-12 w-full rounded-xl px-4"><SelectValue>{type === 'parish' ? 'Somente paróquias' : type === 'chapel' ? 'Somente capelas' : 'Paróquias e capelas'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Paróquias e capelas</SelectItem><SelectItem value="parish">Somente paróquias</SelectItem><SelectItem value="chapel">Somente capelas</SelectItem></SelectContent></Select>
        </div>
        <div className="grid gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Instagram</span>
          <Select value={verification} onValueChange={(value) => setVerification(value as typeof verification)}><SelectTrigger className="h-12 w-full rounded-xl px-4"><SelectValue>{verification === 'verified' ? 'Instagram confirmado' : verification === 'missing' ? 'Instagram não localizado' : 'Todos os perfis'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todos os perfis</SelectItem><SelectItem value="verified">Instagram confirmado</SelectItem><SelectItem value="missing">Instagram não localizado</SelectItem></SelectContent></Select>
        </div>
        <div className="grid gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Histórico do Ulissis</span>
          <Select value={performance} onValueChange={(value) => setPerformance(value as typeof performance)}><SelectTrigger className="h-12 w-full rounded-xl px-4"><SelectValue>{performance === 'performed' ? 'Com equipe' : performance === 'not_performed' ? 'Sem equipe' : 'Todos os locais'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todos os locais</SelectItem><SelectItem value="performed">Com equipe</SelectItem><SelectItem value="not_performed">Sem equipe</SelectItem></SelectContent></Select>
        </div>
      </div>
    </section>

    <p className="mt-4 text-sm font-semibold text-muted-foreground">{message}</p>
    {lastRun?.kind === 'instagram_sources' && <p className="mt-1 text-xs text-muted-foreground">Última atualização da lista: {runStatusLabel(lastRun.status)}{lastRun.result && ` · ${lastRun.result.parishes ?? 0} paróquias · ${lastRun.result.chapels ?? 0} capelas · ${lastRun.result.errors ?? 0} erros`}</p>}
    {lastRun?.kind === 'music_posts' && <p className={`mt-1 text-xs ${lastRun.status === 'failed' ? 'font-bold text-red-700' : 'text-muted-foreground'}`}>Última auditoria dos posts: {runStatusLabel(lastRun.status)}{lastRun.result && ` · ${lastRun.result.profiles ?? 0} perfis · ${lastRun.result.posts ?? 0} posts analisados · ${lastRun.result.candidates ?? 0} eventos encontrados · ${lastRun.result.errors ?? 0} erros`}</p>}

    {canAudit && <section className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="border-b bg-muted/50 px-5 py-4">
        <h2 className="font-black">Histórico das auditorias</h2>
        <p className="mt-1 text-xs text-muted-foreground">Cada tentativa fica registrada com horário, resultado e motivo da falha.</p>
      </div>
      {recentRuns.length ? recentRuns.map((run) => <article key={run.id} className="grid gap-2 border-b px-5 py-4 last:border-b-0 md:grid-cols-[190px_180px_170px_minmax(240px,1fr)] md:items-start">
        <div><p className="text-xs font-bold uppercase text-muted-foreground">Início</p><p className="mt-1 text-sm font-semibold">{formatRunDate(run.startedAt)}</p></div>
        <div><p className="text-xs font-bold uppercase text-muted-foreground">Etapa</p><p className="mt-1 text-sm font-semibold">{runKindLabel(run.kind)}</p></div>
        <div><p className="text-xs font-bold uppercase text-muted-foreground">Situação</p><Badge className={`mt-1 ${run.status === 'failed' ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-50' : run.status === 'completed_with_errors' ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-50' : run.status === 'running' ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-50' : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50'}`}>{runStatusLabel(run.status)}</Badge></div>
        <div><p className="text-xs font-bold uppercase text-muted-foreground">Resultado</p><p className={`mt-1 text-sm ${run.error ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}>{run.error || runResultLabel(run) || 'Aguardando conclusão.'}</p></div>
      </article>) : <div className="px-5 py-8 text-center text-sm text-muted-foreground">Nenhuma tentativa registrada.</div>}
    </section>}

    <section className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="hidden grid-cols-[minmax(220px,1.1fr)_110px_minmax(260px,1.3fr)_minmax(190px,.9fr)_150px] gap-4 border-b bg-muted/50 px-5 py-3 text-xs font-black uppercase tracking-wide text-muted-foreground md:grid"><span>Local</span><span>Tipo</span><span>Endereço</span><span>Instagram</span><span>Comprovação</span></div>
      {filtered.length ? filtered.map((item) => {
        const isParentProfile = item.verificationStatus === 'verified_via_parent_parish';
        const confirmed = item.verificationStatus !== 'missing';
        return <article key={item.id} className="grid gap-3 border-b px-5 py-4 last:border-b-0 md:grid-cols-[minmax(220px,1.1fr)_110px_minmax(260px,1.3fr)_minmax(190px,.9fr)_150px] md:items-center md:gap-4">
          <div>
            <p className="font-black">{item.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-xs text-muted-foreground">{item.city || 'Distrito Federal'}</p>
              {item.performanceStatus === 'performed'
                ? <Badge className="border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-50">Com equipe</Badge>
                : <Badge className="border-red-200 bg-red-50 text-red-700 hover:bg-red-50">Sem equipe</Badge>}
            </div>
          </div>
          <Badge variant="outline" className="w-fit"><Church /> {item.type === 'chapel' ? 'Capela' : 'Paróquia'}</Badge>
          <div><p className="text-sm font-semibold">{item.customAddress || item.address || 'Endereço não informado'}</p>{canManage && <Button className="mt-2 h-8 px-3" variant="outline" onClick={() => openAddressEditor(item)}><Pencil className="size-3.5" />Editar endereço</Button>}</div>
          <div>{confirmed && item.instagramUrl ? <a className="inline-flex items-center gap-2 font-bold text-primary hover:underline" href={item.instagramUrl} target="_blank" rel="noreferrer"><Camera className="size-4" />@{item.instagramUsername}<ExternalLink className="size-3" /></a> : <span className="font-bold text-red-700">Não localizado</span>}{isParentProfile && <p className="mt-1 text-xs text-muted-foreground">Perfil da paróquia responsável</p>}</div>
          <a className="inline-flex w-fit items-center gap-2 text-sm font-bold text-primary hover:underline" href={item.verificationEvidenceUrl || item.officialSourceUrl} target="_blank" rel="noreferrer">{confirmed ? <Check className="size-4 text-emerald-600" /> : <TriangleAlert className="size-4 text-amber-600" />} Ver fonte <ExternalLink className="size-3" /></a>
        </article>;
      }) : <div className="p-12 text-center text-sm text-muted-foreground">Nenhum local encontrado neste filtro.</div>}
    </section>
  </>;
}

function MusicCandidateEvents({ onBack, onSunday, onWeekday, canManage, tenantId }: { onBack: () => void; onSunday: () => void; onWeekday: () => void; canManage: boolean; tenantId: string }) {
  const [items, setItems] = useState<Candidate[]>([]);
  const [status, setStatus] = useState<'pending' | 'accepted' | 'rejected' | 'all'>('pending');
  const [period, setPeriod] = useState<'all' | 'upcoming' | 'past'>('all');
  const [performance, setPerformance] = useState<'all' | 'performed' | 'not_performed'>('all');
  const [region, setRegion] = useState('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [proximityCandidate, setProximityCandidate] = useState<Candidate | null>(null);
  const [message, setMessage] = useState('Carregando eventos…');
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => onSnapshot(
    firestoreQuery(collection(db, 'music_event_candidates'), where('tenantId', '==', tenantId), orderBy('startsAt', 'asc')),
    (snapshot) => {
      setItems(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as Candidate));
      setMessage(snapshot.empty ? 'Nenhum evento foi liberado pela auditoria ainda.' : 'Eventos atualizados.');
    },
    () => setMessage('Não foi possível carregar os eventos.'),
  ), [tenantId]);

  async function decide(id: string, decision: 'accepted' | 'rejected') {
    setBusy(id);
    try {
      await httpsCallable(functions, 'createPerson')({ action: 'music', musicAction: 'decide', id, decision });
      setMessage(decision === 'accepted' ? 'Evento enviado para a agenda de cobertura.' : 'Evento recusado e descartado.');
    } catch (error: any) { setMessage(error?.message || 'Não foi possível salvar a decisão.'); }
    finally { setBusy(null); }
  }

  const regions = [...new Set(
    items
      .map((item) => item.city?.trim())
      .filter((value): value is string => Boolean(value) && value !== 'Distrito Federal'),
  )].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const visible = items.filter((item) => {
    const startsAt = item.startsAt?.toDate?.() ?? new Date(item.startsAt);
    const startsAtMs = startsAt?.valueOf?.();
    return Number.isFinite(startsAtMs) &&
      (period === 'all' || (period === 'upcoming' ? startsAtMs > nowMs : startsAtMs <= nowMs)) &&
      (status === 'all' || item.status === status) &&
      (performance === 'all' || item.performanceStatus === performance) &&
      (region === 'all' || item.city === region);
  }).sort((left, right) => {
    const leftMs = (left.startsAt?.toDate?.() ?? new Date(left.startsAt)).valueOf();
    const rightMs = (right.startsAt?.toDate?.() ?? new Date(right.startsAt)).valueOf();
    const leftPast = leftMs <= nowMs;
    const rightPast = rightMs <= nowMs;
    if (leftPast !== rightPast) return leftPast ? 1 : -1;
    return leftPast ? rightMs - leftMs : leftMs - rightMs;
  });
  return <>
    <SuggestionsDialog
      event={proximityCandidate}
      onClose={() => setProximityCandidate(null)}
      canEdit={canManage}
      candidateMode
    />
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="eyebrow">Música · eventos encontrados</p><h1 className="mt-2 text-3xl font-black">Eventos para decidir</h1><p className="mt-2 text-sm text-muted-foreground">Eventos encontrados na auditoria, inclusive os que já passaram. Os próximos aparecem primeiro.</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={onSunday}><Church /> Missas dominicais</Button><Button variant="outline" onClick={onWeekday}><Clock3 /> Missas durante a semana</Button><Button variant="outline" onClick={onBack}><ShieldCheck /> Fontes auditadas</Button></div>
    </div>
    <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap gap-2">{([['pending','Para decidir'],['accepted','Aceitos'],['all','Todos']] as const).map(([value,label]) => <Button key={value} variant={status === value ? 'default' : 'outline'} onClick={() => setStatus(value)}>{label}</Button>)}</div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div className="grid gap-1.5">
          <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Período</Label>
          <Select value={period} onValueChange={(value) => setPeriod(value as typeof period)}><SelectTrigger className="h-10 w-full rounded-xl sm:w-48"><SelectValue>{period === 'upcoming' ? 'Próximos' : period === 'past' ? 'Passados' : 'Todos os períodos'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todos os períodos</SelectItem><SelectItem value="upcoming">Próximos</SelectItem><SelectItem value="past">Passados</SelectItem></SelectContent></Select>
        </div>
        <div className="grid gap-1.5">
          <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Região Administrativa</Label>
          <Select value={region} onValueChange={(value) => setRegion(value || 'all')}><SelectTrigger className="h-10 w-full rounded-xl sm:w-64"><SelectValue>{region === 'all' ? 'Todas as RAs' : region}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todas as RAs</SelectItem>{regions.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select>
        </div>
        <div className="grid gap-1.5">
          <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Equipe disponível</Label>
          <Select value={performance} onValueChange={(value) => setPerformance(value as typeof performance)}><SelectTrigger className="h-10 w-full rounded-xl sm:w-56"><SelectValue>{performance === 'performed' ? 'Com equipe' : performance === 'not_performed' ? 'Sem equipe' : 'Todas as equipes'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todas as equipes</SelectItem><SelectItem value="performed">Com equipe</SelectItem><SelectItem value="not_performed">Sem equipe</SelectItem></SelectContent></Select>
        </div>
      </div>
    </div>
    <p className="mt-4 text-sm font-semibold text-muted-foreground">{message}</p>
    <section className="mt-4 grid gap-5 xl:grid-cols-2">
      {visible.map((item) => <article key={item.id} className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4"><div><div className="mb-3 flex flex-wrap gap-2"><Badge variant="outline"><Church />{item.venueType === 'chapel' ? 'Capela' : 'Paróquia'}</Badge><Badge variant="outline"><MapPin />{item.city || 'RA não informada'}</Badge>{(item.startsAt?.toDate?.() ?? new Date(item.startsAt)).valueOf() <= nowMs && <Badge variant="secondary">Já aconteceu</Badge>}{item.performanceStatus === 'performed' ? <Badge className="border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-50">Com equipe</Badge> : <Badge className="border-red-200 bg-red-50 text-red-700 hover:bg-red-50">Sem equipe</Badge>}<Badge variant="secondary" className="text-violet-700"><Sparkles /> Confiança da leitura: {item.confidence}%</Badge></div><h2 className="text-xl font-black">{item.title}</h2><p className="mt-1 font-bold text-primary">{item.venueName}</p></div><a className="inline-flex size-10 items-center justify-center rounded-md border bg-background hover:bg-muted" href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label="Abrir publicação"><ExternalLink className="size-4" /></a></div>
        <div className="my-5 grid gap-3 rounded-2xl bg-muted/60 p-4 sm:grid-cols-2"><div className="flex gap-3"><Clock3 className="text-primary" /><div><p className="text-xs font-bold uppercase text-muted-foreground">Data e hora</p><p className="text-sm font-semibold">{formatEventDate(item.startsAt)}</p></div></div><div className="flex gap-3"><MapPin className="text-primary" /><div><p className="text-xs font-bold uppercase text-muted-foreground">Local</p><p className="text-sm font-semibold">{item.address || item.city}</p></div></div></div>
        <p className="text-sm leading-6 text-muted-foreground">{item.summary}</p>
        {item.status === 'pending' ? <div className="mt-5 flex flex-wrap justify-end gap-2 border-t pt-4"><Button variant="outline" disabled={busy === item.id} onClick={() => setProximityCandidate(item)}><UsersRound />{canManage ? 'Ver e mobilizar equipe' : 'Ver equipe próxima'}</Button>{canManage && <Button variant="outline" disabled={busy === item.id} onClick={() => decide(item.id, 'rejected')}><X />Recusar</Button>}{canManage && <Button disabled={busy === item.id} onClick={() => decide(item.id, 'accepted')}><Check />{(item.startsAt?.toDate?.() ?? new Date(item.startsAt)).valueOf() <= nowMs ? 'Aceitar e registrar' : 'Aceitar e agendar'}</Button>}</div> : <Badge className="mt-5">{item.status === 'accepted' ? 'Aceito' : 'Recusado'}</Badge>}
      </article>)}
    </section>
    {!visible.length && <div className="mt-4 rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground">Nenhum evento neste filtro.</div>}
  </>;
}

function formatEventDate(value: any) {
  const date = value?.toDate?.() ?? new Date(value);
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(date);
}

function runStatusLabel(status: string) {
  if (status === 'preparing') return 'preparando lotes';
  if (status === 'running') return 'em andamento';
  if (status === 'failed') return 'falhou';
  if (status === 'completed_with_errors') return 'concluída com erros';
  return 'concluída';
}

function runKindLabel(kind: string) {
  if (kind === 'instagram_sources') return 'Lista de paróquias';
  if (kind === 'scheduled_music_audit') return 'Auditoria automática';
  return 'Posts do Instagram';
}

function formatRunDate(value: any) {
  const date = value?.toDate?.() ?? new Date(value);
  if (!Number.isFinite(date?.valueOf?.())) return 'Horário indisponível';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function runResultLabel(run: any) {
  const result = run?.result;
  if (!result) return '';
  if (run.kind === 'instagram_sources')
    return `${result.parishes ?? 0} paróquias, ${result.chapels ?? 0} capelas e ${result.errors ?? 0} erros.`;
  if (run.kind === 'scheduled_music_audit')
    return 'Lista e posts processados com sucesso.';
  const progress = run.totalBatches
    ? ` Lotes: ${run.completedBatches ?? 0}/${run.totalBatches}.`
    : '';
  return `${result.profiles ?? 0} perfis, ${result.posts ?? 0} posts, ${result.candidates ?? 0} eventos encontrados e ${result.errors ?? 0} erros.${progress}`;
}

function Metric({ icon, label, value, tone = 'blue' }: { icon: React.ReactNode; label: string; value: number; tone?: 'blue' | 'green' | 'amber' }) {
  const styles = { blue: 'border-l-blue-700 text-blue-800 bg-blue-50', green: 'border-l-emerald-600 text-emerald-700 bg-emerald-50', amber: 'border-l-amber-500 text-amber-800 bg-amber-50' }[tone];
  return <article className="flex items-center gap-4 rounded-2xl border border-l-4 bg-card p-5 shadow-sm"><span className={`grid size-12 place-items-center rounded-2xl ${styles}`}>{icon}</span><div><p className="text-sm font-bold text-muted-foreground">{label}</p><strong className="text-3xl font-black">{value}</strong></div></article>;
}
