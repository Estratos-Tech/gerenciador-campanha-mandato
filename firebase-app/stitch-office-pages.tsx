import {PublicIntakePage} from './stitch-political/intake';
import { useEffect, useMemo, useState } from 'react';
import QRCode from 'react-qr-code';
import { Button, Card, Icon, StitchPageLoading } from '../components/stitch/components';
import { createStitchTeamSource, createStitchIntegrationSource, createStitchPersonalSource } from '../lib/stitch-office-source';
import { validMemberV2, validPermission, validProfile, validReceiptV2, validSummary, validV2List, profileFailure, type TeamMemberV2, type PermissionV2, type ProfileV2 } from '../lib/mandato-profiles-v2';
import { attemptNames, credentialNames, displaySourceDate, integrationErrorReason, integrationMessage, sourceNames, validIntegrationHealth, type IntegrationHealth } from '../lib/mandato-integrations-design';

type Scope = { tenantId: string; actorUid: string; permissions: readonly string[]; onDenied: () => void };
const field = 'stitch-input';
const badge = 'stitch-badge bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container';
const danger = 'text-light-error dark:text-dark-error';
const issuedTestLinks = new Map<string, { linkId: string; token: string; expiresAt: string }>();
const failure = (error: unknown) => profileFailure(error).message;
function Heading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <header className="mb-6"><p className="text-label-sm uppercase tracking-widest text-light-primary dark:text-dark-primary">{eyebrow}</p><h1 className="font-headline text-display-lg mt-2">{title}</h1><p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2">{description}</p></header>;
}
function Scenario({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="text-label-sm">Cenário TEST<select className={field} value={value} onChange={event => onChange(event.target.value)}><option value="normal">Dados disponíveis</option><option value="unavailable">Serviço indisponível</option><option value="denied">Acesso negado</option><option value="malformed">Resposta incompatível</option></select></label>;
}
function Notice({ error, message }: { error: string; message: string }) {
  return <>{error && <p role="alert" className={`rounded-lg border p-3 mb-4 ${danger}`}>{error}</p>}{message && <p role="status" className="rounded-lg bg-light-secondary-container/60 dark:bg-dark-secondary-container/30 p-3 mb-4">{message}</p>}</>;
}

export function StitchTeamPage({ tenantId, actorUid, permissions, onDenied }: Scope) {
  const [scenario, setScenario] = useState('normal');
  const source = useMemo(() => createStitchTeamSource(import.meta.env.MODE.toUpperCase(), tenantId, actorUid, permissions, scenario), [tenantId, actorUid, permissions, scenario]);
  const [tab, setTab] = useState<'profiles' | 'members'>('profiles');
  const [profiles, setProfiles] = useState<ProfileV2[]>([]);
  const [members, setMembers] = useState<TeamMemberV2[]>([]);
  const [catalog, setCatalog] = useState<PermissionV2[]>([]);
  const [policyRevision, setPolicy] = useState(0);
  const [selectedId, setSelected] = useState('');
  const [memberId, setMember] = useState('');
  const [name, setName] = useState('');
  const [selectedGrants, setGrants] = useState<string[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const can = (grant: string) => permissions.includes(grant);
  useEffect(() => {
    let alive = true;
    setLoading(true); setError(''); setProfiles([]); setMembers([]); setCatalog([]);
    const pages = async <T,>(action: string, valid: (value: unknown) => value is T, extra: Record<string, unknown> = {}) => {
      let cursor: string | null = null, policy: number | null = null;
      const rows: T[] = [];
      do {
        const value = await source.request({ version: 2, action, pageSize: 50, ...extra, ...(cursor ? { cursor } : {}) });
        if (!validV2List(value, valid) || policy !== null && policy !== value.policyRevision) throw Error('C02_RESPONSE_INVALID');
        policy = value.policyRevision; rows.push(...value.items); cursor = value.nextCursor;
        if (rows.length > 500) throw Error('C02_RESPONSE_INVALID');
      } while (cursor);
      return { rows, policy: policy ?? 0 };
    };
    Promise.all([
      can('gabinete.perfis.read') ? pages('listProfiles', validSummary, { status: 'active' }) : Promise.resolve({ rows: [], policy: 0 }),
      can('gabinete.perfis.read') ? pages('listPermissionCatalog', validPermission) : Promise.resolve({ rows: [], policy: 0 }),
      can('gabinete.equipe.read') ? pages('listMembers', validMemberV2) : Promise.resolve({ rows: [], policy: 0 }),
    ]).then(async ([profilePage, permissionPage, memberPage]) => {
      if (!alive) return;
      const revisions = [profilePage.policy, permissionPage.policy, memberPage.policy].filter(Boolean);
      if (new Set(revisions).size > 1) throw Error('C02_RESPONSE_INVALID');
      const full = await Promise.all(profilePage.rows.map(async summary => {
        const value = await source.request({ version: 2, action: 'getProfile', profileId: summary.id });
        if (!value || typeof value !== 'object' || !('profile' in value) || !validProfile(value.profile)) throw Error('C02_RESPONSE_INVALID');
        return value.profile;
      }));
      if (!alive) return;
      setProfiles(full); setCatalog(permissionPage.rows); setMembers(memberPage.rows); setPolicy(revisions[0] ?? 0);
      setSelected(current => full.some(row => row.id === current) ? current : full.find(row => row.name === 'Assessor Orçamentário & Político')?.id ?? full[0]?.id ?? '');
      setMember(current => memberPage.rows.some(row => row.uid === current) ? current : memberPage.rows.find(row => row.uid === 'test-carlos')?.uid ?? memberPage.rows.find(row => row.uid !== actorUid)?.uid ?? '');
    }).catch(reason => { if (!alive) return; setError(failure(reason)); if (profileFailure(reason).denied) onDenied(); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [source, reload, tenantId, actorUid, permissions, onDenied]);
  const selected = profiles.find(row => row.id === selectedId);
  const member = members.find(row => row.uid === memberId);
  useEffect(() => { if (selected) { setName(selected.name); setGrants([...selected.permissionIds]); } }, [selectedId, profiles]);
  useEffect(() => { if (member) setSelectedProfiles([...member.profileIds]); }, [memberId, members]);
  async function mutate(input: { version: 2; action: string; operationId: string; [key: string]: unknown }) {
    if (busy || pending) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const value = await source.request(input);
      if (!validReceiptV2(value, input.operationId)) throw Error('C02_RESPONSE_INVALID');
      setMessage('Alteração confirmada em TEST.'); setReload(value => value + 1);
    } catch (reason) {
      setError(failure(reason));
      if (profileFailure(reason).uncertain) setPending(input.operationId);
      if (profileFailure(reason).denied) onDenied();
    } finally { setBusy(false); }
  }
  async function inspect() {
    if (!pending) return;
    setBusy(true);
    try {
      const value = await source.request({ version: 2, action: 'inspectOperation', operationId: pending });
      if (validReceiptV2(value, pending)) { setPending(null); setMessage('Operação confirmada. Dados relidos.'); setReload(value => value + 1); }
      else setError('A operação ainda não foi confirmada. Consulte novamente com o mesmo identificador.');
    } catch (reason) { setError(failure(reason)); }
    finally { setBusy(false); }
  }
  const editable = selected?.kind === 'custom' && !members.find(row => row.uid === actorUid)?.profileIds.includes(selected.id);
  const grouped = ['office', 'legislative', 'budget', 'political'] as const;
  return <><header className="flex flex-wrap items-end justify-between gap-gutter-md mb-6"><div className="max-w-prose"><Heading eyebrow="Gestão do gabinete" title="Gestão de Equipe & Matriz de Permissões" description="Crie perfis com nomes livres, combine permissões por soma e controle o nível de acesso de cada integrante."/></div><div className="flex flex-wrap gap-2"><Button variant="secondary" disabled title="O C02 v2 ainda não disponibiliza operação de convite"><Icon name="person_add"/>Convidar integrante</Button><Button disabled={!can('gabinete.perfis.create') || busy || !!pending} onClick={() => { setSelected(''); setName(''); setGrants([]); }}><Icon name="add"/>Novo perfil customizado</Button></div></header>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3 mb-5"><div className="flex gap-1 p-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant" role="tablist" aria-label="Visões de acesso"><Button variant={tab === 'profiles' ? 'primary' : 'quiet'} role="tab" aria-selected={tab === 'profiles'} onClick={() => setTab('profiles')}>Perfis & Matriz de Permissões ({profiles.length})</Button><Button variant={tab === 'members' ? 'primary' : 'quiet'} role="tab" aria-selected={tab === 'members'} onClick={() => setTab('members')}>Integrantes & Soma de Perfis ({members.length})</Button></div><span className="stitch-badge bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"><Icon name="merge_type"/>Regra ativa: múltiplos perfis somam permissões</span><div className="flex items-end gap-2"><Scenario value={scenario} onChange={setScenario}/><Button variant="secondary" onClick={() => setReload(value => value + 1)}><Icon name="refresh"/>Atualizar</Button></div></div>
    <Notice error={error} message={message}/>{pending && <Card title="Operação ainda não confirmada"><p className="text-body-sm mb-3">Identificador preservado: <code>{pending}</code>. Novas gravações permanecem bloqueadas.</p><Button disabled={busy} onClick={() => void inspect()}>Consultar recibo</Button></Card>}
    {loading ? <Card title="Verificando política"><StitchPageLoading size="compact" label="Carregando equipe e permissões…"/></Card> : tab === 'profiles' ? <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
      <section className="lg:col-span-4 flex flex-col gap-3" aria-label="Perfis do gabinete"><div className="flex justify-between px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline"><span>Perfis do mandato</span><span>{profiles.length} ativos</span></div>{profiles.map(profile => <button key={profile.id} className={`text-left rounded-lg p-gutter-md shadow-soft-premium border flex flex-col gap-2 ${selectedId === profile.id ? 'bg-light-primary-container/40 dark:bg-dark-primary-container/40 border-light-primary dark:border-dark-primary' : 'bg-light-surface dark:bg-dark-surface border-light-outline-variant dark:border-dark-outline-variant'}`} onClick={() => setSelected(profile.id)}><span className="flex justify-between text-label-sm"><span className={badge}>{profile.kind === 'system' ? 'Protegido' : 'Customizado'}</span><span>{members.filter(row => row.profileIds.includes(profile.id)).length} integrantes</span></span><strong className="font-headline text-title-md">{profile.name}</strong><span className="text-body-sm">{profile.permissionIds.length} ações canônicas · {profile.kind === 'system' ? 'Sistema protegido' : 'Editável'}</span><span className="flex justify-between border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 text-label-sm"><span>Escopo do plano</span><span>{profile.kind === 'system' ? 'Sistema' : 'Personalizado'}</span></span></button>)}{profiles.length === 0 && <p>Não há perfis disponíveis.</p>}</section>
      <section className="lg:col-span-8 rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-md shadow-soft-premium atomic-border flex flex-col gap-gutter-md"><div className="flex flex-wrap justify-between items-center gap-2"><div><p className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Identidade & complexidade</p><h2 className="font-headline text-headline-md">{selected ? selected.name : 'Novo perfil customizado'}</h2></div><span className={badge}>{selected?.kind === 'system' ? 'Perfil protegido' : `${selectedGrants.length} ações selecionadas`}</span></div><label className="text-label-lg">Nome do perfil<input className={field} maxLength={80} value={name} disabled={!!selected && !editable} onChange={event => setName(event.target.value)}/></label><p className="text-body-sm">A soma dos perfis atribuídos determina as ações efetivas. O servidor valida delegação, escopo e revisão antes de salvar.</p><div className="grid lg:grid-cols-2 gap-4">{grouped.map(area => <fieldset key={area} className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant p-3"><legend className="px-2 font-headline text-title-md">{{ office: 'Gestão do Gabinete', legislative: 'Legislativo', budget: 'Orçamento', political: 'Atuação Política' }[area]}</legend>{catalog.filter(item => item.areaId === area).map(item => <label className="flex gap-2 text-body-sm py-1" key={item.id}><input className="stitch-check" type="checkbox" checked={selectedGrants.includes(item.id)} disabled={!!selected && (!editable || selected.kind === 'system') || !item.delegable} onChange={() => setGrants(rows => rows.includes(item.id) ? rows.filter(id => id !== item.id) : [...rows, item.id])}/><span>{item.label}<small className="block text-light-outline dark:text-dark-outline font-mono">{item.id}{!item.delegable ? ' · não delegável' : ''}</small></span></label>)}</fieldset>)}</div><div className="flex flex-wrap gap-2"><Button disabled={busy || !!pending || !name.trim() || !!selected && (!editable || !can('gabinete.perfis.update')) || !selected && !can('gabinete.perfis.create')} onClick={() => void mutate({ version: 2, action: selected ? 'updateProfile' : 'createProfile', operationId: crypto.randomUUID(), ...(selected ? { profileId: selected.id, expectedRevision: selected.revision } : {}), expectedPolicyRevision: policyRevision, name: name.trim(), permissionIds: selectedGrants })}><Icon name="save"/>Salvar perfil</Button>{selected?.kind === 'custom' && <Button variant="secondary" disabled={busy || !!pending || !editable || !can('gabinete.perfis.archive')} onClick={() => { if (window.confirm(`Arquivar ${selected.name}?`)) void mutate({ version: 2, action: 'archiveProfile', operationId: crypto.randomUUID(), profileId: selected.id, expectedRevision: selected.revision, expectedPolicyRevision: policyRevision }); }}>Arquivar perfil</Button>}</div></section>
    </div> : <div className="grid xl:grid-cols-[minmax(250px,0.9fr)_minmax(0,1.5fr)] gap-gutter-md"><Card title="Integrantes"><div className="grid gap-2">{members.map(row => <button key={row.uid} className={`stitch-nav-item border ${memberId === row.uid ? 'is-selected' : 'border-light-outline-variant dark:border-dark-outline-variant'}`} onClick={() => setMember(row.uid)}><Icon name="person"/><span><strong>{row.displayName}</strong><small className="block">{row.active ? 'Ativo' : 'Inativo'} · {row.profileIds.length} perfis</small></span></button>)}</div>{members.length === 0 && <p>Nenhum integrante disponível.</p>}</Card><Card title={member ? member.displayName : 'Selecione um integrante'}>{member && <><p className="text-body-sm mb-4">{member.uid === actorUid ? 'Suas próprias atribuições não podem ser alteradas.' : 'Atribuições substituem a lista inteira após revisão.'}</p><div className="grid gap-2">{profiles.filter(row => row.status === 'active').map(profile => <label key={profile.id} className="flex gap-2 items-center rounded-lg border border-light-outline-variant dark:border-dark-outline-variant p-3"><input type="checkbox" className="stitch-check" checked={selectedProfiles.includes(profile.id)} disabled={member.uid === actorUid || !member.active || !can('gabinete.perfis.assign')} onChange={() => setSelectedProfiles(rows => rows.includes(profile.id) ? rows.filter(id => id !== profile.id) : [...rows, profile.id])}/><span>{profile.name}</span><span className={badge}>{profile.kind === 'system' ? 'Sistema' : 'Personalizado'}</span></label>)}</div><Button className="mt-5" disabled={busy || !!pending || !member.active || member.uid === actorUid || !can('gabinete.perfis.assign')} onClick={() => void mutate({ version: 2, action: 'assignProfiles', operationId: crypto.randomUUID(), uid: member.uid, profileIds: selectedProfiles, expectedRevision: member.revision, expectedPolicyRevision: policyRevision })}>Salvar atribuições</Button></>}</Card></div>}
  </>;
}

export function StitchIntegrationsPage({ tenantId, actorUid, permissions, onDenied }: Scope) {
  const [scenario, setScenario] = useState('normal');
  const source = useMemo(() => createStitchIntegrationSource(import.meta.env.MODE.toUpperCase(), tenantId, permissions, scenario), [tenantId, permissions, scenario]);
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [health, setHealth] = useState<IntegrationHealth | null>(null);
  const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [reload, setReload] = useState(0);
  const [method, setMethod] = useState<'login' | 'token' | 'clear'>('login');
  const [cpf, setCpf] = useState(''); const [password, setPassword] = useState(''); const [token, setToken] = useState('');
  const [reviewed, setReviewed] = useState(false); const [uncertain, setUncertain] = useState(false);
  const [lastTestAt, setLastTestAt] = useState(0);
  useEffect(() => { let alive = true; setLoading(true); setError(''); setHealth(null); source.getHealth({ version: 1, action: 'getHealth', year }).then(value => { if (!validIntegrationHealth(value, year)) throw { details: { reason: 'DEPENDENCY_UNAVAILABLE' } }; if (alive) { setHealth(value); setUncertain(false); } }).catch(reason => { if (alive) { const code = integrationErrorReason(reason); setError(integrationMessage(code)); if (['ACTION_FORBIDDEN','AUTH_REQUIRED','POLICY_UNAVAILABLE'].includes(code)) onDenied(); } }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [source, year, reload, onDenied]);
  async function test() { if (!health?.graphqlRevision || busy || Date.now() - lastTestAt < 60000) return; setBusy(true); setError(''); try { const value = await source.testConnection({ version: 1, action: 'testConnection', source: 'siop_graphql', year, revision: health.graphqlRevision }); if (value.version !== 1 || value.year !== year || value.revision !== health.graphqlRevision) throw Error(); setMessage(value.status === 'ok' ? 'Acesso à API confirmado. O retrato da coleta permanece independente.' : 'A consulta da API não foi confirmada. O último retrato válido foi preservado.'); setLastTestAt(Date.now()); } catch (reason) { setError(integrationMessage(integrationErrorReason(reason))); } finally { setBusy(false); } }
  async function save() { if (!health || busy || uncertain || !reviewed) return; setBusy(true); setError(''); setMessage(''); const credential = method === 'clear' ? { method: 'clear' as const } : method === 'token' ? { method: 'token' as const, token: token.trim() } : { method: 'login' as const, cpf: cpf.replace(/\D/g,''), password }; setCpf(''); setPassword(''); setToken(''); try { const value = await source.saveCredentials({ version: 1, action: 'saveCredentials', source: 'siop_graphql', year, revision: health.graphqlRevision, activateEnriched: method !== 'clear', credential }); if (value.version !== 1 || value.source !== 'siop_graphql' || !value.revision || value.revision === health.graphqlRevision) throw Error(); setReviewed(false); setMessage(method === 'clear' ? 'Credencial removida em TEST. Retratos preservados.' : 'Credencial cadastrada em TEST. Teste a conexão para verificar acesso.'); setReload(value => value + 1); } catch (reason) { setError(integrationMessage(integrationErrorReason(reason))); setUncertain(true); } finally { setBusy(false); } }
  return <><Heading eyebrow="Gestão do gabinete · C03 v1" title="Certificado A1 & APIs Oficiais" description="Saúde das fontes, última tentativa e último retrato válido por exercício."/><div className="flex flex-wrap items-end justify-between gap-3 mb-5"><label className="text-label-lg">Exercício<select className={field} value={year} onChange={event => setYear(Number(event.target.value))}>{Array.from({length: new Date().getUTCFullYear() - 2008}, (_, index) => new Date().getUTCFullYear() - index).map(value => <option key={value}>{value}</option>)}</select></label><div className="flex gap-2"><Scenario value={scenario} onChange={setScenario}/><Button variant="secondary" onClick={() => setReload(value => value + 1)}><Icon name="refresh"/>Atualizar saúde</Button></div></div><Notice error={error} message={message}/>{uncertain && <p role="status" className="mb-4">Resultado da gravação não confirmado. Consulte novamente a saúde antes de alterar credenciais.</p>}{loading ? <Card title="Consultando fontes"><StitchPageLoading size="compact" label="Carregando saúde das integrações…"/></Card> : health && <><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">{health.sources.map(row => <Card key={row.source} title={sourceNames[row.source]}><span className={badge}>{credentialNames[row.credential]}</span><p className="text-body-sm mt-4">Última tentativa: <strong>{row.lastAttempt ? attemptNames[row.lastAttempt.status] : 'Sem tentativa registrada'}</strong></p><p className="text-body-sm mt-1">{row.lastAttempt && displaySourceDate(row.lastAttempt.checkedAt)}</p><p className="text-body-sm mt-4">Último retrato válido: <strong>{row.lastGoodSnapshot ? displaySourceDate(row.lastGoodSnapshot.successAt) : 'Ainda indisponível'}</strong></p><p className="text-body-sm mt-1">Publicado pela fonte: {row.lastGoodSnapshot ? displaySourceDate(row.lastGoodSnapshot.sourcePublishedAt) : 'Não informado'}</p>{row.source === 'siop_soap' && <p className="text-body-sm mt-3">Conector SOAP/A1 ainda não suportado. Nenhum certificado é solicitado nesta tela.</p>}</Card>)}</div><Card title="Acesso SIOP GraphQL"><p className="text-body-sm mb-4">Configuração do próprio gabinete. Senhas e tokens não são exibidos após o envio.</p>{permissions.includes('gabinete.integracoes.manage') && health.graphqlRevision !== null ? <><div className="flex flex-wrap gap-2 mb-4"><Button variant="secondary" disabled={busy || uncertain || Date.now() - lastTestAt < 60000} onClick={() => void test()}><Icon name="cable"/>Testar conexão</Button><span className={badge}>Revisão {health.graphqlRevision}</span></div><div className="grid md:grid-cols-3 gap-3"><label className="text-label-lg">Operação<select className={field} value={method} onChange={event => { setMethod(event.target.value as typeof method); setReviewed(false); }}><option value="login">CPF e senha</option><option value="token">Token Bearer</option><option value="clear">Remover credencial</option></select></label>{method === 'login' && <><label className="text-label-lg">CPF<input className={field} inputMode="numeric" autoComplete="off" value={cpf} onChange={event => setCpf(event.target.value)}/></label><label className="text-label-lg">Senha<input className={field} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)}/></label></>}{method === 'token' && <label className="text-label-lg md:col-span-2">Token<input className={field} type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)}/></label>}</div><label className="flex gap-2 items-center mt-4 text-body-sm"><input type="checkbox" className="stitch-check" checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>Revisei o modo, exercício e efeito desta alteração.</label><Button className="mt-4" disabled={busy || uncertain || !reviewed || method === 'login' && (!/^\d{11}$/.test(cpf.replace(/\D/g,'')) || !password) || method === 'token' && !token.trim()} onClick={() => void save()}>{method === 'clear' ? 'Remover credencial' : 'Salvar credencial'}</Button></> : <p>Configuração indisponível para este acesso ou exercício.</p>}</Card></>}</>;
}

type SelfView = { version: 1; uid: string; revision: number; displayName: string; preferences: { theme: 'light' | 'dark' | 'system'; density: 'comfortable' | 'compact'; reduceMotion: boolean }; updatedAt: string | null; provenance: string };
const validSelf = (value: unknown, uid: string): value is SelfView => !!value && typeof value === 'object' && (value as SelfView).version === 1 && (value as SelfView).uid === uid && Number.isSafeInteger((value as SelfView).revision) && typeof (value as SelfView).displayName === 'string' && !!(value as SelfView).preferences;
const areaLabels = { office: 'Gestão do Gabinete', legislative: 'Legislativo', budget: 'Orçamento & Emendas', political: 'Atuação Política' } as const;
export function StitchSelfPage({ tenantId, actorUid, permissions, onDenied }: Scope) {
  const source = useMemo(() => createStitchPersonalSource(import.meta.env.MODE.toUpperCase(), tenantId, actorUid, permissions), [tenantId, actorUid, permissions]);
  const teamSource = useMemo(() => createStitchTeamSource(import.meta.env.MODE.toUpperCase(), tenantId, actorUid, permissions, 'normal'), [tenantId, actorUid, permissions]);
  const [self, setSelf] = useState<SelfView | null>(null);
  const [assignedProfiles, setAssignedProfiles] = useState<ProfileV2[]>([]);
  const [permissionCatalog, setPermissionCatalog] = useState<PermissionV2[]>([]);
  const [assignmentMessage, setAssignmentMessage] = useState('');
  const linkKey = `${tenantId}:${actorUid}`;
  const [link, setLink] = useState<{ linkId: string; token: string; expiresAt: string } | null>(() => issuedTestLinks.get(linkKey) ?? null); const [captures, setCaptures] = useState(0);
  const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [pending, setPending] = useState<string | null>(null); const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true); setError(''); setAssignmentMessage('');
    const loadAssignments = async () => {
      if (!permissions.includes('gabinete.equipe.read') || !permissions.includes('gabinete.perfis.read')) {
        return { profiles: [] as ProfileV2[], catalog: [] as PermissionV2[] };
      }
      const [membersValue, catalogValue] = await Promise.all([
        teamSource.request({ version: 2, action: 'listMembers', active: true, pageSize: 50 }),
        teamSource.request({ version: 2, action: 'listPermissionCatalog', pageSize: 50 }),
      ]);
      if (!validV2List(membersValue, validMemberV2) || !validV2List(catalogValue, validPermission) || membersValue.policyRevision !== catalogValue.policyRevision) throw Error('C02_RESPONSE_INVALID');
      const member = membersValue.items.find(row => row.uid === actorUid);
      if (!member) return { profiles: [] as ProfileV2[], catalog: [] as PermissionV2[] };
      const profiles = await Promise.all(member.profileIds.map(async profileId => {
        const value = await teamSource.request({ version: 2, action: 'getProfile', profileId });
        if (!value || typeof value !== 'object' || !('profile' in value) || !validProfile(value.profile)) throw Error('C02_RESPONSE_INVALID');
        return value.profile;
      }));
      return { profiles, catalog: catalogValue.items };
    };
    Promise.all([
      source.request({ version: 1, action: 'get' }),
      loadAssignments().catch(() => ({ profiles: [] as ProfileV2[], catalog: [] as PermissionV2[], failed: true })),
    ]).then(([value, assignments]) => {
      if (!validSelf(value, actorUid)) throw Error();
      if (!alive) return;
      setSelf(value);
      setAssignedProfiles(assignments.profiles);
      setPermissionCatalog(assignments.catalog);
      if ('failed' in assignments && assignments.failed) setAssignmentMessage('Os perfis atribuídos não estão disponíveis para este escopo C02.');
    }).catch(reason => {
      if (!alive) return;
      setError(failure(reason));
      if (profileFailure(reason).denied) onDenied();
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [source, teamSource, actorUid, permissions, reload, onDenied]);
  async function issue() { if (busy || pending) return; const operationId = crypto.randomUUID(); setBusy(true); setError(''); try { const value = await source.request({ version: 1, action: 'createLink', operationId, expiresAt: new Date(Date.now() + 24 * 3600000).toISOString() }); if (!value || typeof value !== 'object' || !('status' in value) || value.status !== 'completed' || !('token' in value) || typeof value.token !== 'string' || !('linkId' in value) || typeof value.linkId !== 'string' || !('expiresAt' in value) || typeof value.expiresAt !== 'string') throw Error(); const issued = { linkId: value.linkId, token: value.token, expiresAt: value.expiresAt }; issuedTestLinks.set(linkKey, issued); setLink(issued); setMessage('Credencial de captação emitida em TEST.'); } catch (reason) { setError(failure(reason)); if (profileFailure(reason).uncertain) setPending(operationId); } finally { setBusy(false); } }
  async function revoke() { if (!link || busy || pending) return; const operationId = crypto.randomUUID(); setBusy(true); try { const value = await source.request({ version: 1, action: 'revokeLink', operationId, linkId: link.linkId }); if (!value || typeof value !== 'object' || !('status' in value) || value.status !== 'completed') throw Error(); issuedTestLinks.delete(linkKey); setLink(null); setMessage('Credencial revogada em TEST.'); } catch (reason) { setError(failure(reason)); if (profileFailure(reason).uncertain) setPending(operationId); } finally { setBusy(false); } }
  async function loadCaptures() { try { const value = await source.request({ version: 1, action: 'listCaptures', limit: 20 }); if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items)) throw Error(); setCaptures(value.items.length); setMessage('Captações próprias consultadas.'); } catch (reason) { setError(failure(reason)); } }
  async function inspect() { if (!pending) return; try { const value = await source.request({ version: 1, action: 'inspectOperation', operationId: pending }); if (value && typeof value === 'object' && 'status' in value && value.status === 'completed') { setPending(null); setReload(value => value + 1); setMessage('Operação confirmada.'); } else setError('Resultado ainda não confirmado. Consulte novamente.'); } catch (reason) { setError(failure(reason)); } }
  const effectivePermissions = permissions.filter(id => !id.startsWith('gabinete.perfil.self.'));
  return <><header className="flex flex-wrap items-end justify-between gap-gutter-md mb-6"><Heading eyebrow="Gestão do gabinete" title="Meu Perfil, Segurança & QR do Assessor" description="Confira seus perfis atribuídos, permissões efetivas no mandato e gerencie seu QR reutilizável de captação."/><Button variant="secondary" disabled title="Troca de gabinete não está disponível para este vínculo C02"><Icon name="swap_horiz"/>Trocar de mandato</Button></header><Notice error={error} message={message}/>{pending && <Card title="Resultado incerto"><p>Identificador {pending}. Novas alterações estão bloqueadas.</p><Button onClick={() => void inspect()}>Consultar recibo</Button></Card>}{loading ? <Card title="Perfil"><StitchPageLoading size="compact" label="Consultando seus dados…"/></Card> : self && <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start"><div className="lg:col-span-7 flex flex-col gap-gutter-md"><Card title="Identidade e perfis"><div className="flex flex-wrap justify-between items-center gap-3"><div className="flex items-center gap-3"><span className="w-12 h-12 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container flex items-center justify-center font-headline text-title-md">{self.displayName.trim().split(/\s+/).slice(0,2).map(part => part[0]?.toUpperCase()).join('')}</span><div><strong className="font-headline text-title-md block">{self.displayName}</strong><small className="font-mono text-mono-sm">Perfil declarado pelo titular</small></div></div><span className={badge}>Acesso definido pelo C02</span></div><div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3 mt-4"><p className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Perfis atribuídos neste mandato</p>{assignmentMessage && <p className="text-body-sm mt-2">{assignmentMessage}</p>}<div className="flex flex-wrap gap-2 mt-3">{assignedProfiles.map(profile => <span key={profile.id} className={badge}>{profile.name}</span>)}{!assignmentMessage && assignedProfiles.length === 0 && <span className="text-body-sm">Nenhum perfil atribuível informado pelo C02.</span>}</div></div><details className="sp-permissions-disclosure border-t border-light-outline-variant dark:border-dark-outline-variant pt-3 mt-4"><summary className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Permissões efetivas · {effectivePermissions.length} ações</summary><div className="grid sm:grid-cols-2 gap-4 mt-3">{(Object.keys(areaLabels) as Array<keyof typeof areaLabels>).map(area => { const ids = effectivePermissions.filter(id => { const catalogItem = permissionCatalog.find(item => item.id === id); return catalogItem ? catalogItem.areaId === area : id.startsWith(({office:'gabinete.',legislative:'legislativo.',budget:'orcamento.',political:'politica.'} as const)[area]); }); return <div key={area}><p className="text-label-sm font-semibold">{areaLabels[area]}</p><div className="flex flex-col gap-1 mt-1">{ids.map(id => <span key={id} className="text-body-sm flex items-center gap-1"><Icon name="check_circle"/>{permissionCatalog.find(item => item.id === id)?.label ?? id}</span>)}</div></div>; })}</div></details></Card><Card title="Segurança & sessões"><div className="grid sm:grid-cols-2 gap-3"><div><p className="text-label-sm uppercase">Autenticação em dois fatores</p><span className={badge}>Status indisponível</span></div><div><p className="text-label-sm uppercase">WhatsApp do assessor</p><span className={badge}>Não disponível neste contrato</span></div><div><p className="text-label-sm uppercase">Sessões ativas</p><span className={badge}>Consulta não disponível</span></div></div><div className="flex flex-wrap gap-2 mt-4"><Button variant="secondary" disabled title="A alteração de senha depende de operação própria de identidade"><Icon name="lock_reset"/>Alterar senha</Button><Button variant="secondary" disabled title="O encerramento de outras sessões não está disponível no contrato"><Icon name="logout"/>Encerrar outras sessões</Button></div></Card></div><section className="lg:col-span-5 rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-md shadow-soft-premium atomic-border flex flex-col gap-gutter-md" aria-label="QR do assessor"><div className="flex justify-between gap-2"><div><span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Captação em Eventos · Ficha 07</span><h2 className="font-headline text-title-md">Meu QR Reutilizável</h2></div><span className={badge}>{link ? 'Habilitado em TEST' : 'Não emitido'}</span></div><div className="rounded-lg bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-gutter-md flex flex-col items-center gap-3 border border-light-outline-variant dark:border-dark-outline-variant"><div className="sp-assessor-qr w-40 h-40 rounded bg-light-surface shadow-soft-btn flex items-center justify-center">{link ? <QRCode value={`${location.origin}/stitch-shell-preview.html#/captacao/${link.token}`} size={144} fgColor="#0F172A" bgColor="#FFFFFF"/> : <Icon name="qr_code_2"/>}</div>{link ? <span className="break-all font-mono text-mono-sm">{`${location.origin}/stitch-shell-preview.html#/captacao/${link.token}`}</span> : <span className="text-body-sm">A credencial ainda não foi emitida.</span>}</div><div className="rounded bg-light-primary-container/40 dark:bg-dark-primary-container/40 p-3 border border-light-primary/30 flex flex-col gap-2"><span className="text-label-sm uppercase">Atuação ativa no evento</span><strong className="text-label-lg">Vínculo a evento indisponível</strong><span className="text-body-sm">C07 emite credencial própria; vínculo e resumo por evento não estão disponíveis neste contrato.</span></div>{link ? <div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={() => void navigator.clipboard.writeText(`${location.origin}/stitch-shell-preview.html#/captacao/${link.token}`)}><Icon name="content_copy"/>Copiar link TEST</Button><Button variant="secondary" disabled={busy || !!pending} onClick={() => void revoke()}>Revogar credencial</Button></div> : <Button disabled={!permissions.includes('politica.liderancas.write') || busy || !!pending} onClick={() => void issue()}><Icon name="qr_code_2"/>Emitir credencial TEST por 24 horas</Button>}<div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4"><span className="text-body-sm">Captações próprias nesta consulta: {captures}</span><Button variant="secondary" className="mt-3" disabled={!permissions.includes('politica.liderancas.read')} onClick={() => void loadCaptures()}>Consultar captações</Button></div></section></div>}</>;
}

export function StitchPublicIntake({token}:{token:string}){return <PublicIntakePage token={token}/>;}
