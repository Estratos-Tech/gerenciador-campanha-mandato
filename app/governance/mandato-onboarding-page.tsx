import { recordVerificationAttempt } from '@/lib/email-verification-diagnostics';
import { EmailVerificationStatus } from '@/components/prime/email-verification-status';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createUserWithEmailAndPassword, onAuthStateChanged, reload, sendEmailVerification, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { ArrowRight, BadgeCheck, Building2, CalendarDays, Check, CircleAlert, LoaderCircle, LogOut, PlugZap, ShieldCheck } from 'lucide-react';
import { AuthTemplate } from '@/components/prime/auth-template';
import '@/components/prime/mandato-onboarding.css';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { auth, functions } from '@/lib/firebase';
import { ensureAppCheck } from '@/lib/firebase-app-check';
import { invitationRecipient, resolveInvitationFunction } from '@/lib/mandato-invitation-flow.mjs';
import { useNavigate } from 'react-router-dom';

type Requirement = { code: string; status: 'ready' | 'pending' };
type OnboardingState = {
  tenantId: string;
  status: 'onboarding' | 'active';
  revision: number;
  step: string;
  data: { identity: { source: 'camara' | 'senado'; id: string; name: string; uf: string } | null; baseYear: number | null; sourceMode: 'public' | 'authenticated' | null };
  requirements: Requirement[];
};
type Receipt = { version: 1; operationId: string; status: 'completed'; resourceId: string; revision: number; tenantStatus?: string };

const reasonText: Record<string, string> = {
  ACTION_FORBIDDEN: 'Este convite não está vinculado a esta conta ou você não tem acesso a esta implantação.',
  INVITATION_IDENTITY_MISMATCH: 'Entre com o endereço de e-mail que recebeu o convite.',
  INVITATION_UNAVAILABLE: 'Este convite expirou, foi revogado ou já foi utilizado. Abra o link mais recente emitido pelo superadmin.',
  INVITATION_RESPONSE_INVALID: 'A consulta retornou uma resposta incompatível. Atualize a página e consulte o convite novamente.',
  IDENTITY_ALREADY_BOUND: 'Esta conta já está vinculada a outro gabinete.',
  ONBOARDING_INCOMPLETE: 'A equipe de implantação ainda precisa concluir uma etapa administrativa.',
  REVISION_CONFLICT: 'As informações mudaram em outra sessão. Atualizei o estado; revise antes de salvar novamente.',
  TENANT_UNAVAILABLE: 'Este gabinete não está disponível para configuração.',
  POLICY_UNAVAILABLE: 'O serviço de onboarding não está habilitado neste ambiente.',
  DEPENDENCY_UNAVAILABLE: 'O serviço está indisponível no momento. Tente novamente em instantes.',
  APP_CHECK_FAILED: 'Não foi possível validar a segurança desta sessão. Atualize a página e tente novamente.',
};

function errorMessage(error: unknown) {
  const value = error as { code?: string; details?: { reason?: string } };
  const reason = value?.details?.reason;
  if (reason && reasonText[reason]) return reasonText[reason];
  switch (value?.code) {
    case 'auth/email-already-in-use':
      return 'Esta conta já existe. O formulário mudou para login: informe sua senha atual e clique em “Entrar e continuar” para aceitar o convite. Se o aceite retornar outro erro, ele indicará se o vínculo anterior está elegível para reutilização.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'A senha não atende à política de segurança. Use pelo menos 8 caracteres e confira as exigências do Firebase.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Não foi possível entrar com esse e-mail e senha. Confira os dados ou crie sua senha se ainda não tiver conta.';
    case 'auth/too-many-requests':
      return 'O Firebase limitou temporariamente os envios. Aguarde alguns minutos antes de tentar novamente.';
    case 'auth/network-request-failed':
      return 'Não foi possível conectar ao Firebase para solicitar o e-mail. Confira a conexão e tente novamente.';
    case 'auth/invalid-email':
      return 'O endereço de e-mail desta conta é inválido. Saia e entre com a conta convidada correta.';
    case 'auth/user-disabled':
      return 'Esta conta está desativada no Firebase Authentication. Peça à equipe responsável para verificar o acesso.';
    case 'auth/operation-not-allowed':
      return 'O envio de verificação por e-mail não está habilitado neste projeto Firebase.';
  }
  if (value?.code?.includes('unauthenticated')) return 'Entre para continuar o onboarding.';
  return 'Não foi possível concluir esta etapa. Confira sua conexão e tente novamente.';
}

function activationToken() {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.hash.slice(1)).get('convite') || '';
}

function operationId() {
  return crypto.randomUUID();
}

export function MandatoOnboardingPage() {
  const navigate = useNavigate();
  const [creatingAccount, setCreatingAccount] = useState(() => Boolean(activationToken()));
  const [enteredEmail, setEnteredEmail] = useState('');
  const [invitedEmail, setInvitedEmail] = useState('');
  const [invitationFamily, setInvitationFamily] = useState<'c10' | 'legacy'>('c10');
  const [invitationIssue, setInvitationIssue] = useState('');
  const [recipientMissing, setRecipientMissing] = useState(false);
  const [inspectionRetry, setInspectionRetry] = useState(0);
  const [invitationChecking, setInvitationChecking] = useState(() => Boolean(activationToken()));
  const [acceptedTenantStatus, setAcceptedTenantStatus] = useState<string | null>(null);
  const [deploymentAccepted, setDeploymentAccepted] = useState(false);
  const accepting = useRef<{ uid: string; token: string; id: string; endpoint: string } | null>(null);
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authRefresh, setAuthRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<OnboardingState | null>(null);
  const [baseYear, setBaseYear] = useState(String(new Date().getFullYear()));
  const [sourceMode, setSourceMode] = useState<'public' | 'authenticated'>('public');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pendingOperation = useRef<{ key: string; id: string } | null>(null);
  const token = activationToken();
  const linkEmail = new URLSearchParams(window.location.hash.slice(1)).get('email') || '';

  useEffect(() => onAuthStateChanged(auth, next => setUser(next)), []);

  async function invitationEndpoint() {
    ensureAppCheck();
    return resolveInvitationFunction(async (endpoint: string) => {
      const result = await httpsCallable<Record<string, unknown>, {state: string; recipient?: string | null}>(functions, endpoint)({version:1, action:'inspect', token, ...(endpoint === 'mandatoDeploymentActivation' && linkEmail ? { recipient: linkEmail } : {})});
      if (result.data.state === 'available') {
        const recipient = endpoint === 'mandatoDeploymentActivation' ? invitationRecipient(result.data) : null;
        setInvitationFamily(endpoint === 'mandatoDeploymentActivation' ? 'c10' : 'legacy');
        setRecipientMissing(endpoint === 'mandatoDeploymentActivation' && recipient === null);
        setInvitedEmail(recipient ?? '');
      }
      return result.data;
    });
  }

  useEffect(() => {
    if (!token) return;
    let live = true;
    setInvitationChecking(true);
    setInvitationIssue('');
    setRecipientMissing(false);
    setInvitedEmail('');
    void invitationEndpoint().catch(value => { if (live) setInvitationIssue(errorMessage(value)); })
      .finally(() => { if (live) setInvitationChecking(false); });
    return () => { live = false; };
    // The fragment is the only input to the invitation inspection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, linkEmail, inspectionRetry]);

  async function readState() {
    const response = await httpsCallable<Record<string, unknown>, OnboardingState>(functions, 'mandatoOnboarding')({ version: 1, action: 'get' });
    const value = response.data;
    if (!value || value.tenantId.length < 1 || !Number.isSafeInteger(value.revision) || !Array.isArray(value.requirements))
      throw new Error('Resposta de onboarding inválida.');
    setState(value);
    setBaseYear(String(value.data.baseYear ?? new Date().getFullYear()));
    setSourceMode(value.data.sourceMode ?? 'public');
    return value;
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      setNotice('');
      setState(null);
      if (!user) { setLoading(false); return; }
      if (!user.emailVerified) { setLoading(false); return; }
      if (deploymentAccepted) { setLoading(false); return; }
      try {
        ensureAppCheck();
        if (token) {
          const previous = accepting.current;
          const endpoint = previous?.uid === user.uid && previous.token === token
            ? previous.endpoint : await invitationEndpoint();
          if (cancelled) return;
          const operation = previous?.uid === user.uid && previous.token === token ? previous
            : { uid: user.uid, token, endpoint, id: operationId() };
          accepting.current = operation;
          const acceptance = await httpsCallable<Record<string, unknown>, Receipt>(functions, endpoint)({
            version: 1, action: 'accept', operationId: operation.id, token,
          });
          if (cancelled) return;
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
          if (endpoint === 'mandatoDeploymentActivation') {
            setAcceptedTenantStatus(acceptance.data.tenantStatus ?? null);
            setDeploymentAccepted(true);
            return;
          }
        }
        await readState();
      } catch (value) {
        if (!cancelled) setError(errorMessage(value));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
    // readState closes over state setters only; the invitation token is read from the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, user?.emailVerified, authRefresh, deploymentAccepted]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || invitationChecking || invitationIssue || (token && invitationFamily === 'c10' && !invitedEmail)) return;
    const form = new FormData(event.currentTarget);
    const email = token && invitationFamily === 'c10' ? invitedEmail : String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    if (creatingAccount && password !== String(form.get('confirmPassword') || '')) {
      setError('As senhas não coincidem. Confira a confirmação.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      if (creatingAccount) {
        if (!token) throw Object.assign(new Error(), { details: { reason: 'INVITATION_UNAVAILABLE' } });
        await invitationEndpoint();
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        await sendVerification(credential.user);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (value) {
      if (creatingAccount && (value as {code?:string})?.code === 'auth/email-already-in-use') setCreatingAccount(false);
      setError(errorMessage(value));
    }
    finally { setBusy(false); }
  }

  async function resendVerification() {
    if (!user || busy) return;
    await sendVerification(user);
  }

  async function sendVerification(target: User) {
    const attempt = { id: crypto.randomUUID(), startedAt: new Date().toISOString() };
    const started = performance.now();
    recordVerificationAttempt({ ...attempt, status: 'requesting' });
    setBusy(true); setError(''); setNotice('');
    try { await sendEmailVerification(target); recordVerificationAttempt({ ...attempt, status: 'accepted', durationMs: Math.round(performance.now() - started) }); setNotice(`O Firebase aceitou a solicitação de verificação para ${target.email || 'esta conta'}. Isso confirma o pedido, mas não a entrega na caixa postal.`); }
    catch (value) {
      const rawCode = (value as { code?: string })?.code;
      const code = typeof rawCode === 'string' && /^auth\/[a-z-]+$/.test(rawCode) ? rawCode : undefined;
      recordVerificationAttempt({ ...attempt, status: 'failed', durationMs: Math.round(performance.now() - started), ...(code ? { code } : {}) });
      setError(`${errorMessage(value)}${code?.startsWith('auth/') ? ` (${code})` : ''}`);
    }
    finally { setBusy(false); }
  }

  async function refreshVerification() {
    if (!user) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await reload(user);
      await user.getIdToken(true);
      setUser(auth.currentUser);
      setAuthRefresh(value => value + 1);
      if (auth.currentUser?.emailVerified) setNotice('E-mail verificado. Continuando o onboarding…');
      else setNotice('A verificação ainda não foi confirmada. Abra o link enviado ao seu e-mail e tente novamente.');
    } catch (value) { setError(errorMessage(value)); }
    finally { setBusy(false); }
  }

  async function save(step: 'exercise' | 'integration') {
    if (!state || busy) return;
    const data = step === 'exercise' ? { baseYear: Number(baseYear) } : { sourceMode };
    const key = `${step}:${JSON.stringify(data)}:${state.revision}`;
    const id = pendingOperation.current?.key === key ? pendingOperation.current.id : operationId();
    pendingOperation.current = { key, id };
    setBusy(true); setError(''); setNotice('');
    try {
      await httpsCallable<Record<string, unknown>, Receipt>(functions, 'mandatoOnboarding')({
        version: 1, action: 'save', operationId: id, expectedRevision: state.revision, step, data,
      });
      pendingOperation.current = null;
      await readState();
      setNotice('Etapa salva.');
    } catch (value) {
      setError(errorMessage(value));
      // Preserve the operation ID on uncertain outcomes so a retry is idempotent.
    } finally { setBusy(false); }
  }

  async function complete() {
    if (!state || busy) return;
    const key = `complete:${state.revision}`;
    const id = pendingOperation.current?.key === key ? pendingOperation.current.id : operationId();
    pendingOperation.current = { key, id };
    setBusy(true); setError(''); setNotice('');
    try {
      await httpsCallable<Record<string, unknown>, Receipt>(functions, 'mandatoOnboarding')({
        version: 1, action: 'complete', operationId: id, expectedRevision: state.revision,
      });
      pendingOperation.current = null;
      await readState();
      setNotice('Onboarding concluído. O gabinete está ativo.');
    } catch (value) {
      setError(errorMessage(value));
      try { await readState(); } catch { /* Keep the explicit failure and current state. */ }
    } finally { setBusy(false); }
  }

  const ready = Boolean(state?.requirements.every(item => item.status === 'ready'));
  const steps = [
    { code: 'official_identity', title: 'Identidade parlamentar', icon: Building2 },
    { code: 'exercise', title: 'Exercício', icon: CalendarDays },
    { code: 'integration_preferences', title: 'Integrações', icon: PlugZap },
    { code: 'initial_manager', title: 'Gestor inicial', icon: ShieldCheck },
  ];

  return <AuthTemplate homeUrl="/">
    <section className="mp-auth-card mp-onboarding-card" aria-labelledby="mp-onboarding-title" aria-busy={loading || busy}>
      <div className="mp-card-symbol" aria-hidden="true"><Building2 /></div>
      <p className="mp-eyebrow"><span /> Implantação do gabinete</p>
      <h1 id="mp-onboarding-title">{!user && creatingAccount ? 'Crie sua senha.' : 'Vamos preparar seu mandato.'}</h1>
      <p className="mp-card-description">{!user && creatingAccount ? 'Defina sua senha para começar a acessar o gabinete.' : 'Confira os dados oficiais e complete as etapas para ativar o espaço do seu gabinete.'}</p>

      {!user && <form className="mp-login-form" onSubmit={signIn}>
        <p className="mp-onboarding-note">{creatingAccount ? 'Use o e-mail informado no convite e escolha sua senha. A confirmação do e-mail será a próxima etapa.' : 'Entre com a conta que recebeu o convite. Se ainda não possui conta, crie sua senha abaixo.'}</p>
        <div className="mp-field"><Label htmlFor="mp-onboarding-email">E-mail</Label><Input id="mp-onboarding-email" name="email" type="email" autoComplete="username" required readOnly={Boolean(token && invitationFamily === 'c10')} value={token && invitationFamily === 'c10' ? invitedEmail : enteredEmail} onChange={event=>setEnteredEmail(event.target.value)} disabled={busy || invitationChecking} /></div>
        {invitationChecking && <p role="status">Consultando o e-mail do convite…</p>}
        {recipientMissing && !invitationChecking && <p className="mp-feedback" role="alert">Este cadastro antigo não possui e-mail recuperável. Peça ao superadmin para informar o endereço e reemitir o convite.</p>}
        {invitationIssue && <div><p className="mp-feedback" role="alert">{invitationIssue}</p><Button type="button" variant="outline" className="mp-secondary" disabled={invitationChecking || busy} onClick={()=>setInspectionRetry(value=>value+1)}>Consultar convite novamente</Button></div>}
        <div className="mp-field"><Label htmlFor="mp-onboarding-password">{creatingAccount ? 'Nova senha' : 'Senha'}</Label><Input id="mp-onboarding-password" name="password" type="password" autoComplete={creatingAccount ? "new-password" : "current-password"} minLength={creatingAccount ? 8 : undefined} required disabled={busy} /></div>
        {creatingAccount && <div className="mp-field"><Label htmlFor="mp-onboarding-confirm-password">Confirmar senha</Label><Input id="mp-onboarding-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required disabled={busy} /></div>}
        {error && <p className="mp-feedback" role="alert">{error}</p>}
        <Button type="submit" className="mp-submit" disabled={busy || invitationChecking || Boolean(invitationIssue) || Boolean(token && invitationFamily === 'c10' && !invitedEmail)}>{busy ? <LoaderCircle className="mp-spinner" /> : null}{creatingAccount ? 'Criar senha e continuar' : 'Entrar e continuar'}<ArrowRight /></Button>
        {token && <Button type="button" variant="outline" className="mp-secondary" disabled={busy} onClick={()=>{setCreatingAccount(value=>!value);setError('');}}>{creatingAccount ? 'Já tenho conta' : 'Criar minha senha'}</Button>}
      </form>}

      {user && !user.emailVerified && <div className="mp-onboarding-state">
        <CircleAlert aria-hidden="true" /><p>{invitedEmail && user.email?.toLowerCase() !== invitedEmail.toLowerCase() ? `Este convite pertence a ${invitedEmail}. Saia para continuar com a conta convidada.` : 'Verifique o endereço de e-mail da conta convidada para continuar.'}</p>
        {user.email && <p>Conta: <strong>{user.email}</strong></p>}
        {notice && <p role="status">{notice}</p>}{error && <p className="mp-feedback" role="alert">{error}</p>}
        <Button variant="outline" className="mp-secondary" disabled={busy} onClick={() => void refreshVerification()}>Já verifiquei meu e-mail</Button>
        <Button className="mp-submit" disabled={busy || Boolean(invitedEmail && user.email?.toLowerCase() !== invitedEmail.toLowerCase())} onClick={() => void resendVerification()}>{busy ? 'Enviando…' : 'Reenviar verificação'}</Button>
        <Button variant="outline" className="mp-secondary" disabled={busy} onClick={() => void signOut(auth)}>Sair</Button>
      </div>}

      {user && <EmailVerificationStatus />}

      {user?.emailVerified && loading && <p className="mp-session-progress" role="status"><LoaderCircle className="mp-spinner" />Verificando convite e implantação…</p>}
      {deploymentAccepted && <div className="mp-onboarding-state"><BadgeCheck aria-hidden="true" /><p>{acceptedTenantStatus === 'active' ? 'Convite aceito e gabinete ativado. Seu acesso está pronto.' : 'Convite aceito. Ao entrar, o gabinete será liberado se a implantação estiver pronta. Se faltar configuração, a conclusão será feita pelo superadmin.'}</p><Button type="button" className="mp-submit" onClick={()=>navigate('/entrar')}>Entrar no gabinete<ArrowRight /></Button></div>}

      {user?.emailVerified && !loading && !state && !deploymentAccepted && <div className="mp-onboarding-state">
        <CircleAlert aria-hidden="true" />
        <p>{error || (token ? 'Não foi possível aceitar este convite.' : 'Não encontramos uma implantação para esta conta. Abra o link recebido no convite.')}</p>
        <Button type="button" className="mp-submit" onClick={()=>navigate('/entrar')}>Ir para login<ArrowRight /></Button>
        <Button variant="outline" className="mp-secondary" onClick={() => void signOut(auth)}><LogOut />Sair e trocar de conta</Button>
      </div>}

      {state && <>
        <div className="mp-onboarding-progress" aria-label="Etapas do onboarding">
          {steps.map(({ code, title, icon: Icon }, index) => {
            const done = state.requirements.find(item => item.code === code)?.status === 'ready';
            return <div className="mp-onboarding-step" key={code} data-done={done}>
              <span className="mp-onboarding-step-icon">{done ? <Check /> : <Icon />}</span>
              <span><b>{String(index + 1).padStart(2, '0')}</b>{title}</span>
            </div>;
          })}
        </div>

        <div className="mp-onboarding-panel">
          <div className="mp-onboarding-panel-heading"><Building2 /><div><h2>Identidade parlamentar</h2><p>Confirmada a partir do cadastro oficial</p></div><BadgeCheck aria-label="Confirmada" /></div>
          {state.data.identity ? <dl className="mp-onboarding-identity"><div><dt>Parlamentar</dt><dd>{state.data.identity.name}</dd></div><div><dt>Casa legislativa</dt><dd>{state.data.identity.source === 'camara' ? 'Câmara dos Deputados' : 'Senado Federal'}</dd></div><div><dt>UF</dt><dd>{state.data.identity.uf.toUpperCase()}</dd></div></dl> : <p className="mp-onboarding-note">A identidade parlamentar ainda aguarda validação administrativa.</p>}
        </div>

        <div className="mp-onboarding-panel">
          <div className="mp-onboarding-panel-heading"><CalendarDays /><div><h2>Exercício de referência</h2><p>Defina o ano inicial dos dados do mandato</p></div></div>
          <div className="mp-field"><Label htmlFor="mp-onboarding-year">Ano</Label><Input id="mp-onboarding-year" type="number" min={2000} max={2100} value={baseYear} onChange={event => setBaseYear(event.target.value)} disabled={busy || state.status === 'active'} /></div>
          <Button variant="outline" className="mp-secondary" disabled={busy || state.status === 'active' || !/^\d{4}$/.test(baseYear) || Number(baseYear) < 2000 || Number(baseYear) > 2100} onClick={() => void save('exercise')}>Salvar exercício</Button>
        </div>

        <div className="mp-onboarding-panel">
          <div className="mp-onboarding-panel-heading"><PlugZap /><div><h2>Preferência de integração</h2><p>A integração autenticada pode ser configurada depois</p></div></div>
          <div className="mp-onboarding-options" role="radiogroup" aria-label="Modo de integração">
            <label><input type="radio" name="mp-source-mode" value="public" checked={sourceMode === 'public'} onChange={() => setSourceMode('public')} disabled={busy || state.status === 'active'} /><span><b>Fontes públicas</b><small>Começar sem credenciais adicionais.</small></span></label>
            <label><input type="radio" name="mp-source-mode" value="authenticated" checked={sourceMode === 'authenticated'} onChange={() => setSourceMode('authenticated')} disabled={busy || state.status === 'active'} /><span><b>Fonte autenticada</b><small>Configurar credenciais em outro momento.</small></span></label>
          </div>
          <Button variant="outline" className="mp-secondary" disabled={busy || state.status === 'active'} onClick={() => void save('integration')}>Salvar preferência</Button>
        </div>

        <div className="mp-onboarding-panel mp-onboarding-readiness">
          <div className="mp-onboarding-panel-heading"><ShieldCheck /><div><h2>Prontidão para ativar</h2><p>A ativação é liberada quando todos os requisitos estiverem confirmados</p></div></div>
          <ul>{steps.map(({ code, title }) => { const done = state.requirements.find(item => item.code === code)?.status === 'ready'; return <li key={code} data-done={done}>{done ? <Check /> : <CircleAlert />}{title}<span>{done ? 'Pronto' : 'Pendente'}</span></li>; })}</ul>
          {error && <p className="mp-feedback" role="alert">{error}</p>}{notice && <p className="mp-onboarding-success" role="status"><Check />{notice}</p>}
          {state.status === 'active' ? <p className="mp-onboarding-success"><Check />Gabinete ativo. Entre novamente para acessar o painel.</p> : <Button className="mp-submit" disabled={busy || !ready} onClick={() => void complete()}>{busy ? <LoaderCircle className="mp-spinner" /> : null}Concluir e ativar<ArrowRight /></Button>}
          <p className="mp-login-help">A ativação não configura credenciais de integração nem convida outros membros. Essas ações ficam disponíveis depois, conforme os acessos do gabinete.</p>
        </div>
      </>}
    </section>
  </AuthTemplate>;
}
