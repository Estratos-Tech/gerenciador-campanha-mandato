'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { httpsCallable } from 'firebase/functions';
import { LoaderCircle, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { functions } from '@/lib/firebase';
import { ensureAppCheck } from '@/lib/firebase-app-check';

type Office = { id: string; displayName: string; status: 'active' | 'onboarding' | 'paused' | 'cancelled'; revision: number | null };
type Permission = { id: string; areaId: string; label: string };
type Page<T> = { items: T[]; nextCursor: string | null };
type SupportResult = { tenantId: string; expiresAt: string; supportToken: string };
type TeamResult<T> = { items: T[]; nextCursor: string | null; destinationIds?: string[] };

function callable<T>(name: string, data: Record<string, unknown>) {
  if (name === 'mandatoTeam') ensureAppCheck();
  return httpsCallable<Record<string, unknown>, T>(functions, name)(data).then(result => result.data);
}

function message(error: unknown) {
  const value = error as { message?: string; details?: { reason?: string } };
  const reasons: Record<string, string> = {
    POLICY_UNAVAILABLE: 'A governança deste gabinete ainda não está pronta para suporte temporário.',
    TENANT_UNAVAILABLE: 'O acesso temporário exige um gabinete de mandato ativo.',
    PERMISSION_UNAVAILABLE: 'As permissões selecionadas não estão disponíveis para este gabinete.',
    SESSION_UNAVAILABLE: 'A sessão expirou ou foi revogada. Inicie outra sessão para continuar.',
    ACTION_FORBIDDEN: 'A conta atual não pode executar esta ação.',
  };
  return (value.details?.reason && reasons[value.details.reason]) || value.message || 'Não foi possível concluir a operação.';
}

export function SupportAccessPanel() {
  const [offices, setOffices] = useState<Office[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [officeId, setOfficeId] = useState('');
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [justification, setJustification] = useState('');
  const [expiresInMinutes, setExpiresInMinutes] = useState<15 | 30 | 60>(30);
  const [session, setSession] = useState<SupportResult | null>(null);
  const [members, setMembers] = useState<Array<{ uid: string; displayName: string; active: boolean; profileIds: string[] }>>([]);
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string; kind: string; status: string; revision: number }>>([]);
  const [destinationIds, setDestinationIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadOffices = useCallback(async (pageCursor?: string | null, append = false) => {
    setLoading(true);
    setError('');
    try {
      const page = await callable<Page<Office> & { nextCursor: string | null }>('mandatoPlatform', {
        version: 1, action: 'listTenants', status: 'active', pageSize: 50, ...(pageCursor ? { cursor: pageCursor } : {}),
      });
      if (!Array.isArray(page.items) || (page.nextCursor !== null && typeof page.nextCursor !== 'string')) throw Error('Resposta inválida da plataforma.');
      setOffices(current => append ? [...current, ...page.items] : page.items);
      setNextCursor(page.nextCursor);
      setCursor(pageCursor || null);
    } catch (cause) { setError(message(cause)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadOffices(null); }, [loadOffices]);

  async function chooseOffice(id: string) {
    setOfficeId(id);
    setPermissions([]);
    setSelected([]);
    setSession(null);
    setMembers([]);
    setProfiles([]);
    setDestinationIds([]);
    setError('');
    setNotice('');
    if (!id) return;
    setLoading(true);
    try {
      const result = await callable<{ items: Permission[] }>('mandatoPlatform', { version: 1, action: 'listSupportPermissions', tenantId: id });
      if (!Array.isArray(result.items) || result.items.some(item => !item || typeof item.id !== 'string' || typeof item.label !== 'string')) throw Error('Catálogo de permissões inválido.');
      setPermissions(result.items);
    } catch (cause) { setError(message(cause)); }
    finally { setLoading(false); }
  }

  async function startSession(event: FormEvent) {
    event.preventDefault();
    if (!officeId || selected.length === 0 || justification.trim().length < 20 || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const created = await callable<SupportResult>('mandatoPlatform', {
        version: 1,
        action: 'createSupportSession',
        operationId: crypto.randomUUID(),
        tenantId: officeId,
        permissionIds: selected,
        justification: justification.trim(),
        expiresInMinutes,
      });
      if (!created.supportToken || created.tenantId !== officeId || !Number.isFinite(Date.parse(created.expiresAt))) throw Error('A sessão não foi confirmada.');
      setSession(created);
      const context = await callable<{ destinationIds?: string[] }>('mandatoTeam', {
        version: 2, action: 'getNavigationContext', supportToken: created.supportToken,
      });
      setDestinationIds(Array.isArray(context.destinationIds) ? context.destinationIds : []);
      const tasks: Promise<void>[] = [];
      if (selected.includes('gabinete.equipe.read')) tasks.push(
        callable<TeamResult<(typeof members)[number]>>('mandatoTeam', { version: 2, action: 'listMembers', pageSize: 50, supportToken: created.supportToken })
          .then(page => setMembers(page.items)).catch(cause => setError(message(cause))),
      );
      if (selected.includes('gabinete.perfis.read')) tasks.push(
        callable<TeamResult<(typeof profiles)[number]>>('mandatoTeam', { version: 2, action: 'listProfiles', pageSize: 50, supportToken: created.supportToken })
          .then(page => setProfiles(page.items)).catch(cause => setError(message(cause))),
      );
      await Promise.all(tasks);
      setNotice('Sessão temporária iniciada. As operações são revalidadas e auditadas no servidor.');
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  async function endSession() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      await callable('mandatoPlatform', {
        version: 1, action: 'revokeSupportSession', operationId: crypto.randomUUID(), supportToken: session.supportToken,
      });
      setSession(null);
      setMembers([]);
      setProfiles([]);
      setDestinationIds([]);
      setNotice('Sessão revogada. O token foi removido da memória desta tela.');
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  return (
    <section className="mp-console-panel space-y-4 p-5" aria-labelledby="support-access-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Acesso operacional controlado</p>
          <h2 id="support-access-title" className="mt-1 text-xl font-bold">Suporte temporário a gabinetes</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Cada sessão exige justificativa, gabinete e permissões explícitas. O vínculo permanente do superadmin não é alterado.</p>
        </div>
        <Button size="sm" variant="outline" disabled={loading} onClick={() => void loadOffices(cursor)}>
          {loading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Atualizar
        </Button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-muted p-3 text-sm">{notice}</p>}

      {!session ? (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={startSession}>
          <label className="space-y-2 text-sm font-medium">Gabinete ativo
            <select className="h-10 w-full rounded-md border bg-background px-3" value={officeId} disabled={loading} onChange={event => void chooseOffice(event.target.value)}>
              <option value="">Selecione um gabinete</option>
              {offices.map(office => <option key={office.id} value={office.id}>{office.displayName}</option>)}
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium">Duração
            <select className="h-10 w-full rounded-md border bg-background px-3" value={expiresInMinutes} onChange={event => setExpiresInMinutes(Number(event.target.value) as 15 | 30 | 60)}>
              <option value={15}>15 minutos</option><option value={30}>30 minutos</option><option value={60}>60 minutos</option>
            </select>
          </label>
          {permissions.length > 0 && <fieldset className="space-y-2 md:col-span-2">
            <legend className="text-sm font-semibold">Permissões desta sessão</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {permissions.map(permission => <label key={permission.id} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                <input type="checkbox" checked={selected.includes(permission.id)} onChange={event => setSelected(current => event.target.checked ? [...current, permission.id] : current.filter(id => id !== permission.id))} />
                <span><span className="block font-medium">{permission.label}</span><span className="text-xs text-muted-foreground">{permission.id}</span></span>
              </label>)}
            </div>
          </fieldset>}
          <label className="space-y-2 text-sm font-medium md:col-span-2">Justificativa (20 a 500 caracteres)
            <Textarea value={justification} maxLength={500} onChange={event => setJustification(event.target.value)} placeholder="Descreva a solicitação de suporte e o motivo do acesso." />
            <span className="block text-xs text-muted-foreground">{justification.trim().length}/500</span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
            <p className="text-xs text-muted-foreground">A primeira entrega suporta gabinetes Mandato com governança C02 v2 pronta.</p>
            <Button type="submit" disabled={busy || loading || !officeId || selected.length === 0 || justification.trim().length < 20}>
              {busy && <LoaderCircle className="animate-spin" />} Iniciar sessão
            </Button>
          </div>
          {nextCursor && <Button type="button" variant="outline" disabled={loading} onClick={() => void loadOffices(nextCursor, true)}>Carregar mais gabinetes</Button>}
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 text-primary" /><div><strong>Sessão ativa: {offices.find(item => item.id === session.tenantId)?.displayName || session.tenantId}</strong><p className="text-sm text-muted-foreground">Expira em {new Date(session.expiresAt).toLocaleString('pt-BR')} · {selected.length} permissões selecionadas</p></div></div>
            <Button variant="destructive" disabled={busy} onClick={() => void endSession()}>{busy ? <LoaderCircle className="animate-spin" /> : <XCircle />} Encerrar acesso</Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {selected.includes('gabinete.equipe.read') && <article className="rounded-xl border p-4"><h3 className="font-semibold">Equipe</h3>{members.length ? <ul className="mt-2 space-y-2 text-sm">{members.map(member => <li key={member.uid} className="flex justify-between gap-2"><span>{member.displayName}</span><span className="text-muted-foreground">{member.active ? 'Ativo' : 'Inativo'}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Nenhum membro retornado ou a consulta não está liberada.</p>}</article>}
            {selected.includes('gabinete.perfis.read') && <article className="rounded-xl border p-4"><h3 className="font-semibold">Perfis e permissões</h3>{profiles.length ? <ul className="mt-2 space-y-2 text-sm">{profiles.map(profile => <li key={profile.id} className="flex justify-between gap-2"><span>{profile.name}</span><span className="text-muted-foreground">{profile.kind === 'system' ? 'Sistema' : 'Personalizado'}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Nenhum perfil retornado ou a consulta não está liberada.</p>}</article>}
          </div>
          {destinationIds.length > 0 && <p className="text-xs text-muted-foreground">Navegação autorizada pelo servidor: {destinationIds.join(', ')}. Esta sessão não autoriza telas ou ações fora das permissões selecionadas.</p>}
        </div>
      )}
    </section>
  );
}
