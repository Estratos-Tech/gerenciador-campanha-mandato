import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button, Card, Icon, StitchPageLoading } from '../components/stitch/components';
import type { DeploymentScenario } from '../app/stitch-test/deployment-source';
import { createStitchDeploymentSource } from '../lib/stitch-deployment-source';
import { resolveInvitationFunction } from '../lib/mandato-invitation-flow.mjs';
import { StitchTestOnboarding } from './stitch-test-onboarding';

type Inspection = { state: 'loading' | 'available' | 'unavailable' | 'error'; recipient: string | null; family?: 'legacy' | 'c10' };
type Receipt = { version: 1; operationId: string; status: 'completed'; resourceId: string; revision: number; tenantStatus?: 'active' | 'onboarding' };
function validReceipt(value: unknown, operationId: string, family: 'legacy' | 'c10'): value is Receipt {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<Receipt>;
  return r.version === 1 && r.operationId === operationId && r.status === 'completed' && typeof r.resourceId === 'string' && !!r.resourceId && Number.isSafeInteger(r.revision) && (family === 'legacy' ? r.tenantStatus === undefined : r.tenantStatus === 'active' || r.tenantStatus === 'onboarding');
}

export function StitchTestActivation({ theme, setTheme }: { theme: string; setTheme: (theme: string) => void }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const tokenFromLink = params.get('convite') ?? undefined;
  const recipientFromLink = params.get('email') ?? undefined;
  const platformIssued = params.get('origem') === 'plataforma';
  const allowedScenarios: DeploymentScenario[] = ['ready', 'incomplete', 'legacy', 'unavailable', 'missing-recipient', 'service-error'];
  const initialScenario = params.get('cenario');
  const [scenario, setScenario] = useState<DeploymentScenario>(() => allowedScenarios.includes(initialScenario as DeploymentScenario) ? initialScenario as DeploymentScenario : 'ready');
  const source = useMemo(() => createStitchDeploymentSource(import.meta.env.MODE.toUpperCase(), scenario, tokenFromLink, recipientFromLink, platformIssued), [scenario, tokenFromLink, recipientFromLink, platformIssued]);
  const inviteLink = `${window.location.origin}${window.location.pathname}#/ativar-mandato?${new URLSearchParams({ convite: source.token, cenario: scenario })}`;
  const [inspection, setInspection] = useState<Inspection>({ state: 'loading', recipient: null });
  const [legacyEmail, setLegacyEmail] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const generation = useRef(0);
  const [mode, setMode] = useState<'create' | 'login'>('create');
  const [identity, setIdentity] = useState(false);
  const [verified, setVerified] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const operation = useRef(crypto.randomUUID());
  useEffect(() => {
    let active = true;
    ++generation.current;
    operation.current = crypto.randomUUID();
    setInspection({ state: 'loading', recipient: null }); setIdentity(false); setVerified(false); setReceipt(null); setError(''); setPassword(''); setConfirmation(''); setLegacyEmail(''); setPrepared(false); setShowOnboarding(false); setMode('create'); setBusy(false);
    let c10: unknown;
    void resolveInvitationFunction(async (endpoint: 'mandatoDeploymentActivation' | 'mandatoActivation') => {
      const value = await source.request({ version: 1, action: 'inspect', token: source.token, ...(endpoint === 'mandatoDeploymentActivation' && platformIssued && recipientFromLink ? { recipient: recipientFromLink } : {}) }, null, endpoint);
      if (!value || typeof value !== 'object' || !('state' in value)) throw new Error('Resposta inválida');
      if (endpoint === 'mandatoDeploymentActivation') {
        if (!('version' in value) || value.version !== 1) throw new Error('Resposta inválida');
        c10 = value;
      } else if (!('kind' in value) || value.kind !== 'activation') throw new Error('Resposta inválida');
      return value;
    }).then((endpoint: string) => {
      if (!active) return;
      if (endpoint === 'mandatoActivation') { setMode('login'); setInspection({ state: 'available', recipient: null, family: 'legacy' }); return; }
      if (!c10 || typeof c10 !== 'object' || !('recipient' in c10) || !(c10.recipient === null || (typeof c10.recipient === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c10.recipient)))) throw new Error('Resposta inválida');
      setInspection({ state: 'available', recipient: c10.recipient as string | null, family: 'c10' });
    }).catch((error: unknown) => {
      if (!active) return;
      const unavailable = typeof error === 'object' && error !== null && 'details' in error && (error.details as { reason?: string })?.reason === 'INVITATION_UNAVAILABLE';
      setInspection({ state: unavailable ? 'unavailable' : 'error', recipient: null });
    });
    return () => { active = false; ++generation.current; };
  }, [source]);
  const selectedEmail = inspection.family === 'legacy' ? legacyEmail.trim() : inspection.recipient;
  async function accept() {
    if (!verified || !selectedEmail || !inspection.family || busy) return;
    const current = generation.current, operationId = operation.current, family = inspection.family;
    setBusy(true); setError('');
    try {
      const response = await source.request({ version: 1, action: 'accept', token: source.token, operationId }, { uid: 'test-invited', email: selectedEmail, verified: true }, family === 'legacy' ? 'mandatoActivation' : 'mandatoDeploymentActivation');
      if (!validReceipt(response, operationId, family)) throw new Error('Recibo incompatível');
      if (current === generation.current) { setReceipt(response); if (platformIssued) window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/ativar-mandato`); if (response.tenantStatus === 'onboarding') operation.current = crypto.randomUUID(); }
    } catch { if (current === generation.current) setError('Não foi possível confirmar o aceite. Verifique a conta ou tente novamente.'); }
    finally { if (current === generation.current) setBusy(false); }
  }
  async function resume() {
    if (!selectedEmail || busy) return;
    const current = generation.current, operationId = operation.current;
    setBusy(true); setError('');
    try {
      const response = await source.request({ version: 1, action: 'resume', operationId }, { uid: 'test-invited', email: selectedEmail, verified: true });
      if (!validReceipt(response, operationId, 'c10') || response.tenantStatus !== 'active') throw new Error('Recibo incompatível');
      if (current === generation.current) setReceipt(response);
    } catch (reason) {
      if (current === generation.current) setError((reason as { details?: { reason?: string } })?.details?.reason === 'ONBOARDING_INCOMPLETE' ? 'A implantação ainda não está pronta para ativação.' : 'Não foi possível retomar a ativação.');
    } finally { if (current === generation.current) setBusy(false); }
  }

  if (showOnboarding && inspection.family === 'legacy' && receipt) return <div className="max-w-5xl mx-auto py-gutter-xl"><StitchTestOnboarding /></div>;
  return <div className="grid lg:grid-cols-12 gap-gutter-lg max-w-5xl mx-auto py-gutter-xl">
    <div className="lg:col-span-7"><Card title="Ativação do mandato">
      <p className="text-body-sm mb-4">Simulação TEST de convite. Nenhuma conta será criada e nenhum e-mail será enviado.</p>{!platformIssued && <details className="mb-4"><summary className="cursor-pointer text-label-lg">Link de convite TEST</summary><label className="block text-label-lg mt-3">Copie para abrir esta simulação<input className="stitch-input" readOnly value={inviteLink} onFocus={event => event.currentTarget.select()}/></label><p className="text-body-sm mt-2">Somente para esta prévia. Ao abrir ou recarregar, o estado simulado é reiniciado.</p></details>}
      {!platformIssued && <label className="block text-label-lg mb-4">Cenário TEST<select className="stitch-input" value={scenario} onChange={e => setScenario(e.target.value as DeploymentScenario)}><option value="ready">Implantação pronta</option><option value="incomplete">Implantação incompleta</option><option value="legacy">Convite legado C02</option><option value="unavailable">Convite indisponível</option><option value="missing-recipient">Destinatário não recuperável</option><option value="service-error">Serviço indisponível</option></select></label>}
      {inspection.state === 'loading' && <StitchPageLoading size="compact" label="Consultando convite…"/>}
      {inspection.state === 'unavailable' && <p role="alert">Este convite não está disponível. Solicite um novo link à administração.</p>}
      {inspection.state === 'error' && <p role="alert">Não foi possível consultar o convite. Tente novamente mais tarde.</p>}
      {inspection.state === 'available' && inspection.family === 'c10' && !inspection.recipient && <p role="alert">O destinatário não pôde ser recuperado. Solicite a reemissão do convite.</p>}
      {inspection.state === 'available' && (inspection.recipient || inspection.family === 'legacy') && !identity && !receipt && <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (mode === 'create' && password !== confirmation) { setError('As senhas não coincidem.'); return; } setPassword(''); setConfirmation(''); setError(''); setIdentity(true); }}>
        <p>{mode === 'create' ? 'Crie sua senha para continuar.' : 'Entre com a conta que recebeu o convite.'}</p>{inspection.family === 'legacy' && <p className="text-body-sm">Convite legado: a conta deve existir e corresponder ao destinatário. Para TEST, use administrador@example.test.</p>}
        <label className="text-label-lg">E-mail do convite<input className="stitch-input" type="email" value={inspection.family === 'legacy' ? legacyEmail : inspection.recipient ?? ''} readOnly={inspection.family !== 'legacy'} required onChange={e => setLegacyEmail(e.target.value)} /></label>
        <label className="text-label-lg">{mode === 'create' ? 'Nova senha' : 'Senha'}<input className="stitch-input" type="password" required minLength={mode === 'create' ? 8 : undefined} autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)}/></label>
        {mode === 'create' && <label className="text-label-lg">Confirmar senha<input className="stitch-input" type="password" required minLength={8} autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)}/></label>}
        {error && <p role="alert">{error}</p>}<Button type="submit">{mode === 'create' ? 'Criar senha e continuar' : 'Entrar e continuar'}</Button>{inspection.family !== 'legacy' && <Button variant="quiet" onClick={() => { setMode(mode === 'create' ? 'login' : 'create'); setPassword(''); setConfirmation(''); setError(''); }}>{mode === 'create' ? 'Já tenho conta' : 'Criar conta'}</Button>}
      </form>}
      {identity && !verified && !receipt && <div><p>Em uma integração real, confirme o e-mail antes de aceitar o convite.</p><p className="text-body-sm mt-2">Nesta prévia, a confirmação abaixo é simulada.</p><Button className="mt-4" onClick={() => setVerified(true)}>Simular e-mail verificado</Button></div>}
      {verified && !receipt && <div><p>E-mail verificado em TEST. O aceite depende da confirmação da operação.</p>{error && <p role="alert">{error}</p>}<Button className="mt-4" disabled={busy} onClick={() => void accept()}>{busy ? 'Confirmando…' : 'Aceitar convite'}</Button></div>}
      {receipt && <div role="status"><p>{inspection.family === 'legacy' ? 'Convite legado aceito em TEST. O gabinete permanece em onboarding.' : receipt.tenantStatus === 'active' ? 'Convite aceito e gabinete ativado em TEST.' : 'Convite aceito em TEST. A implantação ainda precisa ser concluída pela administração.'}</p>{platformIssued && <p className="text-body-sm mt-2">No login, selecione Administrador convidado e use o e-mail do convite.</p>}{inspection.family === 'legacy' && <Button className="mt-4 mr-3" onClick={() => setShowOnboarding(true)}>Configurar gabinete</Button>}{receipt.tenantStatus === 'onboarding' && inspection.family === 'c10' && <div className="flex flex-wrap gap-2 mt-4"><Button variant="secondary" disabled={prepared || busy} onClick={() => { source.markPrepared(); setPrepared(true); setError(''); }}>Simular conclusão pela administração</Button><Button disabled={busy} onClick={() => void resume()}>Retomar ativação</Button></div>}{error && <p role="alert" className="mt-3">{error}</p>}<Link className="inline-block mt-4 underline" to="/entrar">Ir para o login</Link></div>}
    </Card></div>
    <div className="lg:col-span-5"><Card title="Preparação do gabinete"><p>O responsável recebe um convite para vincular sua conta ao mandato. A liberação depende da verificação e da prontidão da implantação.</p><Button variant="secondary" className="mt-4" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'light_mode' : 'dark_mode'}/>{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</Button></Card></div>
  </div>;
}
