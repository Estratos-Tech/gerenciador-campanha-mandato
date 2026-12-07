'use client';

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronRight, CircleDollarSign, Copy, FileText, LoaderCircle, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrimeCheckbox } from '@/components/prime/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLocation, useNavigate } from 'react-router-dom';
import { ConsoleTemplate } from '@/components/prime/console-template';
import { usePrimeTheme } from '@/components/prime/use-prime-theme';
import { validateMandatoAccess } from '@/lib/mandato-session';
import type { MandatoAccessContext } from '@/lib/mandato-access-contract';
import type { OfficialIdentityOption, PlatformConsoleSource, PlatformOffice } from '@/lib/mandato-platform-design';
import { billingError, brl, newOperationId, platformAreaForPath, type BillingReceipt, type DeploymentDetail, type InvoiceDetail, type InvoiceList, type PaymentEntry, type PlanImpact, type PlanInput, type PlatformBillingSource, type PlatformInvoice, type PlatformPlan } from '@/lib/mandato-platform-billing-design';
import './platform-admin.css';
import { deploymentInvitationUrl } from '@/lib/mandato-invitation-flow.mjs';
import { EmailVerificationStatus } from '@/components/prime/email-verification-status';

const SupportAccessPanel = lazy(() => import('./support-access-panel').then(m => ({default:m.SupportAccessPanel})));

type Area = 'Gabinetes' | 'Planos' | 'Faturamento' | 'Suporte';
type Permission = { id: string; areaId: string; resource: string; label: string };
const nowCompetence = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
const cents = (value: string) => Math.round(Number(value.replace(',', '.')) * 100);
const moneyInput = (value: number) => (value / 100).toFixed(2).replace('.', ',');
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const cpfDigits = (value: string) => value.replace(/\D/g, '').slice(0, 11);
const formatCpf = (value: string) => cpfDigits(value).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3}\.\d{3})(\d{1,2})$/, '$1-$2');
const validCpf = (value: string) => {
  const digits = cpfDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const check = (length: number) => { let sum = 0; for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i); const rest = (sum * 10) % 11; return (rest === 10 ? 0 : rest) === Number(digits[length]); };
  return check(9) && check(10);
};

function Notice({ children, error = false }: { children: React.ReactNode; error?: boolean }) {
  return <p className={error ? 'mp-admin-notice error' : 'mp-admin-notice'} role={error ? 'alert' : 'status'}>{children}</p>;
}

export function PlatformAdmin({ access, uid, onSignOut = () => {}, billingSource, platformSource, showSupportAccess = true }: { access: MandatoAccessContext | null; uid: string | null; onSignOut?: () => void; billingSource: PlatformBillingSource; platformSource: PlatformConsoleSource; showSupportAccess?: boolean }) {
  const { theme, changeTheme } = usePrimeTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const support = platformAreaForPath(location.pathname) === "Suporte";
  const valid = uid ? validateMandatoAccess(access, uid) : null;
  const allowed = Boolean(valid?.platformAdmin && valid.capabilities.includes('platform.enter'));
  return <ConsoleTemplate theme={theme} onThemeChange={changeTheme} onNavigate={navigate} navigationPaths={allowed ? ['/administracao-plataforma','/administracao-plataforma/planos','/administracao-plataforma/faturamento','/administracao-plataforma/suporte'] : []} operationalContext={{ workspaceLabel: 'Administração da plataforma', onSignOut }}>
    {allowed ? <>
      <div hidden={support}><AdminWorkspace billingSource={billingSource} platformSource={platformSource}/></div>
      {support && <main className="mp-console-surface mp-platform-admin"><header className="mp-console-intro"><div><p className="mp-eyebrow">Console Superadmin</p><h1>Suporte<span>.</span></h1><p>Acesso temporário e auditado aos gabinetes.</p></div></header>{showSupportAccess ? <Suspense fallback={<p role="status">Carregando suporte…</p>}><SupportAccessPanel /></Suspense> : <p>Suporte disponível somente no ambiente integrado.</p>}</main>}
    </> : <section className="mp-console-panel mp-console-empty"><ShieldCheck aria-hidden="true"/><h1>Acesso restrito à plataforma</h1><p>Entre com uma conta autorizada de administrador da plataforma.</p></section>}

  </ConsoleTemplate>;
}

function AdminWorkspace({billingSource,platformSource}:{billingSource:PlatformBillingSource;platformSource:PlatformConsoleSource}) {
  const location = useLocation();
  const routeArea: Area | null = platformAreaForPath(location.pathname);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [offices, setOffices] = useState<PlatformOffice[]>([]);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const permissionCache = useRef<Permission[] | null>(null);
  const planCache = useRef<PlatformPlan[] | null>(null);
  const planVersion = useRef(-1);
  const [reloadPlans, setReloadPlans] = useState(0);
  const [reloadInvoices, setReloadInvoices] = useState(0);
  const run = async <T,>(request: Record<string, unknown>) => billingSource.call<T>({ version: 1, ...request } as { version: 1; action: string } & Record<string, unknown>);

  useEffect(() => {
    let live = true;
    setLoading(true); setError('');
    Promise.all([
      billingSource.call<{version:1;items:Array<{tenantId:string;revision:number;status:'active'|'onboarding'|'paused'|'cancelled';identity:{name:string}}>}>({version:1,action:'listDeployments'}),
      planCache.current && planVersion.current === reloadPlans && refresh === 0 ? Promise.resolve(planCache.current) : billingSource.listPlans(),
      permissionCache.current && refresh === 0 ? Promise.resolve({version:1,items:permissionCache.current}) : run<{ version: 1; items: Permission[] }>({ action: 'listPermissionCatalog' }),
    ]).then(([tenantPage, planList, permissionCatalog]) => {
      if (!live) return;
      if(tenantPage.version!==1||!Array.isArray(tenantPage.items))throw new Error('Resposta inválida ao consultar gabinetes.');
      permissionCache.current = permissionCatalog.items; planCache.current = planList; planVersion.current = reloadPlans; setReady(true);
      setOffices(tenantPage.items.map(item=>({id:item.tenantId,revision:item.revision,status:item.status,displayName:item.identity.name}))); setPlans(planList); setPermissions(permissionCatalog.items);
    }).catch(value => { if (live) setError(billingError(value, "Não foi possível carregar os dados da plataforma. Tente atualizar novamente.")); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [refresh, reloadPlans, billingSource]);

  return <main className="mp-console-surface mp-platform-admin">
    <header className="mp-console-intro"><div><p className="mp-eyebrow">Console Superadmin</p><h1>Administração da plataforma<span>.</span></h1><p>Implantação, planos e cobranças do Mandato.</p></div>{routeArea !== 'Faturamento' && <Button className="mp-console-secondary" aria-label="Atualizar dados" disabled={loading} onClick={() => setRefresh(n => n + 1)}><RefreshCw aria-hidden="true"/>Atualizar</Button>}</header>

    {loading && ready && <p role="status" className="mp-admin-help">Atualizando dados…</p>}
    {notice && <Notice>{notice}</Notice>}{error && <Notice error>{error}</Notice>}
    {loading && !ready ? <div className="mp-console-empty" role="status"><LoaderCircle className="mp-spinner" aria-hidden="true"/>Carregando Administração…</div> : error && !offices.length && !plans.length ? <section className="mp-admin-card mp-console-empty"><h2>Dados indisponíveis</h2><p>Atualize a consulta para carregar os gabinetes e planos.</p></section> : <><div hidden={routeArea !== 'Gabinetes'}><Cabinets offices={offices} plans={plans.filter(p => p.status === 'active')} source={platformSource} run={run} onNotice={setNotice} onError={setError} refresh={() => setRefresh(n => n + 1)} /></div><div hidden={routeArea !== 'Planos'}><Plans plans={plans} permissions={permissions} run={run} onNotice={setNotice} onError={setError} refresh={() => setReloadPlans(n => n + 1)} /></div><div hidden={routeArea !== 'Faturamento'}><Billing offices={offices} plans={plans.filter(p => p.status === 'active')} run={run} onNotice={setNotice} onError={setError} refresh={() => setReloadInvoices(n => n + 1)} refreshKey={reloadInvoices} /></div>{!routeArea && <section className="mp-admin-card mp-console-empty" role="status"><ShieldCheck aria-hidden="true"/><h2>Área indisponível</h2><p>Escolha Gabinetes, Planos ou Faturamento para continuar.</p></section>}</>}
  </main>;
}

function Cabinets({ offices, plans, source, run, onNotice, onError, refresh }: { offices: PlatformOffice[]; plans: PlatformPlan[]; source: PlatformConsoleSource; run: <T,>(request: Record<string, unknown>) => Promise<T>; onNotice: (value: string) => void; onError: (value: string) => void; refresh: () => void }) {
  const { theme } = usePrimeTheme();
  const [createOpen, setCreateOpen] = useState(false);
  const [createReview, setCreateReview] = useState(false);
  const [detail, setDetail] = useState<DeploymentDetail | null>(null);
  const [identitySource, setIdentitySource] = useState<'camara'|'senado'>('camara');
  const [identities, setIdentities] = useState<OfficialIdentityOption[]>([]);
  const [identityId, setIdentityId] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [planId, setPlanId] = useState('');
  const [recipient, setRecipient] = useState('');
  const [parliamentarianCpf, setParliamentarianCpf] = useState('');
  const [baseYear, setBaseYear] = useState('2026');
  const [sourceMode, setSourceMode] = useState<'public'|'authenticated'>('public');
  const [dueDay, setDueDay] = useState('10');
  const [negotiated, setNegotiated] = useState('');
  const [negotiationReason, setNegotiationReason] = useState('');
  const [receipt, setReceipt] = useState<BillingReceipt | null>(null);
  const [issuedRecipient, setIssuedRecipient] = useState('');
  const [generatedInvitation, setGeneratedInvitation] = useState<{ tenantId: string; url: string; revision: number; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [opId, setOpId] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [confirmReissue, setConfirmReissue] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [configureYear, setConfigureYear] = useState('');
  const [configureMode, setConfigureMode] = useState<'public'|'authenticated'>('public');
  const [configureDueDay, setConfigureDueDay] = useState('10');
  const [reissueRecipient, setReissueRecipient] = useState('');
  const requirementLabels: Record<string, string> = {
    official_identity: 'Identidade parlamentar', configuration: 'Configuração',
    plan: 'Plano vigente', initial_administrator_invitation: 'Convite do administrador',
  };
  const identity = identities.find(i => i.id === identityId);
  useEffect(() => { let live=true; if (!createOpen) return; setCatalogError(''); setIdentities([]); source.loadIdentityCatalog(identitySource).then(items => { if(live)setIdentities(items); }).catch(e => { if(live)setCatalogError(billingError(e)); }); return()=>{live=false;}; }, [createOpen,identitySource,source]);
  const selectedPlan = plans.find(p => p.id === planId);
  const createReviewIssue = !identity ? 'Selecione uma identidade parlamentar.'
    : !selectedPlan ? 'Selecione um plano ativo.'
    : !validCpf(parliamentarianCpf) ? 'Informe um CPF válido do parlamentar.'
    : !validEmail(recipient) ? 'Informe um e-mail válido para o administrador inicial.'
    : !Number.isInteger(Number(baseYear)) || Number(baseYear)<2000 || Number(baseYear)>2100 ? 'Confira o exercício entre 2000 e 2100.'
    : !Number.isInteger(Number(dueDay)) || Number(dueDay)<1 || Number(dueDay)>31 ? 'Confira o dia de vencimento entre 1 e 31.'
    : negotiated.trim() && (!Number.isSafeInteger(cents(negotiated)) || cents(negotiated)<0 || !negotiationReason.trim()) ? 'Confira o valor negociado e informe o motivo.'
    : '';
  const send = async (action: string, fields: Record<string, unknown>) => {
    onError(''); onNotice(''); setReceipt(null); setBusy(true); const id = newOperationId(); setOpId(id);
    try { const result = await run<BillingReceipt>({ action, operationId: id, ...fields }); setReceipt(result); if (result.token && typeof fields.recipient === 'string' && result.invitationRevision && result.expiresAt) { const address = fields.recipient.trim().toLowerCase(); setIssuedRecipient(address); setGeneratedInvitation({ tenantId: result.resourceId, url: deploymentInvitationUrl(location.origin, address, result.token), revision: result.invitationRevision, expiresAt: result.expiresAt }); } setOpId(''); onNotice(result.items?.length ? `Reajuste confirmado: ${result.items.map(item=>`${item.tenantId} a partir de ${item.effectiveCompetence}`).join(' · ')}` : 'Operação confirmada pelo servidor.'); if(action==='createDeployment'){setCreateOpen(false);setCreateReview(false);} refresh(); if(detail&&action!=='createDeployment')setDetail(await run<DeploymentDetail>({action:'getDeployment',tenantId:detail.tenantId})); }
    catch (e) { if((e as {details?:{reason?:string}})?.details?.reason)setOpId(''); onError(billingError(e)); }
    finally { setBusy(false); }
  };
  const openDetail = async (office: PlatformOffice) => { onError(''); setReceipt(null); setConfirmActivate(false); setConfirmReissue(false); setConfirmCancel(false); setBusy(true); try { const result = await run<DeploymentDetail>({ action: 'getDeployment', tenantId: office.id }); setDetail(result); setConfigureYear(String(result.baseYear)); setConfigureMode(result.sourceMode); setConfigureDueDay(String(result.dueDay)); setReissueRecipient(result.invitation.recipient ?? ''); }
    catch (e) { onError(billingError(e)); } finally { setBusy(false); } };
  const create = async () => {
    if (!identity || !selectedPlan || !validEmail(recipient)) return;
    if (!Number.isInteger(Number(baseYear)) || Number(baseYear)<2000 || Number(baseYear)>2100 || !Number.isInteger(Number(dueDay)) || Number(dueDay)<1 || Number(dueDay)>31) { onError('Confira o exercício e o dia de vencimento.'); return; }
    const optionalPrice = negotiated.trim() ? cents(negotiated) : undefined;
    if (optionalPrice !== undefined && (!Number.isSafeInteger(optionalPrice) || !negotiationReason.trim())) { onError('Informe um motivo para o valor negociado.'); return; }
    if (!validCpf(parliamentarianCpf)) { onError('Informe um CPF válido do parlamentar.'); return; }
    await send('createDeployment', { identity: { source: identitySource, id: identity.id, cpf: cpfDigits(parliamentarianCpf) }, planId: selectedPlan.id, planRevision: selectedPlan.revision, baseYear: Number(baseYear), sourceMode, recipient: recipient.trim().toLowerCase(), dueDay: Number(dueDay), ...(optionalPrice !== undefined ? { negotiatedAmountCents: optionalPrice, negotiationReason: negotiationReason.trim() } : {}) });
  };
  const configure = async () => { if(!detail)return; await send('configureDeployment',{tenantId:detail.tenantId,expectedRevision:detail.revision,baseYear:Number(configureYear),sourceMode:configureMode,dueDay:Number(configureDueDay)}); };
  const activate = async () => { if(!detail)return; await send('activateDeployment',{tenantId:detail.tenantId,expectedRevision:detail.revision}); };
  const cancel = async () => { if(!detail || !cancelReason.trim())return; await send('cancelDeployment',{tenantId:detail.tenantId,expectedRevision:detail.revision,reason:cancelReason.trim()}); setConfirmCancel(false); };
  const reissue = async () => { if(!detail || !validEmail(reissueRecipient))return; await send('reissueAdministratorInvitation',{tenantId:detail.tenantId,expectedRevision:detail.revision,recipient:reissueRecipient.trim().toLowerCase()}); };
  const currentGeneratedLink = detail && generatedInvitation?.tenantId === detail.tenantId && generatedInvitation.revision === detail.invitation.revision && detail.invitation.state === 'pending' && Date.parse(generatedInvitation.expiresAt) > Date.now() ? generatedInvitation : null;
  const copyInvitationLink = async () => { if (!currentGeneratedLink) return; try { await navigator.clipboard.writeText(currentGeneratedLink.url); onNotice('Link do convite copiado. Envie-o somente ao destinatário.'); } catch { onError('Não foi possível copiar automaticamente. Selecione e copie o link exibido.'); } };
  return <section className="mp-admin-content">
    <div className="mp-admin-heading"><div><h2>Gabinetes</h2><p>Implantação pela plataforma e acompanhamento de prontidão.</p></div><Button className="mp-console-primary" disabled={!!opId} onClick={()=>{const next=!createOpen;setCreateOpen(next);setCreateReview(false);setReceipt(null);if(next){setIdentityId('');setPlanId(plans[0]?.id||'');setRecipient('');setParliamentarianCpf('');setNegotiated('');setNegotiationReason('');}}}><Plus aria-hidden="true"/>{createOpen?'Fechar implantação':'Novo gabinete'}</Button></div>
    {receipt?.token && <section className="mp-admin-card mp-admin-invitation"><h3>Convite de administrador emitido</h3><p>O token é exibido somente nesta resposta. Compartilhe pelo canal autorizado.</p><code>{deploymentInvitationUrl(location.origin, issuedRecipient, receipt.token)}</code><small>Expira em {receipt.expiresAt ? new Date(receipt.expiresAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) : 'sete dias'}.</small></section>}
    {opId && !receipt && <div className="mp-admin-uncertain"><span>Se a resposta se perdeu, consulte o recibo desta operação.</span><Button className="mp-console-secondary" disabled={busy} onClick={async()=>{try{const r=await run<BillingReceipt|{version:1;operationId:string;status:'unknown'}>({action:'inspectOperation',operationId:opId});if(r.status==='unknown')onNotice('A operação ainda não tem recibo confirmado.');else{setReceipt(r as BillingReceipt);onNotice('Recibo confirmado.');refresh();}}catch(e){onError(billingError(e));}}}>Consultar recibo</Button></div>}
    <div className="mp-admin-card"><EmailVerificationStatus /><p className="mp-admin-help">A emissão do convite gera um link para compartilhamento manual. Não dispara e-mail.</p></div>
    <Dialog open={createOpen} onOpenChange={value=>{if(!value){setCreateOpen(false);setCreateReview(false);}}}><DialogContent data-mp-theme={theme} className="mp-theme mp-console-surface mp-console-dialog mp-platform-admin-dialog" aria-describedby="deployment-dialog-description"><DialogHeader><DialogTitle>{createReview?'Revisar implantação':'Implantação do gabinete'}</DialogTitle><DialogDescription id="deployment-dialog-description">{createReview?'Confira os termos antes de criar o gabinete e emitir o convite.':'Selecione a identidade parlamentar oficial, o plano e o administrador inicial.'}</DialogDescription></DialogHeader>
      <div className="mp-admin-form-grid"><div><Label htmlFor="deploy-source">Casa legislativa</Label><select id="deploy-source" value={identitySource} onChange={e=>{setIdentitySource(e.target.value as 'camara'|'senado');setIdentityId('');setParliamentarianCpf('');}}><option value="camara">Câmara dos Deputados</option><option value="senado">Senado Federal</option></select></div>
        <div><Label htmlFor="deploy-identity">Identidade oficial</Label><select id="deploy-identity" value={identityId} disabled={!!catalogError} onChange={e=>{setIdentityId(e.target.value);setParliamentarianCpf('');}}><option value="">Selecione no catálogo</option>{identities.map(i=><option key={i.id} value={i.id}>{i.name} · {i.uf.toUpperCase()} · {i.party}</option>)}</select>{catalogError&&<Notice error>{catalogError}</Notice>}</div>
        <div><Label htmlFor="deploy-parliamentarian-cpf">CPF do parlamentar</Label><Input id="deploy-parliamentarian-cpf" type="text" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" value={parliamentarianCpf} onChange={e=>setParliamentarianCpf(e.target.value.replace(/[^0-9.\-]/g,'').slice(0,14))} onBlur={()=>setParliamentarianCpf(formatCpf(parliamentarianCpf))} aria-invalid={Boolean(parliamentarianCpf)&&!validCpf(parliamentarianCpf)} aria-describedby="deploy-parliamentarian-cpf-hint"/><p id="deploy-parliamentarian-cpf-hint" className={Boolean(parliamentarianCpf)&&!validCpf(parliamentarianCpf) ? 'mp-admin-notice error' : 'mp-admin-help'} role={Boolean(parliamentarianCpf)&&!validCpf(parliamentarianCpf) ? 'alert' : undefined}>{Boolean(parliamentarianCpf)&&!validCpf(parliamentarianCpf) ? 'CPF inválido. Confira os 11 dígitos e os dígitos verificadores.' : 'O CPF é cifrado no cadastro. A validação não confirma o vínculo com a identidade oficial.'}</p></div>
        <div><Label htmlFor="deploy-plan">Plano</Label><select id="deploy-plan" value={planId} onChange={e=>setPlanId(e.target.value)}><option value="">Selecione</option>{plans.map(p=><option key={p.id} value={p.id}>{p.name} · {brl(p.monthlyAmountCents)}/mês</option>)}</select></div>
        <div><Label htmlFor="deploy-admin">E-mail do administrador inicial</Label><Input id="deploy-admin" type="email" autoComplete="off" value={recipient} onChange={e=>setRecipient(e.target.value)}/></div>
        <div><Label htmlFor="deploy-year">Exercício</Label><Input id="deploy-year" type="number" min="2000" max="2100" value={baseYear} onChange={e=>setBaseYear(e.target.value)}/></div>
        <div><Label htmlFor="deploy-mode">Preferência de integração</Label><select id="deploy-mode" value={sourceMode} onChange={e=>setSourceMode(e.target.value as 'public'|'authenticated')}><option value="public">Fonte pública</option><option value="authenticated">Fonte autenticada (configuração pendente)</option></select></div>
        <div><Label htmlFor="deploy-due">Dia de vencimento</Label><Input id="deploy-due" type="number" min="1" max="31" value={dueDay} onChange={e=>setDueDay(e.target.value)}/></div>
        <div><Label htmlFor="deploy-negotiated">Valor negociado opcional (R$)</Label><Input id="deploy-negotiated" inputMode="decimal" value={negotiated} onChange={e=>setNegotiated(e.target.value)} placeholder={selectedPlan ? moneyInput(selectedPlan.monthlyAmountCents) : ''}/></div>
        {negotiated && <div className="wide"><Label htmlFor="deploy-reason">Motivo do valor negociado</Label><Input id="deploy-reason" maxLength={500} value={negotiationReason} onChange={e=>setNegotiationReason(e.target.value)}/></div>}
      </div>
      {selectedPlan && <Notice>O gestor do gabinete será habilitado com acesso limitado às {selectedPlan.permissionIds.length} ações incluídas no plano. Nenhum plano concede acesso à plataforma.</Notice>}
      {createReview&&identity&&selectedPlan&&<div className="mp-admin-facts"><div><span>Identidade oficial</span><strong>{identity.name} · {identity.uf.toUpperCase()}</strong></div><div><span>CPF do parlamentar</span><strong>{formatCpf(parliamentarianCpf)}</strong></div><div><span>Plano e mensalidade</span><strong>{selectedPlan.name} · {brl(negotiated?cents(negotiated):selectedPlan.monthlyAmountCents)}</strong></div><div><span>Exercício e vencimento</span><strong>{baseYear} · dia {dueDay}</strong></div><div><span>Administrador convidado</span><strong>{recipient}</strong></div><div><span>Primeira cobrança</span><strong>No mês seguinte à ativação, integral</strong></div></div>}
      <div className="mp-admin-actions"><Button className="mp-console-secondary" disabled={!!opId} onClick={()=>{setCreateOpen(false);setCreateReview(false);}}>Cancelar</Button>{createReview&&<Button className="mp-console-secondary" disabled={!!opId} onClick={()=>setCreateReview(false)}>Voltar à edição</Button>}<Button className="mp-console-primary" disabled={busy||!!opId||Boolean(createReviewIssue)} onClick={()=>createReview?void create():setCreateReview(true)}>{busy?'Processando…':createReview?'Criar gabinete e emitir convite':'Revisar implantação'}</Button></div>
      {!createReview&&createReviewIssue&&<p className="mp-admin-help" role="status" aria-live="polite">Para revisar, {createReviewIssue.charAt(0).toLowerCase()+createReviewIssue.slice(1)}</p>}
    </DialogContent></Dialog>
    <div className="mp-admin-card"><div className="mp-admin-heading"><div><h3>Lista de gabinetes</h3><p>Detalhes e prontidão são consultados sob demanda.</p></div><Button variant="ghost" aria-label="Recarregar gabinetes" onClick={refresh}><RefreshCw aria-hidden="true"/></Button></div>
      {!offices.length?<div className="mp-console-empty"><Building2 aria-hidden="true"/><h3>Nenhum gabinete cadastrado</h3><p>Crie a primeira implantação usando uma identidade oficial.</p></div>:<div className="mp-admin-table-wrap"><table className="mp-admin-table"><thead><tr><th>Gabinete</th><th>Situação</th><th>Revisão</th><th></th></tr></thead><tbody>{offices.map(o=><tr key={o.id}><td><strong>{o.displayName}</strong><small>{o.id}</small></td><td><span className={`mp-status mp-status-${o.status}`}><span/>{({active:'Ativo',onboarding:'Em implantação',paused:'Pausado',cancelled:'Cancelado'} as Record<string,string>)[o.status]}</span></td><td>{o.revision ?? '—'}</td><td><Button variant="ghost" className="mp-console-secondary" disabled={busy} onClick={()=>void openDetail(o)}>Abrir detalhes<ChevronRight aria-hidden="true"/></Button></td></tr>)}</tbody></table><p className="mp-admin-help">A listagem inclui somente gabinetes Mandato com acordo C10 íntegro (limite contratual: 200).</p></div>}
    </div>
    <Dialog open={Boolean(detail)} onOpenChange={open=>{if(!open&&!busy){setDetail(null);setConfirmCancel(false);setConfirmActivate(false);setConfirmReissue(false);}}}>
      {detail && <DialogContent data-mp-theme={theme} className="mp-theme mp-console-surface mp-console-dialog mp-platform-admin-dialog"><DialogHeader><DialogTitle>{detail.identity.name}</DialogTitle><DialogDescription>{detail.identity.source === 'camara' ? 'Câmara dos Deputados' : 'Senado Federal'} · {detail.identity.uf.toUpperCase()} · Exercício {detail.baseYear}</DialogDescription></DialogHeader>
      <div className="mp-admin-facts"><div><span>Status</span><strong>{detail.status}</strong></div><div><span>Plano vigente</span><strong>{detail.terms.at(-1)?.planName ?? '—'}</strong></div><div><span>Valor mensal</span><strong>{brl(detail.terms.at(-1)?.monthlyAmountCents ?? 0)}</strong></div><div><span>CPF do parlamentar</span><strong>{detail.identity.cpf ? formatCpf(detail.identity.cpf) : 'Não informado'}</strong></div><div><span>Administrador vinculado</span><strong>{detail.administratorUid ? 'Sim' : 'Ainda não'}</strong></div><div><span>Convite</span><strong>{detail.invitation.state}</strong></div></div>
      <div className="mp-admin-facts" aria-label="Prontidão da implantação">{detail.requirements.map(requirement=><div key={requirement.code}><span>{requirementLabels[requirement.code] ?? requirement.code}</span><strong>{requirement.status === 'ready' ? 'Pronto' : 'Pendente'}</strong></div>)}</div>
      {currentGeneratedLink ? <section className="mp-admin-card mp-admin-invitation" aria-label="Link do convite gerado"><h3>Link do convite</h3><p>Link da revisão atual, válido até {new Date(currentGeneratedLink.expiresAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}. Ele contém o e-mail do destinatário e deve ser compartilhado em canal privado.</p><code>{currentGeneratedLink.url}</code><div className="mp-admin-actions"><Button className="mp-console-secondary" onClick={()=>void copyInvitationLink()}><Copy aria-hidden="true"/>Copiar link</Button></div></section> : detail.invitation.state === 'pending' && !detail.administratorUid && detail.status !== 'cancelled' ? <p className="mp-admin-help" role="status">O link original não pode ser recuperado depois que a emissão termina. Gere outro link abaixo; o token pendente anterior será invalidado.</p> : null}
      {detail.status==='onboarding' && <div className="mp-admin-card inner"><h4>Prontidão e ativação</h4><p>O superadmin prepara a implantação. Com tudo pronto, o aceite verificado do administrador ativa o gabinete automaticamente. A ativação antecipada também está disponível.</p><div className="mp-admin-form-grid"><div><Label htmlFor="config-year">Exercício</Label><Input id="config-year" type="number" min="2000" max="2100" value={configureYear} onChange={e=>setConfigureYear(e.target.value)}/></div><div><Label htmlFor="config-mode">Preferência da fonte</Label><select id="config-mode" value={configureMode} onChange={e=>setConfigureMode(e.target.value as 'public'|'authenticated')}><option value="public">Pública</option><option value="authenticated">Autenticada (requer configuração)</option></select></div><div><Label htmlFor="config-due">Dia de vencimento</Label><Input id="config-due" type="number" min="1" max="31" value={configureDueDay} onChange={e=>setConfigureDueDay(e.target.value)}/></div></div><div className="mp-admin-actions"><Button className="mp-console-secondary" disabled={busy||Number(configureYear)<2000||Number(configureYear)>2100||Number(configureDueDay)<1||Number(configureDueDay)>31} onClick={()=>void configure()}>Salvar configuração</Button><Button className="mp-console-primary" disabled={busy||detail.requirements.some(requirement=>requirement.status!=='ready')} onClick={()=>setConfirmActivate(true)}><Check aria-hidden="true"/>Revisar ativação</Button></div>{confirmActivate&&<div className="mp-admin-impact"><strong>Ativar {detail.identity.name}?</strong><p>A ativação habilita o gabinete. O aceite do administrador pode ocorrer depois; nenhuma conta é criada ou aceita em nome dele.</p><div className="mp-admin-actions"><Button className="mp-console-secondary" onClick={()=>setConfirmActivate(false)}>Voltar</Button><Button className="mp-console-primary" disabled={busy} onClick={()=>void activate()}>Confirmar ativação</Button></div></div>}</div>}
      {!detail.administratorUid && detail.status!=='cancelled' && <div className="mp-admin-form-grid"><div><Label htmlFor="reissue-recipient">E-mail para convite inicial/novo link</Label><p className="mp-admin-help">Endereço registrado na implantação. A confirmação pode ser concluída depois, pelo administrador.</p>{!detail.invitation.recipient && <p className="mp-admin-help">Este cadastro antigo não possui endereço recuperável. Informe-o uma vez para gerar o link.</p>}<Input id="reissue-recipient" type="email" autoComplete="off" value={reissueRecipient} onChange={e=>{setReissueRecipient(e.target.value);setConfirmReissue(false);}}/></div>{!confirmReissue?<Button className="mp-console-secondary mp-admin-form-action" disabled={busy||!validEmail(reissueRecipient)} onClick={()=>setConfirmReissue(true)}>{detail.invitation.state === 'pending' ? 'Regenerar link' : 'Gerar link'}</Button>:<div className="mp-admin-impact"><p>Gerar um link para <strong>{reissueRecipient}</strong>{detail.invitation.state === 'pending' ? ' invalida o link pendente anterior.' : '.'}</p><div className="mp-admin-actions"><Button className="mp-console-secondary" onClick={()=>setConfirmReissue(false)}>Voltar</Button><Button className="mp-console-primary" disabled={busy} onClick={()=>void reissue()}>Confirmar emissão</Button></div></div>}</div>}
      {detail.status!=='cancelled' && !confirmCancel && <Button className="mp-console-danger" onClick={()=>setConfirmCancel(true)}>Cancelar implantação/gabinete</Button>}
      {confirmCancel && <div className="mp-admin-cancel"><p>O cancelamento preserva a competência atual e os saldos; competências futuras deixam de ser geradas.</p><Label htmlFor="cancel-reason">Motivo</Label><Input id="cancel-reason" maxLength={500} value={cancelReason} onChange={e=>setCancelReason(e.target.value)}/><div className="mp-admin-actions"><Button className="mp-console-secondary" onClick={()=>setConfirmCancel(false)}>Voltar</Button><Button className="mp-console-danger" disabled={busy||!cancelReason.trim()} onClick={()=>void cancel()}>Confirmar cancelamento</Button></div></div>}
    </DialogContent>}
    </Dialog>
  </section>;
}

function Plans({ plans, permissions, run, onNotice, onError, refresh }: { plans: PlatformPlan[]; permissions: Permission[]; run: <T,>(request: Record<string, unknown>) => Promise<T>; onNotice: (value: string) => void; onError: (value: string) => void; refresh: () => void }) {
  const { theme } = usePrimeTheme();
  const empty = (): PlanInput => ({ name: '', description: '', monthlyAmountCents: 0, permissionIds: permissions.filter(permission => permission.areaId === 'office').map(permission => permission.id) });
  const [form, setForm] = useState<PlanInput>(empty);
  const [editing, setEditing] = useState<PlatformPlan | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingOperation, setPendingOperation] = useState('');
  const [price, setPrice] = useState('0,00');
  const toggle = (id: string) => setForm(current => ({ ...current, permissionIds: current.permissionIds.includes(id) ? current.permissionIds.filter(value => value !== id) : [...current.permissionIds, id] }));
  const toggleModule = (ids: string[]) => setForm(current => {
    const selected = new Set(current.permissionIds);
    const allSelected = ids.length > 0 && ids.every(id => selected.has(id));
    ids.forEach(id => allSelected ? selected.delete(id) : selected.add(id));
    return { ...current, permissionIds: [...selected] };
  });
  const save = async (status: 'active'|'archived' = 'active') => {
    onError(''); onNotice(''); setBusy(true);
    const id = editing?.id ?? crypto.randomUUID().toLowerCase(); const operationId=newOperationId();setPendingOperation(operationId);
    const payload = { action: 'savePlan', operationId, planId: id, expectedRevision: editing?.revision ?? null, status, plan: { ...form, monthlyAmountCents: cents(price) } };
    try { await run<BillingReceipt>(payload); setPendingOperation('');onNotice(status === 'active' ? 'Plano salvo. O gestor do gabinete será provisionado dentro das permissões deste plano.' : 'Plano arquivado e indisponível para novas implantações.'); setShowForm(false); setEditing(null); setForm(empty()); refresh(); }
    catch(e) { if((e as {details?:{reason?:string}})?.details?.reason)setPendingOperation(''); onError(billingError(e)); }
    finally { setBusy(false); }
  };
  const archive = async (plan: PlatformPlan) => {
    onError(''); onNotice(''); setBusy(true);
    const operationId=newOperationId();setPendingOperation(operationId);
    try { await run<BillingReceipt>({ action: 'savePlan',operationId, planId: plan.id, expectedRevision: plan.revision, status: 'archived', plan: { name: plan.name, description: plan.description, monthlyAmountCents: plan.monthlyAmountCents, permissionIds: plan.permissionIds } }); setPendingOperation('');onNotice('Plano arquivado; acordos atuais preservam os snapshots.'); refresh(); }
    catch(e) { if((e as {details?:{reason?:string}})?.details?.reason)setPendingOperation(''); onError(billingError(e)); }
    finally { setBusy(false); }
  };
  const edit = (plan: PlatformPlan) => { setEditing(plan); setForm({ name: plan.name, description: plan.description, monthlyAmountCents: plan.monthlyAmountCents, permissionIds: [...plan.permissionIds] }); setPrice(moneyInput(plan.monthlyAmountCents)); setShowForm(true); };
  const groups = useMemo(() => {
    const titles: Record<string, string> = { office: 'Gestão de Gabinete', legislative: 'Legislativo', budget: 'Orçamento', political: 'Atuação Política' };
    const order = ['office', 'legislative', 'budget', 'political'];
    const grouped = permissions.reduce<Record<string, Permission[]>>((all, item) => ((all[item.areaId] ??= []).push(item), all), {});
    return order.map(area => ({ area, title: titles[area], items: grouped[area] ?? [] }));
  }, [permissions]);
  return <section className="mp-admin-content"><div className="mp-admin-heading"><div><h2>Planos</h2><p>Defina a mensalidade e o limite de permissões do gestor do gabinete.</p></div><Button className="mp-console-primary" onClick={()=>{setEditing(null);setForm(empty());setPrice('0,00');setShowForm(true);}}><Plus aria-hidden="true"/>Novo plano</Button></div>
    {pendingOperation&&<div className="mp-admin-uncertain"><span>O servidor ainda não confirmou esta operação.</span><Button className="mp-console-secondary" disabled={busy} onClick={async()=>{try{const r=await run<BillingReceipt|{version:1;operationId:string;status:'unknown'}>({action:'inspectOperation',operationId:pendingOperation});if(r.status==='unknown')onNotice('Ainda não há recibo; repita a mesma operação somente após revisar o estado.');else{setPendingOperation('');onNotice('Recibo confirmado.');refresh();}}catch(e){onError(billingError(e));}}}>Consultar recibo</Button></div>}
    <Dialog open={showForm} onOpenChange={value=>{if(!value&&!busy){setShowForm(false);}}}><DialogContent data-mp-theme={theme} className="mp-theme mp-console-surface mp-console-dialog mp-platform-admin-dialog" aria-describedby="plan-dialog-description"><DialogHeader><DialogTitle>{editing?'Editar revisão do plano':'Criar plano'}</DialogTitle><DialogDescription id="plan-dialog-description">Defina a mensalidade e os módulos que delimitam o acesso do gestor do gabinete.</DialogDescription></DialogHeader><div className="mp-admin-form-grid"><div><Label htmlFor="plan-name">Nome</Label><Input id="plan-name" maxLength={80} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></div><div><Label htmlFor="plan-price">Valor mensal (R$)</Label><Input id="plan-price" inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></div><div className="wide"><Label htmlFor="plan-description">Descrição</Label><textarea id="plan-description" maxLength={1000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div></div>
      <h4>Ações liberadas</h4><p className="mp-admin-help">Ative ou desative módulos inteiros. Dentro de cada módulo ativo, ajuste ações individuais se necessário. O gestor recebe somente o teto selecionado; privilégios da plataforma ficam fora do plano.</p><div className="mp-admin-permissions">{groups.map(({area,title,items})=>{const ids=items.map(item=>item.id);const selectedCount=ids.filter(id=>form.permissionIds.includes(id)).length;const enabled=selectedCount>0;return <details className="mp-admin-module-dropdown" data-enabled={enabled} key={area}><summary><span>{title}</span><label className="mp-admin-module-toggle" onClick={event=>event.stopPropagation()}><PrimeCheckbox aria-label={`${enabled?'Desativar':'Ativar'} módulo ${title}`} aria-checked={selectedCount>0&&selectedCount<ids.length?'mixed':selectedCount===ids.length} ref={element=>{if(element)element.indeterminate=selectedCount>0&&selectedCount<ids.length;}} checked={selectedCount===ids.length&&ids.length>0} onChange={()=>toggleModule(ids)} disabled={!ids.length}/><small>{selectedCount}/{items.length} ações</small></label></summary><div className="mp-admin-module-options">{items.length ? items.map(permission=><label key={permission.id}><PrimeCheckbox checked={form.permissionIds.includes(permission.id)} disabled={!enabled} onChange={()=>toggle(permission.id)}/><span>{permission.label}</span></label>) : <p className="mp-admin-help">Nenhuma ação disponível neste módulo.</p>}</div></details>})}</div>
      <p className="mp-admin-help">Ao criar o gabinete, o sistema provisiona automaticamente o perfil de gestão com estas permissões. Não é necessário criar perfis nesta etapa.</p>
      <div className="mp-admin-actions"><Button className="mp-console-secondary" onClick={()=>setShowForm(false)}>Cancelar</Button><Button className="mp-console-primary" disabled={busy||!form.name.trim()||!Number.isSafeInteger(cents(price))||cents(price)<0} onClick={()=>void save()}>{busy?'Salvando…':'Salvar plano'}</Button></div>
    </DialogContent></Dialog>
    {plans.length ? <div className="mp-admin-plan-grid">{plans.map(plan=><article key={plan.id} className="mp-admin-card mp-admin-plan"><div><span className={`mp-status mp-status-${plan.status}`}><span/>{plan.status==='active'?'Disponível':'Arquivado'}</span><h3>{plan.name}</h3><p>{plan.description||'Sem descrição.'}</p></div><strong>{brl(plan.monthlyAmountCents)}<small>/mês</small></strong><div className="mp-admin-plan-meta"><span>Revisão {plan.revision}</span><span>{plan.permissionIds.length} ações no limite</span></div><div className="mp-admin-actions"><Button className="mp-console-secondary" onClick={()=>edit(plan)}>Editar revisão</Button>{plan.status==='active'&&<Button className="mp-console-secondary" disabled={busy} onClick={()=>void archive(plan)}>Arquivar</Button>}</div></article>)}</div> : <div className="mp-console-empty mp-admin-empty-plans"><FileText aria-hidden="true"/><h3>Nenhum plano cadastrado</h3><p>Crie um plano antes de implantar um gabinete.</p></div>}
  </section>;
}

function Billing({ offices, plans, run, onNotice, onError, refresh, refreshKey }: { offices: PlatformOffice[]; plans: PlatformPlan[]; run: <T,>(request: Record<string, unknown>) => Promise<T>; onNotice: (value: string) => void; onError: (value: string) => void; refresh: () => void; refreshKey: number }) {
  const [from, setFrom] = useState(nowCompetence());
  const [to, setTo] = useState(nowCompetence());
  const [officeId, setOfficeId] = useState('');
  const [state, setState] = useState('');
  const [data, setData] = useState<InvoiceList | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<InvoiceDetail | null>(null);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}));
  const [observation, setObservation] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingOperation, setPendingOperation] = useState('');
  const [generateTenant, setGenerateTenant] = useState('');
  const [generateCompetence, setGenerateCompetence] = useState(nowCompetence());
  const [changeTenant, setChangeTenant] = useState('');
  const [changePlan, setChangePlan] = useState('');
  const [effective, setEffective] = useState('');
  const [impact, setImpact] = useState<PlanImpact | null>(null);
  const [changeRevision, setChangeRevision] = useState<number | null>(null);
  const [repricePlan, setRepricePlan] = useState('');
  const [repriceTenants, setRepriceTenants] = useState<string[]>([]);
  const [repriceReview, setRepriceReview] = useState(false);
  const [reason, setReason] = useState('');
  const load = async () => { onError(''); setLoading(true); try { setData(await run<InvoiceList>({action:'listInvoices',fromCompetence:from,toCompetence:to,...(officeId?{tenantId:officeId}:{}),...(state?{state}:{})})); } catch(e) { onError(billingError(e)); setData(null); } finally { setLoading(false); } };
  useEffect(()=>{void load();},[refreshKey]);
  const openInvoice = async (invoice: PlatformInvoice) => { onError(''); setBusy(true); try { setSelected(await run<InvoiceDetail>({action:'getInvoice',invoiceId:invoice.id})); } catch(e){onError(billingError(e));} finally{setBusy(false);} };
  const mutate = async (action: string, args: Record<string, unknown>) => { onError(''); onNotice(''); setBusy(true); const operationId=newOperationId();setPendingOperation(operationId); try { const result=await run<BillingReceipt>({action,operationId,...args});setPendingOperation(''); onNotice(result.items?.length ? `Reajuste confirmado: ${result.items.map(item=>`${item.tenantId} a partir de ${item.effectiveCompetence}`).join(' · ')}` : 'Operação confirmada e registrada.'); setAmount(''); setObservation(''); setImpact(null); await load(); if(selected) setSelected(await run<InvoiceDetail>({action:'getInvoice',invoiceId:selected.invoice.id})); refresh(); } catch(e){if((e as {details?:{reason?:string}})?.details?.reason)setPendingOperation('');onError(billingError(e));} finally{setBusy(false);} };
  const record = () => selected && mutate('recordPayment',{invoiceId:selected.invoice.id,expectedRevision:selected.invoice.revision,amountCents:cents(amount),paidOn,observation});
  const reverse = (entry: PaymentEntry) => { const reasonText=window.prompt('Informe o motivo do estorno auditado:'); if(reasonText?.trim()&&selected) void mutate('reversePayment',{invoiceId:selected.invoice.id,expectedRevision:selected.invoice.revision,paymentId:entry.id,reason:reasonText.trim()}); };
  const preview = async () => { if(!changeTenant||!changePlan||!effective)return; onError(''); setBusy(true); try{const [previewResult,agreement]=await Promise.all([run<PlanImpact>({action:'previewPlanChange',tenantId:changeTenant,planId:changePlan,planRevision:plans.find(p=>p.id===changePlan)?.revision,effectiveCompetence:effective}),run<DeploymentDetail>({action:'getDeployment',tenantId:changeTenant})]);setImpact(previewResult);setChangeRevision(agreement.revision);}catch(e){onError(billingError(e));}finally{setBusy(false);} };
  const change = () => { const p=plans.find(x=>x.id===changePlan); if(!p||!impact||changeRevision===null)return; void mutate('changePlan',{tenantId:changeTenant,planId:p.id,planRevision:p.revision,effectiveCompetence:effective,expectedRevision:changeRevision}); };
  const selectedPlan = plans.find(p=>p.id===repricePlan);
  return <section className="mp-admin-content"><div className="mp-admin-heading"><div><h2>Faturamento</h2><p>Controles manuais de cobrança. Não confirma liquidação bancária.</p></div><Button className="mp-console-secondary" disabled={loading} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>Atualizar</Button></div>
    {pendingOperation&&<div className="mp-admin-uncertain"><span>Consulte o recibo antes de repetir a operação.</span><Button className="mp-console-secondary" disabled={busy} onClick={async()=>{try{const r=await run<BillingReceipt|{version:1;operationId:string;status:'unknown'}>({action:'inspectOperation',operationId:pendingOperation});if(r.status==='unknown')onNotice('A operação ainda não tem recibo confirmado.');else{setPendingOperation('');onNotice('Recibo confirmado.');void load();refresh();}}catch(e){onError(billingError(e));}}}>Consultar recibo</Button></div>}
    <div className="mp-admin-card"><h3>Consultar cobranças</h3><div className="mp-admin-form-grid"><div><Label htmlFor="invoice-from">Da competência</Label><Input id="invoice-from" type="month" value={from} onChange={e=>setFrom(e.target.value)}/></div><div><Label htmlFor="invoice-to">Até a competência</Label><Input id="invoice-to" type="month" value={to} onChange={e=>setTo(e.target.value)}/></div><div><Label htmlFor="invoice-office">Gabinete</Label><select id="invoice-office" value={officeId} onChange={e=>setOfficeId(e.target.value)}><option value="">Todos</option>{offices.map(o=><option key={o.id} value={o.id}>{o.displayName}</option>)}</select></div><div><Label htmlFor="invoice-state">Situação</Label><select id="invoice-state" value={state} onChange={e=>setState(e.target.value)}><option value="">Todas</option><option value="pending">Pendente</option><option value="partial">Parcial</option><option value="paid">Pago</option><option value="overdue">Vencido</option></select></div></div><div className="mp-admin-actions"><Button className="mp-console-primary" disabled={loading||!from||!to} onClick={()=>void load()}>{loading?'Consultando…':'Aplicar filtros'}</Button></div>
      <div className="mp-admin-totals"><div><span>Devido</span><strong>{brl(data?.totals.dueCents??0)}</strong></div><div><span>Pago manualmente</span><strong>{brl(data?.totals.paidCents??0)}</strong></div><div><span>Saldo</span><strong>{brl(data?.totals.balanceCents??0)}</strong></div></div>
      <div className="mp-admin-table-wrap"><table className="mp-admin-table"><thead><tr><th>Competência</th><th>Gabinete</th><th>Plano</th><th>Vencimento</th><th>Devido / saldo</th><th>Situação</th><th></th></tr></thead><tbody>{data?.items.map(i=><tr key={i.id}><td>{i.competence}</td><td>{offices.find(o=>o.id===i.tenantId)?.displayName??i.tenantId}</td><td>{i.planName} · v{i.planRevision}</td><td>{i.dueOn}</td><td>{brl(i.dueCents)}<small>Saldo {brl(i.balanceCents)}</small></td><td><span className={`mp-status mp-status-${i.state}`}><span/>{({pending:'Pendente',partial:'Parcial',paid:'Pago',overdue:'Vencido'} as Record<string,string>)[i.state]}</span></td><td><Button className="mp-console-secondary" variant="ghost" onClick={()=>void openInvoice(i)}>Detalhes</Button></td></tr>)}</tbody></table>{!data?.items.length&&!loading&&<div className="mp-console-empty"><CircleDollarSign aria-hidden="true"/><h3>Nenhuma cobrança nesta consulta</h3><p>Emita uma competência elegível para registrar uma cobrança.</p></div>}</div>
    </div>
    <div className="mp-admin-card"><h3>Emitir competência</h3><p>A emissão é explícita e idempotente. Não cria cobranças antecipadas.</p><div className="mp-admin-form-grid"><div><Label htmlFor="generate-tenant">Gabinete</Label><select id="generate-tenant" value={generateTenant} onChange={e=>setGenerateTenant(e.target.value)}><option value="">Selecione</option>{offices.filter(o=>o.status!=='cancelled').map(o=><option key={o.id} value={o.id}>{o.displayName}</option>)}</select></div><div><Label htmlFor="generate-month">Competência</Label><Input id="generate-month" type="month" value={generateCompetence} onChange={e=>setGenerateCompetence(e.target.value)}/></div></div><Button className="mp-console-primary" disabled={busy||!generateTenant} onClick={()=>void mutate('generateInvoice',{tenantId:generateTenant,competence:generateCompetence})}>Gerar cobrança</Button></div>
    <div className="mp-admin-card"><h3>Troca de plano por competência</h3><p>Confira o impacto sobre perfis e usuários antes de agendar. Atribuições não são apagadas.</p><div className="mp-admin-form-grid"><div><Label htmlFor="change-tenant">Gabinete</Label><select id="change-tenant" value={changeTenant} onChange={e=>{setChangeTenant(e.target.value);setImpact(null);}}><option value="">Selecione</option>{offices.filter(o=>o.status==='active').map(o=><option key={o.id} value={o.id}>{o.displayName}</option>)}</select></div><div><Label htmlFor="change-plan">Novo plano</Label><select id="change-plan" value={changePlan} onChange={e=>{setChangePlan(e.target.value);setImpact(null);}}><option value="">Selecione</option>{plans.map(p=><option key={p.id} value={p.id}>{p.name} · {brl(p.monthlyAmountCents)}</option>)}</select></div><div><Label htmlFor="change-effective">Competência futura</Label><Input id="change-effective" type="month" value={effective} onChange={e=>{setEffective(e.target.value);setImpact(null);}}/></div></div><Button className="mp-console-secondary" disabled={busy||!changeTenant||!changePlan||!effective} onClick={()=>void preview()}>Pré-visualizar impacto</Button>{impact&&<div className="mp-admin-impact"><strong>{impact.affectedProfiles.length} perfis e {impact.affectedUsers.length} usuários afetados</strong><p>{impact.removedPermissionIds.length} ações deixarão de ser efetivas. As atribuições permanecem registradas.</p><Button className="mp-console-primary" disabled={busy} onClick={change}>Confirmar troca de plano</Button></div>}</div>
    <div className="mp-admin-card"><h3>Reajustar preço</h3><p>Selecione explicitamente os gabinetes. A cobrança imediatamente seguinte mantém o preço atual; cobranças emitidas não são reescritas.</p><div className="mp-admin-form-grid"><div><Label htmlFor="reprice-plan">Plano/preço</Label><select id="reprice-plan" value={repricePlan} onChange={e=>{setRepricePlan(e.target.value);setRepriceReview(false);}}><option value="">Selecione</option>{plans.map(p=><option key={p.id} value={p.id}>{p.name} · {brl(p.monthlyAmountCents)}</option>)}</select></div><div className="wide"><Label htmlFor="reprice-reason">Motivo do reajuste</Label><Input id="reprice-reason" maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);setRepriceReview(false);}}/></div></div><fieldset className="mp-admin-office-checks"><legend>Gabinetes selecionados</legend>{offices.filter(o=>o.status==='active').map(o=><label key={o.id}><PrimeCheckbox checked={repriceTenants.includes(o.id)} onChange={e=>{setRepriceTenants(curr=>e.target.checked?[...curr,o.id]:curr.filter(id=>id!==o.id));setRepriceReview(false);}}/>{o.displayName}</label>)}</fieldset>{repriceReview&&<div className="mp-admin-impact"><strong>Reajustar {repriceTenants.length} gabinete(s) para {selectedPlan?brl(selectedPlan.monthlyAmountCents):'—'}?</strong><p>A mudança de preço começa na segunda cobrança cujo vencimento seja posterior à alteração, conforme o calendário civil America/Sao_Paulo. A próxima cobrança mantém o valor atual.</p></div>}<Button className="mp-console-primary" disabled={busy||!selectedPlan||!repriceTenants.length||repriceTenants.length>50||!reason.trim()} onClick={async()=>{if(!selectedPlan)return;if(!repriceReview){setRepriceReview(true);return;}setBusy(true);onError('');try{const agreements=await Promise.all(repriceTenants.map(tenantId=>run<DeploymentDetail>({action:'getDeployment',tenantId})));const expectedRevisions=Object.fromEntries(agreements.map(item=>[item.tenantId,item.revision]));await mutate('repriceCabinets',{planId:selectedPlan.id,planRevision:selectedPlan.revision,tenantIds:repriceTenants,expectedRevisions,reason:reason.trim()});setRepriceReview(false);}catch(e){onError(billingError(e));}finally{setBusy(false);}}}>{repriceReview?'Confirmar reajuste':'Revisar reajuste dos selecionados'}</Button></div>
    {selected&&<section className="mp-admin-card"><div className="mp-admin-heading"><div><h3>{selected.invoice.competence} · {selected.invoice.planName}</h3><p>{selected.invoice.dueOn} · {brl(selected.invoice.balanceCents)} em aberto</p></div><Button variant="ghost" onClick={()=>setSelected(null)}>Fechar</Button></div><div className="mp-admin-table-wrap"><table className="mp-admin-table"><thead><tr><th>Tipo</th><th>Data</th><th>Valor</th><th>Autor (UID)</th><th>Observação/motivo</th><th></th></tr></thead><tbody>{selected.entries.map(entry=><tr key={entry.id}><td>{entry.kind==='payment'?'Pagamento':'Estorno'}</td><td>{entry.paidOn}</td><td>{brl(entry.amountCents)}</td><td>{entry.authorUid}</td><td>{entry.observation||'—'}</td><td>{entry.kind==='payment'&&<Button className="mp-console-danger" disabled={busy} onClick={()=>reverse(entry)}>Estornar</Button>}</td></tr>)}</tbody></table></div><div className="mp-admin-form-grid"><div><Label htmlFor="payment-value">Valor recebido (R$)</Label><Input id="payment-value" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></div><div><Label htmlFor="payment-date">Data do registro</Label><Input id="payment-date" type="date" max={new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'})} value={paidOn} onChange={e=>setPaidOn(e.target.value)}/></div><div className="wide"><Label htmlFor="payment-observation">Observação</Label><Input id="payment-observation" maxLength={500} value={observation} onChange={e=>setObservation(e.target.value)}/></div></div><Button className="mp-console-primary" disabled={busy||!Number.isSafeInteger(cents(amount))||cents(amount)<=0||cents(amount)>selected.invoice.balanceCents} onClick={()=>void record()}>Registrar pagamento manual</Button></section>}
  </section>;
}

