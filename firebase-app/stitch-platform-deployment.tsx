import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, StitchPageLoading } from '../components/stitch/components';
import type { PlatformRequest } from '../app/stitch-test/platform-source';
import { validCpf } from '../lib/stitch-cpf';

type Source = { request(input: PlatformRequest): Promise<unknown> };
type Plan = { id: string; revision: number; status: string; name: string; monthlyAmountCents: number };
type Identity = { source: 'camara' | 'senado'; id: string; name: string; uf: string; party: string };
type Term = { effectiveCompetence: string; planId: string; planRevision: number; planName: string; monthlyAmountCents: number; permissionIds: string[] };
type Detail = { terms: Term[]; cancellationReason: string | null; negotiationReason: string | null; tenantId: string; revision: number; status: string; identity: { name: string; source: string; uf: string; cpf: string | null }; baseYear: number; sourceMode: string; dueDay: number; administratorUid: string | null; invitation: { revision: number; state: string; recipient: string | null; expiresAt: string }; requirements: Array<{ code: string; status: string }> };
function parseDetail(value: unknown, tenantId: string): Detail {
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  const nullable = (v: unknown) => v === null || typeof v === 'string';
  if (!object(value) || value.version !== 1 || value.tenantId !== tenantId || !integer(value.revision) || !['onboarding','active','paused','cancelled'].includes(String(value.status)) || !integer(value.baseYear) || value.baseYear < 2000 || value.baseYear > 2100 || !integer(value.dueDay) || value.dueDay < 1 || value.dueDay > 31 || !['public','authenticated'].includes(String(value.sourceMode)) || !nullable(value.administratorUid) || !nullable(value.cancellationReason) || !nullable(value.negotiationReason)) throw new Error('Detalhes incompatíveis');
  const identity = value.identity, invite = value.invitation;
  if (!object(identity) || typeof identity.name !== 'string' || !['camara','senado'].includes(String(identity.source)) || typeof identity.uf !== 'string' || !nullable(identity.cpf) || !object(invite) || !integer(invite.revision) || !['pending','accepted','expired','revoked'].includes(String(invite.state)) || !nullable(invite.recipient) || typeof invite.expiresAt !== 'string' || !Number.isFinite(Date.parse(invite.expiresAt))) throw new Error('Detalhes incompatíveis');
  if (!Array.isArray(value.terms) || !value.terms.length || !value.terms.every(term => object(term) && typeof term.effectiveCompetence === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(term.effectiveCompetence) && typeof term.planId === 'string' && integer(term.planRevision) && typeof term.planName === 'string' && integer(term.monthlyAmountCents) && Array.isArray(term.permissionIds) && term.permissionIds.every(id => typeof id === 'string')) || !Array.isArray(value.requirements) || !value.requirements.every(item => object(item) && typeof item.code === 'string' && ['ready','pending'].includes(String(item.status)))) throw new Error('Detalhes incompatíveis');
  return value as unknown as Detail;
}
type Issued = { token: string; recipient: string; expiresAt: string };
const states: Record<string, string> = { active: 'Ativo', onboarding: 'Em implantação', paused: 'Pausado', cancelled: 'Cancelado', pending: 'Pendente', accepted: 'Aceito', expired: 'Expirado', revoked: 'Revogado' };
const labels: Record<string, string> = { official_identity: 'Identidade parlamentar', configuration: 'Configuração', plan: 'Plano vigente', initial_administrator_invitation: 'Convite inicial' };
function issuedResult(value: unknown, operationId: string): value is { version: 1; operationId: string; status: 'completed'; resourceId: string; revision: number; invitationRevision: number; expiresAt: string; token?: string } {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return r.version === 1 && r.operationId === operationId && r.status === 'completed' && typeof r.resourceId === 'string' && Number.isSafeInteger(r.revision) && Number.isSafeInteger(r.invitationRevision) && typeof r.expiresAt === 'string' && (r.token === undefined || (typeof r.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(r.token)));
}
function inviteUrl(issued: Issued) {
  return `${location.origin}${location.pathname}#/ativar-mandato?${new URLSearchParams({ convite: issued.token, email: issued.recipient, cenario: 'ready', origem: 'plataforma' })}`;
}
function Invitation({ issued }: { issued: Issued }) {
  return <div className="rounded atomic-border p-4 mt-4"><strong>Convite emitido em TEST</strong><p className="text-body-sm mt-2">Compartilhamento manual simulado; nenhum e-mail foi enviado. O link é mostrado somente nesta resposta e funciona nesta aba TEST até que ela seja recarregada.</p><label className="block text-label-lg mt-2">Link do convite<input className="stitch-input" readOnly value={inviteUrl(issued)} onFocus={e => e.currentTarget.select()}/></label><p className="text-body-sm mt-2">Expira em {new Date(issued.expiresAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</p><Link className="inline-block underline mt-3" to={inviteUrl(issued).split('#')[1]}>Abrir convite nesta sessão TEST</Link></div>;
}
export function StitchDeploymentCreate({ source, plans, onClose, onChanged }: { source: Source; plans: Plan[]; onClose: () => void; onChanged: () => void }) {
  const [house, setHouse] = useState<'camara' | 'senado'>('camara');
  const [identities, setIdentities] = useState<Identity[] | null>(null);
  const [identityId, setIdentityId] = useState('');
  const [cpf, setCpf] = useState('');
  const [planId, setPlanId] = useState('');
  const [recipient, setRecipient] = useState('');
  const [year, setYear] = useState('2026');
  const [sourceMode, setSourceMode] = useState<'public' | 'authenticated'>('public');
  const [dueDay, setDueDay] = useState('10');
  const [negotiated, setNegotiated] = useState('');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [issued, setIssued] = useState<Issued | null>(null);
  const [confirmedWithoutToken, setConfirmedWithoutToken] = useState(false);
  const operation = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => { let active = true; setIdentities(null); setIdentityId(''); setMessage(''); source.request({ version: 1, action: 'listIdentityCatalog', source: house }).then(response => {
    if (!response || typeof response !== 'object' || !('version' in response) || response.version !== 1 || !('source' in response) || response.source !== house || !('items' in response) || !Array.isArray(response.items) || !response.items.every(item => item && typeof item === 'object' && item.source === house && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.uf === 'string' && typeof item.party === 'string')) throw new Error('Catálogo inválido');
    if (active) setIdentities(response.items as Identity[]);
  }).catch(() => { if (active) setMessage('Não foi possível carregar o catálogo de identidades.'); }); return () => { active = false; }; }, [house, source]);
  const identity = identities?.find(item => item.id === identityId);
  const plan = plans.find(item => item.id === planId && item.status === 'active');
  const normalized = negotiated.replace(',', '.');
  const negotiatedCents = negotiated ? (/^\d+(?:\.\d{1,2})?$/.test(normalized) ? Math.round(Number(normalized) * 100) : -1) : undefined;
  const eligible = !!identity && !!plan && validCpf(cpf) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim()) && Number.isInteger(Number(year)) && Number(year) >= 2000 && Number(year) <= 2100 && Number.isInteger(Number(dueDay)) && Number(dueDay) >= 1 && Number(dueDay) <= 31 && (negotiatedCents === undefined || (Number.isSafeInteger(negotiatedCents) && negotiatedCents >= 0 && negotiatedCents <= 100000000000 && !!reason.trim()));
  async function submit() {
    if (!eligible || !identity || !plan || busy) return;
    const fields = { identity: { source: house, id: identity.id, cpf: cpf.replace(/\D/g, '') }, planId: plan.id, planRevision: plan.revision, recipient: recipient.trim().toLowerCase(), baseYear: Number(year), sourceMode, dueDay: Number(dueDay), ...(negotiatedCents === undefined ? {} : { negotiatedAmountCents: negotiatedCents, negotiationReason: reason.trim() }) };
    const fingerprint = JSON.stringify(fields);
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, id: crypto.randomUUID() };
    const operationId = operation.current.id;
    setBusy(true); setMessage('');
    try {
      const result = await source.request({ version: 1, action: 'createDeployment', operationId, ...fields });
      if (!issuedResult(result, operationId)) throw new Error('Recibo incompatível');
      if (result.token) setIssued({ token: result.token, recipient: fields.recipient, expiresAt: result.expiresAt });
      else setConfirmedWithoutToken(true);
      setCpf(''); onChanged();
    } catch (error) { const reasonCode = (error as { details?: { reason?: string } })?.details?.reason; setMessage(reasonCode === 'OFFICIAL_IDENTITY_ALREADY_BOUND' ? 'Essa identidade já está vinculada a uma implantação ativa.' : 'Não foi possível confirmar a implantação. Tente novamente.'); }
    finally { setBusy(false); }
  }
  return <Card title="Implantação do gabinete">{issued ? <><Invitation issued={issued}/><Button className="mt-4" onClick={onClose}>Concluir</Button></> : confirmedWithoutToken ? <><p role="status">Operação confirmada. O token não está disponível nesta resposta; solicite reemissão para gerar outro link.</p><Button className="mt-4" onClick={onClose}>Concluir</Button></> : <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (review) void submit(); else setReview(true); }} onChange={() => { if (review) setReview(false); }}>
    <p className="text-body-sm">Selecione uma identidade do catálogo TEST e os termos da implantação.</p><label className="text-label-lg">Casa legislativa<select className="stitch-input" value={house} onChange={e => setHouse(e.target.value as typeof house)}><option value="camara">Câmara dos Deputados</option><option value="senado">Senado Federal</option></select></label><label className="text-label-lg">Identidade parlamentar<select className="stitch-input" value={identityId} required disabled={!identities} onChange={e => setIdentityId(e.target.value)}><option value="">Selecione</option>{identities?.map(item => <option key={item.id} value={item.id}>{item.name} · {item.uf.toUpperCase()} · {item.party}</option>)}</select></label><label className="text-label-lg">CPF do parlamentar<input className="stitch-input" value={cpf} autoComplete="off" inputMode="numeric" maxLength={14} onChange={e => setCpf(e.target.value)} required/><small className="block">Use dados sintéticos em TEST. A validação não confirma a identidade oficial.</small></label>
    <label className="text-label-lg">Plano<select className="stitch-input" value={planId} required onChange={e => setPlanId(e.target.value)}><option value="">Selecione</option>{plans.filter(item => item.status === 'active').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-label-lg">E-mail do administrador inicial<input className="stitch-input" type="email" required autoComplete="off" value={recipient} onChange={e => setRecipient(e.target.value)}/></label><div className="grid sm:grid-cols-2 gap-4"><label className="text-label-lg">Exercício<input className="stitch-input" type="number" min={2000} max={2100} required value={year} onChange={e => setYear(e.target.value)}/></label><label className="text-label-lg">Dia de vencimento<input className="stitch-input" type="number" min={1} max={31} required value={dueDay} onChange={e => setDueDay(e.target.value)}/></label></div><label className="text-label-lg">Preferência de integração<select className="stitch-input" value={sourceMode} onChange={e => setSourceMode(e.target.value as typeof sourceMode)}><option value="public">Fontes públicas</option><option value="authenticated">Fontes autenticadas (configuração pendente)</option></select></label><label className="text-label-lg">Valor negociado opcional (R$)<input className="stitch-input" inputMode="decimal" value={negotiated} onChange={e => setNegotiated(e.target.value)}/></label>{negotiated && <label className="text-label-lg">Motivo do valor negociado<input className="stitch-input" maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>}
    {review && <div className="rounded atomic-border p-4"><strong>Revise a implantação</strong><p>{identity?.name} · {identity?.uf.toUpperCase()} · Plano {plan?.name}</p><p>Exercício {year} · Vencimento dia {dueDay}</p><p>O convite será emitido para o e-mail informado. A primeira cobrança ocorre no mês seguinte à ativação.</p></div>}{message && <p role="alert">{message}</p>}<div className="flex flex-wrap gap-2"><Button type="submit" disabled={!eligible || busy}>{busy ? 'Processando…' : review ? 'Criar gabinete e emitir convite' : 'Revisar implantação'}</Button><Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button></div>
  </form>}</Card>;
}

export function StitchDeploymentDetail({ source, tenantId, onClose, onChanged }: { source: Source; tenantId: string; onClose: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [recipient, setRecipient] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [baseYear, setBaseYear] = useState('2026');
  const [sourceMode, setSourceMode] = useState<'public' | 'authenticated'>('public');
  const [dueDay, setDueDay] = useState('10');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [issued, setIssued] = useState<Issued | null>(null);
  const operation = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => {
    let active = true;
    source.request({ version: 1, action: 'getDeployment', tenantId }).then(value => {
      const checked = parseDetail(value, tenantId);
      if (active) { setDetail(checked); setRecipient(checked.invitation.recipient ?? ''); setBaseYear(String(checked.baseYear)); setSourceMode(checked.sourceMode === 'authenticated' ? 'authenticated' : 'public'); setDueDay(String(checked.dueDay)); }
    }).catch(() => { if (active) setMessage('Não foi possível carregar os detalhes.'); });
    return () => { active = false; };
  }, [source, tenantId]);
  async function reissue() {
    if (!detail || busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) return;
    const fields = { tenantId, expectedRevision: detail.revision, recipient: recipient.trim().toLowerCase() };
    const fingerprint = JSON.stringify(fields);
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, id: crypto.randomUUID() };
    const operationId = operation.current.id;
    setBusy(true); setMessage('');
    try {
      const result = await source.request({ version: 1, action: 'reissueAdministratorInvitation', operationId, ...fields });
      if (!issuedResult(result, operationId) || result.resourceId !== tenantId) throw new Error('Recibo inválido');
      if (result.token) setIssued({ token: result.token, recipient: fields.recipient, expiresAt: result.expiresAt });
      else setMessage('Operação confirmada, mas o token não está disponível. Solicite nova emissão para obter outro link.');
      setDetail({ ...detail, requirements: detail.requirements.map(item => item.code === 'initial_administrator_invitation' ? { ...item, status: 'ready' } : item), revision: result.revision, invitation: { ...detail.invitation, revision: result.invitationRevision, recipient: fields.recipient, state: 'pending', expiresAt: result.expiresAt } });
      setConfirm(false); onChanged();
    } catch (error) { setMessage((error as { details?: { reason?: string } })?.details?.reason === 'REVISION_CONFLICT' ? 'A implantação mudou. Feche e abra os detalhes novamente.' : 'Não foi possível confirmar a reemissão.'); }
    finally { setBusy(false); }
  }
  async function updateDeployment(action: 'configureDeployment' | 'activateDeployment' | 'cancelDeployment') {
    if (!detail || busy) return;
    const extra = action === 'configureDeployment' ? { baseYear: Number(baseYear), sourceMode, dueDay: Number(dueDay) } : action === 'cancelDeployment' ? { reason: cancelReason.trim() } : {};
    const fields = { tenantId, expectedRevision: detail.revision, ...extra };
    const fingerprint = JSON.stringify({ action, ...fields });
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, id: crypto.randomUUID() };
    const operationId = operation.current.id;
    setBusy(true); setMessage('');
    let confirmed = false;
    try {
      const request = { version: 1, action, operationId, ...fields } as PlatformRequest;
      const response = await source.request(request);
      if (!response || typeof response !== 'object' || !('version' in response) || response.version !== 1 || !('operationId' in response) || response.operationId !== operationId || !('status' in response) || response.status !== 'completed' || !('resourceId' in response) || response.resourceId !== tenantId || !('revision' in response) || !Number.isSafeInteger(response.revision)) throw new Error('Recibo inválido');
      confirmed = true; onChanged();
      const fresh = await source.request({ version: 1, action: 'getDeployment', tenantId });
      setDetail(parseDetail(fresh, tenantId)); operation.current = null; setConfirmActivate(false); setConfirmCancel(false); setCancelReason('');
      if (action === 'cancelDeployment') setIssued(null);
      setMessage(action === 'configureDeployment' ? 'Configuração salva em TEST.' : action === 'activateDeployment' ? 'Gabinete ativado em TEST.' : 'Gabinete cancelado em TEST.');
      onChanged();
    } catch (error) {
      const reason = (error as { details?: { reason?: string } })?.details?.reason;
      setMessage(confirmed ? 'Operação confirmada, mas não foi possível atualizar os detalhes. Volte à listagem e consulte novamente.' : reason === 'REVISION_CONFLICT' ? 'A implantação mudou. Feche e abra os detalhes novamente.' : reason === 'ONBOARDING_INCOMPLETE' ? 'A implantação não está pronta para ativação.' : 'Não foi possível confirmar a operação.');
    } finally { setBusy(false); }
  }
  return <Card title={detail?.identity.name ?? 'Detalhes da implantação'}>{!detail ? <StitchPageLoading size="compact" label={message || 'Carregando implantação…'}/> : <><p>{detail.identity.source === 'camara' ? 'Câmara dos Deputados' : 'Senado Federal'} · {detail.identity.uf.toUpperCase()} · Exercício {detail.baseYear}</p><dl className="grid sm:grid-cols-2 gap-3 mt-4"><div><dt>Situação</dt><dd>{states[detail.status] ?? detail.status}</dd></div><div><dt>Administrador vinculado</dt><dd>{detail.administratorUid ? 'Sim' : 'Ainda não'}</dd></div><div><dt>Convite</dt><dd>{states[detail.invitation.state] ?? detail.invitation.state}</dd></div><div><dt>Vencimento</dt><dd>Dia {detail.dueDay}</dd></div></dl><section className="mt-5"><h3 className="font-headline text-title-md">Histórico de planos e valores</h3><div className="overflow-x-auto mt-2"><table className="w-full text-left text-body-sm"><thead><tr><th className="p-2">Vigência</th><th className="p-2">Plano</th><th className="p-2">Mensalidade</th><th className="p-2">Ações no teto</th></tr></thead><tbody>{detail.terms.map(term => <tr key={term.effectiveCompetence} className="border-t border-light-outline-variant dark:border-dark-outline-variant"><td className="p-2">{term.effectiveCompetence}</td><td className="p-2">{term.planName}</td><td className="p-2">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(term.monthlyAmountCents / 100)}</td><td className="p-2">{term.permissionIds.length}</td></tr>)}</tbody></table></div></section>{detail.negotiationReason && <p className="text-body-sm mt-3">Motivo do valor negociado: {detail.negotiationReason}</p>}{detail.cancellationReason && <section className="mt-4"><h3 className="font-headline text-title-md">Motivo do cancelamento</h3><p>{detail.cancellationReason}</p></section>}<h3 className="font-headline text-title-md mt-5">Prontidão</h3><ul className="mt-2">{detail.requirements.map(item => <li key={item.code}>{labels[item.code] ?? item.code}: {item.status === 'ready' ? 'Pronto' : 'Pendente'}</li>)}</ul>
    {detail.status === 'onboarding' && <section className="mt-5"><h3 className="font-headline text-title-md">Configuração da implantação</h3><form className="grid sm:grid-cols-3 gap-3 mt-3" onSubmit={e => { e.preventDefault(); void updateDeployment('configureDeployment'); }}><label className="text-label-lg">Exercício<input className="stitch-input" type="number" min={2000} max={2100} required value={baseYear} onChange={e => setBaseYear(e.target.value)}/></label><label className="text-label-lg">Integração<select className="stitch-input" value={sourceMode} onChange={e => setSourceMode(e.target.value as typeof sourceMode)}><option value="public">Fontes públicas</option><option value="authenticated">Fontes autenticadas</option></select></label><label className="text-label-lg">Dia de vencimento<input className="stitch-input" type="number" min={1} max={31} required value={dueDay} onChange={e => setDueDay(e.target.value)}/></label><Button type="submit" disabled={busy}>Salvar configuração</Button></form><p className="text-body-sm mt-2">A preferência de integração não confirma uma sincronização.</p><Button className="mt-3" disabled={busy || detail.requirements.some(item => item.status !== 'ready')} onClick={() => { if (confirmActivate) void updateDeployment('activateDeployment'); else setConfirmActivate(true); }}>{confirmActivate ? 'Confirmar ativação' : 'Revisar ativação'}</Button>{confirmActivate && <p className="text-body-sm mt-2">A ativação começa a contar para o faturamento a partir do mês seguinte.</p>}</section>}
    {detail.status !== 'cancelled' && <section className="mt-5"><h3 className="font-headline text-title-md">Cancelar gabinete</h3><p className="text-body-sm mt-1">O cancelamento é definitivo; dados e histórico são preservados e o convite pendente é revogado.</p><label className="block text-label-lg mt-2">Motivo do cancelamento<textarea className="stitch-input" maxLength={500} value={cancelReason} onChange={e => { setCancelReason(e.target.value); setConfirmCancel(false); }}/></label><Button variant="secondary" className="mt-3" disabled={busy || !cancelReason.trim()} onClick={() => { if (confirmCancel) void updateDeployment('cancelDeployment'); else setConfirmCancel(true); }}>{confirmCancel ? 'Confirmar cancelamento' : 'Revisar cancelamento'}</Button>{confirmCancel && <p role="alert" className="text-body-sm mt-2">Confirme o cancelamento definitivo deste gabinete em TEST.</p>}</section>}
    {!detail.administratorUid && detail.status !== 'cancelled' && <div className="mt-5"><h3 className="font-headline text-title-md">Reemitir convite</h3><p className="text-body-sm mt-1">A reemissão invalida o convite anterior e não envia e-mail. Em TEST, a revogação é simulada apenas nesta aba e o estado é perdido ao recarregar.</p><label className="block text-label-lg mt-2">E-mail do administrador<input className="stitch-input" type="email" value={recipient} onChange={e => { setRecipient(e.target.value); setConfirm(false); }}/></label><Button className="mt-3" disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())} onClick={() => { if (confirm) void reissue(); else setConfirm(true); }}>{busy ? 'Processando…' : confirm ? 'Confirmar reemissão' : 'Revisar reemissão'}</Button>{confirm && <p className="text-body-sm mt-2">Confirme a emissão para o endereço informado.</p>}</div>}
    {issued && <Invitation issued={issued}/>}</>}{message && <p role="alert" className="mt-4">{message}</p>}<Button variant="secondary" className="mt-4" onClick={onClose} disabled={busy}>Voltar</Button></Card>;
}
