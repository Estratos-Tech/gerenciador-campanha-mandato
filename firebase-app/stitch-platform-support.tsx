import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card } from '../components/stitch/components';
import type { PlatformScenario } from '../app/stitch-test/platform-source';
import { createStitchSupportSource } from '../lib/stitch-support-source';
import { validNavigationContext } from '../lib/mandato-navigation-v2';

type Office = { tenantId: string; status: string; identity: { name: string } };
type Permission = { id: string; label: string };
type Session = { tenantId: string; supportToken: string; expiresAt: string; permissionIds: string[]; sessionId: string };
type Member = { uid: string; displayName: string; active: boolean };
type Profile = { id: string; name: string; kind: string };
export function StitchPlatformSupport({ scenario, offices }: { scenario: PlatformScenario; offices: Office[] }) {
  const source = useMemo(() => createStitchSupportSource(import.meta.env.MODE.toUpperCase(), scenario), [scenario]);
  const [tenantId, setTenantId] = useState('');
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [justification, setJustification] = useState('');
  const [duration, setDuration] = useState<15 | 30 | 60>(15);
  const [session, setSession] = useState<Session | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [membersCursor, setMembersCursor] = useState<string | null>(null);
  const [profilesCursor, setProfilesCursor] = useState<string | null>(null);
  const [policyRevision, setPolicyRevision] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const pending = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => () => { ++generation.current; }, []);
  useEffect(() => {
    if (!session) return;
    const delay = Date.parse(session.expiresAt) - Date.now();
    const timer = window.setTimeout(() => { ++generation.current; setSession(null); setMembers(null); setProfiles(null); setNotice('A sessão simulada expirou.'); }, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [session]);
  async function selectOffice(id: string) {
    const current = ++generation.current;
    setTenantId(id); setPermissions([]); setSelected([]); setError(''); setNotice('');
    if (!id) return;
    setBusy(true);
    try {
      const value = await source.request({ version: 1, action: 'listSupportPermissions', tenantId: id });
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('items' in value) || !Array.isArray(value.items) || !value.items.every(item => item && typeof item.id === 'string' && typeof item.label === 'string')) throw new Error('Resposta inválida');
      if (current === generation.current) setPermissions(value.items as Permission[]);
    } catch { if (current === generation.current) setError('Não foi possível consultar as permissões do gabinete.'); }
    finally { if (current === generation.current) setBusy(false); }
  }
  async function refreshData(next: Session) {
    const current = ++generation.current;
    setMembers(null); setProfiles(null); setMembersCursor(null); setProfilesCursor(null); setPolicyRevision(null); setError(''); setBusy(true);
    try {
      const context = await source.request({ version: 2, action: 'getNavigationContext', supportToken: next.supportToken });
      if (!validNavigationContext(context, next.tenantId) || context.effectivePermissionIds.some(id => !next.permissionIds.includes(id))) throw new Error('Contexto inválido');
      const tasks = await Promise.all(next.permissionIds.map(async id => {
        if (id !== 'gabinete.equipe.read' && id !== 'gabinete.perfis.read') return null;
        const value = await source.request({ version: 2, action: id === 'gabinete.equipe.read' ? 'listMembers' : 'listProfiles', supportToken: next.supportToken, pageSize: 50 });
        if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 2 || !('policyRevision' in value) || value.policyRevision !== context.policyRevision || !('items' in value) || !Array.isArray(value.items) || !('nextCursor' in value) || !(value.nextCursor === null || typeof value.nextCursor === 'string')) throw new Error('Página inválida');
        if (!value.items.every(item => item && typeof item === 'object' && (id === 'gabinete.equipe.read' ? typeof item.uid === 'string' && typeof item.displayName === 'string' && typeof item.active === 'boolean' : typeof item.id === 'string' && typeof item.name === 'string' && typeof item.kind === 'string'))) throw new Error('Página inválida');
        return { id, items: value.items, cursor: value.nextCursor as string | null };
      }));
      if (current !== generation.current) return;
      setPolicyRevision(context.policyRevision);
      for (const item of tasks) if (item?.id === 'gabinete.equipe.read') { setMembers(item.items as Member[]); setMembersCursor(item.cursor); } else if (item?.id === 'gabinete.perfis.read') { setProfiles(item.items as Profile[]); setProfilesCursor(item.cursor); }
      setNotice('Consultas de suporte carregadas em TEST.');
    } catch { if (current === generation.current) { setMembers(null); setProfiles(null); setError('Não foi possível validar ou carregar as consultas de suporte.'); } }
    finally { if (current === generation.current) setBusy(false); }
  }
  async function loadMore(kind: 'members' | 'profiles') {
    if (!session || busy || policyRevision === null) return;
    const cursor = kind === 'members' ? membersCursor : profilesCursor;
    if (!cursor) return;
    const current = ++generation.current;
    setBusy(true); setError('');
    try {
      const context = await source.request({ version: 2, action: 'getNavigationContext', supportToken: session.supportToken });
      if (!validNavigationContext(context, session.tenantId) || context.policyRevision !== policyRevision || context.effectivePermissionIds.some(id => !session.permissionIds.includes(id))) throw new Error('Contexto alterado');
      const value = await source.request({ version: 2, action: kind === 'members' ? 'listMembers' : 'listProfiles', supportToken: session.supportToken, pageSize: 50, cursor });
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 2 || !('policyRevision' in value) || value.policyRevision !== policyRevision || !('items' in value) || !Array.isArray(value.items) || !('nextCursor' in value) || !(value.nextCursor === null || typeof value.nextCursor === 'string') || !value.items.every(item => item && typeof item === 'object' && (kind === 'members' ? typeof item.uid === 'string' && typeof item.displayName === 'string' && typeof item.active === 'boolean' : typeof item.id === 'string' && typeof item.name === 'string' && typeof item.kind === 'string'))) throw new Error('Página inválida');
      if (current !== generation.current) return;
      if (kind === 'members') { setMembers(previous => [...(previous ?? []), ...(value.items as Member[])]); setMembersCursor(value.nextCursor as string | null); }
      else { setProfiles(previous => [...(previous ?? []), ...(value.items as Profile[])]); setProfilesCursor(value.nextCursor as string | null); }
    } catch { if (current === generation.current) { setMembers(null); setProfiles(null); setMembersCursor(null); setProfilesCursor(null); setPolicyRevision(null); setError('Não foi possível revalidar a sessão ou carregar a próxima página.'); } }
    finally { if (current === generation.current) setBusy(false); }
  }
  async function start() {
    if (!tenantId || !selected.length || justification.trim().length < 20 || busy) return;
    const fields = { tenantId, permissionIds: [...selected].sort(), justification: justification.trim(), expiresInMinutes: duration };
    const key = JSON.stringify(fields); if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const operationId = pending.current.id, current = ++generation.current;
    setBusy(true); setError(''); setNotice('');
    try {
      const value = await source.request({ version: 1, action: 'createSupportSession', operationId, ...fields });
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('operationId' in value) || value.operationId !== operationId || !('status' in value) || value.status !== 'completed' || !('tenantId' in value) || value.tenantId !== tenantId || !('sessionId' in value) || typeof value.sessionId !== 'string' || !('supportToken' in value) || typeof value.supportToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.supportToken) || !('expiresAt' in value) || typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt)) || Date.parse(value.expiresAt) <= Date.now()) throw new Error('Recibo inválido');
      if (current !== generation.current) return;
      const next = { tenantId, supportToken: value.supportToken, sessionId: value.sessionId, expiresAt: value.expiresAt, permissionIds: fields.permissionIds };
      pending.current = null; setSession(next); setJustification(''); await refreshData(next);
    } catch { if (current === generation.current) setError('Não foi possível confirmar a sessão de suporte.'); }
    finally { if (current === generation.current) setBusy(false); }
  }
  async function revoke() {
    if (!session || busy) return;
    const key = `revoke:${session.sessionId}`; if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const operationId = pending.current.id, current = ++generation.current;
    setBusy(true); setError('');
    try {
      const value = await source.request({ version: 1, action: 'revokeSupportSession', operationId, supportToken: session.supportToken });
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('operationId' in value) || value.operationId !== operationId || !('status' in value) || value.status !== 'completed' || !('state' in value) || value.state !== 'revoked' || !('sessionId' in value) || value.sessionId !== session.sessionId) throw new Error('Recibo inválido');
      if (current === generation.current) { setSession(null); setMembers(null); setProfiles(null); setSelected([]); pending.current = null; setNotice('Acesso simulado encerrado.'); }
    } catch { if (current === generation.current) setError('Não foi possível confirmar o encerramento.'); }
    finally { if (current === generation.current) setBusy(false); }
  }
  return <Card title="Suporte temporário"><p className="text-body-sm mb-4">A sessão fica restrita ao gabinete, prazo e ações selecionadas. Nesta prévia, os registros são sintéticos.</p>{error && <p role="alert" className="mb-3">{error}</p>}{notice && <p role="status" className="mb-3">{notice}</p>}{!session ? <form className="grid gap-4" onSubmit={e => { e.preventDefault(); void start(); }}><label className="text-label-lg">Gabinete ativo<select className="stitch-input" value={tenantId} onChange={e => void selectOffice(e.target.value)} disabled={busy}><option value="">Selecione</option>{offices.filter(item => item.status === 'active').map(item => <option key={item.tenantId} value={item.tenantId}>{item.identity.name}</option>)}</select></label><label className="text-label-lg">Duração<select className="stitch-input" value={duration} onChange={e => setDuration(Number(e.target.value) as typeof duration)}><option value={15}>15 minutos</option><option value={30}>30 minutos</option><option value={60}>60 minutos</option></select></label><fieldset><legend className="text-label-lg">Permissões da sessão</legend>{permissions.map(item => <label className="flex items-center gap-2 mt-2" key={item.id}><input type="checkbox" className="stitch-check" checked={selected.includes(item.id)} onChange={e => setSelected(current => e.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}/>{item.label}</label>)}</fieldset><label className="text-label-lg">Justificativa (20 a 500 caracteres)<textarea className="stitch-input" value={justification} maxLength={500} onChange={e => setJustification(e.target.value)}/></label><Button type="submit" disabled={busy || !tenantId || !selected.length || justification.trim().length < 20}>Iniciar sessão</Button></form> : <><div className="rounded atomic-border p-4"><strong>Sessão ativa em TEST</strong><p>Gabinete: {offices.find(item => item.tenantId === session.tenantId)?.identity.name ?? session.tenantId}</p><p>Expira em {new Date(session.expiresAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</p><div className="flex gap-2 mt-3"><Button variant="secondary" disabled={busy} onClick={() => void refreshData(session)}>Atualizar consultas</Button><Button disabled={busy} onClick={() => void revoke()}>Encerrar acesso</Button></div></div>{session.permissionIds.includes('gabinete.equipe.read') && <section className="mt-4"><h3 className="font-headline text-title-md">Equipe</h3>{members === null ? <p>Consulta indisponível ou em andamento.</p> : members.length ? <ul>{members.map(item => <li key={item.uid}>{item.displayName} · {item.active ? 'Ativo' : 'Inativo'}</li>)}</ul> : <p>Nenhum membro encontrado.</p>}{membersCursor && <Button variant="secondary" disabled={busy} onClick={() => void loadMore('members')}>Carregar mais membros</Button>}</section>}{session.permissionIds.includes('gabinete.perfis.read') && <section className="mt-4"><h3 className="font-headline text-title-md">Perfis</h3>{profiles === null ? <p>Consulta indisponível ou em andamento.</p> : profiles.length ? <ul>{profiles.map(item => <li key={item.id}>{item.name} · {item.kind === 'system' ? 'Sistema' : 'Personalizado'}</li>)}</ul> : <p>Nenhum perfil encontrado.</p>}{profilesCursor && <Button variant="secondary" disabled={busy} onClick={() => void loadMore('profiles')}>Carregar mais perfis</Button>}</section>}</>}</Card>;
}
