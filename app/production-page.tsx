'use client';
import {AmendmentNotificationButton} from './amendment-notification-button';
import {AmendmentsNavigation} from './amendments-navigation';
import { isMandate, sectionAvailableInMode } from '@/lib/system-mode';
import { dataScopesForSection, isPublicAppPath, sectionFromPath, sectionRoutes } from '@/lib/app-routes';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const MandateProposals = lazy(() => import('./mandate-content').then(m => ({default:m.MandateProposals})));
const MandateCommunication = lazy(() => import('./mandate-content').then(m => ({default:m.MandateCommunication})));
const MandateTerritory = lazy(() => import('./mandate-territory').then(m => ({default:m.MandateTerritory})));
const MandateAgenda = lazy(() => import('./mandate-agenda').then(m => ({default:m.MandateAgenda})));
const ReimbursementsView = lazy(() => import('./reimbursements-view').then(m => ({default:m.ReimbursementsView})));
const LegislativeResearchView = lazy(() => import('./legislative-research-view').then(m => ({default:m.LegislativeResearchView})));
const AmendmentsView = lazy(() => import('./amendments-view').then(m => ({default:m.AmendmentsView})));
const AmendmentsAlertsPage = lazy(() => import('./amendments-alerts-page').then(m => ({default:m.AmendmentsAlertsPage})));
const AlertCenter = lazy(() => import('./alert-center').then(m => ({default:m.AlertCenter})));
const AmendmentsBeneficiariesPage = lazy(() => import('./amendments-beneficiary-profile').then(m => ({default:m.AmendmentsBeneficiariesPage})));
const AmendmentsTrackingPage = lazy(() => import('./amendments-tracking-page').then(m => ({default:m.AmendmentsTrackingPage})));
const AmendmentsBeneficiaryModal = lazy(() => import('./amendments-beneficiary-modal').then(m => ({default:m.AmendmentsBeneficiaryModal})));
const BbBankSettings = lazy(() => import('./bb-bank-settings').then(m => ({default:m.BbBankSettings})));
const AgendaView = lazy(() => import('./agenda-view').then(m => ({default:m.AgendaView})));
const FinanceView = lazy(() => import('./finance-view').then(m => ({default:m.FinanceView})));
const BbPixSandboxView = lazy(() => import('./bb-pix-sandbox-view').then(m => ({default:m.BbPixSandboxView})));
const MobilizaImportDialog = lazy(() => import('./mobiliza-import-dialog').then(m => ({default:m.MobilizaImportDialog})));
const TerritoryMapView = lazy(() => import('./territory-map-view').then(m => ({default:m.TerritoryMapView})));
const ElectionResultsView = lazy(() => import('./election-results-view').then(m => ({default:m.ElectionResultsView})));
const PlatformAdminView = lazy(() => import('./platform-admin-view').then(m => ({default:m.PlatformAdminView})));
const WhatsAppAssistantSettings = lazy(() => import('./whatsapp-assistant-settings').then(m => ({default:m.WhatsAppAssistantSettings})));
const InstagramAnalyticsSettings = lazy(() => import('./instagram-analytics-settings').then(m => ({default:m.InstagramAnalyticsSettings})));
const StrategyView = lazy(() => import('./strategy-view').then(m => ({default:m.StrategyView})));
const ComplianceView = lazy(() => import('./compliance-view').then(m => ({default:m.ComplianceView})));
const PrivacyPolicyPage = lazy(() => import('./legal-pages').then(m => ({default:m.PrivacyPolicyPage})));
const DataDeletionPage = lazy(() => import('./legal-pages').then(m => ({default:m.DataDeletionPage})));
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import QRCode from 'react-qr-code';
import {
  ArrowRight,
  Bell,
  Banknote,
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleGauge,
  CircleDollarSign,
  ClipboardCheck,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  HandCoins,
  Link2,
  Lightbulb,
  LoaderCircle,
  LogOut,
  Menu,
  MessageCircle,
  Megaphone,
  MapPinned,
  Moon,
  Network,
  PauseCircle,
  Plus,
  Pencil,
  QrCode,
  ReceiptText,
  Search,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  UserCog,
  UsersRound,
  Vote,
  X,
} from 'lucide-react';
import { auth, db, functions } from '@/lib/firebase';
import type {
  CampaignExpense,
  CampaignEvent,
  CampaignGroup,
  CampaignSource,
  CampaignVehicle,
  CommunityNote,
  Engagement,
  FinanceContractor,
  FinanceDuplicateReview,
  FinanceSettings,
  FuelEntry,
  Person,
  Participation,
  SourceType,
  UserProfile,
  Tenant,
  TenantBranding,
} from '@/lib/campaign-types';
import { tenantIdFor } from '@/lib/tenant';
import { CatholicCommunityField } from '@/components/catholic-community-field';
import { DfNeighborhoodField } from '@/components/df-neighborhood-field';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const fallbackAppUrl = 'https://campanha-ulissis-lima.web.app';
const appUrl = typeof window === 'undefined' ? fallbackAppUrl : window.location.origin;
const sourceLabels: Record<SourceType, string> = {
  leader: 'Líder presencial',
  administrator: 'Administrador',
  instagram: 'Instagram',
  landing_page: 'Landing page',
  presential: 'Ação presencial',
  whatsapp: 'WhatsApp',
  event: 'Evento',
  other: 'Outra mídia',
};
const sourceTypes = Object.entries(sourceLabels) as [SourceType, string][];

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}
function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'UL'
  );
}
function inviteUrl(slug: string) {
  return `${appUrl}/a/${slug}`;
}

const defaultPublicBranding: TenantBranding = {
  displayName: 'Mandato Prime',
  shortName: 'MP',
  electionLabel: 'Campanha 2026',
  primaryColor: '#123b8e',
  accentColor: '#ffd817',
  publicTheme: 'generic',
};

function MandatoPrimeMark({ compact = false }: { compact?: boolean }) {
  return (
    <img
      src="/mandato-prime/simbolo-v2.png"
      alt="Mandato Prime"
      className={`shrink-0 object-contain ${compact ? 'size-11' : 'size-14'}`}
    />
  );
}

function PublicCampaignArtwork({ branding = defaultPublicBranding }: { branding?: TenantBranding }) {
  if (branding.publicTheme === 'ulissis') {
    return (
      <div className="invite-scene absolute inset-0">
        <img src="/campanha-2026/fundo.png" alt="" aria-hidden="true" className="invite-campaign-background pointer-events-none absolute inset-0 h-full w-full object-cover object-center" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#03152d]/25 via-transparent to-[#03152d]/15" />
        <img src="/campanha-2026/marca-escura-v2.png" alt="Deputado Federal Ulissis Lima, cantor católico, 2211" className="invite-campaign-logo absolute right-[4%] top-[5%] z-10 w-[54%] max-w-[700px] object-contain" />
        <img src="/campanha-2026/faixa.png" alt="" aria-hidden="true" className="invite-campaign-band pointer-events-none absolute inset-0 z-10 h-full w-full object-cover object-center" />
        <img src="/campanha-2026/ulissis.png" alt="Ulissis Lima, candidato a deputado federal" className="invite-candidate absolute bottom-0 left-[4%] z-20 h-[91%] w-auto max-w-[50%] object-contain object-bottom drop-shadow-[0_28px_45px_rgba(0,0,0,.4)]" />
        <div className="invite-campaign-copy absolute bottom-[5%] left-[1%] z-30 flex max-w-[48%] items-end gap-4">
          <img src="/campanha-2026/pl-v2.png" alt="Partido Liberal" className="h-16 w-16 shrink-0 object-contain sm:h-20 sm:w-20" />
          <p className="pb-1 text-xs font-semibold italic leading-relaxed text-white sm:text-sm">“Servir com fé é servir sem se acomodar,<br className="hidden sm:block" /> sem esquecer de quem precisa.”</p>
        </div>
      </div>
    );
  }
  const primary = branding.primaryColor || '#123b8e';
  const accent = branding.accentColor || '#ffd817';
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: `radial-gradient(circle at 18% 20%, ${primary} 0, #071b55 42%, #030a20 100%)` }}>
      {branding.backgroundImageUrl && <img src={branding.backgroundImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />}
      <div className="absolute -left-24 -top-24 size-[420px] rounded-full border-[70px] border-white/[.04]" />
      <div className="absolute -bottom-32 right-[-5%] size-[560px] rounded-full border-[90px] border-white/[.04]" />
      <div className="absolute right-[5%] top-[9%] z-10 max-w-[52%] text-right text-white">
        {branding.campaignLogoUrl ? <img src={branding.campaignLogoUrl} alt={branding.displayName} className="ml-auto max-h-40 max-w-full object-contain" /> : <><p className="text-xs font-black uppercase tracking-[.3em] text-white/55">Mandato Prime</p><h2 className="mt-4 text-4xl font-black uppercase leading-none sm:text-6xl">{branding.displayName}</h2>{branding.candidateNumber && <p className="mt-3 text-5xl font-black" style={{ color: accent }}>{branding.candidateNumber}</p>}</>}
      </div>
      {branding.candidatePhotoUrl ? <img src={branding.candidatePhotoUrl} alt={branding.displayName} className="absolute bottom-0 left-[3%] z-10 h-[88%] max-w-[48%] object-contain object-bottom drop-shadow-[0_28px_45px_rgba(0,0,0,.45)]" /> : <div className="absolute bottom-[8%] left-[5%] hidden max-w-sm rounded-[28px] border border-white/15 bg-white/[.06] p-7 text-white backdrop-blur-sm sm:block"><MandatoPrimeMark /><p className="mt-5 text-2xl font-black">Mandato Prime</p><p className="mt-2 text-sm leading-relaxed text-white/60">Identidade visual preparada para receber a foto e os elementos da campanha.</p></div>}
    </div>
  );
}

function PublicBrandHeader({ branding = defaultPublicBranding }: { branding?: TenantBranding }) {
  return (
    <div className="flex items-center gap-3 border-b border-slate-200 pb-5">
      {branding.publicTheme === 'ulissis' ? <span className="grid size-12 place-items-center rounded-2xl bg-[#0a2a72] text-lg font-black text-[#ffd817]">22</span> : <MandatoPrimeMark compact />}
      <div>
        <p className="font-black">{branding.displayName || 'Mandato Prime'}</p>
        <p className="text-sm text-slate-500">Conclusão do cadastro</p>
      </div>
    </div>
  );
}

function EmptyState({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/55 px-6 py-14 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
        <ClipboardCheck />
      </span>
      <h3 className="mt-4 font-black">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
      {action && (
        <Button className="mt-5" onClick={onAction}>
          <Plus />
          {action}
        </Button>
      )}
    </div>
  );
}

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#070b16] text-white">
      <div className="text-center">
        <LoaderCircle className="mx-auto size-8 animate-spin text-[#a6c5ff]" />
        <p className="mt-4 text-sm font-bold">Carregando Mandato Prime…</p>
      </div>
    </main>
  );
}

function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loginHost = window.location.hostname;
  const homeUrl = loginHost === 'login.mandatoprime.com.br'
    ? 'https://mandatoprime.com.br/'
    : ['localhost', '127.0.0.1'].includes(loginHost)
      ? '/'
      : 'https://mandato-prime-public.web.app/';
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setError('Email ou senha inválidos.');
      setBusy(false);
    }
  }
  return (
    <main className="prime-login relative grid min-h-dvh place-items-center overflow-hidden px-4 py-8 sm:py-12">
      <section className="prime-login-card relative w-full max-w-md rounded-2xl border p-7 shadow-2xl sm:p-9" aria-labelledby="prime-login-title">
        <header className="text-center">
          <a href={homeUrl} className="prime-login-brand inline-flex items-center gap-3" aria-label="Mandato Prime, página inicial">
            <MandatoPrimeMark />
            <span>MANDATO <strong>PRIME</strong></span>
          </a>
          <p className="prime-login-kicker mt-6">Área do gabinete</p>
          <h1 id="prime-login-title" className="mt-2 text-3xl font-black tracking-tight">Acesse seu gabinete</h1>
          <p className="mt-2 text-sm text-muted-foreground">Entre com o e-mail e a senha cadastrados pela sua equipe.</p>
        </header>
        <form className="mt-7 grid gap-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="login-password">Senha</Label>
            <div className="relative">
              <Input
                id="login-password"
                type={show ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="h-11 pr-11"
              />
              <button
                type="button"
                aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
                onClick={() => setShow(!show)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              >
                {show ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm font-semibold text-red-200">
              {error}
            </p>
          )}
          <Button
            type="submit"
            disabled={busy}
            className="prime-login-submit mt-2 h-12"
          >
            {busy ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <ShieldCheck />
            )}
            Entrar
          </Button>
        </form>
        <footer className="prime-login-footer mt-7 border-t pt-5 text-center">
          <a href={homeUrl} className="text-sm font-semibold">Conheça o Mandato Prime <span aria-hidden="true">↗</span></a>
        </footer>
      </section>
    </main>
  );
}

function ShareCard({
  name,
  displayId,
  personalUrl,
  groupClickUrl,
}: {
  name: string;
  displayId: string;
  personalUrl: string;
  groupClickUrl: string;
}) {
  const [copied, setCopied] = useState('');
  async function copy(value: string, type: string) {
    await navigator.clipboard.writeText(value);
    setCopied(type);
    window.setTimeout(() => setCopied(''), 1500);
  }
  return (
    <div className="grid gap-5 rounded-2xl border border-border bg-muted/25 p-5 sm:grid-cols-[150px_1fr]">
      <div className="mx-auto rounded-xl bg-white p-3">
        <QRCode value={personalUrl} size={126} fgColor="#071a4a" />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2">
          <Badge className="bg-emerald-500/12 text-emerald-600">
            Cadastro salvo
          </Badge>
          <Badge variant="outline">ID {displayId}</Badge>
        </div>
        <h3 className="mt-3 font-black">Convite individual de {name}</h3>
        <p className="mt-1 text-xs text-muted-foreground break-all">
          {personalUrl}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => copy(personalUrl, 'invite')}>
            <Copy />
            {copied === 'invite' ? 'Copiado' : 'Copiar convite'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.open(personalUrl, '_blank')}
          >
            <ExternalLink />
            Abrir
          </Button>
        </div>
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-xs font-bold">Link personalizado do grupo</p>
          <p className="mt-1 text-[11px] text-muted-foreground break-all">
            {groupClickUrl}
          </p>
          <Button
            className="mt-2"
            size="sm"
            variant="outline"
            onClick={() => copy(groupClickUrl, 'group')}
          >
            <Copy />
            {copied === 'group' ? 'Copiado' : 'Copiar link do grupo'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PublicInvite({ slug }: { slug: string }) {
  const [kind, setKind] = useState<Participation>('voter');
  const [info, setInfo] = useState<{
    inviterName?: string;
    active: boolean;
    tenantId?: string;
    branding?: TenantBranding;
  } | null>(null);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    httpsCallable(
      functions,
      'getInvitation',
    )({ inviterSlug: slug })
      .then((res: any) => setInfo(res.data))
      .catch(() => setInfo({ active: false }));
  }, [slug]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const response: any = await httpsCallable(
        functions,
        'registerPublic',
      )({
        inviterSlug: slug,
        name: data.get('name'),
        phone: data.get('phone'),
        participation: kind,
        neighborhood: data.get('neighborhood'),
        churchCommunityId: data.get('churchCommunityId'),
      });
      setResult({ ...response.data, name: data.get('name') });
    } catch (e: any) {
      setError(
        e?.message?.replace('FirebaseError: ', '') ||
          'Não foi possível concluir.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="referral-page h-screen overflow-hidden bg-[#062144] text-white">
      <section className="invite-hero relative isolate flex h-full flex-col overflow-hidden bg-[#062144]">
        <header className="invite-brand relative z-30 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 sm:py-7">
          <p className="text-xs font-black uppercase tracking-[.22em] text-white/90 sm:text-sm">
            {info?.branding?.electionLabel || 'Campanha 2026'}
          </p>
          <Badge className="border border-white/35 bg-[#071d3c]/35 text-white backdrop-blur-sm">
            Rede de apoio
          </Badge>
        </header>
        <div className="relative mx-auto w-full max-w-7xl flex-1">
          <PublicCampaignArtwork branding={info?.branding || defaultPublicBranding} />
          <div className="absolute inset-3 z-20 flex items-center justify-center sm:inset-6">
            <div className="invite-modal max-h-full w-full max-w-[470px] overflow-y-auto rounded-[28px] border border-white/30 bg-white/[.97] text-[#10182b] shadow-2xl">
              <div className="border-b border-slate-200 px-6 py-5 text-center">
                <Badge className="bg-[#0a2a72]/10 text-[#0a2a72]">
                  Convite pessoal
                </Badge>
                <h2 className="mt-3 text-2xl font-black">
                  {info?.inviterName
                    ? `Convite de ${info.inviterName}`
                    : 'Você recebeu um convite'}
                </h2>
              </div>
              <div className="p-6">
                {!info ? (
                  <div className="py-10 text-center">
                    <LoaderCircle className="mx-auto animate-spin text-[#0a2a72]" />
                  </div>
                ) : !info.active ? (
                  <p className="py-8 text-center font-bold text-red-600">
                    Este convite não está ativo.
                  </p>
                ) : result ? (
                  <>
                    <div className="text-center">
                      <CheckCircle2 className="mx-auto size-11 text-emerald-500" />
                      <h3 className="mt-3 text-xl font-black">
                        Cadastro concluído
                      </h3>
                    </div>
                    <div className="mt-5">
                      {result.personalUrl ? (
                        <ShareCard
                          name={result.name}
                          displayId={result.displayId}
                          personalUrl={result.personalUrl}
                          groupClickUrl={result.groupClickUrl}
                        />
                      ) : (
                        <p className="rounded-xl border bg-muted/25 p-4 text-center text-sm text-muted-foreground">
                          Cadastro salvo como eleitor. Eleitores não recebem link de convite.
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <form onSubmit={submit} className="grid gap-4">
                    <RadioGroup
                      value={kind}
                      onValueChange={(v) => setKind(v as Participation)}
                      className="grid grid-cols-2 gap-2"
                    >
                      <Label
                        htmlFor="vote"
                        className="cursor-pointer items-start gap-3 rounded-xl border p-4 has-[[data-state=checked]]:border-[#0a2a72] has-[[data-state=checked]]:bg-blue-50"
                      >
                        <RadioGroupItem id="vote" value="voter" />
                        <span>
                          <b className="block text-sm">Eleitor</b>
                          <span className="mt-1 block text-xs font-normal leading-relaxed text-slate-600">
                            Vou votar em {info?.branding?.shortName || info?.branding?.displayName || 'nosso candidato'}
                          </span>
                        </span>
                      </Label>
                      <Label
                        htmlFor="support"
                        className="cursor-pointer items-start gap-3 rounded-xl border p-4 has-[[data-state=checked]]:border-[#0a2a72] has-[[data-state=checked]]:bg-blue-50"
                      >
                        <RadioGroupItem id="support" value="supporter" />
                        <span>
                          <b className="block text-sm">Apoiador</b>
                          <span className="mt-1 block text-xs font-normal leading-relaxed text-slate-600">
                            Vou votar em {info?.branding?.shortName || info?.branding?.displayName || 'nosso candidato'} e quero fazer parte da equipe de divulgação
                          </span>
                        </span>
                      </Label>
                    </RadioGroup>
                    <div className="space-y-1.5">
                      <Label htmlFor="public-invite-name">Nome completo</Label>
                      <Input id="public-invite-name" name="name" required className="h-11" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="public-invite-phone">WhatsApp</Label>
                      <Input
                        id="public-invite-phone"
                        name="phone"
                        required
                        inputMode="tel"
                        placeholder="(61) 99999-9999"
                        className="h-11"
                      />
                    </div>
                    {kind === 'supporter' && (
                      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                        <p className="text-sm font-bold text-[#0a2a72]">
                          Localização do apoiador
                        </p>
                        <DfNeighborhoodField />
                        <CatholicCommunityField />
                      </div>
                    )}
                    {error && (
                      <p className="text-sm font-semibold text-red-600">
                        {error}
                      </p>
                    )}
                    <Button
                      type="submit"
                      disabled={busy}
                      className="h-11 bg-[#0a2a72] text-white"
                    >
                      {busy ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <ArrowRight />
                      )}
                      Confirmar participação
                    </Button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="invite-strip h-3 bg-[#ffd400]" />
      </section>
    </main>
  );
}

function GroupRedirect({
  personId,
  token,
}: {
  personId: string;
  token: string;
}) {
  const [state, setState] = useState<'loading' | 'pending' | 'error'>(
    'loading',
  );
  async function run() {
    setState('loading');
    try {
      const res: any = await httpsCallable(
        functions,
        'trackGroupClick',
      )({ personId, token });
      if (res.data.joinUrl) {
        window.location.replace(res.data.joinUrl);
        return;
      }
      setState('pending');
    } catch {
      setState('error');
    }
  }
  useEffect(() => {
    run();
  }, []);
  return (
    <main className="grid min-h-screen place-items-center bg-[#061438] p-5 text-white">
      <div className="max-w-md rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
        <MessageCircle className="mx-auto size-12 text-[#ffd817]" />
        <h1 className="mt-5 text-2xl font-black">
          {state === 'loading'
            ? 'Preparando seu grupo…'
            : state === 'pending'
              ? 'Seu grupo está sendo preparado'
              : 'Link inválido'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-blue-100/65">
          {state === 'pending'
            ? 'Seu clique já foi registrado. Assim que a coordenação configurar o link do WhatsApp, este mesmo endereço levará você ao grupo.'
            : 'Aguarde um instante.'}
        </p>
        {state === 'pending' && (
          <Button className="mt-6" onClick={run}>
            Tentar novamente
          </Button>
        )}
      </div>
    </main>
  );
}

function SharedSupporterCompletionPage({ tenantId }: { tenantId: string }) {
  const [credentials, setCredentials] = useState<{ personId: string; token: string } | null>(null);
  const [completeName, setCompleteName] = useState('');
  const [branding, setBranding] = useState<TenantBranding>(tenantId === 'ulissis-lima-2026' ? { ...defaultPublicBranding, displayName: 'Campanha Ulissis Lima', shortName: 'Ulissis', publicTheme: 'ulissis' } : defaultPublicBranding);
  const [lookupMode, setLookupMode] = useState<'cpf' | 'phone'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function identify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const response: any = await httpsCallable(functions, 'registerPublic')({
        action: 'findSupporterCompletion',
        tenantId,
        ...(lookupMode === 'cpf'
          ? { cpf: data.get('cpf') }
          : { phone: data.get('phone') }),
      });
      if (response.data.branding) setBranding(response.data.branding);
      if (response.data.completed) {
        setCompleteName(response.data.name || '');
        return;
      }
      setCredentials({ personId: response.data.personId, token: response.data.token });
    } catch (reason: any) {
      setError(
        String(reason?.code || '').includes('resource-exhausted')
          ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
          : 'Não foi possível confirmar o cadastro com esses dados.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (credentials)
    return <SupporterCompletionPage personId={credentials.personId} token={credentials.token} />;

  if (completeName)
    return (
      <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#062144] p-4 text-[#10182b]">
        <PublicCampaignArtwork branding={branding} />
        <div className="absolute inset-0 bg-[#03152d]/45" />
        <section className="relative z-10 w-full max-w-xl rounded-[28px] border border-white/30 bg-white p-6 text-center shadow-2xl sm:p-9">
          <CheckCircle2 className="mx-auto size-14 text-emerald-500" />
          <h1 className="mt-4 text-2xl font-black">Cadastro completo</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {completeName}, seus dados já estão completos. Não é necessário preencher nenhuma informação.
          </p>
        </section>
      </main>
    );

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#062144] p-4 text-[#10182b]">
      <PublicCampaignArtwork branding={branding} />
      <div className="absolute inset-0 bg-[#03152d]/45" />
      <section className="relative z-10 w-full max-w-xl rounded-[28px] border border-white/30 bg-white p-6 shadow-2xl sm:p-9">
        <PublicBrandHeader branding={branding} />
        <form className="mt-6 grid gap-5" onSubmit={identify}>
          <div>
            <h1 className="text-2xl font-black">Localize seu cadastro</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Use primeiro seu WhatsApp. Se não localizar, tente pelo CPF. Depois da localização, serão exibidas somente as informações que ainda faltam.
            </p>
          </div>
          {lookupMode === 'cpf' ? (
            <div className="space-y-2">
              <Label htmlFor="completion-cpf">CPF</Label>
              <Input id="completion-cpf" name="cpf" required inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="completion-phone">WhatsApp</Label>
              <Input id="completion-phone" name="phone" required inputMode="tel" autoComplete="tel" placeholder="(61) 99999-9999" />
              <p className="text-xs leading-relaxed text-slate-500">Digite DDD + 9 + número. Se o cadastro antigo estiver sem o 9, o sistema também tentará reconhecê-lo.</p>
            </div>
          )}
          <button
            type="button"
            className="text-sm font-bold text-[#0a2a72] underline underline-offset-4"
            onClick={() => {
              setLookupMode((current) => current === 'cpf' ? 'phone' : 'cpf');
              setError('');
            }}
          >
            {lookupMode === 'cpf' ? 'Não localizou? Tentar pelo WhatsApp' : 'Não localizou? Tentar pelo CPF'}
          </button>
          <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-slate-600">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#0a2a72]" />
            <p>Seus dados são usados somente para confirmar o cadastro e não serão exibidos para outras pessoas.</p>
          </div>
          {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{error}</p>}
          <Button type="submit" disabled={busy} className="h-12 bg-[#0a2a72] text-white hover:bg-[#123b8e]">
            {busy ? <LoaderCircle className="animate-spin" /> : <Search />}
            Localizar meu cadastro
          </Button>
        </form>
      </section>
    </main>
  );
}

function SupporterCompletionPage({ personId, token }: { personId: string; token: string }) {
  const [info, setInfo] = useState<{
    name: string;
    completed: boolean;
    missing: { phone: boolean; church: boolean; neighborhood: boolean };
    branding?: TenantBranding;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    httpsCallable(functions, 'registerPublic')({ action: 'getSupporterCompletion', personId, token })
      .then((response: any) => setInfo(response.data))
      .catch((reason: any) => setError(reason?.message || 'Este link não está mais ativo.'));
  }, [personId, token]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      await httpsCallable(functions, 'registerPublic')({
        action: 'completeSupporterProfile',
        personId,
        token,
        phone: data.get('phone'),
        neighborhood: data.get('neighborhood'),
        churchCommunityId: data.get('churchCommunityId'),
      });
      setDone(true);
    } catch (reason: any) {
      setError(reason?.message?.replace('FirebaseError: ', '') || 'Não foi possível salvar os dados.');
    } finally {
      setBusy(false);
    }
  }

  const finished = done || info?.completed;
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#062144] p-4 text-[#10182b]">
      <PublicCampaignArtwork branding={info?.branding || defaultPublicBranding} />
      <div className="absolute inset-0 bg-[#03152d]/45" />
      <section className="relative z-10 w-full max-w-xl rounded-[28px] border border-white/30 bg-white p-6 shadow-2xl sm:p-9">
        <PublicBrandHeader branding={info?.branding || defaultPublicBranding} />
        {!info && !error ? (
          <div className="py-14 text-center"><LoaderCircle className="mx-auto animate-spin text-[#0a2a72]" /></div>
        ) : finished ? (
          <div className="py-10 text-center">
            <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
            <h1 className="mt-4 text-2xl font-black">Cadastro concluído</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Obrigado. Seus dados foram atualizados com segurança.</p>
          </div>
        ) : info ? (
          <form className="mt-6 grid gap-5" onSubmit={submit}>
            <div>
              <p className="text-sm font-semibold text-[#0a2a72]">Olá, {info.name}</p>
              <h1 className="mt-1 text-2xl font-black">Complete seu cadastro</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">Preencha somente as informações que ainda estão faltando.</p>
            </div>
            {info.missing.phone && (
              <div className="space-y-2">
                <Label htmlFor="supporter-completion-phone">WhatsApp</Label>
                <Input id="supporter-completion-phone" name="phone" required inputMode="tel" autoComplete="tel" placeholder="(61) 99999-9999" />
                <p className="text-xs leading-relaxed text-slate-500">Digite DDD + 9 + número.</p>
              </div>
            )}
            {info.missing.neighborhood && <DfNeighborhoodField />}
            {info.missing.church && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <CatholicCommunityField />
              </div>
            )}
            {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{error}</p>}
            <Button type="submit" disabled={busy} className="h-12 bg-[#0a2a72] text-white hover:bg-[#123b8e]">
              {busy ? <LoaderCircle className="animate-spin" /> : <CheckCircle2 />}
              Salvar e concluir cadastro
            </Button>
          </form>
        ) : (
          <div className="py-10 text-center">
            <X className="mx-auto size-11 text-red-500" />
            <h1 className="mt-4 text-xl font-black">Link indisponível</h1>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
          </div>
        )}
      </section>
    </main>
  );
}

function NewPersonDialog({
  open,
  onClose,
  sources,
  people,
}: {
  open: boolean;
  onClose: () => void;
  sources: CampaignSource[];
  people: Person[];
}) {
  const [kind, setKind] = useState<Participation>('voter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(e.currentTarget);
    try {
      const res: any = await httpsCallable(
        functions,
        'createPerson',
      )({
        name: data.get('name'),
        phone: data.get('phone'),
        participation: kind,
        neighborhood: data.get('neighborhood'),
        sourceId: data.get('sourceId'),
        parentId: data.get('parentId'),
        churchCommunityId: data.get('churchCommunityId'),
      });
      setResult({ ...res.data, name: data.get('name') });
    } catch (err: any) {
      setError(err?.message || 'Não foi possível cadastrar.');
    } finally {
      setBusy(false);
    }
  }
  function close() {
    setResult(null);
    setError('');
    setKind('voter');
    onClose();
  }
  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-2xl">
        {result ? (
          <>
            <DialogHeader>
              <DialogTitle>Cadastro concluído</DialogTitle>
              <DialogDescription>
                O registro foi gravado no Firebase.
              </DialogDescription>
            </DialogHeader>
            {result.personalUrl ? (
              <ShareCard
                name={result.name}
                displayId={result.displayId}
                personalUrl={result.personalUrl}
                groupClickUrl={result.groupClickUrl}
              />
            ) : (
              <p className="rounded-xl border bg-muted/25 p-4 text-center text-sm text-muted-foreground">
                Cadastro salvo como eleitor. Eleitores não recebem link de convite.
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Fechar
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Novo apoiador ou eleitor</DialogTitle>
              <DialogDescription>
                O ID, o vínculo da árvore e os links serão gerados
                automaticamente.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="grid gap-4">
              <RadioGroup
                value={kind}
                onValueChange={(v) => setKind(v as Participation)}
                className="grid grid-cols-2 gap-3"
              >
                <Label
                  htmlFor="admin-support"
                  className="cursor-pointer items-center gap-2 rounded-xl border p-4 has-[[data-state=checked]]:border-primary"
                >
                  <RadioGroupItem id="admin-support" value="supporter" />
                  <b>Apoiador</b>
                </Label>
                <Label
                  htmlFor="admin-voter"
                  className="cursor-pointer items-center gap-2 rounded-xl border p-4 has-[[data-state=checked]]:border-primary"
                >
                  <RadioGroupItem id="admin-voter" value="voter" />
                  <b>Eleitor</b>
                </Label>
              </RadioGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label>Nome completo</Label>
                  <Input name="name" required />
                </div>
                <div className="space-y-2">
                  <Label>WhatsApp</Label>
                  <Input name="phone" required inputMode="tel" />
                </div>
                <div className="space-y-2">
                  <Label>Origem</Label>
                  <select
                    name="sourceId"
                    required
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Selecione</option>
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                {kind === 'supporter' && (
                  <div className="grid gap-4 rounded-xl border p-4 sm:col-span-2 sm:grid-cols-2">
                    <DfNeighborhoodField />
                    <CatholicCommunityField />
                  </div>
                )}
                <div className="space-y-2 sm:col-span-2">
                  <Label>Indicado diretamente por (opcional)</Label>
                  <select
                    name="parentId"
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Sem indicador direto</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.displayId}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {error && (
                <p className="text-sm font-semibold text-red-500">{error}</p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close}>
                  Cancelar
                </Button>
                <Button disabled={busy} type="submit">
                  {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}
                  Cadastrar
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CampaignDialog({
  open,
  onClose,
  mode,
  tenantId,
}: {
  open: boolean;
  onClose: () => void;
  mode: 'source' | 'staff';
  tenantId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [role, setRole] = useState<'leader' | 'admin'>('leader');
  const [sourceType, setSourceType] = useState<SourceType>('instagram');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(e.currentTarget);
    try {
      if (mode === 'staff') {
        await httpsCallable(
          functions,
          'createStaff',
        )({
          name: data.get('name'),
          email: data.get('email'),
          password: data.get('password'),
          cpf: data.get('cpf'),
          phone: data.get('phone'),
          churchCommunityId: data.get('churchCommunityId'),
          role,
        });
      } else {
        const name = String(data.get('name') || '').trim();
        const slug = slugify(String(data.get('slug') || name));
        await addDoc(collection(db, 'sources'), {
          tenantId,
          name,
          slug,
          type: sourceType,
          active: true,
          leaderId: null,
          rootLeaderId: null,
          createdAt: serverTimestamp(),
          createdBy: auth.currentUser?.uid,
        });
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === 'staff'
              ? 'Cadastrar líder ou administrador'
              : 'Cadastrar origem de campanha'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'staff'
              ? 'Líderes veem somente a própria árvore. Administradores veem toda a operação.'
              : 'Crie uma raiz rastreável para Instagram, landing page, evento ou outra mídia.'}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input name="name" required />
          </div>
          {mode === 'staff' ? (
            <>
              <div className="space-y-2">
                <Label>Perfil</Label>
                <RadioGroup
                  value={role}
                  onValueChange={(v) => setRole(v as any)}
                  className="grid grid-cols-2"
                >
                  <Label
                    htmlFor="role-leader"
                    className="items-center gap-2 rounded-xl border p-3"
                  >
                    <RadioGroupItem id="role-leader" value="leader" />
                    Líder
                  </Label>
                  <Label
                    htmlFor="role-admin"
                    className="items-center gap-2 rounded-xl border p-3"
                  >
                    <RadioGroupItem id="role-admin" value="admin" />
                    Administrador
                  </Label>
                </RadioGroup>
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input name="email" type="email" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>CPF</Label>
                  <Input name="cpf" inputMode="numeric" required />
                </div>
                <div className="space-y-2">
                  <Label>Telefone</Label>
                  <Input name="phone" inputMode="tel" required />
                </div>
              </div>
              <div className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
                <CatholicCommunityField />
              </div>
              <div className="space-y-2">
                <Label>Senha temporária</Label>
                <Input name="password" type="password" minLength={8} required />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <Label>Tipo</Label>
                <Select
                  value={sourceType}
                  onValueChange={(v) => setSourceType(v as SourceType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sourceTypes
                      .filter(
                        ([v]) => v !== 'leader' && v !== 'administrator',
                      )
                      .map(([v, l]) => (
                        <SelectItem key={v} value={v}>
                          {l}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Identificador do link</Label>
                <Input name="slug" placeholder="instagram-ulissis" />
                <p className="text-xs text-muted-foreground">
                  Será usado em {appUrl}/a/identificador
                </p>
              </div>
            </>
          )}
          {error && (
            <p className="text-sm font-semibold text-red-500">{error}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TreePerson({
  person,
  childMap,
}: {
  person: Person;
  childMap: Map<string, Person[]>;
}) {
  const list = childMap.get(person.id) || [];
  return (
    <li>
      <div className="tree-person">
        <Avatar className="size-8">
          <AvatarFallback>{initials(person.name)}</AvatarFallback>
        </Avatar>
        <div>
          <p className="text-sm font-bold">{person.name}</p>
          <p className="text-[11px] text-muted-foreground">
            {person.displayId} ·{' '}
            {person.participation === 'supporter' ? 'Apoiador' : 'Eleitor'}
          </p>
        </div>
      </div>
      {list.length > 0 && (
        <ul>
          {list.map((child) => (
            <TreePerson key={child.id} person={child} childMap={childMap} />
          ))}
        </ul>
      )}
    </li>
  );
}

function NetworkTree({
  sources,
  people,
  administrators,
  viewer,
}: {
  sources: CampaignSource[];
  people: Person[];
  administrators: UserProfile[];
  viewer: UserProfile;
}) {
  const children = useMemo(() => {
    const m = new Map<string, Person[]>();
    people.forEach((p) => {
      if (p.parentId) {
        const list = m.get(p.parentId) || [];
        list.push(p);
        m.set(p.parentId, list);
      }
    });
    return m;
  }, [people]);
  const admins =
    viewer.role === 'admin'
      ? administrators.filter((user) => user.role === 'admin' && user.active)
      : [
          {
            id: viewer.createdBy || 'campaign-administration',
            name: 'Administração da campanha',
            email: '',
            role: 'admin' as const,
            active: true,
          },
        ];
  const visibleAdmins = admins.length ? admins : [viewer];
  const leaderSources = sources.filter((source) => source.type === 'leader');
  const administratorSources = sources.filter(
    (source) => source.type === 'administrator',
  );
  const campaignSources = sources.filter(
    (source) =>
      source.type !== 'leader' && source.type !== 'administrator',
  );
  const fallbackAdminId = visibleAdmins[0].id;
  const ownerId = (source: CampaignSource) =>
    visibleAdmins.some((admin) => admin.id === source.administratorOwnerId)
      ? source.administratorOwnerId!
      : visibleAdmins.some((admin) => admin.id === source.ownerUserId)
      ? source.ownerUserId!
      : visibleAdmins.some((admin) => admin.id === source.createdBy)
      ? source.createdBy!
      : fallbackAdminId;
  const sourcePeople = (source: CampaignSource) =>
    people.filter((person) => person.sourceId === source.id);
  const rootsFor = (source: CampaignSource) =>
    sourcePeople(source)
      .filter((person) => !person.parentId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  function SourceBranch({ source }: { source: CampaignSource }) {
    const roots = rootsFor(source);
    const count = sourcePeople(source).length;
    return (
      <li>
        <div className="tree-person">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            {source.type === 'leader' ? (
              <Crown className="size-4" />
            ) : source.type === 'administrator' ? (
              <ShieldCheck className="size-4" />
            ) : (
              <Link2 className="size-4" />
            )}
          </span>
          <div>
            <p className="text-sm font-bold">{source.name}</p>
            <p className="text-[11px] text-muted-foreground">
              {source.type === 'leader'
                ? `Líder · ${count} apoiadores e eleitores`
                : source.type === 'administrator'
                  ? `Divulgação do administrador · ${count} pessoas`
                : `${sourceLabels[source.type]} · ${count} pessoas`}
            </p>
          </div>
        </div>
        {roots.length > 0 && (
          <ul>
            {roots.map((person) => (
              <TreePerson
                key={person.id}
                person={person}
                childMap={children}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <section className="overflow-x-auto rounded-2xl border border-border bg-card p-5 sm:p-7">
      <div className="campaign-tree min-w-[420px]">
        <ul>
          <li>
            <div
              className="tree-person border-primary/40 text-primary-foreground"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--primary-foreground)',
              }}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/15">
                <Crown className="size-5" />
              </span>
              <div>
                <p className="font-black">Ulissis Lima</p>
                <p className="text-[11px] text-primary-foreground/75">
                  Candidato · raiz geral da campanha
                </p>
              </div>
            </div>
            <ul>
              {visibleAdmins.map((admin) => {
                const adminLeaders = leaderSources
                  .filter((source) => ownerId(source) === admin.id)
                  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                const adminCampaigns = campaignSources
                  .filter((source) => ownerId(source) === admin.id)
                  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                const directPeople = administratorSources
                  .filter((source) => ownerId(source) === admin.id)
                  .flatMap((source) => rootsFor(source))
                  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                return (
                  <li key={admin.id}>
                    <div className="tree-person border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/35">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-600/10 text-blue-700 dark:text-blue-300">
                        <ShieldCheck className="size-4" />
                      </span>
                      <div>
                        <p className="text-sm font-bold">{admin.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Administrador · {adminLeaders.length}{' '}
                          {adminLeaders.length === 1 ? 'líder' : 'líderes'} ·{' '}
                          {directPeople.length} captações diretas
                        </p>
                      </div>
                    </div>
                    {(adminLeaders.length > 0 ||
                      adminCampaigns.length > 0 ||
                      directPeople.length > 0) && (
                      <ul>
                        {adminLeaders.map((source) => (
                          <SourceBranch key={source.id} source={source} />
                        ))}
                        {adminCampaigns.map((source) => (
                          <SourceBranch key={source.id} source={source} />
                        ))}
                        {directPeople.map((person) => (
                          <TreePerson
                            key={person.id}
                            person={person}
                            childMap={children}
                          />
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        </ul>
      </div>
      <div className="mt-6 flex flex-wrap gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
        <Badge variant="outline">1. Ulissis</Badge>
        <Badge variant="outline">2. Administradores</Badge>
        <Badge variant="outline">3. Líderes</Badge>
        <Badge variant="outline">4. Apoiadores e eleitores</Badge>
      </div>
    </section>
  );
}

function CompactNetworkTree({
  sources,
  people,
  administrators,
  viewer,
}: {
  sources: CampaignSource[];
  people: Person[];
  administrators: UserProfile[];
  viewer: UserProfile;
}) {
  const admins =
    viewer.role === 'admin'
      ? administrators.filter((user) => user.role === 'admin' && user.active)
      : [
          {
            id: viewer.createdBy || 'campaign-administration',
            name: 'Administração da campanha',
            email: '',
            role: 'admin' as const,
            active: true,
          },
        ];
  const visibleAdmins = admins.length ? admins : [viewer];
  const activeSources = sources
    .filter((source) => source.active !== false)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const leaderSources = activeSources.filter(
    (source) => source.type === 'leader',
  );
  const campaignSources = activeSources.filter(
    (source) => source.type !== 'leader' && source.type !== 'administrator',
  );
  const activePeople = people
    .filter((person) => person.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const sourceById = new Map(activeSources.map((source) => [source.id, source]));
  const personById = new Map(activePeople.map((person) => [person.id, person]));
  const peopleCountBySource = activePeople.reduce((counts, person) => {
    counts.set(person.sourceId, (counts.get(person.sourceId) || 0) + 1);
    if (person.rootLeaderId && person.rootLeaderId !== person.sourceId) {
      counts.set(
        person.rootLeaderId,
        (counts.get(person.rootLeaderId) || 0) + 1,
      );
    }
    return counts;
  }, new Map<string, number>());
  const childMap = activePeople.reduce((map, person) => {
    if (person.parentId) {
      const list = map.get(person.parentId) || [];
      list.push(person);
      map.set(person.parentId, list);
    }
    return map;
  }, new Map<string, Person[]>());
  const fallbackAdminId = visibleAdmins[0].id;
  const ownerId = (source: CampaignSource) =>
    visibleAdmins.some((admin) => admin.id === source.administratorOwnerId)
      ? source.administratorOwnerId!
      : visibleAdmins.some((admin) => admin.id === source.ownerUserId)
      ? source.ownerUserId!
      : visibleAdmins.some((admin) => admin.id === source.createdBy)
        ? source.createdBy!
        : fallbackAdminId;

  function responsibleNameFor(person: Person) {
    const ids = [person.rootLeaderId, person.sourceId].filter(Boolean) as string[];
    for (const id of ids) {
      const source = sourceById.get(id);
      if (source && ['leader', 'administrator'].includes(source.type)) return source.name;
      const linkedLeader = sourceById.get(
        source?.rootLeaderId || source?.leaderId || '',
      );
      if (linkedLeader?.type === 'leader') return linkedLeader.name;
    }

    let parentId = person.parentId;
    const visited = new Set<string>();
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = personById.get(parentId);
      if (!parent) break;
      const source = sourceById.get(parent.rootLeaderId || parent.sourceId);
      if (source?.type === 'leader') return source.name;
      parentId = parent.parentId;
    }
    return 'Sem responsável atribuído';
  }

  function Dot({
    name,
    role,
    detail,
    tone = 'person',
  }: {
    name: string;
    role: string;
    detail?: string;
    tone?: 'candidate' | 'admin' | 'leader' | 'source' | 'person';
  }) {
    const toneClasses = {
      candidate: 'border-primary bg-primary text-primary-foreground',
      admin:
        'border-blue-300 bg-blue-100 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200',
      leader:
        'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
      source:
        'border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-200',
      person: 'border-border bg-background text-foreground',
    };
    return (
      <Tooltip>
        <TooltipTrigger
          aria-label={`${name}, ${role}${detail ? `, ${detail}` : ''}`}
          className={`grid size-8 shrink-0 place-items-center rounded-full border text-[10px] font-black shadow-sm transition hover:-translate-y-0.5 hover:border-blue-600 hover:ring-2 hover:ring-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${toneClasses[tone]}`}
        >
          {initials(name)}
        </TooltipTrigger>
        <TooltipContent
          className="block max-w-64 px-3 py-2 text-left"
          sideOffset={7}
        >
          <p className="font-bold">{name}</p>
          <p className="mt-0.5 opacity-80">{role}</p>
          {detail && <p className="mt-1 opacity-80">{detail}</p>}
        </TooltipContent>
      </Tooltip>
    );
  }

  function PersonBranch({ person }: { person: Person }) {
    const children = (childMap.get(person.id) || []).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR'),
    );
    const role = person.participation === 'supporter' ? 'Apoiador' : 'Eleitor';
    return (
      <div className="flex flex-col items-center">
        <Dot
          name={person.name}
          role={role}
          detail={
            person.participation === 'supporter'
              ? responsibleNameFor(person)
              : undefined
          }
        />
        {children.length > 0 && (
          <>
            <span className="h-3 w-px bg-blue-300 dark:bg-blue-800" />
            <div className="relative flex flex-wrap justify-center gap-1.5 border-t border-blue-300 pt-3 dark:border-blue-800">
              {children.map((child) => (
                <PersonBranch key={child.id} person={child} />
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  function SourceBranch({ source }: { source: CampaignSource }) {
    const sourcePeople = activePeople.filter(
      (person) => person.sourceId === source.id,
    );
    const roots = sourcePeople.filter(
      (person) => !person.parentId || !personById.has(person.parentId),
    );
    const role =
      source.type === 'leader' ? 'Líder' : sourceLabels[source.type];
    return (
      <div className="flex min-w-0 flex-col items-center rounded-xl border border-blue-100 bg-background/70 px-3 pb-3 pt-2 dark:border-blue-950">
        <Dot
          name={source.name}
          role={role}
          detail={`${peopleCountBySource.get(source.id) || 0} pessoas vinculadas`}
          tone={source.type === 'leader' ? 'leader' : 'source'}
        />
        {roots.length > 0 && (
          <>
            <span className="h-4 w-px bg-blue-400 dark:bg-blue-700" />
            <div className="w-full border-t border-blue-300 pt-3 dark:border-blue-800">
              <div className="flex flex-wrap justify-center gap-1.5">
                {roots.map((person) => (
                  <PersonBranch key={person.id} person={person} />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <TooltipProvider delay={120}>
      <section className="overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-col items-center">
          <Dot name="Ulissis Lima" role="Candidato" tone="candidate" />
          <span className="h-5 w-px bg-blue-500" />
          <div className="w-full border-t border-blue-400 pt-4">
            <div className="grid gap-5 lg:grid-cols-2">
              {visibleAdmins.map((admin) => {
                const ownedSources = activeSources.filter(
                  (source) => ownerId(source) === admin.id,
                );
                const branches = ownedSources.filter(
                  (source) => source.type !== 'administrator',
                );
                const administratorSourceIds = new Set(
                  ownedSources
                    .filter((source) => source.type === 'administrator')
                    .map((source) => source.id),
                );
                const directPeople = activePeople.filter(
                  (person) =>
                    administratorSourceIds.has(person.sourceId) &&
                    (!person.parentId || !personById.has(person.parentId)),
                );
                const directConnections = branches.length + directPeople.length;
                return (
                  <div
                    key={admin.id}
                    className="relative flex min-w-0 flex-col items-center rounded-2xl border border-border bg-muted/20 p-3"
                  >
                    <span className="absolute -top-4 h-4 w-px bg-blue-400" />
                    <Dot
                      name={admin.name}
                      role="Administrador"
                      detail={`${directConnections} vínculos diretos`}
                      tone="admin"
                    />
                    {directConnections > 0 && (
                      <>
                        <span className="h-5 w-px bg-blue-400" />
                        <div className="w-full border-t border-blue-300 pt-3 dark:border-blue-800">
                          <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2">
                            {branches.map((source) => (
                              <SourceBranch key={source.id} source={source} />
                            ))}
                            {directPeople.map((person) => (
                              <div
                                key={person.id}
                                className="flex min-w-0 justify-center rounded-xl border border-blue-100 bg-background/70 px-3 py-3 dark:border-blue-950"
                              >
                                <PersonBranch person={person} />
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <Badge variant="outline">Azul: administrador</Badge>
          <Badge variant="outline">Amarelo: líder</Badge>
          <Badge variant="outline">Roxo: origem/campanha</Badge>
          <Badge variant="outline">Branco: apoiador/eleitor</Badge>
        </div>
      </section>
    </TooltipProvider>
  );
}

function RadialCampaignTree({ sources, people }: { sources: CampaignSource[]; people: Person[] }) {
  type LayoutNode = { id: string; name: string; role: string; x: number; y: number; depth: number; parentId: string; branchId: string; count: number };
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [focusedId, setFocusedId] = useState('candidate');
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDistance = useRef(0);
  const center = 600;
  const activePeople = useMemo(() => people.filter((person) => person.status === 'active'), [people]);
  const activeSources = useMemo(() => {
    const sourceIdsWithPeople = new Set(activePeople.map((person) => person.sourceId));
    return sources
      .filter((source) => source.active !== false && (source.type === 'leader' || sourceIdsWithPeople.has(source.id)))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [activePeople, sources]);
  const personById = useMemo(() => new Map(activePeople.map((person) => [person.id, person])), [activePeople]);
  const childMap = useMemo(() => {
    const map = new Map<string, Person[]>();
    activePeople.forEach((person) => {
      const parentId = person.parentId || person.referrerPersonId;
      if (!parentId || !personById.has(parentId)) return;
      const list = map.get(parentId) || [];
      list.push(person);
      map.set(parentId, list);
    });
    map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
    return map;
  }, [activePeople, personById]);

  const layout = useMemo(() => {
    const nodes: LayoutNode[] = [];
    const edges: Array<{ from: string; to: string; branchId: string; depth: number }> = [];
    const blades: Array<{ id: string; path: string }> = [];
    const positions = new Map<string, { x: number; y: number; angle: number; radius: number; t: number }>();
    const branchCount = Math.max(activeSources.length, 1);
    const sectorAngle = (Math.PI * 2) / branchCount;
    // A curva permanece evidente mesmo com muitas lideranças: as hélices podem
    // atravessar suavemente o setor vizinho, como as lâminas de um catavento.
    const bladeSweep = Math.max(0.58, Math.min(0.9, sectorAngle * 1.25));
    const innerRadius = 62;
    const outerRadius = 520;

    const pointOnBlade = (baseAngle: number, t: number) => {
      const eased = t * t * (3 - 2 * t);
      const angle = baseAngle - bladeSweep * 0.24 + bladeSweep * eased;
      const radius = innerRadius + (outerRadius - innerRadius) * t;
      return {
        x: center + Math.cos(angle) * radius,
        y: center + Math.sin(angle) * radius,
        angle,
        radius,
        t,
      };
    };

    activeSources.forEach((source, branchIndex) => {
      const baseAngle = -Math.PI / 2 + (branchIndex * Math.PI * 2) / branchCount;
      const bladePoints = Array.from({ length: 25 }, (_, index) => pointOnBlade(baseAngle, index / 24));
      blades.push({
        id: source.id,
        path: bladePoints.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' '),
      });

      const leaderId = `source-${source.id}`;
      const leaderPosition = pointOnBlade(baseAngle, 0.2);
      const branchPeople = activePeople.filter((person) => person.rootLeaderId === source.id || person.sourceId === source.id);
      const roots = branchPeople.filter((person) => {
        const parentId = person.parentId || person.referrerPersonId;
        return !parentId || !personById.has(parentId);
      });
      nodes.push({ id: leaderId, name: source.name, role: source.type === 'leader' ? 'Líder' : 'Origem/campanha', x: leaderPosition.x, y: leaderPosition.y, depth: 1, parentId: 'candidate', branchId: source.id, count: branchPeople.length });
      positions.set(leaderId, leaderPosition);

      roots.forEach((person, rootIndex) => {
        const rootT = roots.length === 1 ? 0.62 : 0.34 + (rootIndex / Math.max(roots.length - 1, 1)) * 0.62;
        const rootPosition = pointOnBlade(baseAngle, rootT);
        const id = `person-${person.id}`;
        const descendantCount = activePeople.filter((candidate) => candidate.ancestorIds?.includes(person.id) || candidate.parentId === person.id || candidate.referrerPersonId === person.id).length;
        nodes.push({ id, name: person.name, role: person.participation === 'supporter' ? 'Apoiador' : 'Eleitor', x: rootPosition.x, y: rootPosition.y, depth: 2, parentId: leaderId, branchId: source.id, count: descendantCount + 1 });
        positions.set(id, rootPosition);

        const addDescendants = (parent: Person, parentNodeId: string, depth: number) => {
          const children = childMap.get(parent.id) || [];
          const parentPosition = positions.get(parentNodeId)!;
          children.forEach((child, childIndex) => {
            const direction = childIndex % 2 === 0 ? 1 : -1;
            const lane = Math.floor(childIndex / 2) + 1;
            const childAngle = parentPosition.angle + direction * lane * Math.min(0.07, sectorAngle * 0.16);
            const childRadius = Math.min(575, parentPosition.radius + 44 + Math.min(depth, 5) * 5);
            const childId = `person-${child.id}`;
            const childX = center + Math.cos(childAngle) * childRadius;
            const childY = center + Math.sin(childAngle) * childRadius;
            const descendants = activePeople.filter((candidate) => candidate.ancestorIds?.includes(child.id) || candidate.parentId === child.id || candidate.referrerPersonId === child.id).length;
            nodes.push({ id: childId, name: child.name, role: child.participation === 'supporter' ? 'Apoiador' : 'Eleitor', x: childX, y: childY, depth, parentId: parentNodeId, branchId: source.id, count: descendants + 1 });
            positions.set(childId, { x: childX, y: childY, angle: childAngle, radius: childRadius, t: Math.min(1, parentPosition.t + 0.1) });
            edges.push({ from: parentNodeId, to: childId, branchId: source.id, depth });
            if (depth < 8) addDescendants(child, childId, depth + 1);
          });
        };
        addDescendants(person, id, 3);
      });
    });
    return { nodes, edges, positions, blades };
  }, [activePeople, activeSources, childMap, personById]);

  const visibleDepth = scale >= 2.15 ? 8 : scale >= 1.45 ? 4 : 2;
  const visibleNodes = layout.nodes.filter((node) => node.depth <= visibleDepth);
  const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
  const focused = focusedId === 'candidate' ? { name: 'Ulissis Lima', role: 'Candidato', count: activePeople.length } : layout.nodes.find((node) => node.id === focusedId);
  const zoom = (next: number) => setScale(Math.max(0.65, Math.min(3.2, next)));
  function pointerDown(event: React.PointerEvent<SVGSVGElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDistance.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }
  function pointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      setPan((value) => ({ x: value.x + (event.clientX - previous.x) / scale, y: value.y + (event.clientY - previous.y) / scale }));
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDistance.current) zoom(scale * (distance / pinchDistance.current));
      pinchDistance.current = distance;
    }
  }
  function pointerUp(event: React.PointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchDistance.current = 0;
  }

  return <TooltipProvider delay={100}>
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="text-lg font-black">Árvore em catavento da campanha</h2><p className="mt-1 text-sm text-muted-foreground">Cada líder ocupa uma hélice fina do mesmo tamanho; seus indicados diretos seguem em uma única linha. Aproxime para revelar quem veio depois deles.</p></div>
        <div className="flex gap-2"><Button type="button" size="icon" variant="outline" aria-label="Aproximar" onClick={() => zoom(scale + 0.25)}><Plus /></Button><Button type="button" size="icon" variant="outline" aria-label="Afastar" onClick={() => zoom(scale - 0.25)}>−</Button><Button type="button" variant="outline" onClick={() => { setScale(1); setPan({ x: 0, y: 0 }); }}>Recentralizar</Button></div>
      </div>
      <div className="relative mx-auto mt-4 aspect-square w-full max-w-[920px] overflow-hidden rounded-full bg-gradient-to-br from-blue-50/70 via-background to-blue-100/40 dark:from-blue-950/20 dark:to-background">
        <svg viewBox="0 0 1200 1200" className="size-full cursor-grab touch-none active:cursor-grabbing" role="img" aria-label="Árvore radial de lideranças, apoiadores e eleitores" onWheel={(event) => { event.preventDefault(); zoom(scale * (event.deltaY < 0 ? 1.12 : 0.9)); }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
          <g transform={`translate(${center + pan.x} ${center + pan.y}) scale(${scale}) translate(${-center} ${-center})`}>
            {layout.blades.map((blade) => <path key={blade.id} d={blade.path} fill="none" className="stroke-blue-300 dark:stroke-blue-800" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            {layout.edges.filter((edge) => edge.depth <= visibleDepth && (edge.from === 'candidate' || visibleNodeIds.has(edge.from)) && visibleNodeIds.has(edge.to)).map((edge) => {
              const from = edge.from === 'candidate' ? { x: center, y: center } : layout.positions.get(edge.from)!;
              const to = layout.positions.get(edge.to)!;
              const middleX = (from.x + to.x) / 2 + (to.y - from.y) * 0.08;
              const middleY = (from.y + to.y) / 2 - (to.x - from.x) * 0.08;
              return <path key={`${edge.from}-${edge.to}`} d={`M ${from.x} ${from.y} Q ${middleX} ${middleY} ${to.x} ${to.y}`} fill="none" className="stroke-border" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
            })}
            {visibleNodes.map((node) => {
              const isLeader = node.depth === 1;
              const radius = isLeader ? 24 : node.depth === 2 ? 9 : 8;
              return <g key={node.id} transform={`translate(${node.x} ${node.y}) scale(${1 / scale})`} className="cursor-pointer" onMouseEnter={() => setFocusedId(node.id)} onClick={(event) => { event.stopPropagation(); setFocusedId(node.id); }} aria-label={`${node.name}, ${node.role}, ${node.count} na rede`}><title>{node.name} · {node.role} · {node.count} na rede</title><circle r={radius + (isLeader ? 10 : 5)} fill="var(--background)" fillOpacity=".94" /><circle r={radius} fill={isLeader ? '#facc15' : node.role === 'Eleitor' ? '#ede9fe' : '#dbeafe'} stroke={isLeader ? '#a16207' : node.role === 'Eleitor' ? '#8b5cf6' : '#2563eb'} strokeWidth={isLeader ? 4 : 2.5} /><text y="4" textAnchor="middle" fill={isLeader ? '#713f12' : '#172554'} className="pointer-events-none text-[11px] font-black">{node.count}</text></g>;
            })}
            <g transform={`translate(${center} ${center}) scale(${1 / scale})`} className="cursor-pointer" onMouseEnter={() => setFocusedId('candidate')}><circle r="58" className="fill-primary stroke-background" strokeWidth="8" /><text y="-3" textAnchor="middle" className="fill-primary-foreground text-[18px] font-black">ULISSIS</text><text y="21" textAnchor="middle" className="fill-primary-foreground text-[14px] font-bold">{activePeople.length}</text></g>
          </g>
        </svg>
      </div>
      <div className="mt-3 rounded-xl border bg-muted/30 px-4 py-3 text-sm" aria-live="polite">{focused ? <><b>{focused.name}</b><span className="text-muted-foreground"> · {focused.role} · {focused.count} pessoa(s) na rede</span></> : null}</div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground"><Badge variant="outline">Amarelo: liderança/campanha</Badge><Badge variant="outline">Azul: apoiador</Badge><Badge variant="outline">Roxo: eleitor</Badge><span className="self-center">Zoom atual: {Math.round(scale * 100)}% · níveis visíveis: {visibleDepth}</span></div>
    </section>
  </TooltipProvider>;
}

type DashboardRankingEntry = {
  id: string;
  name: string;
  leaderName: string;
  kind: 'Líder' | 'Origem' | 'Apoiador';
  directCount: number;
  count: number;
};

type DashboardNetworkNode = {
  id: string;
  recordId: string;
  parentId: string | null;
  name: string;
  kind: 'Líder' | 'Campanha/origem' | 'Apoiador' | 'Eleitor';
  participation: 'supporter' | 'voter' | null;
  directCount: number;
  count: number;
};

type DashboardSummary = {
  metrics: { supporters: number; voters: number; activeOrigins: number; groupClicks: number };
  ranking: DashboardRankingEntry[];
  network: DashboardNetworkNode[];
};

function localDashboardSummary(people: Person[], sources: CampaignSource[]): DashboardSummary {
  const activePeople = people.filter((person) => person.status === 'active');
  const descendantsOf = (personId: string) => activePeople.filter((candidate) =>
    candidate.parentId === personId ||
    candidate.referrerPersonId === personId ||
    candidate.ancestorIds?.includes(personId),
  );
  const ranking: DashboardRankingEntry[] = [
    ...sources.filter((source) => source.active).map((source) => {
      const directCount = activePeople.filter((person) =>
        person.sourceId === source.id && !person.parentId && !person.referrerPersonId,
      ).length;
      return {
        id: `source-${source.id}`,
        name: source.name,
        leaderName: '',
        kind: source.type === 'leader' ? 'Líder' as const : 'Origem' as const,
        directCount,
        count: activePeople.filter((person) =>
          source.type === 'leader'
            ? person.rootLeaderId === source.id || person.sourceId === source.id
            : person.sourceId === source.id,
        ).length,
      };
    }),
    ...activePeople.filter((person) => person.participation === 'supporter').map((person) => ({
      id: `person-${person.id}`,
      name: person.name,
      leaderName: person.sourceName,
      kind: 'Apoiador' as const,
      directCount: activePeople.filter((candidate) => candidate.parentId === person.id || candidate.referrerPersonId === person.id).length,
      count: descendantsOf(person.id).length,
    })),
  ].filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || b.directCount - a.directCount || a.name.localeCompare(b.name, 'pt-BR'));
  const supporters = activePeople.filter((person) => person.participation === 'supporter').length;
  const activePersonIds = new Set(activePeople.map((person) => person.id));
  const network: DashboardNetworkNode[] = [
    ...sources.filter((source) => source.active).map((source) => ({
      id: `source-${source.id}`,
      recordId: source.id,
      parentId: null,
      name: source.name,
      kind: source.type === 'leader' ? 'Líder' as const : 'Campanha/origem' as const,
      participation: null,
      directCount: activePeople.filter((person) => person.sourceId === source.id && !activePersonIds.has(person.parentId || person.referrerPersonId || '')).length,
      count: activePeople.filter((person) => source.type === 'leader' ? person.rootLeaderId === source.id || person.sourceId === source.id : person.sourceId === source.id).length,
    })),
    ...activePeople.map((person) => {
      const parentPersonId = person.parentId || person.referrerPersonId || '';
      return {
        id: `person-${person.id}`,
        recordId: person.id,
        parentId: activePersonIds.has(parentPersonId) ? `person-${parentPersonId}` : `source-${person.sourceId}`,
        name: person.name,
        kind: person.participation === 'supporter' ? 'Apoiador' as const : 'Eleitor' as const,
        participation: person.participation,
        directCount: activePeople.filter((candidate) => candidate.parentId === person.id || candidate.referrerPersonId === person.id).length,
        count: descendantsOf(person.id).length + 1,
      };
    }),
  ];
  return {
    metrics: {
      supporters,
      voters: activePeople.length - supporters,
      activeOrigins: sources.filter((source) => source.active).length,
      groupClicks: activePeople.filter((person) => person.groupClickedAt).length,
    },
    ranking,
    network,
  };
}

function PerformanceBubbles({ nodes }: { nodes: DashboardNetworkNode[] }) {
  const [currentId, setCurrentId] = useState('');
  const [focusedId, setFocusedId] = useState('');
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const current = nodeById.get(currentId) || null;
  const children = nodes
    .filter((node) => current ? node.parentId === current.id : node.parentId === null)
    .sort((a, b) => b.count - a.count || b.directCount - a.directCount || a.name.localeCompare(b.name, 'pt-BR'));
  const available = current ? [current, ...children] : children;
  const visible = available.slice(0, 36);
  const maximum = Math.max(...visible.map((node) => node.count), 1);
  const focused = visible.find((node) => node.id === focusedId) || current || visible[0];
  const colors = ['bg-blue-100 text-blue-950', 'bg-blue-200 text-blue-950', 'bg-blue-400 text-white', 'bg-blue-600 text-white', 'bg-blue-800 text-white'];
  return <article className="rounded-2xl border border-border bg-card p-5">
    <div><h2 className="text-lg font-black">Quem trouxe quem</h2><p className="mt-1 text-sm text-muted-foreground">Começa com as campanhas e lideranças. Clique numa bolha para colocá-la no centro e abrir as pessoas que ela trouxe diretamente.</p></div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant={!current ? 'default' : 'outline'} onClick={() => { setCurrentId(''); setFocusedId(''); }}>Todas as origens</Button>
      {current && <Button type="button" size="sm" variant="outline" onClick={() => { setCurrentId(current.parentId || ''); setFocusedId(''); }}>Voltar um nível</Button>}
      {current && <span className="text-sm text-muted-foreground">Exibindo quem veio de <b className="text-foreground">{current.name}</b></span>}
    </div>
    {visible.length ? <>
      <div className="relative mx-auto mt-5 h-[480px] w-full max-w-[720px] overflow-hidden rounded-full bg-gradient-to-br from-blue-50/80 via-background to-blue-100/50 dark:from-blue-950/30 dark:to-background sm:h-[540px]">
        {visible.map((entry, index) => {
          const ratio = entry.count / maximum;
          const size = Math.round(34 + Math.sqrt(ratio) * 72);
          const colorIndex = Math.min(colors.length - 1, Math.floor(ratio * colors.length));
          let x = 50;
          let y = 50;
          if (index > 0) {
            const rings = [{ capacity: 6, radiusX: 17, radiusY: 17 }, { capacity: 10, radiusX: 29, radiusY: 29 }, { capacity: 12, radiusX: 39, radiusY: 39 }, { capacity: 14, radiusX: 46, radiusY: 46 }];
            let offset = index - 1;
            let ringIndex = 0;
            while (ringIndex < rings.length - 1 && offset >= rings[ringIndex].capacity) {
              offset -= rings[ringIndex].capacity;
              ringIndex += 1;
            }
            const ring = rings[ringIndex];
            const angle = -Math.PI / 2 + (offset * Math.PI * 2) / ring.capacity + ringIndex * 0.22;
            x += Math.cos(angle) * ring.radiusX;
            y += Math.sin(angle) * ring.radiusY;
          }
          return <button
            type="button"
            key={entry.id}
            onMouseEnter={() => setFocusedId(entry.id)}
            onFocus={() => setFocusedId(entry.id)}
            onClick={() => { setFocusedId(entry.id); if (entry.id !== current?.id) setCurrentId(entry.id); }}
            aria-label={`${entry.name}: ${entry.count} pessoas na rede`}
            className={`absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-white/90 font-black shadow-[0_8px_24px_rgba(30,64,175,.22)] ring-2 ring-blue-300 transition-all hover:z-20 hover:scale-110 focus:z-20 focus:scale-110 focus:outline-none focus:ring-4 ${focused?.id === entry.id ? 'z-10 scale-105' : ''} ${colors[colorIndex]}`}
            style={{ left: `${x}%`, top: `${y}%`, width: size, height: size }}
          ><span className="flex min-w-0 flex-col items-center leading-none"><span className={size > 96 ? 'text-2xl' : 'text-sm'}>{entry.count}</span>{size >= 62 && <span className="mt-1 max-w-[90%] truncate text-[10px] font-bold">{entry.name.split(/\s+/)[0]}</span>}</span></button>;
        })}
      </div>
      <div className="mt-3 min-h-12 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
        {focused ? <><b>{focused.name}</b><span className="text-muted-foreground"> · {focused.kind} · {focused.count} na rede · {focused.directCount} diretos</span></> : 'Passe o mouse ou clique numa bolha para identificar a pessoa.'}
      </div>
      {available.length > visible.length && <p className="mt-2 text-xs text-muted-foreground">Mostrando os {visible.length} maiores desempenhos deste nível entre {available.length} registros.</p>}
      {current && !children.length && <p className="mt-2 text-sm text-muted-foreground">Esta pessoa ainda não trouxe apoiadores ou eleitores diretamente.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>Rede menor</span>{colors.map((color) => <span key={color} className={`size-5 rounded ${color}`} />)}<span>Rede maior</span></div>
    </> : <p className="mt-5 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">As bolhas aparecerão quando houver indicações cadastradas.</p>}
  </article>;
}

function PerformancePodium({ entries }: { entries: DashboardRankingEntry[] }) {
  const top = entries.slice(0, 3);
  const podiumOrder = [top[1], top[0], top[2]].filter(Boolean) as DashboardRankingEntry[];
  const positionOf = (entry: DashboardRankingEntry) => top.findIndex((item) => item.id === entry.id) + 1;
  return <article className="rounded-2xl border border-border bg-card p-5">
    <h2 className="text-lg font-black">Pódio — quem está puxando gente</h2>
    <p className="mt-1 text-sm text-muted-foreground">O total considera toda a rede formada; “diretos” mostra quem entrou imediatamente por aquela pessoa ou origem.</p>
    {top.length ? <>
      <div className="mt-10 grid gap-3 md:grid-cols-3 md:items-end">
        {podiumOrder.map((entry) => {
          const position = positionOf(entry);
          const height = position === 1 ? 'md:min-h-48' : position === 2 ? 'md:min-h-40' : 'md:min-h-36';
          const medal = position === 1 ? '🥇' : position === 2 ? '🥈' : '🥉';
          return <div key={entry.id} className={`flex ${height} flex-col items-center justify-center rounded-2xl border-2 p-5 text-center shadow-sm ${position === 1 ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/30' : 'border-blue-200 bg-blue-50/50 dark:bg-blue-950/15'}`}>
            <span className="text-3xl" aria-label={`${position}º lugar`}>{medal}</span>
            <b className="mt-2 line-clamp-2">{entry.name}</b>
            <strong className="mt-2 text-4xl text-blue-700 dark:text-blue-300">{entry.count}</strong>
            <span className="mt-1 text-xs text-muted-foreground">na rede · {entry.directCount} diretos</span>
          </div>;
        })}
      </div>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-3">Posição e nome</th><th className="px-3 py-3">Perfil</th><th className="px-3 py-3 text-right">Diretos</th><th className="px-3 py-3 text-right">Total na rede</th></tr></thead>
          <tbody className="divide-y">{entries.slice(0, 15).map((entry, index) => <tr key={entry.id}><td className="px-3 py-3"><b>{index + 1}º · {entry.name}</b>{entry.leaderName ? <p className="text-xs text-muted-foreground">{entry.leaderName}</p> : null}</td><td className="px-3 py-3">{entry.kind}</td><td className="px-3 py-3 text-right">{entry.directCount}</td><td className="px-3 py-3 text-right font-black text-primary">{entry.count}</td></tr>)}</tbody>
        </table>
      </div>
    </> : <p className="mt-5 text-sm text-muted-foreground">O pódio aparecerá quando houver indicações cadastradas.</p>}
  </article>;
}

function Dashboard({ people, sources, groups, profile, canCreate, onNew, campaignSummary, summaryLoading }: {
  people: Person[];
  sources: CampaignSource[];
  groups: CampaignGroup[];
  profile: UserProfile;
  canCreate: boolean;
  onNew: () => void;
  campaignSummary?: DashboardSummary | null;
  summaryLoading?: boolean;
}) {
  const localSummary = useMemo(() => localDashboardSummary(people, sources), [people, sources]);
  const summary = campaignSummary || localSummary;
  return <>
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div><p className="eyebrow">Dados em tempo real</p><h1 className="mt-2 text-3xl font-black">Olá, {profile.name}.</h1><p className="mt-2 text-sm text-muted-foreground">Visão do desempenho geral da campanha. Em Apoiadores, cada líder continua vendo somente sua própria árvore.</p></div>
      {canCreate && <Button onClick={onNew}><Plus />Novo cadastro</Button>}
    </div>
    {summaryLoading && <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Atualizando o desempenho geral…</p>}
    <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[[UsersRound, 'Apoiadores', summary.metrics.supporters], [Vote, 'Intenções de voto', summary.metrics.voters], [Network, 'Origens ativas', summary.metrics.activeOrigins], [MessageCircle, 'Cliques em grupos', summary.metrics.groupClicks]].map(([Icon, label, value]: any) => <article key={label} className="rounded-2xl border border-border bg-card p-5"><span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span><p className="mt-5 text-3xl font-black">{value}</p><p className="mt-1 text-sm text-muted-foreground">{label}</p></article>)}
    </section>
    <section className="mt-5 space-y-5"><PerformancePodium entries={summary.ranking} /><PerformanceBubbles nodes={summary.network || []} /></section>
    <article className="mt-5 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-black">Grupos da sua equipe</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">{groups.length ? groups.slice(0, 6).map((group) => <div key={group.id} className="rounded-xl border p-3"><div className="flex justify-between text-sm"><b>{group.name}</b><span>{group.memberCount}/{group.capacity}</span></div><Progress className="mt-2" value={(group.memberCount / group.capacity) * 100} /></div>) : <p className="text-sm text-muted-foreground">Os grupos serão criados quando as pessoas clicarem no link personalizado.</p>}</div>
    </article>
  </>;
}

function normalizeManualWhatsApp(value: unknown) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  if (digits.length === 10) digits = `${digits.slice(0, 2)}9${digits.slice(2)}`;
  return digits.length === 11 ? `55${digits}` : '';
}

function manualFirstName(value: unknown) {
  return String(value ?? '').trim().split(/\s+/).filter(Boolean)[0] || 'Integrante';
}

function ManualOutreachDialog({
  open,
  onClose,
  recipients,
  tenantId,
}: {
  open: boolean;
  onClose: () => void;
  recipients: Person[];
  tenantId: string;
}) {
  const [text, setText] = useState('');
  const [link, setLink] = useState(`${appUrl}/completar?tenant=${encodeURIComponent(tenantId)}`);
  const [search, setSearch] = useState('');
  const [imageData, setImageData] = useState('');
  const [imageName, setImageName] = useState('imagem.png');
  const [imageMessage, setImageMessage] = useState('');
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [includeButton, setIncludeButton] = useState(true);
  const [confirmBulkSend, setConfirmBulkSend] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkMessage, setBulkMessage] = useState('');
  const validRecipients = recipients.filter((person) => normalizeManualWhatsApp(person.phone));
  const withoutPhone = recipients.length - validRecipients.length;
  const visible = validRecipients.filter((person) =>
    `${person.name} ${person.phone}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')),
  );
  const personalizedMessage = (person: Person) => {
    const body = text.replaceAll('{{nome}}', manualFirstName(person.name));
    return link.trim() && !body.includes(link.trim()) ? `${body.trim()}\n\n${link.trim()}` : body.trim();
  };
  const previewName = manualFirstName(visible[0]?.name || validRecipients[0]?.name || 'Nome');
  const previewBody = text.replaceAll('{{nome}}', previewName).trim();
  const previewMessage = !includeButton && link.trim() && !previewBody.includes(link.trim())
    ? `${previewBody}${previewBody ? '\n\n' : ''}${link.trim()}`
    : previewBody;
  const selectedTemplateName = includeButton
    ? 'confirmacao_dados_equipe_musical'
    : 'confirmacao_dados_equipe_musical_sem_botao';
  function selectImage(file?: File) {
    setImageMessage('');
    if (!file) { setImageData(''); return; }
    if (!file.type.startsWith('image/')) { setImageMessage('Selecione um arquivo de imagem.'); return; }
    setImageName(file.name || 'imagem.png');
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result || ''));
    reader.readAsDataURL(file);
  }
  async function copyImage() {
    if (!imageData) return;
    try {
      const image = new Image();
      image.src = imageData;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Falha ao preparar imagem.')), 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setImageMessage('Foto copiada. Abra uma conversa e cole no WhatsApp.');
    } catch {
      setImageMessage('O navegador não permitiu copiar a foto. Use “Baixar foto” e anexe o arquivo.');
    }
  }
  function downloadImage() {
    if (!imageData) return;
    const anchor = document.createElement('a');
    anchor.href = imageData;
    anchor.download = imageName;
    anchor.click();
  }
  function openConversation(person: Person) {
    const phone = normalizeManualWhatsApp(person.phone);
    if (!phone) return;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(personalizedMessage(person))}`, '_blank', 'noopener,noreferrer');
    setOpened((current) => ({ ...current, [person.id]: true }));
  }
  async function sendToAll() {
    setBulkSending(true);
    setBulkMessage('Enviando a comunicação para os apoiadores selecionados…');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: 'sendManualMusicCommunication',
        recipientIds: validRecipients.map((person) => person.id),
        message: text.trim(),
        link: link.trim(),
      });
      const result = response.data || {};
      setBulkMessage(`${Number(result.accepted || 0)} mensagem(ns) aceita(s) pela Meta${Number(result.failed || 0) ? ` · ${Number(result.failed)} falha(s)` : ''}.`);
    } catch (error: any) {
      setBulkMessage(error?.message || 'Não foi possível realizar o envio coletivo.');
    } finally {
      setBulkSending(false);
      setConfirmBulkSend(false);
    }
  }
  return <>
  <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
    <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-4xl">
      <DialogHeader><DialogTitle>Comunicação manual da equipe musical</DialogTitle><DialogDescription>Prepare o conteúdo, confira a prévia e escolha entre abrir uma conversa ou enviar para todos os apoiadores filtrados.</DialogDescription></DialogHeader>
      <section className="grid gap-4 rounded-2xl border p-4 md:grid-cols-2">
        <div className="space-y-2"><Label>Texto da mensagem</Label><Textarea value={text} onChange={(event) => setText(event.target.value)} rows={7} placeholder="Use {{nome}} para inserir o primeiro nome da pessoa." /><p className="text-xs text-muted-foreground">Use <b>{'{{nome}}'}</b> para inserir somente o primeiro nome de cada pessoa.</p></div>
        <div className="space-y-4">
          <div className="space-y-2"><Label>Link</Label><Input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://..." /></div>
          <div className="space-y-2"><Label>Foto para anexar manualmente</Label><Input type="file" accept="image/*" onChange={(event) => selectImage(event.target.files?.[0])} /></div>
          {imageData && <div className="flex items-center gap-3"><img src={imageData} alt="Prévia da foto" className="size-20 rounded-xl border object-cover" /><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => void copyImage()}><Copy /> Copiar foto</Button><Button type="button" size="sm" variant="outline" onClick={downloadImage}><FileUp /> Baixar foto</Button></div></div>}
          {imageMessage && <p className="text-xs font-semibold text-primary">{imageMessage}</p>}
        </div>
      </section>
      <section className="rounded-2xl border p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-bold">Botão da mensagem</p><p className="text-xs text-muted-foreground">A API usará um modelo aprovado diferente para cada opção.</p></div>
          <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
            <Button type="button" size="sm" variant={includeButton ? 'default' : 'ghost'} onClick={() => setIncludeButton(true)}>Com botão</Button>
            <Button type="button" size="sm" variant={!includeButton ? 'default' : 'ghost'} onClick={() => setIncludeButton(false)}>Sem botão</Button>
          </div>
        </div>
        <p className="mt-3 break-all rounded-lg bg-muted/50 px-3 py-2 font-mono text-[11px] text-muted-foreground">Modelo da API: {selectedTemplateName}</p>
      </section>
      <section className="overflow-hidden rounded-2xl border bg-[#efeae2]">
        <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
          <div className="grid size-9 place-items-center rounded-full bg-white/20"><MessageCircle className="size-5" /></div>
          <div><p className="text-sm font-bold">Prévia da mensagem</p><p className="text-[11px] text-white/75">Exemplo para {previewName}</p></div>
        </div>
        <div className="min-h-56 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,.55),transparent_35%)] p-4 sm:p-6">
          <div className="ml-auto max-w-md overflow-hidden rounded-xl rounded-tr-sm bg-[#d9fdd3] shadow-sm">
            {imageData && <img src={imageData} alt="Foto da mensagem" className="max-h-80 w-full object-contain bg-black/5" />}
            <div className="px-3 py-2">
              {previewMessage ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#111b21]">{previewMessage}</p> : <p className="text-sm italic text-[#667781]">Digite o texto ou informe um link para visualizar a mensagem.</p>}
              <p className="mt-1 text-right text-[10px] text-[#667781]">agora ✓✓</p>
            </div>
            {includeButton && link.trim() && <div className="border-t border-[#c5e8bf] bg-[#d9fdd3] px-3 py-2 text-center text-sm font-semibold text-[#027eb5]">Completar cadastro</div>}
          </div>
        </div>
        <p className="border-t bg-white/80 px-4 py-2 text-xs text-muted-foreground">A aparência final pode variar um pouco conforme o celular e a versão do WhatsApp.</p>
      </section>
      <div className="relative mt-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar nome ou telefone" /></div>
      <div className="flex flex-wrap gap-2 text-xs"><Badge variant="outline">{validRecipients.length} com telefone</Badge>{withoutPhone > 0 && <Badge className="bg-amber-500/15 text-amber-700">{withoutPhone} sem telefone</Badge>}<Badge variant="outline">{Object.keys(opened).length} conversa(s) aberta(s)</Badge></div>
      <section className="rounded-2xl border bg-muted/35 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-bold">Enviar para toda a seleção</p><p className="text-xs text-muted-foreground">O envio usa o texto acima, troca {'{{nome}}'} pelo primeiro nome e inclui o link.</p></div>
          <Button type="button" disabled={bulkSending || !text.trim() || !validRecipients.length} onClick={() => setConfirmBulkSend(true)}>{bulkSending ? <LoaderCircle className="animate-spin" /> : <MessageCircle />} Enviar para todos ({validRecipients.length})</Button>
        </div>
        <p className="mt-2 text-xs text-amber-700">Mensagens livres pela API só são aceitas pela Meta quando a pessoa conversou com o número nas últimas 24 horas. Fora desse período, é necessário usar um modelo previamente aprovado.</p>
        {bulkMessage && <p className="mt-3 rounded-lg border bg-background p-3 text-sm font-semibold">{bulkMessage}</p>}
      </section>
      <section className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {visible.map((person) => <article key={person.id} className="flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="truncate font-bold">{person.name}</p><p className="text-xs text-muted-foreground">{person.phone}</p></div><Button type="button" variant={opened[person.id] ? 'outline' : 'default'} onClick={() => openConversation(person)}><ExternalLink />{opened[person.id] ? 'Abrir novamente' : 'Abrir conversa'}</Button></article>)}
        {!visible.length && <p className="py-8 text-center text-sm text-muted-foreground">Nenhum contato com telefone encontrado.</p>}
      </section>
      <p className="text-xs leading-relaxed text-muted-foreground">Para enviar foto e texto: copie ou baixe a foto, abra a conversa, anexe a imagem manualmente e confirme o envio no WhatsApp. O texto e o link já serão preenchidos.</p>
    </DialogContent>
  </Dialog>
  <AlertDialog open={confirmBulkSend} onOpenChange={setConfirmBulkSend}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Enviar para todos os selecionados?</AlertDialogTitle><AlertDialogDescription>O sistema tentará enviar esta comunicação, sem imagem, para {validRecipients.length} apoiador(es) da seleção atual. O marcador {'{{nome}}'} será substituído somente pelo primeiro nome.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={bulkSending}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={bulkSending || !text.trim() || !validRecipients.length} onClick={() => void sendToAll()}>{bulkSending && <LoaderCircle className="animate-spin" />}Confirmar envio</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
  </>;
}

function PeopleView({
  people,
  onNew,
  canManage,
  tenantId,
}: {
  people: Person[];
  onNew: () => void;
  canManage: boolean;
  tenantId: string;
}) {
  const [search, setSearch] = useState('');
  const [participationFilter, setParticipationFilter] = useState<'all' | 'supporter' | 'voter'>('all');
  const [collaborationFilter, setCollaborationFilter] = useState<'all' | 'paid' | 'volunteer' | 'unconfirmed'>('all');
  const [completenessFilter, setCompletenessFilter] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [completionLink, setCompletionLink] = useState<{ personId: string; url: string; error?: string } | null>(null);
  const [supporterInviteLink, setSupporterInviteLink] = useState<{ personId: string; personName: string; url: string; error?: string } | null>(null);
  const [generatingLink, setGeneratingLink] = useState('');
  const [generatingInviteLink, setGeneratingInviteLink] = useState('');
  const [sharedLinkCopied, setSharedLinkCopied] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [editParticipation, setEditParticipation] = useState<Participation>('supporter');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [deletingPerson, setDeletingPerson] = useState<Person | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [contractSyncBusy, setContractSyncBusy] = useState(false);
  const [contractSyncMessage, setContractSyncMessage] = useState('');
  const isIncomplete = (person: Person) =>
    person.participation === 'supporter' &&
    !person.churchCommunityId;
  const missingLabels = (person: Person) => {
    const labels: string[] = [];
    if (!person.churchCommunityId) labels.push('Paróquia/capela');
    return labels;
  };
  async function generateCompletionLink(person: Person) {
    setGeneratingLink(person.id);
    setCompletionLink(null);
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({ action: 'createSupporterCompletionLink', personId: person.id });
      const url = response.data.url as string;
      try { await navigator.clipboard.writeText(url); } catch {}
      setCompletionLink({ personId: person.id, url });
    } catch (reason: any) {
      setCompletionLink({ personId: person.id, url: '', error: reason?.message || 'Não foi possível gerar o link.' });
    } finally {
      setGeneratingLink('');
    }
  }
  async function generateSupporterInviteLink(person: Person) {
    if (person.participation !== 'supporter') return;
    setGeneratingInviteLink(person.id);
    setSupporterInviteLink(null);
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: 'createSupporterInviteLink',
        personId: person.id,
      });
      const url = response.data.url as string;
      try { await navigator.clipboard.writeText(url); } catch {}
      setSupporterInviteLink({ personId: person.id, personName: person.name, url });
    } catch (reason: any) {
      setSupporterInviteLink({
        personId: person.id,
        personName: person.name,
        url: '',
        error: reason?.message || 'Não foi possível gerar o link de convite.',
      });
    } finally {
      setGeneratingInviteLink('');
    }
  }
  async function syncContractData() {
    setContractSyncBusy(true);
    setContractSyncMessage('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: 'syncContractRosterFromPlatform',
      });
      const result = response.data || {};
      const failed = Number(result.failed || 0);
      setContractSyncMessage(
        `${Number(result.succeeded || 0)} contrato(s) sincronizado(s)` +
        (failed ? ` e ${failed} com erro.` : '. Telefone e paróquia foram atualizados quando informados.'),
      );
    } catch (error: any) {
      setContractSyncMessage(error?.message || 'Não foi possível sincronizar os dados dos contratos.');
    } finally {
      setContractSyncBusy(false);
    }
  }
  async function savePerson(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPerson) return;
    setEditBusy(true);
    setEditError('');
    const data = new FormData(event.currentTarget);
    try {
      await httpsCallable(functions, 'createPerson')({
        action: 'adminUpdatePerson',
        personId: editingPerson.id,
        name: data.get('name'),
        cpf: data.get('cpf'),
        phone: data.get('phone'),
        participation: editParticipation,
        collaborationType: data.get('collaborationType'),
        neighborhood: data.get('neighborhood'),
        churchCommunityId: data.get('churchCommunityId'),
      });
      setEditingPerson(null);
    } catch (error: any) {
      setEditError(error?.message || 'Não foi possível salvar as alterações.');
    } finally {
      setEditBusy(false);
    }
  }
  async function confirmPersonDeletion() {
    if (!deletingPerson || !auth.currentUser?.email) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await reauthenticateWithCredential(
        auth.currentUser,
        EmailAuthProvider.credential(auth.currentUser.email, deletePassword),
      );
      await httpsCallable(functions, 'createPerson')({
        action: 'adminDeletePerson',
        personId: deletingPerson.id,
      });
      setDeletingPerson(null);
      setDeletePassword('');
    } catch (error: any) {
      setDeleteError(error?.code === 'auth/invalid-credential'
        ? 'Senha incorreta. Confira a senha do administrador conectado.'
        : error?.message || 'Não foi possível excluir o cadastro.');
    } finally {
      setDeleteBusy(false);
    }
  }
  const filtered = people.filter((p) => {
    if (p.status !== 'active') return false;
    const matchesSearch = `${p.name} ${p.displayId} ${p.phone} ${p.churchName ?? ''} ${p.neighborhood ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (participationFilter !== 'all' && p.participation !== participationFilter) return false;
    if (completenessFilter !== 'all') {
      if (p.participation !== 'supporter') return false;
      if (completenessFilter === 'complete' && isIncomplete(p)) return false;
      if (completenessFilter === 'incomplete' && !isIncomplete(p)) return false;
    }
    if (p.participation !== 'supporter') return collaborationFilter === 'all';
    if (collaborationFilter === 'all') return true;
    return (p.collaborationType ?? 'unconfirmed') === collaborationFilter;
  });
  return (
    <>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">Base real</p>
          <h1 className="mt-2 text-3xl font-black">Apoiadores e eleitores</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Button variant="outline" disabled={contractSyncBusy} onClick={() => void syncContractData()}>
              {contractSyncBusy ? <LoaderCircle className="animate-spin" /> : <ClipboardCheck />}
              {contractSyncBusy ? 'Sincronizando contratos...' : 'Atualizar dados dos contratos'}
            </Button>
          )}
          {canManage && (
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${appUrl}/completar?tenant=${encodeURIComponent(tenantId)}`);
                  setSharedLinkCopied(true);
                  window.setTimeout(() => setSharedLinkCopied(false), 2500);
                } catch {
                  window.open(`${appUrl}/completar?tenant=${encodeURIComponent(tenantId)}`, '_blank', 'noopener,noreferrer');
                }
              }}
            >
              {sharedLinkCopied ? <Check /> : <Copy />}
              {sharedLinkCopied ? 'Link copiado' : 'Copiar link para completar dados'}
            </Button>
          )}
          <Button onClick={onNew}>
            <Plus />
            Novo cadastro
          </Button>
        </div>
      </div>
      {contractSyncMessage && (
        <div className="mt-4 max-w-5xl rounded-xl border bg-card px-4 py-3 text-sm font-semibold">
          {contractSyncMessage}
        </div>
      )}
      <div className="mt-6 flex max-w-6xl flex-col gap-3 xl:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar nome, ID ou WhatsApp" className="pl-10" />
        </div>
        <Select value={participationFilter} onValueChange={(value) => {
          const next = (value ?? 'all') as 'all' | 'supporter' | 'voter';
          setParticipationFilter(next);
          if (next === 'voter') {
            setCollaborationFilter('all');
            setCompletenessFilter('all');
          }
        }}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue>
              {participationFilter === 'supporter' ? 'Apoiadores' : participationFilter === 'voter' ? 'Eleitores' : 'Eleitores e apoiadores'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Eleitores e apoiadores</SelectItem>
            <SelectItem value="supporter">Apoiadores</SelectItem>
            <SelectItem value="voter">Eleitores</SelectItem>
          </SelectContent>
        </Select>
        <Select value={collaborationFilter} onValueChange={(value) => {
          const next = (value ?? 'all') as 'all' | 'paid' | 'volunteer' | 'unconfirmed';
          setCollaborationFilter(next);
          if (next !== 'all') setParticipationFilter('supporter');
        }} disabled={participationFilter === 'voter'}>
          <SelectTrigger className="w-full sm:w-52">
            <SelectValue>
              {collaborationFilter === 'paid'
                ? 'Pagos'
                : collaborationFilter === 'volunteer'
                  ? 'Voluntários'
                  : collaborationFilter === 'unconfirmed'
                    ? 'A confirmar'
                    : 'Todos os vínculos'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os vínculos</SelectItem>
            <SelectItem value="paid">Pagos</SelectItem>
            <SelectItem value="volunteer">Voluntários</SelectItem>
            <SelectItem value="unconfirmed">A confirmar</SelectItem>
          </SelectContent>
        </Select>
        <Select value={completenessFilter} onValueChange={(value) => {
          const next = (value ?? 'all') as 'all' | 'complete' | 'incomplete';
          setCompletenessFilter(next);
          if (next !== 'all') setParticipationFilter('supporter');
        }} disabled={participationFilter === 'voter'}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue>
              {completenessFilter === 'complete'
                ? 'Dados completos'
                : completenessFilter === 'incomplete'
                  ? 'Dados incompletos'
                  : 'Todos os cadastros'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os cadastros</SelectItem>
            <SelectItem value="complete">Dados completos</SelectItem>
            <SelectItem value="incomplete">Dados incompletos</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {completenessFilter === 'incomplete' && (
        <p className="mt-3 text-sm text-muted-foreground">
          {filtered.length} apoiador(es) possuem dados incompletos.
        </p>
      )}
      {completionLink && (
        <div className={`mt-4 max-w-5xl rounded-xl border p-4 ${completionLink.error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
          {completionLink.error ? (
            <p className="text-sm font-semibold">{completionLink.error}</p>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Link gerado e copiado</p>
                <p className="mt-1 truncate text-xs">{completionLink.url}</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(completionLink.url)}>
                <Copy /> Copiar novamente
              </Button>
            </div>
          )}
        </div>
      )}
      {supporterInviteLink && (
        <div className={`mt-4 max-w-5xl rounded-xl border p-4 ${supporterInviteLink.error ? 'border-red-200 bg-red-50 text-red-700' : 'border-blue-200 bg-blue-50 text-blue-950'}`}>
          {supporterInviteLink.error ? (
            <p className="text-sm font-semibold">{supporterInviteLink.error}</p>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Link de {supporterInviteLink.personName} copiado</p>
                <p className="mt-1 truncate text-xs">Quem se cadastrar por este link entrará na árvore deste apoiador.</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{supporterInviteLink.url}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(supporterInviteLink.url)}>
                  <Copy /> Copiar novamente
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => window.open(supporterInviteLink.url, '_blank', 'noopener,noreferrer')}>
                  <ExternalLink /> Abrir link
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <section className="mt-5">
        {filtered.length ? (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/30 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-4">Pessoa</th>
                  <th className="p-4">Pagamento</th>
                  <th className="p-4">ID</th>
                  <th className="p-4">Perfil</th>
                  <th className="p-4">Bairro</th>
                  <th className="p-4">Paróquia/capela</th>
                  <th className="p-4">Situação</th>
                  <th className="p-4">Origem</th>
                  <th className="p-4">Grupo</th>
                  <th className="p-4">Complementação</th>
                  <th className="p-4">Convite</th>
                  {canManage && <th className="p-4">Ações</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td className="p-4">
                      <b>{p.name}</b>
                      <p className="text-xs text-muted-foreground">{p.phone || 'Sem telefone'}</p>
                    </td>
                    <td className="p-4">
                      {p.participation === 'supporter' ? (
                        <Badge
                          className={
                            (p.collaborationType ?? 'unconfirmed') === 'paid'
                              ? 'bg-amber-500/15 text-amber-700'
                              : (p.collaborationType ?? 'unconfirmed') === 'volunteer'
                                ? 'bg-blue-500/12 text-blue-600'
                                : 'bg-slate-500/15 text-slate-600'
                          }
                        >
                          {(p.collaborationType ?? 'unconfirmed') === 'paid'
                            ? 'Pago'
                            : (p.collaborationType ?? 'unconfirmed') === 'volunteer'
                              ? 'Voluntário'
                              : 'A confirmar'}
                        </Badge>
                      ) : <span className="text-muted-foreground">-</span>}
                    </td>
                    <td className="p-4 font-mono text-xs">{p.displayId}</td>
                    <td className="p-4">
                      <Badge variant="outline">
                        {p.participation === 'supporter'
                          ? 'Apoiador'
                          : 'Eleitor'}
                      </Badge>
                    </td>
                    <td className="p-4">{p.neighborhood || <span className="text-muted-foreground">Não informado</span>}</td>
                    <td className="p-4">
                      {p.churchCommunityId && p.churchName ? (
                        <>
                          <span>{p.churchName}</span>
                          {p.churchRegion && (
                            <p className="text-xs text-muted-foreground">{p.churchRegion}</p>
                          )}
                        </>
                      ) : (
                        <Badge variant="secondary">Sem vínculo</Badge>
                      )}
                    </td>
                    <td className="p-4">
                      {isIncomplete(p) ? (
                        <div className="flex max-w-48 flex-wrap gap-1">
                          {missingLabels(p).map((label) => <Badge key={label} className="bg-red-500/10 text-red-700">{label}</Badge>)}
                        </div>
                      ) : p.participation === 'supporter' ? (
                        <Badge className="bg-emerald-500/12 text-emerald-700"><Check /> Dados completos</Badge>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="p-4">
                      {p.participation === 'supporter' ? (
                        <Button size="sm" variant="outline" disabled={generatingInviteLink === p.id} onClick={() => void generateSupporterInviteLink(p)}>
                          {generatingInviteLink === p.id ? <LoaderCircle className="animate-spin" /> : <Link2 />}
                          Gerar link
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Somente apoiadores</span>
                      )}
                    </td>
                    <td className="p-4">{p.sourceName}</td>
                    <td className="p-4">
                      {p.groupClickedAt ? (
                        <Badge className="bg-emerald-500/12 text-emerald-600">
                          <Check />
                          Clicou
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Não clicou</Badge>
                      )}
                    </td>
                    <td className="p-4">
                      {isIncomplete(p) ? (
                        <Button size="sm" variant="outline" disabled={generatingLink === p.id} onClick={() => generateCompletionLink(p)}>
                          {generatingLink === p.id ? <LoaderCircle className="animate-spin" /> : <Link2 />}
                          Gerar link
                        </Button>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    {canManage && (
                      <td className="p-4">
                        <div className="flex gap-2">
                          <Button size="icon-sm" variant="outline" aria-label={`Editar ${p.name}`} onClick={() => {
                            setEditingPerson(p);
                            setEditParticipation(p.participation);
                            setEditError('');
                          }}><Pencil /></Button>
                          <Button size="icon-sm" variant="outline" className="text-red-600 hover:text-red-700" aria-label={`Excluir ${p.name}`} onClick={() => {
                            setDeletingPerson(p);
                            setDeletePassword('');
                            setDeleteError('');
                          }}><Trash2 /></Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="Nenhuma pessoa cadastrada"
            description="A base começa vazia. Cadastre manualmente ou compartilhe um link de campanha."
            action="Novo cadastro"
            onAction={onNew}
          />
        )}
      </section>
      <Dialog open={Boolean(editingPerson)} onOpenChange={(open) => !open && setEditingPerson(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar {editingPerson?.name}</DialogTitle>
            <DialogDescription>Atualize os dados do eleitor ou apoiador.</DialogDescription>
          </DialogHeader>
          {editingPerson && (
            <form className="grid gap-4" onSubmit={savePerson}>
              <div className="space-y-2"><Label>Nome</Label><Input name="name" required defaultValue={editingPerson.name} /></div>
              <div className="space-y-2"><Label>CPF</Label><Input name="cpf" defaultValue={editingPerson.cpf ?? editingPerson.cpfCnpj ?? ''} inputMode="numeric" placeholder="000.000.000-00" /></div>
              <div className="space-y-2"><Label>Telefone</Label><Input name="phone" required defaultValue={editingPerson.phone} inputMode="tel" /></div>
              <div className="space-y-2">
                <Label>Perfil</Label>
                <Select value={editParticipation} onValueChange={(value) => setEditParticipation((value ?? 'supporter') as Participation)}>
                  <SelectTrigger><SelectValue>{editParticipation === 'supporter' ? 'Apoiador' : 'Eleitor'}</SelectValue></SelectTrigger>
                  <SelectContent><SelectItem value="supporter">Apoiador</SelectItem><SelectItem value="voter">Eleitor</SelectItem></SelectContent>
                </Select>
              </div>
              {editParticipation === 'supporter' && (
                <>
                  <div className="space-y-2">
                    <Label>Tipo de colaboração</Label>
                    <select name="collaborationType" defaultValue={editingPerson.collaborationType ?? 'unconfirmed'} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
                      <option value="paid">Pago</option><option value="volunteer">Voluntário</option><option value="unconfirmed">A confirmar</option>
                    </select>
                  </div>
                  <DfNeighborhoodField required={false} defaultValue={editingPerson.neighborhood ?? ''} />
                  <CatholicCommunityField required={false} defaultCommunityId={editingPerson.churchCommunityId ?? ''} />
                </>
              )}
              {editError && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{editError}</p>}
              <DialogFooter><Button type="button" variant="outline" onClick={() => setEditingPerson(null)}>Cancelar</Button><Button type="submit" disabled={editBusy}>{editBusy && <LoaderCircle className="animate-spin" />}Salvar alterações</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(deletingPerson)} onOpenChange={(open) => !open && setDeletingPerson(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {deletingPerson?.name}?</AlertDialogTitle>
            <AlertDialogDescription>O cadastro deixará de aparecer no sistema e todos os links dessa pessoa serão desativados. Digite a senha do administrador conectado para confirmar.</AlertDialogDescription>
          </AlertDialogHeader>
          <Input type="password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} placeholder="Senha do administrador" autoComplete="current-password" />
          {deleteError && <p className="text-sm font-semibold text-red-600">{deleteError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" disabled={deleteBusy || !deletePassword} onClick={confirmPersonDeletion}>{deleteBusy && <LoaderCircle className="animate-spin" />}Confirmar exclusão</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type CommunicationNotification = {
  id: string;
  campaignId?: string;
  personId: string;
  personName: string;
  phone: string;
  templateName?: string;
  messagePreview?: string;
  status: 'sending' | 'accepted' | 'sent' | 'delivered' | 'read' | 'failed';
  messageId?: string;
  error?: string | { title?: string; message?: string };
  createdAt?: any;
  attemptedAt?: any;
  acceptedAt?: any;
  deliveredAt?: any;
  readAt?: any;
  linkOpenedAt?: any;
  completedAt?: any;
};

function communicationTime(value: any) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  const parsed = new Date(value || 0).valueOf();
  return Number.isFinite(parsed) ? parsed : 0;
}

function hasLeandroMusicAccess(profile: Pick<UserProfile, 'name' | 'role'>) {
  return profile.role === 'leader' &&
    profile.name.trim().toLocaleLowerCase('pt-BR') === 'leandro de oliveira araújo';
}

function CommunicationsView({ people, tenantId }: { people: Person[]; tenantId: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dataFilter, setDataFilter] = useState<'all' | 'missing-location' | 'complete-location'>('missing-location');
  const [collaborationFilter, setCollaborationFilter] = useState<'all' | 'paid' | 'volunteer' | 'unconfirmed'>('all');
  const [notifications, setNotifications] = useState<CommunicationNotification[]>([]);
  const [monitorFilter, setMonitorFilter] = useState<'all' | 'failed' | 'received-pending' | 'completed'>('all');
  const [confirmApiSend, setConfirmApiSend] = useState(false);
  const [apiSending, setApiSending] = useState(false);
  const [apiMessage, setApiMessage] = useState('');
  useEffect(() => onSnapshot(
    query(collection(db, 'assistant_notifications'), where('type', '==', 'supporter_profile_completion')),
    (snapshot) => setNotifications(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as CommunicationNotification)),
    () => setApiMessage('Não foi possível carregar o acompanhamento dos disparos.'),
  ), []);
  const recipients = people.filter((person) => {
    if (person.status !== 'active' || person.participation !== 'supporter') return false;
    if (!`${person.name} ${person.phone} ${person.neighborhood ?? ''} ${person.churchName ?? ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))) return false;
    const missingLocation = !person.churchCommunityId;
    if (dataFilter === 'missing-location' && !missingLocation) return false;
    if (dataFilter === 'complete-location' && missingLocation) return false;
    return collaborationFilter === 'all' || (person.collaborationType ?? 'unconfirmed') === collaborationFilter;
  });
  const withPhone = recipients.filter((person) => normalizeManualWhatsApp(person.phone)).length;
  const missingChurchWithPhone = people.filter((person) =>
    person.status === 'active' &&
    person.participation === 'supporter' &&
    !person.churchCommunityId &&
    Boolean(normalizeManualWhatsApp(person.phone)),
  );
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const latestCampaignId = notifications
    .slice()
    .sort((a, b) => communicationTime(b.createdAt || b.attemptedAt) - communicationTime(a.createdAt || a.attemptedAt))[0]?.campaignId;
  const tracked = latestCampaignId
    ? notifications.filter((item) => item.campaignId === latestCampaignId)
    : [];
  const isCompleted = (item: CommunicationNotification) =>
    Boolean(item.completedAt || peopleById.get(item.personId)?.churchCommunityId);
  const wasSent = (item: CommunicationNotification) => ['accepted', 'sent', 'delivered', 'read'].includes(item.status);
  const wasDelivered = (item: CommunicationNotification) => ['delivered', 'read'].includes(item.status);
  const wasRead = (item: CommunicationNotification) => item.status === 'read';
  const metrics = {
    total: tracked.length,
    sent: tracked.filter(wasSent).length,
    delivered: tracked.filter(wasDelivered).length,
    read: tracked.filter(wasRead).length,
    clicked: tracked.filter((item) => Boolean(item.linkOpenedAt)).length,
    completed: tracked.filter(isCompleted).length,
    failed: tracked.filter((item) => item.status === 'failed').length,
    receivedPending: tracked.filter((item) => wasDelivered(item) && !isCompleted(item)).length,
  };
  const monitored = tracked
    .filter((item) => {
      if (monitorFilter === 'failed') return item.status === 'failed';
      if (monitorFilter === 'received-pending') return wasDelivered(item) && !isCompleted(item);
      if (monitorFilter === 'completed') return isCompleted(item);
      return true;
    })
    .sort((a, b) => a.personName.localeCompare(b.personName, 'pt-BR'));

  async function sendApprovedTemplate() {
    setApiSending(true);
    setApiMessage('Enviando o modelo aprovado somente aos apoiadores sem paróquia/capela…');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: 'sendMissingChurchCompletionCampaign',
      });
      const result = response.data || {};
      setApiMessage(`${Number(result.accepted || 0)} mensagem(ns) aceita(s) pela Meta${Number(result.failed || 0) ? ` e ${Number(result.failed)} envio(s) com erro` : ''}. O acompanhamento será atualizado automaticamente.`);
    } catch (error: any) {
      setApiMessage(error?.message || 'Não foi possível realizar o disparo.');
    } finally {
      setApiSending(false);
      setConfirmApiSend(false);
    }
  }

  const metricCards = [
    ['Público do disparo', metrics.total, UsersRound],
    ['Enviadas', metrics.sent, MessageCircle],
    ['Recebidas', metrics.delivered, CheckCircle2],
    ['Visualizadas', metrics.read, Eye],
    ['Abriram o link', metrics.clicked, Link2],
    ['Completaram', metrics.completed, ClipboardCheck],
    ['Não receberam', metrics.failed, X],
    ['Receberam e não completaram', metrics.receivedPending, LoaderCircle],
  ] as const;
  return <>
    <div className="max-w-6xl">
      <p className="eyebrow">Comunicação operacional</p>
      <h1 className="mt-2 text-3xl font-black">Comunicações da equipe</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Filtre os apoiadores, envie o modelo aprovado pela Meta e acompanhe cada etapa até a atualização da paróquia ou capela.</p>
      <section className="mt-7 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_minmax(360px,auto)_220px]">
          <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar apoiador, telefone, bairro ou paróquia" /></div>
          <div className="flex flex-wrap gap-2 rounded-xl bg-muted p-1">
            <Button type="button" size="sm" variant={dataFilter === 'missing-location' ? 'default' : 'ghost'} onClick={() => setDataFilter('missing-location')}>Sem paróquia/capela</Button>
            <Button type="button" size="sm" variant={dataFilter === 'complete-location' ? 'default' : 'ghost'} onClick={() => setDataFilter('complete-location')}>Com vínculo</Button>
            <Button type="button" size="sm" variant={dataFilter === 'all' ? 'default' : 'ghost'} onClick={() => setDataFilter('all')}>Todos</Button>
          </div>
          <Select value={collaborationFilter} onValueChange={(value) => setCollaborationFilter((value ?? 'all') as typeof collaborationFilter)}>
            <SelectTrigger><SelectValue>{collaborationFilter === 'paid' ? 'Pagos' : collaborationFilter === 'volunteer' ? 'Voluntários' : collaborationFilter === 'unconfirmed' ? 'A confirmar' : 'Todos os vínculos'}</SelectValue></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos os vínculos</SelectItem><SelectItem value="paid">Pagos</SelectItem><SelectItem value="volunteer">Voluntários</SelectItem><SelectItem value="unconfirmed">A confirmar</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-xl bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-bold">{recipients.length} apoiador(es) selecionado(s)</p><p className="text-sm text-muted-foreground">{withPhone} com telefone válido · {recipients.length - withPhone} sem telefone</p></div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!withPhone} onClick={() => setOpen(true)}><MessageCircle /> Preparar manualmente</Button>
            <Button type="button" disabled={!missingChurchWithPhone.length || apiSending} onClick={() => setConfirmApiSend(true)}>{apiSending ? <LoaderCircle className="animate-spin" /> : <MessageCircle />} Disparar modelo aprovado ({missingChurchWithPhone.length})</Button>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">O disparo pela API sempre confere novamente a base e inclui somente apoiadores ativos, com telefone válido e sem paróquia/capela.</p>
        {apiMessage && <p className="mt-3 rounded-xl border bg-background p-3 text-sm font-semibold">{apiMessage}</p>}
      </section>

      <section className="mt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="text-xl font-black">Acompanhamento do último disparo</h2><p className="mt-1 text-sm text-muted-foreground">Os recebimentos e visualizações vêm da Meta. “Abriu o link” é registrado quando a pessoa se identifica na página de atualização.</p></div>
          <Select value={monitorFilter} onValueChange={(value) => setMonitorFilter((value ?? 'all') as typeof monitorFilter)}><SelectTrigger className="w-full sm:w-64"><SelectValue>{monitorFilter === 'failed' ? 'Não receberam' : monitorFilter === 'received-pending' ? 'Receberam e não completaram' : monitorFilter === 'completed' ? 'Completaram' : 'Todos os estágios'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="all">Todos os estágios</SelectItem><SelectItem value="failed">Não receberam</SelectItem><SelectItem value="received-pending">Receberam e não completaram</SelectItem><SelectItem value="completed">Completaram</SelectItem></SelectContent></Select>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metricCards.map(([label, value, Icon]) => <article key={label} className="rounded-2xl border bg-card p-4 shadow-sm"><Icon className="size-5 text-primary" /><p className="mt-3 text-3xl font-black">{value}</p><p className="mt-1 text-sm text-muted-foreground">{label}</p></article>)}
        </div>
        {tracked[0]?.messagePreview && <article className="mt-4 rounded-2xl border bg-card p-4"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Mensagem disparada</p><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{tracked[0].messagePreview}</p><Badge variant="outline" className="mt-3">Modelo: {tracked[0].templateName}</Badge></article>}
        <section className="mt-4 max-h-[38rem] space-y-2 overflow-y-auto rounded-2xl border bg-card p-3 shadow-sm">
          {monitored.map((item) => {
            const completed = isCompleted(item);
            const stages = [
              ['Enviada', wasSent(item)],
              ['Recebida', wasDelivered(item)],
              ['Visualizada', wasRead(item)],
              ['Abriu o link', Boolean(item.linkOpenedAt)],
              ['Atualizou', completed],
            ] as const;
            const errorText = typeof item.error === 'string' ? item.error : item.error?.message || item.error?.title;
            return <article key={item.id} className="rounded-xl border p-4"><div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-black">{item.personName}</p><p className="text-xs text-muted-foreground">{item.phone}</p></div>{item.status === 'failed' ? <Badge className="bg-red-500/12 text-red-700">Não recebida</Badge> : <Badge variant="outline">{item.status === 'sending' ? 'Enviando' : 'Em acompanhamento'}</Badge>}</div><div className="mt-3 flex flex-wrap gap-2">{stages.map(([label, reached]) => <Badge key={label} variant={reached ? 'default' : 'outline'} className={!reached ? 'text-muted-foreground' : ''}>{reached && <Check />}{label}</Badge>)}</div>{errorText && <p className="mt-2 text-xs text-red-700">{errorText}</p>}</article>;
          })}
          {!monitored.length && <p className="py-10 text-center text-sm text-muted-foreground">{tracked.length ? 'Nenhuma pessoa neste estágio.' : 'O acompanhamento aparecerá após o primeiro disparo pela API.'}</p>}
        </section>
      </section>
    </div>
    <ManualOutreachDialog open={open} onClose={() => setOpen(false)} recipients={recipients} tenantId={tenantId} />
    <AlertDialog open={confirmApiSend} onOpenChange={setConfirmApiSend}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Disparar o modelo aprovado?</AlertDialogTitle><AlertDialogDescription>O sistema enviará “{`Atualização cadastral da equipe musical`}" pela API somente para os {missingChurchWithPhone.length} apoiadores ativos que ainda não possuem paróquia/capela e têm telefone válido. Quem já completou o vínculo será excluído automaticamente.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={apiSending}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={apiSending || !missingChurchWithPhone.length} onClick={() => void sendApprovedTemplate()}>{apiSending && <LoaderCircle className="animate-spin" />}Confirmar disparo</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

function SourcesView({
  sources,
  people,
  staff,
  canManagePeople,
  onSource,
  onStaff,
  onImport,
}: {
  sources: CampaignSource[];
  people: Person[];
  staff: UserProfile[];
  canManagePeople: boolean;
  onSource: () => void;
  onStaff: () => void;
  onImport: () => void;
}) {
  const [copied, setCopied] = useState('');
  const [generating, setGenerating] = useState('');
  const [shareSource, setShareSource] = useState<CampaignSource | null>(null);
  const [shareError, setShareError] = useState('');
  const [accessSource, setAccessSource] = useState<CampaignSource | null>(null);
  const [accessEmail, setAccessEmail] = useState('');
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessMessage, setAccessMessage] = useState('');
  const [editingLeader, setEditingLeader] = useState<CampaignSource | null>(null);
  const [editLeaderBusy, setEditLeaderBusy] = useState(false);
  const [editLeaderError, setEditLeaderError] = useState('');
  const [deletingLeader, setDeletingLeader] = useState<CampaignSource | null>(null);
  const [deleteLeaderPassword, setDeleteLeaderPassword] = useState('');
  const [deleteLeaderBusy, setDeleteLeaderBusy] = useState(false);
  const [deleteLeaderError, setDeleteLeaderError] = useState('');
  const [peopleLeader, setPeopleLeader] = useState<CampaignSource | null>(null);
  const [selectedPeopleIds, setSelectedPeopleIds] = useState<string[]>([]);
  const [targetLeaderId, setTargetLeaderId] = useState('');
  const [reassignBusy, setReassignBusy] = useState(false);
  const [reassignError, setReassignError] = useState('');
  async function copy(s: CampaignSource) {
    await navigator.clipboard.writeText(inviteUrl(s.slug));
    setCopied(s.id);
    setTimeout(() => setCopied(''), 1500);
  }
  const activeStaff = staff
    .filter((user) => user.active)
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  const sourceForStaff = (user: UserProfile) =>
    sources.find(
      (source) =>
        source.active !== false &&
        (source.ownerUserId === user.id || source.id === user.leaderId) &&
        (source.type === 'leader' || source.type === 'administrator'),
    );
  const leadersWithoutAccess = sources.filter(
    (source) => source.active !== false && source.type === 'leader' && !activeStaff.some(
      (user) => source.ownerUserId === user.id || source.id === user.leaderId,
    ),
  ).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const campaignSources = sources.filter((source) => source.active !== false && !['leader', 'administrator'].includes(source.type));
  const leaderSources = sources
    .filter((source) => source.active !== false && source.type === 'leader')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const peopleForLeader = (leaderId: string) => people.filter(
    (person) => person.status === 'active' && (person.rootLeaderId === leaderId || person.sourceId === leaderId),
  );
  const staffForSource = (source: CampaignSource) => activeStaff.find(
    (user) => source.ownerUserId === user.id || source.id === user.leaderId,
  );
  async function sendLeaderAccess(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessSource) return;
    setAccessBusy(true);
    setAccessMessage('');
    try {
      await httpsCallable(functions, 'createStaff')({
        action: 'inviteLeaderAccess',
        sourceId: accessSource.id,
        email: accessEmail,
      });
      await sendPasswordResetEmail(auth, accessEmail.trim().toLowerCase(), {
        url: `${appUrl}/login`,
      });
      setAccessMessage('Convite enviado. A liderança receberá um e-mail para cadastrar a própria senha.');
    } catch (error: any) {
      setAccessMessage(error?.message || 'Não foi possível enviar o convite.');
    } finally {
      setAccessBusy(false);
    }
  }
  async function saveLeader(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingLeader) return;
    setEditLeaderBusy(true);
    setEditLeaderError('');
    const data = new FormData(event.currentTarget);
    try {
      await httpsCallable(functions, 'createStaff')({
        action: 'adminUpdateLeader',
        sourceId: editingLeader.id,
        name: data.get('name'),
        cpf: data.get('cpf'),
        phone: data.get('phone'),
        email: data.get('email'),
        churchCommunityId: data.get('churchCommunityId'),
      });
      setEditingLeader(null);
    } catch (error: any) {
      setEditLeaderError(error?.message || 'Não foi possível salvar a liderança.');
    } finally {
      setEditLeaderBusy(false);
    }
  }
  async function confirmLeaderDeletion() {
    if (!deletingLeader || !auth.currentUser?.email) return;
    setDeleteLeaderBusy(true);
    setDeleteLeaderError('');
    try {
      await reauthenticateWithCredential(
        auth.currentUser,
        EmailAuthProvider.credential(auth.currentUser.email, deleteLeaderPassword),
      );
      await httpsCallable(functions, 'createStaff')({
        action: 'adminDeleteLeader',
        sourceId: deletingLeader.id,
      });
      setDeletingLeader(null);
      setDeleteLeaderPassword('');
    } catch (error: any) {
      setDeleteLeaderError(error?.code === 'auth/invalid-credential'
        ? 'Senha incorreta. Confira a senha do administrador conectado.'
        : error?.message || 'Não foi possível excluir a liderança.');
    } finally {
      setDeleteLeaderBusy(false);
    }
  }
  function openLeaderPeople(leader: CampaignSource) {
    setPeopleLeader(leader);
    setSelectedPeopleIds([]);
    setTargetLeaderId('');
    setReassignError('');
  }
  async function reassignPeople() {
    if (!peopleLeader || !selectedPeopleIds.length || !targetLeaderId) return;
    setReassignBusy(true);
    setReassignError('');
    try {
      await httpsCallable(functions, 'createPerson')({
        action: 'adminReassignPeople',
        personIds: selectedPeopleIds,
        targetLeaderId,
      });
      setSelectedPeopleIds([]);
      setTargetLeaderId('');
    } catch (error: any) {
      setReassignError(error?.message || 'Não foi possível redistribuir os liderados.');
    } finally {
      setReassignBusy(false);
    }
  }
  async function openStaffShare(user: UserProfile) {
    setShareError('');
    const existing = sourceForStaff(user);
    if (existing) {
      setShareSource(existing);
      return;
    }
    setGenerating(user.id);
    try {
      const sourceRef = doc(collection(db, 'sources'));
      const slug = `${slugify(user.name)}-${sourceRef.id.slice(0, 5).toLowerCase()}`;
      const type = user.role === 'leader' ? 'leader' : 'administrator';
      const source: CampaignSource = {
        id: sourceRef.id,
        slug,
        name: user.name,
        type,
        active: true,
        ownerUserId: user.id,
        ...(auth.currentUser?.uid
          ? { createdBy: auth.currentUser.uid }
          : {}),
        ...(user.role === 'leader'
          ? {
              leaderId: user.leaderId || sourceRef.id,
              rootLeaderId: user.leaderId || sourceRef.id,
            }
          : {}),
        ...(user.cpf ? { cpf: user.cpf } : {}),
        ...(user.phone ? { phone: user.phone } : {}),
        ...(user.churchCommunityId
          ? { churchCommunityId: user.churchCommunityId }
          : {}),
        ...(user.churchType ? { churchType: user.churchType } : {}),
        ...(user.churchName ? { churchName: user.churchName } : {}),
        ...(user.churchAddress ? { churchAddress: user.churchAddress } : {}),
        ...(user.churchRegion ? { churchRegion: user.churchRegion } : {}),
        ...(user.churchParentParishName
          ? { churchParentParishName: user.churchParentParishName }
          : {}),
      };
      const { id: _id, ...sourceData } = source;
      await setDoc(sourceRef, {
        ...sourceData,
        createdAt: serverTimestamp(),
      });
      setShareSource({
        ...source,
        type: user.role === 'leader' ? 'leader' : 'administrator',
      });
    } catch (error: any) {
      setShareError(
        error?.message || 'Não foi possível gerar o link de divulgação.',
      );
    } finally {
      setGenerating('');
    }
  }
  return (
    <>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">Raízes da árvore</p>
          <h1 className="mt-2 text-3xl font-black">Líderes / campanha</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Líderes presenciais e origens digitais funcionam como raízes
            rastreáveis.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onImport}>
            <FileUp />
            Importar Mobiliza
          </Button>
          <Button variant="outline" onClick={onStaff}>
            <UserCog />
            Líder / administrador
          </Button>
          <Button onClick={onSource}>
            <Plus />
            Origem de campanha
          </Button>
        </div>
      </div>
      <div className="mt-7 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-black">Líderes e administradores</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pessoas com acesso ao painel e o respectivo nível de permissão.
          </p>
        </div>
        <Badge variant="outline">{activeStaff.length} acessos</Badge>
      </div>
      <section className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {activeStaff.map((user) => {
          const staffSource = sourceForStaff(user);
          const captured = staffSource
            ? peopleForLeader(staffSource.id).length
            : 0;
          return (
            <article
              key={user.id}
              className="rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                  {user.role === 'admin' ? <ShieldCheck /> : <Crown />}
                </span>
                <Badge variant="outline">
                  {user.role === 'admin' ? 'Administrador' : 'Líder'}
                </Badge>
              </div>
              <h3 className="mt-5 font-black">{user.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
              {user.phone && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Telefone: {user.phone}
                </p>
              )}
              <p className="mt-3 text-sm font-semibold">
                {user.role === 'admin'
                  ? 'Acesso completo à campanha'
                  : `${captured} pessoas na rede`}
              </p>
              {user.role === 'admin' && staffSource && (
                <div className="mt-4 rounded-xl bg-muted/35 p-3 text-xs break-all">
                  {inviteUrl(staffSource.slug)}
                </div>
              )}
              <Button
                className="mt-3 w-full"
                variant="outline"
                disabled={generating === user.id}
                onClick={() => openStaffShare(user)}
              >
                {generating === user.id ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <QrCode />
                )}
                {user.role === 'leader'
                  ? 'Compartilhar link/QR code'
                  : staffSource
                    ? 'Ver link e QR code'
                    : 'Gerar link e QR code'}
              </Button>
              {user.role === 'leader' && staffSource && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {canManagePeople && <Button className="col-span-2" variant="outline" onClick={() => openLeaderPeople(staffSource)}><UsersRound />Ver liderados ({captured})</Button>}
                  <Button variant="outline" onClick={() => { setEditingLeader(staffSource); setEditLeaderError(''); }}><Pencil />Editar</Button>
                  <Button variant="outline" className="text-red-600 hover:text-red-700" onClick={() => { setDeletingLeader(staffSource); setDeleteLeaderPassword(''); setDeleteLeaderError(''); }}><Trash2 />Excluir</Button>
                </div>
              )}
            </article>
          );
        })}
      </section>
      {shareError && (
        <p className="mt-3 text-sm font-semibold text-red-500">{shareError}</p>
      )}
      {!activeStaff.length && (
        <div className="mt-4 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Nenhum líder ou administrador cadastrado.
        </div>
      )}

      {leadersWithoutAccess.length > 0 && (
        <>
          <div className="mt-9 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-black">Lideranças sem acesso</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Informe o e-mail para enviar o link de criação da senha. O acesso será limitado ao mapa e à agenda.
              </p>
            </div>
            <Badge variant="outline">{leadersWithoutAccess.length} lideranças</Badge>
          </div>
          <section className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {leadersWithoutAccess.map((leader) => (
              <article key={leader.id} className="rounded-2xl border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Crown /></span>
                  <Badge variant="secondary">Sem acesso</Badge>
                </div>
                <h3 className="mt-5 font-black">{leader.name}</h3>
                {leader.phone && <p className="mt-1 text-sm text-muted-foreground">{leader.phone}</p>}
                {leader.email && <p className="mt-1 text-sm text-muted-foreground">{leader.email}</p>}
                <p className="mt-3 text-sm">{peopleForLeader(leader.id).length} pessoas vinculadas</p>
                <Button className="mt-3 w-full" variant="outline" onClick={() => setShareSource(leader)}>
                  <QrCode />Compartilhar link/QR code
                </Button>
                {canManagePeople && <Button className="mt-3 w-full" variant="outline" onClick={() => openLeaderPeople(leader)}><UsersRound />Ver liderados</Button>}
                <Button className="mt-4 w-full" variant="outline" onClick={() => {
                  setAccessSource(leader);
                  setAccessEmail(leader.email ?? '');
                  setAccessMessage('');
                }}>
                  <UserCog /> Enviar acesso
                </Button>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => { setEditingLeader(leader); setEditLeaderError(''); }}><Pencil />Editar</Button>
                  <Button variant="outline" className="text-red-600 hover:text-red-700" onClick={() => { setDeletingLeader(leader); setDeleteLeaderPassword(''); setDeleteLeaderError(''); }}><Trash2 />Excluir</Button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      <div className="mt-9 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-black">Origens de campanha</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Instagram, landing page, ações presenciais e outras captações.
          </p>
        </div>
        <Badge variant="outline">{campaignSources.length} origens</Badge>
      </div>
      <section className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {campaignSources.map((s) => (
          <article
            key={s.id}
            className="rounded-2xl border border-border bg-card p-5"
          >
            <div className="flex items-start justify-between">
              <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                {s.type === 'leader' ? <Crown /> : <Link2 />}
              </span>
              <Badge variant="outline">{sourceLabels[s.type]}</Badge>
            </div>
            <h3 className="mt-5 font-black">{s.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {people.filter((p) => p.sourceId === s.id).length} pessoas
              captadas
            </p>
            <div className="mt-4 rounded-xl bg-muted/35 p-3 text-xs break-all">
              {inviteUrl(s.slug)}
            </div>
            <Button
              className="mt-3 w-full"
              variant="outline"
              onClick={() => copy(s)}
            >
              <Copy />
              {copied === s.id ? 'Copiado' : 'Copiar link da campanha'}
            </Button>
          </article>
        ))}
      </section>
      {!campaignSources.length && (
        <div className="mt-7">
          <EmptyState
            title="Nenhuma origem de campanha cadastrada"
            description="Crie uma origem para Instagram, landing page, ação presencial ou outra mídia."
            action="Criar primeira origem"
            onAction={onSource}
          />
        </div>
      )}
      <Dialog open={Boolean(peopleLeader)} onOpenChange={(open) => !open && setPeopleLeader(null)}>
        <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Liderados de {peopleLeader?.name}</DialogTitle>
            <DialogDescription>
              A origem da campanha permanece identificada mesmo quando o responsável é alterado.
            </DialogDescription>
          </DialogHeader>
          {peopleLeader && peopleForLeader(peopleLeader.id).length ? (
            <div className="grid gap-2">
              {peopleForLeader(peopleLeader.id).map((person) => {
                const checked = selectedPeopleIds.includes(person.id);
                return (
                  <label key={person.id} className="flex cursor-pointer items-start gap-3 rounded-xl border p-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={checked}
                      onChange={() => setSelectedPeopleIds((current) => checked
                        ? current.filter((id) => id !== person.id)
                        : [...current, person.id])}
                    />
                    <span className="min-w-0 flex-1">
                      <b className="block">{person.name}</b>
                      <span className="block text-xs text-muted-foreground">{person.phone}</span>
                      <span className="mt-1 block text-xs font-semibold text-primary">Origem: {person.sourceName}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma pessoa atribuída a esta liderança.</div>
          )}
          {selectedPeopleIds.length > 0 && (
            <div className="grid gap-3 rounded-2xl bg-muted/40 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-2">
                <Label>Transferir {selectedPeopleIds.length} selecionado(s) para</Label>
                <select value={targetLeaderId} onChange={(event) => setTargetLeaderId(event.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
                  <option value="">Selecione a nova liderança</option>
                  {leaderSources.filter((leader) => leader.id !== peopleLeader?.id).map((leader) => <option key={leader.id} value={leader.id}>{leader.name}</option>)}
                </select>
              </div>
              <Button disabled={!targetLeaderId || reassignBusy} onClick={reassignPeople}>{reassignBusy && <LoaderCircle className="animate-spin" />}Redistribuir</Button>
            </div>
          )}
          {reassignError && <p className="text-sm font-semibold text-red-600">{reassignError}</p>}
          <DialogFooter><Button variant="outline" onClick={() => setPeopleLeader(null)}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(shareSource)}
        onOpenChange={(open) => !open && setShareSource(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Divulgação de {shareSource?.name}</DialogTitle>
            <DialogDescription>
              Este link identifica o administrador ou líder responsável pela
              captação.
            </DialogDescription>
          </DialogHeader>
          {shareSource && (
            <div className="grid gap-5 sm:grid-cols-[170px_1fr] sm:items-center">
              <div className="mx-auto rounded-2xl bg-white p-4">
                <QRCode
                  value={inviteUrl(shareSource.slug)}
                  size={138}
                  fgColor="#071a4a"
                />
              </div>
              <div className="min-w-0">
                <Badge variant="outline">
                  {sourceLabels[shareSource.type]}
                </Badge>
                <div className="mt-3 rounded-xl bg-muted/40 p-3 text-xs break-all">
                  {inviteUrl(shareSource.slug)}
                </div>
                <Button
                  className="mt-3 w-full"
                  onClick={() => copy(shareSource)}
                >
                  {copied === shareSource.id ? <Check /> : <Copy />}
                  {copied === shareSource.id ? 'Link copiado' : 'Copiar link'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(accessSource)} onOpenChange={(open) => {
        if (!open) {
          setAccessSource(null);
          setAccessMessage('');
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar acesso para {accessSource?.name}</DialogTitle>
            <DialogDescription>
              A pessoa receberá um e-mail para definir a própria senha e poderá acessar somente Mapa territorial e Agenda.
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={sendLeaderAccess}>
            <div className="space-y-2">
              <Label>E-mail da liderança</Label>
              <Input type="email" required value={accessEmail} onChange={(event) => setAccessEmail(event.target.value)} placeholder="nome@email.com" />
            </div>
            {accessMessage && (
              <p className={`rounded-xl p-3 text-sm font-semibold ${accessMessage.startsWith('Convite enviado') ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                {accessMessage}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAccessSource(null)}>Cancelar</Button>
              <Button type="submit" disabled={accessBusy || accessMessage.startsWith('Convite enviado')}>
                {accessBusy ? <LoaderCircle className="animate-spin" /> : <UserCog />}
                Enviar link por e-mail
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(editingLeader)} onOpenChange={(open) => !open && setEditingLeader(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Editar {editingLeader?.name}</DialogTitle><DialogDescription>Atualize os dados da liderança sem alterar sua equipe.</DialogDescription></DialogHeader>
          {editingLeader && (
            <form className="grid gap-4" onSubmit={saveLeader}>
              <div className="space-y-2"><Label>Nome</Label><Input name="name" required defaultValue={editingLeader.name} /></div>
              <div className="space-y-2"><Label>CPF</Label><Input name="cpf" defaultValue={editingLeader.cpf ?? editingLeader.cpfCnpj ?? ''} inputMode="numeric" placeholder="000.000.000-00" /></div>
              <div className="space-y-2"><Label>Telefone</Label><Input name="phone" defaultValue={editingLeader.phone ?? ''} inputMode="tel" /></div>
              <div className="space-y-2"><Label>E-mail</Label><Input name="email" type="email" defaultValue={staffForSource(editingLeader)?.email ?? editingLeader.email ?? ''} /></div>
              <CatholicCommunityField required={false} defaultCommunityId={editingLeader.churchCommunityId ?? ''} />
              {editLeaderError && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-600">{editLeaderError}</p>}
              <DialogFooter><Button type="button" variant="outline" onClick={() => setEditingLeader(null)}>Cancelar</Button><Button type="submit" disabled={editLeaderBusy}>{editLeaderBusy && <LoaderCircle className="animate-spin" />}Salvar alterações</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(deletingLeader)} onOpenChange={(open) => !open && setDeletingLeader(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {deletingLeader?.name}?</AlertDialogTitle>
            <AlertDialogDescription>O acesso e o link da liderança serão desativados. As pessoas vinculadas serão preservadas em “Cadastros auditados”. Digite a senha do administrador conectado para confirmar.</AlertDialogDescription>
          </AlertDialogHeader>
          <Input type="password" value={deleteLeaderPassword} onChange={(event) => setDeleteLeaderPassword(event.target.value)} placeholder="Senha do administrador" autoComplete="current-password" />
          {deleteLeaderError && <p className="text-sm font-semibold text-red-600">{deleteLeaderError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLeaderBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" disabled={deleteLeaderBusy || !deleteLeaderPassword} onClick={confirmLeaderDeletion}>{deleteLeaderBusy && <LoaderCircle className="animate-spin" />}Confirmar exclusão</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function GroupDialog({
  open,
  onClose,
  sources,
}: {
  open: boolean;
  onClose: () => void;
  sources: CampaignSource[];
}) {
  const [audience, setAudience] = useState<Participation>('supporter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(e.currentTarget);
    try {
      await httpsCallable(
        functions,
        'createGroup',
      )({
        sourceId: data.get('sourceId'),
        audience,
        joinUrl: data.get('joinUrl'),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível cadastrar o grupo.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cadastrar grupo do WhatsApp</DialogTitle>
          <DialogDescription>
            Cadastre vários links antecipadamente. O primeiro fica ativo e os
            seguintes aguardam como reserva.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label>Origem</Label>
            <select
              name="sourceId"
              required
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">Selecione</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Categoria</Label>
            <RadioGroup
              value={audience}
              onValueChange={(v) => setAudience(v as Participation)}
              className="grid grid-cols-2 gap-3"
            >
              <Label
                htmlFor="group-supporter"
                className="cursor-pointer items-center gap-2 rounded-xl border p-4 has-[[data-state=checked]]:border-primary"
              >
                <RadioGroupItem id="group-supporter" value="supporter" />
                <b>Apoiadores · 200</b>
              </Label>
              <Label
                htmlFor="group-voter"
                className="cursor-pointer items-center gap-2 rounded-xl border p-4 has-[[data-state=checked]]:border-primary"
              >
                <RadioGroupItem id="group-voter" value="voter" />
                <b>Eleitores · 500</b>
              </Label>
            </RadioGroup>
          </div>
          <div className="space-y-2">
            <Label>Link do grupo</Label>
            <Input
              name="joinUrl"
              type="url"
              required
              placeholder="https://chat.whatsapp.com/..."
            />
          </div>
          {error && (
            <p className="text-sm font-semibold text-red-500">{error}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}
              Cadastrar grupo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GroupsView({
  groups,
  people,
  engagements,
  profile,
  onNew,
}: {
  groups: CampaignGroup[];
  people: Person[];
  engagements: Engagement[];
  profile: UserProfile;
  onNew: () => void;
}) {
  const [selected, setSelected] = useState('');
  const ordered = [...groups].sort(
    (a, b) =>
      a.sourceName.localeCompare(b.sourceName) ||
      a.audience.localeCompare(b.audience) ||
      a.sequence - b.sequence,
  );
  const group = ordered.find((g) => g.id === selected) || ordered[0];
  const members = group ? people.filter((p) => p.groupId === group.id) : [];
  async function saveLink(
    e: React.FormEvent<HTMLFormElement>,
    g: CampaignGroup,
  ) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const joinUrl = String(data.get('joinUrl') || '').trim();
    await updateDoc(doc(db, 'groups', g.id), {
      joinUrl,
      status:
        g.memberCount >= g.capacity
          ? 'full'
          : g.status === 'standby'
            ? 'standby'
            : joinUrl
              ? 'active'
              : 'awaiting_link',
      updatedAt: serverTimestamp(),
    });
  }
  async function engagement(person: Person, field: string, value: string) {
    const id = `${group!.id}_${person.id}`;
    await setDoc(
      doc(db, 'engagements', id),
      {
        personId: person.id,
        groupId: group!.id,
        rootLeaderId: person.rootLeaderId ?? null,
        [field]: value,
        updatedAt: serverTimestamp(),
        updatedBy: auth.currentUser?.uid,
      },
      { merge: true },
    );
  }
  const statusLabel = (g: CampaignGroup) =>
    g.status === 'active'
      ? 'Ativo'
      : g.status === 'full'
        ? 'Lotado'
        : g.status === 'standby'
          ? 'Reserva'
          : 'Aguardando link';
  return (
    <>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">Operação por clique individual</p>
          <h1 className="mt-2 text-3xl font-black">Grupos</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            Cadastre vários links antecipadamente. Cada pessoa ocupa uma vaga
            somente no primeiro clique; apoiadores usam capacidade 200 e
            eleitores, 500.
          </p>
        </div>
        {profile.role === 'admin' && (
          <Button onClick={onNew}>
            <Plus />
            Cadastrar grupo
          </Button>
        )}
      </div>
      {!groups.length ? (
        <div className="mt-7">
          <EmptyState
            title="Nenhum grupo cadastrado"
            description="Cadastre os links dos grupos antecipadamente ou aguarde o primeiro clique criar um lote pendente."
            action={
              profile.role === 'admin' ? 'Cadastrar primeiro grupo' : undefined
            }
            onAction={profile.role === 'admin' ? onNew : undefined}
          />
        </div>
      ) : (
        <section className="mt-7 grid gap-5 xl:grid-cols-[360px_1fr]">
          <div className="space-y-3">
            {ordered.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelected(g.id)}
                className={`w-full rounded-2xl border p-4 text-left ${group?.id === g.id ? 'border-primary bg-primary/5' : 'bg-card'}`}
              >
                <div className="flex justify-between gap-3">
                  <b className="text-sm">{g.name}</b>
                  <Badge variant="outline">{statusLabel(g)}</Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {g.memberCount}/{g.capacity} encaminhados · {g.clickCount}{' '}
                  cliques únicos
                </p>
                <Progress
                  className="mt-3"
                  value={(g.memberCount / g.capacity) * 100}
                />
              </button>
            ))}
          </div>
          {group && (
            <article className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-black">{group.name}</h2>
                <Badge variant="outline">{statusLabel(group)}</Badge>
              </div>
              <form
                onSubmit={(e) => saveLink(e, group)}
                className="mt-4 flex gap-2"
              >
                <Input
                  name="joinUrl"
                  type="url"
                  defaultValue={group.joinUrl || ''}
                  placeholder="https://chat.whatsapp.com/..."
                />
                <Button type="submit">Salvar link</Button>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">
                O link personalizado registra quem clicou e só então redireciona
                para este grupo. Cliques repetidos da mesma pessoa não ocupam
                outra vaga.
              </p>
              <div className="mt-6 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-3">Pessoa</th>
                      <th>Mensagem</th>
                      <th>Enquete</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((p) => {
                      const e = engagements.find(
                        (x) => x.id === `${group.id}_${p.id}`,
                      );
                      return (
                        <tr key={p.id} className="border-b">
                          <td className="py-3">
                            <b>{p.name}</b>
                            <p className="text-xs text-muted-foreground">
                              {p.displayId}
                            </p>
                          </td>
                          <td>
                            <select
                              value={e?.messageStatus || 'not_sent'}
                              onChange={(ev) =>
                                engagement(p, 'messageStatus', ev.target.value)
                              }
                              className="rounded-lg border bg-background p-2 text-xs"
                            >
                              <option value="not_sent">Não enviada</option>
                              <option value="sent">Enviada</option>
                              <option value="received">Recebida</option>
                              <option value="read">Visualizada</option>
                            </select>
                          </td>
                          <td>
                            <select
                              value={e?.pollStatus || 'not_sent'}
                              onChange={(ev) =>
                                engagement(p, 'pollStatus', ev.target.value)
                              }
                              className="rounded-lg border bg-background p-2 text-xs"
                            >
                              <option value="not_sent">Não enviada</option>
                              <option value="sent">Enviada</option>
                              <option value="answered">Respondida</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!members.length && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Nenhuma pessoa vinculada a este grupo.
                  </p>
                )}
              </div>
            </article>
          )}
        </section>
      )}
    </>
  );
}

export default function ProductionPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const route = location.pathname;
  const active = sectionFromPath(route) || 'Visão geral';
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dark, setDark] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [sources, setSources] = useState<CampaignSource[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [groups, setGroups] = useState<CampaignGroup[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [expenses, setExpenses] = useState<CampaignExpense[]>([]);
  const [fuelEntries, setFuelEntries] = useState<FuelEntry[]>([]);
  const [campaignVehicles, setCampaignVehicles] = useState<CampaignVehicle[]>([]);
  const [financeContractors, setFinanceContractors] = useState<FinanceContractor[]>([]);
  const [financeDuplicateReviews, setFinanceDuplicateReviews] = useState<FinanceDuplicateReview[]>([]);
  const [financeSettings, setFinanceSettings] = useState<FinanceSettings | undefined>();
  const [communityNotes, setCommunityNotes] = useState<CommunityNote[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [campaignSummary, setCampaignSummary] = useState<DashboardSummary | null>(null);
  const [campaignSummaryLoading, setCampaignSummaryLoading] = useState(false);
  const [personOpen, setPersonOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [mobilizaOpen, setMobilizaOpen] = useState(false);
  const [reconcilingChurches, setReconcilingChurches] = useState(false);
  const [churchReconciliationMessage, setChurchReconciliationMessage] = useState('');
  const [auditingContractLeaders, setAuditingContractLeaders] = useState(false);
  const [contractLeaderAuditMessage, setContractLeaderAuditMessage] = useState('');
  const [campaignMode, setCampaignMode] = useState<'source' | 'staff' | null>(
    null,
  );
  const initialMandateTenant = useRef('');
  useEffect(() => {
    document.documentElement.dataset.systemMode = isMandate(tenant) ? 'mandate' : 'campaign';
    return () => { delete document.documentElement.dataset.systemMode; };
  }, [tenant]);
  useEffect(() => {
    if (!profile) { initialMandateTenant.current = ''; return; }
    if (!tenant) return;
    if (isPublicAppPath(route)) return;
    const firstVisit = initialMandateTenant.current !== tenant.id;
    initialMandateTenant.current = tenant.id;
    const mandateFallback = profile.accessScope === 'territory_agenda' ? 'Mapa territorial' : 'Meu Resultado';
    const fallback = isMandate(tenant) ? mandateFallback : 'Visão geral';
    if ((firstVisit && isMandate(tenant) && active === 'Visão geral') || !sectionAvailableInMode(active, tenant)) {
      navigate(sectionRoutes[fallback], {replace:true});
    }
  }, [tenant, active, profile, navigate, route]);
  useEffect(() => {
    const saved = localStorage.getItem('gc-theme') || localStorage.getItem('ulissis-theme');
    const d = saved ? saved === 'dark' : false;
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    const stopAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        let snap = await getDoc(doc(db, 'users', u.uid));
        if (!snap.exists() && u.email === 'gabrielols381@gmail.com') {
          try {
            await httpsCallable(functions, 'bootstrapAdmin')({});
            snap = await getDoc(doc(db, 'users', u.uid));
          } catch {}
        }
        if (snap.exists()) {
          const nextProfile = { id: snap.id, ...snap.data() } as UserProfile;
          setProfile(nextProfile);
          const isPlatformAdmin =
            nextProfile.platformRole === 'platform_admin' ||
            u.email === 'gabrielols381@gmail.com';
          const basicSections = ['Visão geral', 'Apoiadores', 'Rede e jornada', 'Mapa territorial', 'Agenda', 'Grupos'];
          const adminSections = ['Propostas', 'Comunicação', 'Alertas', 'Notas e reembolsos', 'Emendas', 'Pesquisa legislativa', 'Líderes / campanha', 'Financeiro', 'Pagamentos', 'Resultado Eleições 2026', 'Meu Resultado', 'Estratégias', 'Conformidade', 'Configurações'];
          const territorySections = ['Visão geral', 'Apoiadores', 'Mapa territorial', 'Agenda'];
          const allowedSections = isPlatformAdmin
            ? ['Administração da plataforma']
            : nextProfile.accessScope === 'territory_agenda'
              ? territorySections
              : nextProfile.role === 'admin'
                ? [...basicSections, ...adminSections]
                : basicSections;
          const requestedSection = sectionFromPath(window.location.pathname);
          if (!isPublicAppPath(window.location.pathname)) {
            const fallbackSection = isPlatformAdmin
              ? 'Administração da plataforma'
              : 'Visão geral';
            const nextSection = requestedSection && allowedSections.includes(requestedSection) ? requestedSection : fallbackSection;
            if (!requestedSection || !allowedSections.includes(requestedSection)) {
              navigate(sectionRoutes[nextSection], {replace:true});
            }
          }
        }
        else setProfile(null);
      } else setProfile(null);
      setAuthReady(true);
    });
    return () => {
      stopAuth();
    };
  }, [navigate]);
  useEffect(() => {
    if (!profile) { setTenant(null); return; }
    const isPlatformAdmin =
      profile.platformRole === 'platform_admin' ||
      user?.email?.trim().toLocaleLowerCase('pt-BR') ===
        'gabrielols381@gmail.com';
    if (isPlatformAdmin) { setTenant(null); return; }
    const currentTenantId = tenantIdFor(profile);
    return onSnapshot(doc(db, 'tenants', currentTenantId), (snapshot) => setTenant(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) as Tenant : null));
  }, [profile, user?.email]);
  useEffect(() => {
    const resetAll = () => {
      setSources([]);setPeople([]);setGroups([]);setEngagements([]);setEvents([]);
      setExpenses([]);setFuelEntries([]);setCampaignVehicles([]);setFinanceContractors([]);
      setFinanceDuplicateReviews([]);setFinanceSettings(undefined);setCommunityNotes([]);setStaffUsers([]);
    };
    if (!profile) { resetAll(); return; }
    if (isPublicAppPath(route)) { resetAll(); return; }
    const isPlatformAdmin = profile.platformRole === 'platform_admin' || user?.email?.trim().toLocaleLowerCase('pt-BR') === 'gabrielols381@gmail.com';
    if (isPlatformAdmin) { resetAll(); return; }
    const currentTenantId = tenantIdFor(profile),scopes=dataScopesForSection(active);
    const tenantScoped = (name: string) => query(collection(db, name), where('tenantId', '==', currentTenantId));
    const unsub: (()=>void)[] = [];
    if(scopes.sources)unsub.push(
      onSnapshot(tenantScoped('sources'), (s) =>
        setSources(
          s.docs.map((d) => ({ id: d.id, ...d.data() }) as CampaignSource).filter((item) => profile.role !== 'leader' || item.rootLeaderId === profile.leaderId),
        ),
      ));
    else setSources([]);
    if(scopes.people)unsub.push(
      onSnapshot(tenantScoped('people'), (s) =>
        setPeople(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Person).filter((item) => profile.role !== 'leader' || item.rootLeaderId === profile.leaderId)),
      ));
    else setPeople([]);
    if(scopes.groups)unsub.push(
      onSnapshot(tenantScoped('groups'), (s) =>
        setGroups(s.docs.map((d) => ({ id: d.id, ...d.data() }) as CampaignGroup).filter((item) => profile.role !== 'leader' || item.rootLeaderId === profile.leaderId)),
      ));
    else setGroups([]);
    if(scopes.engagements)unsub.push(
      onSnapshot(tenantScoped('engagements'), (s) =>
        setEngagements(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Engagement).filter((item) => profile.role !== 'leader' || item.rootLeaderId === profile.leaderId)),
      ));
    else setEngagements([]);
    if(scopes.events)unsub.push(
      onSnapshot(tenantScoped('events'), (s) =>
        setEvents(
          s.docs.map((d) => ({ id: d.id, ...d.data() }) as CampaignEvent),
        ),
      ));
    else setEvents([]);
    if(scopes.communityNotes)unsub.push(
      onSnapshot(tenantScoped('communityNotes'), (s) =>
        setCommunityNotes(
          s.docs.map((d) => ({ id: d.id, ...d.data() }) as CommunityNote),
        ),
      ));
    else setCommunityNotes([]);
    if (profile.role === 'admin') {
      if(scopes.staffUsers)unsub.push(
        onSnapshot(query(collection(db, 'users'), where('tenantId', '==', currentTenantId)), (snapshot) =>
          setStaffUsers(
            snapshot.docs.map(
              (item) => ({ id: item.id, ...item.data() }) as UserProfile,
            ),
          ),
        ));
      else setStaffUsers([]);
      if(scopes.expenses)unsub.push(
        onSnapshot(tenantScoped('campaignExpenses'), (snapshot) =>
          setExpenses([...snapshot.docs].sort((a, b) => {
            const x = a.data(), y = b.data();
            return String(x.importReference || '').localeCompare(String(y.importReference || ''))
              || (Number(x.sourceRow) || Number.MAX_SAFE_INTEGER) - (Number(y.sourceRow) || Number.MAX_SAFE_INTEGER)
              || a.id.localeCompare(b.id);
          }).map((item) => ({ id: item.id, ...item.data() }) as CampaignExpense)),
        ));
      else setExpenses([]);
      if(scopes.financeDetails)unsub.push(
        onSnapshot(tenantScoped('fuelEntries'), (snapshot) =>
          setFuelEntries(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as FuelEntry)),
        ),
        onSnapshot(tenantScoped('campaignVehicles'), (snapshot) =>
          setCampaignVehicles(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as CampaignVehicle)),
        ),
        onSnapshot(tenantScoped('financeContractors'), (snapshot) =>
          setFinanceContractors(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as FinanceContractor)),
        ),
        onSnapshot(tenantScoped('financeDuplicateReviews'), (snapshot) =>
          setFinanceDuplicateReviews(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as FinanceDuplicateReview).filter((item) => item.status === 'pending')),
        ),
        onSnapshot(doc(db, 'financeSettings', `${currentTenantId}--current`), (snapshot) =>
          setFinanceSettings(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() }) as FinanceSettings : undefined),
        ));
      else {setFuelEntries([]);setCampaignVehicles([]);setFinanceContractors([]);setFinanceDuplicateReviews([]);setFinanceSettings(undefined);}
    } else {setStaffUsers([]);setExpenses([]);setFuelEntries([]);setCampaignVehicles([]);setFinanceContractors([]);setFinanceDuplicateReviews([]);setFinanceSettings(undefined);}
    return () => { unsub.forEach((fn) => fn()); };
  }, [profile, user?.email, active, route]);
  useEffect(() => {
    if (!profile || profile.role !== 'leader') {
      setCampaignSummary(null);
      setCampaignSummaryLoading(false);
      return;
    }
    if (active !== 'Visão geral') return;
    let activeRequest = true;
    const loadSummary = () => {
      setCampaignSummaryLoading(true);
      httpsCallable<{ action: string }, DashboardSummary>(functions, 'createPerson')({ action: 'getCampaignDashboardSummary' })
        .then((response) => { if (activeRequest) setCampaignSummary(response.data); })
        .catch(() => { if (activeRequest) setCampaignSummary(null); })
        .finally(() => { if (activeRequest) setCampaignSummaryLoading(false); });
    };
    loadSummary();
    const timer = window.setInterval(loadSummary, 60_000);
    return () => { activeRequest = false; window.clearInterval(timer); };
  }, [profile?.id, profile?.role, active]);
  if (route === '/politica-de-privacidade' || route === '/politica-de-privacidade/')
    return <Suspense fallback={<LoadingScreen />}><PrivacyPolicyPage /></Suspense>;
  if (route === '/exclusao-de-dados' || route === '/exclusao-de-dados/')
    return <Suspense fallback={<LoadingScreen />}><DataDeletionPage /></Suspense>;
  if (route.startsWith('/a/'))
    return <PublicInvite slug={decodeURIComponent(route.slice(3))} />;
  if (route.startsWith('/grupo/')) {
    const parts = route.split('/');
    return <GroupRedirect personId={parts[2] || ''} token={parts[3] || ''} />;
  }
  if (route === '/completar' || route === '/completar/')
    return <SharedSupporterCompletionPage tenantId={typeof window === 'undefined' ? 'ulissis-lima-2026' : new URLSearchParams(window.location.search).get('tenant') || 'ulissis-lima-2026'} />;
  if (route.startsWith('/completar/')) {
    const parts = route.split('/');
    return <SupporterCompletionPage personId={parts[2] || ''} token={parts[3] || ''} />;
  }
  if (!authReady) return <LoadingScreen />;
  if (!user || !profile) return <LoginPage />;
  const admin = profile.role === 'admin';
  const masterAdmin = admin && user.email?.trim().toLocaleLowerCase('pt-BR') === 'gabrielols381@gmail.com';
  const platformAdmin = admin && (profile.platformRole === 'platform_admin' || masterAdmin);
  const currentTenantId = tenantIdFor(profile);
  const leandroMusicAccess = hasLeandroMusicAccess(profile);
  const territoryAgendaOnly = profile.accessScope === 'territory_agenda';
  const mandate = isMandate(tenant);
  const allNav = platformAdmin ? [
    ['Administração da plataforma', UserCog],
  ] as [string, any][] : territoryAgendaOnly ? [
    ['Visão geral', CircleGauge],
    ['Apoiadores', UsersRound],
    ['Mapa territorial', MapPinned],
    ['Agenda', CalendarDays],
  ] as [string, any][] : [
    ['Visão geral', CircleGauge],
    ['Apoiadores', UsersRound],
    ['Rede e jornada', Network],
    ['Mapa territorial', MapPinned],
    ...(admin ? [['Líderes / campanha', Crown]] : []),
    ['Agenda', CalendarDays],
    ['Grupos', MessageCircle],
    ...(admin ? [['Financeiro', Banknote], ['Pagamentos', Banknote]] : []),
    ...(admin ? [['Emendas', Banknote], ['Pesquisa legislativa', Lightbulb]] : []),
    ...(admin && mandate ? [['Alertas', Bell], ['Notas e reembolsos', Banknote], ['Propostas', Lightbulb], ['Comunicação', Lightbulb]] : []),
    ...(admin ? [['Resultado Eleições 2026', BarChart3], ['Meu Resultado', Vote], ['Estratégias', Lightbulb]] : []),
    ...(admin ? [['Conformidade', ShieldCheck]] : []),
    ...(admin ? [['Configurações', Settings2]] : []),
  ] as [string, any][];
  const nav = allNav.filter(([label]) => sectionAvailableInMode(label, tenant));
  if (mandate && !territoryAgendaOnly && !platformAdmin && !nav.some(([label]) => label === 'Meu Resultado')) {
    nav.unshift(['Meu Resultado', Vote]);
  }
  if (mandate) {
    const mandateIcons: Record<string, typeof Vote> = {
      'Meu Resultado': Vote,
      'Mapa territorial': MapPinned,
      Agenda: CalendarDays,
      Financeiro: Banknote,
      Pagamentos: CircleDollarSign,
      Emendas: HandCoins,
      'Pesquisa legislativa': Search,
      'Notas e reembolsos': ReceiptText,
      Propostas: ClipboardCheck,
      Comunicação: Megaphone,
      Alertas: Bell,
      'Resultado Eleições 2026': BarChart3,
      Estratégias: Lightbulb,
      Conformidade: ShieldCheck,
      Configurações: Settings2,
    };
    nav.forEach((item) => { item[1] = mandateIcons[item[0]] || item[1]; });
  }
  if (mandate) nav.sort((a,b) => Number(b[0] === 'Meu Resultado') - Number(a[0] === 'Meu Resultado'));
  const overviewPeople = profile.role === 'leader'
    ? people.filter((person) => person.rootLeaderId === profile.leaderId)
    : people;
  const overviewSources = profile.role === 'leader'
    ? sources.filter((source) => source.rootLeaderId === profile.leaderId)
    : sources;
  function toggle() {
    const n = !dark;
    setDark(n);
    document.documentElement.classList.toggle('dark', n);
    localStorage.setItem('gc-theme', n ? 'dark' : 'light');
  }
  async function reconcileChurches() {
    setReconcilingChurches(true);
    setChurchReconciliationMessage('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: 'applyRosterChurchReconciliation',
      });
      setChurchReconciliationMessage(
        `${response.data.updatedPeople} cadastro(s) revisado(s). Os vínculos seguros foram atualizados.`,
      );
    } catch (error: any) {
      setChurchReconciliationMessage(
        error?.message || 'Não foi possível revisar os vínculos agora.',
      );
    } finally {
      setReconcilingChurches(false);
    }
  }
  async function applyContractLeaderAudit() {
    setAuditingContractLeaders(true);
    setContractLeaderAuditMessage('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({ action: 'applyContractLeaderLinks' });
      const result = response.data;
      setContractLeaderAuditMessage(
        `${result.peopleFound} contratado(s) conferido(s): ${result.corrected} vínculo(s) corrigido(s) e ${result.alreadyCorrect} já estavam corretos.${result.missingPeople.length ? ` Não encontrado(s) com segurança: ${result.missingPeople.join(', ')}.` : ''}${result.conflicts.length ? ` Conferência manual: ${result.conflicts.map((item: any) => item.name).join(', ')}.` : ''}`,
      );
    } catch (error: any) {
      setContractLeaderAuditMessage(error?.message || 'Não foi possível auditar os vínculos agora.');
    } finally {
      setAuditingContractLeaders(false);
    }
  }
  let content: React.ReactNode;
  if (platformAdmin)
    content = <PlatformAdminView />;
  else if (mandate && (active === 'Visão geral' || !sectionAvailableInMode(active, tenant)))
    content = null;
  else if (active === 'Visão geral')
    content = (
      <Dashboard
        people={overviewPeople}
        sources={overviewSources}
        groups={groups}
        profile={profile}
        canCreate={!territoryAgendaOnly}
        onNew={() => setPersonOpen(true)}
        campaignSummary={profile.role === 'leader' ? campaignSummary : null}
        summaryLoading={profile.role === 'leader' && campaignSummaryLoading}
      />
    );
  else if (active === 'Apoiadores')
    content = <PeopleView people={people} onNew={() => setPersonOpen(true)} canManage={admin} tenantId={currentTenantId} />;
  else if (active === 'Rede e jornada')
    content = (
      <>
        <div>
          <p className="eyebrow">Rede por indicação e origem</p>
          <h1 className="mt-2 text-3xl font-black">Rede da campanha</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Árvore radial com Ulissis no centro e uma hélice equilibrada para cada liderança. Use o zoom para revelar os níveis mais profundos.
          </p>
        </div>
        <div className="mt-7">
          {sources.length || (admin && staffUsers.length) ? (
            <RadialCampaignTree sources={sources} people={people} />
          ) : (
            <EmptyState
              title="A árvore ainda está vazia"
              description="Crie uma origem em Líderes / campanha para iniciar as ramificações."
            />
          )}
        </div>
      </>
    );
  else if (active === 'Mapa territorial' && mandate) content = <Suspense fallback={<p role="status">Carregando mapa territorial…</p>}><MandateTerritory /></Suspense>;
  else if (active === 'Mapa territorial')
    content = (
      <TerritoryMapView
        people={people}
        sources={sources}
        staff={staffUsers}
        notes={communityNotes}
        canManage={admin || profile.role === 'leader' || profile.accessScope === 'territory_agenda'}
      />
    );
  else if (active === 'Líderes / campanha')
    content = (
      <SourcesView
        sources={sources}
        people={people}
        staff={staffUsers}
        canManagePeople={admin}
        onSource={() => setCampaignMode('source')}
        onStaff={() => setCampaignMode('staff')}
        onImport={() => setMobilizaOpen(true)}
      />
    );
  else if (active === 'Agenda' && mandate) content = <Suspense fallback={<p role="status">Carregando agenda…</p>}><MandateAgenda events={events} canCreate={admin || leandroMusicAccess} tenantId={currentTenantId} /></Suspense>;
  else if (active === 'Agenda')
    content = (
      <AgendaView
        mandate={mandate}
        events={events}
        canCreate={admin || leandroMusicAccess}
        tenantId={currentTenantId}
      />
    );
  else if (active === 'Grupos')
    content = (
      <GroupsView
        groups={groups}
        people={people}
        engagements={engagements}
        profile={profile}
        onNew={() => setGroupOpen(true)}
      />
    );
  else if (active === 'Pagamentos')
    content = <BbPixSandboxView key={currentTenantId} tenantId={currentTenantId} expenses={expenses} />;
  else if (active === 'Financeiro')
    content = (
      <FinanceView
        expenses={expenses}
        fuelEntries={fuelEntries}
        vehicles={campaignVehicles}
        contractors={financeContractors}
        duplicateReviews={financeDuplicateReviews}
        settings={financeSettings}
        profile={profile}
        tenantId={currentTenantId}
      />
    );
  else if (active === 'Notas e reembolsos' && admin && mandate)
    content = <ReimbursementsView key={currentTenantId} tenantId={currentTenantId} clientName={tenant?.parliamentarian?.name || tenant?.clientName || ''} />;
  else if (active === 'Pesquisa legislativa' && admin)
    content = <LegislativeResearchView key={currentTenantId} tenantId={currentTenantId} />;
  else if (active === 'Propostas' && admin && mandate) content = <MandateProposals />;
  else if (active === 'Comunicação' && admin && mandate) content = <MandateCommunication key={`${user?.uid}:${currentTenantId}`} tenantId={currentTenantId} name={tenant?.parliamentarian?.name || ''} />;
  else if (active === 'Alertas' && admin && mandate) content = <AlertCenter key={`${user?.uid}:${currentTenantId}`} tenantId={currentTenantId} userId={user?.uid||''} />;
  else if (active === 'Emendas' && admin && ['/emendas/alertas-emendas','/emendas/alertas-programas'].includes(route.replace(/\/$/,'')))
    content = <AmendmentsAlertsPage key={`${user?.uid}:${currentTenantId}:${route}`} tenantId={currentTenantId} cacheUserId={user?.uid} kind={route.replace(/\/$/,'').endsWith('alertas-programas')?'programs':'amendments'} />;
  else if (active === 'Emendas' && admin && route.replace(/\/$/,'')==='/emendas/beneficiarios')
    content = <AmendmentsBeneficiariesPage key={currentTenantId} tenantId={currentTenantId}/>;
  else if (active === 'Emendas' && admin && route.replace(/\/$/,'')==='/emendas/acompanhamento')
    content = <AmendmentsTrackingPage key={currentTenantId} tenantId={currentTenantId}/>;
  else if (active === 'Emendas' && admin && route.replace(/\/$/,'')==='/emendas/programas')
    content = <AmendmentsAlertsPage key={`${user?.uid}:${currentTenantId}:programs`} tenantId={currentTenantId} cacheUserId={user?.uid} kind="programs" programView="programs" embedded/>;
  else if (active === 'Emendas' && admin)
    content = tenant?.clientName ? <AmendmentsView key={currentTenantId} tenantId={currentTenantId} defaultName={tenant.parliamentarian?.name || tenant.clientName} defaultAuthorCode={tenant.parliamentarian?.budgetAuthorCode || ''} cacheUserId={user?.uid} /> : <p>Carregando cliente…</p>;
  else if (active === 'Resultado Eleições 2026')
    content = <ElectionResultsView key="general-election-results" mandate={mandate} />;
  else if (active === 'Meu Resultado') {
    const campaignCost = expenses.filter((item) => item.status !== 'canceled').reduce((sum, item) => sum + Number(item.totalValue || 0), 0);
    const isUlissisTenant = currentTenantId === 'ulissis-lima-2026' || tenant?.email?.trim().toLowerCase() === 'ulissislima2026@gmail.com';
    content = <><ElectionResultsView mandate={mandate} key={`my-election-result-${tenant?.id || currentTenantId}-${tenant?.tseOfficeCode || ''}-${tenant?.tseCandidateNumber || ''}`} candidateOfficeLabel={currentTenantId === "celina-leao-2026" ? "Governadora do Distrito Federal" : undefined} candidateName={tenant?.clientName || (isUlissisTenant ? 'Ulissis Lima' : '')} initialOfficeCode={tenant?.tseOfficeCode || (isUlissisTenant ? '6' : '')} initialUf={tenant?.tseUf || (isUlissisTenant ? 'df' : '')} initialCandidateSequence={tenant?.tseCandidateSequence} initialCandidateNumber={tenant?.tseCandidateNumber || (isUlissisTenant ? '2211' : '')} title="Meu Resultado" description={mandate ? "Seu desempenho nas urnas, com votos por Região Administrativa no DF e por município nos demais estados." : "Votos do candidato vinculado a esta campanha, distribuídos por Região Administrativa no DF ou por cidade nos demais estados."} campaignCost={campaignCost} personalized /><InstagramAnalyticsSettings mode="analytics" /></>;
  }
  else if (active === 'Estratégias')
    content = <StrategyView />;
  else if (active === 'Conformidade' && admin)
    content = <ComplianceView />;
  else
    content = (
      <>
        <div>
          <p className="eyebrow">Administração</p>
          <h1 className="mt-2 text-3xl font-black">Configurações</h1>
        </div>
        <section className="mt-7 grid gap-4 md:grid-cols-2">
          <article className="mandate-surface rounded-2xl border bg-card p-5">
            <UserCog className="text-primary" />
            <h2 className="mt-4 font-black">Acessos</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {mandate ? 'Gerencie os acessos da equipe do gabinete.' : 'Cadastre líderes e administradores com permissões separadas.'}
            </p>
            <Button className="mt-4" onClick={() => setCampaignMode('staff')}>
              Gerenciar acessos
            </Button>
          </article>
          <article className="mandate-surface rounded-2xl border bg-card p-5">
            <ShieldCheck className="text-primary" />
            <h2 className="mt-4 font-black">Segurança</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {mandate ? 'O painel é restrito aos usuários autorizados do gabinete.' : 'Apoiadores e eleitores não possuem acesso ao painel.'}
            </p>
          </article>
          {!mandate && <><article className="rounded-2xl border bg-card p-5">
            <MapPinned className="text-primary" />
            <h2 className="mt-4 font-black">Vínculos territoriais</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Confere a planilha e os contratos com o cadastro oficial de paróquias e capelas.
            </p>
            <Button className="mt-4" onClick={reconcileChurches} disabled={reconcilingChurches}>
              {reconcilingChurches && <LoaderCircle className="animate-spin" />}
              Revisar vínculos agora
            </Button>
            {churchReconciliationMessage && (
              <p className="mt-3 text-sm text-muted-foreground">{churchReconciliationMessage}</p>
            )}
          </article>
          <article className="rounded-2xl border bg-card p-5">
            <Network className="text-primary" />
            <h2 className="mt-4 font-black">Líderes dos contratos</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Confere o campo líder dos contratos concluídos e corrige vínculos divergentes com correspondência segura de nome e telefone.
            </p>
            <Button className="mt-4" onClick={applyContractLeaderAudit} disabled={auditingContractLeaders}>
              {auditingContractLeaders && <LoaderCircle className="animate-spin" />}
              Auditar vínculos dos contratos
            </Button>
            {contractLeaderAuditMessage && <p className="mt-3 text-sm text-muted-foreground">{contractLeaderAuditMessage}</p>}
          </article>
          </>}
        </section>
        <BbBankSettings key={currentTenantId} tenantId={currentTenantId} />
        <WhatsAppAssistantSettings key={`assistant-${currentTenantId}`} tenantId={currentTenantId} />
        <InstagramAnalyticsSettings mode="connection" />
      </>
    );
  if (tenant?.status === 'paused' && !platformAdmin) return <div className="grid min-h-screen place-items-center bg-background p-6 text-foreground"><div className="max-w-lg rounded-3xl border bg-card p-8 text-center"><PauseCircle className="mx-auto size-10 text-amber-500" /><h1 className="mt-4 text-2xl font-black">Acesso temporariamente pausado</h1><p className="mt-2 text-sm text-muted-foreground">Entre em contato com a administração da plataforma para regularizar o acesso.</p><Button className="mt-6" variant="outline" onClick={() => signOut(auth)}>Sair</Button></div></div>;
  return (
    <div className={`min-h-screen bg-background text-foreground ${mandate ? 'mandate-shell' : ''}`}>
      <NewPersonDialog
        open={personOpen}
        onClose={() => setPersonOpen(false)}
        sources={sources}
        people={people}
      />
      <GroupDialog
        open={groupOpen}
        onClose={() => setGroupOpen(false)}
        sources={sources}
      />
      {mobilizaOpen&&<Suspense fallback={null}><MobilizaImportDialog
        open
        onClose={() => setMobilizaOpen(false)}
      /></Suspense>}
      {campaignMode && (
        <CampaignDialog
          open
          mode={campaignMode}
          tenantId={currentTenantId}
          onClose={() => setCampaignMode(null)}
        />
      )}{' '}
      {mobile && (
        <button
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        className={`campaign-sidebar fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-sidebar-border bg-sidebar p-4 transition-transform lg:translate-x-0 ${mandate ? 'mandate-sidebar' : ''} ${mobile ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex items-center gap-3 p-2">
          <MandatoPrimeMark compact />
          <div className={mandate ? 'mandate-sidebar-copy' : ''}>
            <p className="font-black">Mandato Prime</p>
            {!platformAdmin && <p className="text-xs font-semibold">{mandate ? tenant?.clientName : tenant?.branding?.displayName}</p>}
            <p className="text-xs text-muted-foreground">{platformAdmin ? 'Administração da plataforma' : mandate ? 'Gestão de mandato' : tenant?.branding?.electionLabel || 'Operação 2026'}</p>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            className="ml-auto lg:hidden"
            onClick={() => setMobile(false)}
          >
            <X />
          </Button>
        </div>
        <nav className="mt-6 space-y-1">
          {nav.map(([label, Icon]) => label === 'Emendas' ? <AmendmentsNavigation key={currentTenantId} tenantId={currentTenantId} userId={user?.uid} active={active==='Emendas'} onNavigate={()=>setMobile(false)}/> : (
            <button
              key={label}
              onClick={() => {
                const nextPath = sectionRoutes[label] || '/';
                navigate(nextPath);
                setMobile(false);
              }}
              aria-label={label}
              title={mandate ? label : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${active === label ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent'}`}
            >
              <Icon className="size-[18px] shrink-0" />
              <span className={mandate ? 'mandate-sidebar-label' : ''}>{label}</span>
            </button>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl border border-sidebar-border p-3">
          <div className="flex items-center gap-3">
            <Avatar>
              <AvatarFallback>{initials(profile.name)}</AvatarFallback>
            </Avatar>
            <div className={`min-w-0 ${mandate ? 'mandate-sidebar-account-copy' : ''}`}>
              <p className="truncate text-sm font-bold">{profile.name}</p>
              <p className="text-xs text-muted-foreground">
                {profile.role === 'admin' ? 'Administrador' : 'Líder'}
              </p>
            </div>
            <Button
              size="icon-sm"
              variant="ghost"
              className={`ml-auto ${mandate ? 'mandate-sidebar-exit' : ''}`}
              onClick={() => signOut(auth)}
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>
      <main className={`min-h-screen ${mandate ? 'lg:pl-[72px]' : 'lg:pl-[272px]'}`}>
        <header className={`sticky top-0 z-20 flex h-[72px] items-center border-b px-4 backdrop-blur-xl sm:px-7 ${active === 'Emendas' ? 'amendments-shell-header' : 'bg-background/88'}`}>
          <Button
            className="lg:hidden"
            size="icon"
            variant="outline"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </Button>
          <Badge variant="outline" className="ml-auto">
            <span className="mr-2 size-2 rounded-full bg-emerald-500" />
            Dados Firebase
          </Badge>
          {admin&&!territoryAgendaOnly&&<AmendmentNotificationButton tenantId={currentTenantId} userId={user?.uid} onOpen={target=>navigate(target?`/alertas?origem=${target.source}&alerta=${encodeURIComponent(target.id)}`:'/alertas')}/>}
          <Button
            className="ml-2"
            size="icon"
            variant="outline"
            onClick={toggle}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
        </header>
        <div className={active==='Emendas'&&!route.includes('alertas-programas')?'mx-auto max-w-[1640px]':'mx-auto max-w-[1480px] px-4 py-8 sm:px-7 lg:px-9'}>
          <Suspense key={route} fallback={<div className="grid min-h-64 place-items-center" role="status"><LoaderCircle className="size-8 animate-spin text-primary"/><span className="sr-only">Carregando área…</span></div>}>
            {content}
            {active==='Emendas'&&admin&&<AmendmentsBeneficiaryModal key={currentTenantId} tenantId={currentTenantId}/>}
          </Suspense>
        </div>
      </main>
    </div>
  );
}
