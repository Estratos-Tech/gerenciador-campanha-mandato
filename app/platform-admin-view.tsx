'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  Building2,
  CircleDollarSign,
  LoaderCircle,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import { db, functions } from '@/lib/firebase';
import { ParliamentarianSelect } from './parliamentarian-select';
import { SupportAccessPanel } from './platform/support-access-panel';
import { WhatsAppAssistantSettings } from './whatsapp-assistant-settings';
import type { ParliamentarianIdentity } from '@/lib/campaign-types';
import { CELINA_CAMPAIGN } from '@/lib/celina-campaign';
import type {
  ClientPersonType,
  Tenant,
  TenantStatus,
} from '@/lib/campaign-types';
import {
  BRAZIL_STATES,
  TSE_OFFICES,
  loadTseResult,
  type TseCandidateResult,
} from '@/lib/tse-results';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';

const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function PlatformAdminView() {
  const [parliamentarian,setParliamentarian]=useState<ParliamentarianIdentity|null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [celinaPreset, setCelinaPreset] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [accessTenant, setAccessTenant] = useState<Tenant | null>(null);
  const [accessPassword, setAccessPassword] = useState('');
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessMessage, setAccessMessage] = useState('');
  const [form, setForm] = useState({
    clientName: '',
    systemMode: 'campaign' as 'campaign' | 'mandate',
    personType: 'PF' as ClientPersonType,
    cpfCnpj: '',
    email: '',
    phone: '',
    serviceValue: '',
    paymentMethod: 'Pix',
    candidateSequence: '',
    officeCode: '6',
    uf: 'df',
    candidatePhotoUrl: '',
  });
  const [candidateOptions, setCandidateOptions] = useState<
    TseCandidateResult[]
  >([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  useEffect(
    () =>
      onSnapshot(collection(db, 'tenants'), (snapshot) =>
        setTenants(
          snapshot.docs
            .map((item) => ({ id: item.id, ...item.data() }) as Tenant)
            .sort((a, b) => a.clientName.localeCompare(b.clientName, 'pt-BR')),
        ),
      ),
    [],
  );
  const active = tenants.filter((item) => item.status === 'active');
  const assistantTenantId = active[0]?.id;
  const monthlyRevenue = useMemo(
    () => active.reduce((sum, item) => sum + Number(item.serviceValue || 0), 0),
    [active],
  );
  const selectedCandidate =
    (celinaPreset &&
    form.officeCode === CELINA_CAMPAIGN.tseOfficeCode &&
    form.uf === CELINA_CAMPAIGN.tseUf &&
    form.candidateSequence === CELINA_CAMPAIGN.candidate.sequence
      ? CELINA_CAMPAIGN.candidate
      : undefined) ||
    candidateOptions.find((item) => item.sequence === form.candidateSequence);
  const availableOffices = TSE_OFFICES.filter((item) =>
    form.uf === 'df' ? item.code !== '7' : item.code !== '8',
  );

  useEffect(() => {
    if (form.systemMode === 'mandate') return;
    const office = TSE_OFFICES.find((item) => item.code === form.officeCode);
    if (!office) return;
    let activeRequest = true;
    setLoadingCandidates(true);
    loadTseResult({ office, uf: form.uf })
      .then((result) => {
        if (!activeRequest) return;
        setCandidateOptions(result.candidates);
        setForm((current) => ({
          ...current,
          candidateSequence:
            (celinaPreset &&
              current.candidateSequence ===
                CELINA_CAMPAIGN.candidate.sequence) ||
            result.candidates.some(
              (item) => item.sequence === current.candidateSequence,
            )
              ? current.candidateSequence
              : '',
        }));
      })
      .catch(() => {
        if (activeRequest) setCandidateOptions([]);
      })
      .finally(() => {
        if (activeRequest) setLoadingCandidates(false);
      });
    return () => {
      activeRequest = false;
    };
  }, [form.officeCode, form.uf, celinaPreset, form.systemMode]);

  async function createTenant() {
    if (
      !form.clientName.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ||
      (form.systemMode === 'campaign' ? !selectedCandidate : !parliamentarian)
    )
      return;
    setSaving(true);
    setSaveError('');
    try {
      const data = {
        clientName: form.systemMode === 'mandate' ? parliamentarian!.name : form.clientName.trim(),
        ...(form.systemMode === 'mandate' ? {parliamentarian} : {}),
        systemMode: form.systemMode,
        personType: form.personType,
        cpfCnpj: form.cpfCnpj.replace(/\D/g, ''),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.replace(/\D/g, ''),
        status: 'onboarding' satisfies TenantStatus,
        serviceValue: Number(form.serviceValue.replace(',', '.')) || 0,
        paymentMethod: form.paymentMethod.trim(),
        tseCandidateNumber: form.systemMode === 'mandate' ? parliamentarian?.candidateNumber || '' : selectedCandidate?.number || '',
        tseCandidateSequence: form.systemMode === 'mandate' ? (parliamentarian?.source==='tse'?parliamentarian.id:'') : selectedCandidate?.sequence || '',
        tseOfficeCode: form.systemMode === 'mandate' ? parliamentarian!.officeCode : form.officeCode,
        tseElectionCode: (form.systemMode === 'mandate' ? parliamentarian!.officeCode : form.officeCode) === '1' ? '6257' : '6259',
        tseUf: form.systemMode === 'mandate' ? parliamentarian!.uf : form.uf,
        branding: {
          displayName: (form.systemMode === 'mandate' ? parliamentarian?.name : selectedCandidate?.ballotName) || form.clientName.trim(),
          shortName: (form.systemMode === 'mandate' ? parliamentarian?.name : selectedCandidate?.ballotName) || form.clientName.trim(),
          candidateNumber: form.systemMode === 'mandate' ? parliamentarian?.candidateNumber || '' : selectedCandidate?.number || '',
          electionLabel: form.systemMode === 'mandate' ? 'Gestão de mandato' : celinaPreset
            ? `${CELINA_CAMPAIGN.officeLabel} · 2026`
            : 'Campanha 2026',
          publicTheme: 'generic',
          candidatePhotoUrl: form.systemMode === 'mandate' ? parliamentarian!.photoUrl : form.candidatePhotoUrl.trim(),
          primaryColor: '#123b8e',
          accentColor: '#ffd817',
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (celinaPreset) {
        const ref = doc(db, 'tenants', CELINA_CAMPAIGN.id);
        await runTransaction(db, async (transaction) => {
          if ((await transaction.get(ref)).exists())
            throw new Error(
              'A campanha da Celina Leão já está cadastrada. Use o botão Acesso na lista de clientes.',
            );
          transaction.set(ref, data);
        });
      } else {
        await addDoc(collection(db, 'tenants'), data);
      }
      setOpen(false);
      setForm({
        clientName: '',
    systemMode: 'campaign' as 'campaign' | 'mandate',
        personType: 'PF',
        cpfCnpj: '',
        email: '',
        phone: '',
        serviceValue: '',
        paymentMethod: 'Pix',
        candidateSequence: '',
        officeCode: '6',
        uf: 'df',
        candidatePhotoUrl: '',
      });
    } catch (error: unknown) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Não foi possível cadastrar a campanha.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(tenant: Tenant, status: TenantStatus) {
    if (tenant.status === 'cancelled' || status === 'cancelled') return;
    setSaveError('');
    try {
      await httpsCallable(functions, 'mandatoPlatform')({
        version: 1,
        action: 'setTenantStatus',
        operationId: crypto.randomUUID(),
        tenantId: tenant.id,
        status,
        expectedRevision: Number.isSafeInteger(tenant.revision) ? tenant.revision : null,
      });
    } catch {
      setSaveError('Não foi possível alterar a situação do gabinete. Atualize a lista e tente novamente.');
    }
  }

  async function saveTenantAccess() {
    if (
      !accessTenant ||
      !accessTenant.email?.trim() ||
      accessPassword.length < 8
    )
      return;
    setAccessSaving(true);
    setAccessMessage('');
    try {
      const response: any = await httpsCallable(
        functions,
        'provisionTenantAdmin',
      )({
        action: 'provisionTenantAdmin',
        tenantId: accessTenant.id,
        name: accessTenant.clientName,
        email: accessTenant.email.trim().toLowerCase(),
        password: accessPassword,
      });
      setAccessMessage(
        response.data.created
          ? 'Acesso criado com sucesso.'
          : 'Acesso e senha atualizados com sucesso.',
      );
      setAccessPassword('');
    } catch (error: any) {
      setAccessMessage(
        error?.message?.replace('FirebaseError: ', '') ||
          'Não foi possível configurar o acesso.',
      );
    } finally {
      setAccessSaving(false);
    }
  }

  return (
    <section className="space-y-6">
      <SupportAccessPanel />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Administração da plataforma</p>
          <h1 className="mt-2 text-3xl font-black">Clientes e assinaturas</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Controle os candidatos, cobrança e acesso sem cruzar dados entre
            campanhas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!tenants.some((tenant) => tenant.id === CELINA_CAMPAIGN.id) && (
            <Button
              variant="outline"
              onClick={() => {
                setCelinaPreset(true);
                setSaveError('');
                setForm({
                  clientName: CELINA_CAMPAIGN.clientName,
                  systemMode: 'campaign',
                  personType: 'PF',
                  cpfCnpj: '',
                  email: CELINA_CAMPAIGN.email,
                  phone: '',
                  serviceValue: '',
                  paymentMethod: 'A definir',
                  candidateSequence: CELINA_CAMPAIGN.candidate.sequence,
                  officeCode: CELINA_CAMPAIGN.tseOfficeCode,
                  uf: CELINA_CAMPAIGN.tseUf,
                  candidatePhotoUrl: '',
                });
                setOpen(true);
              }}
            >
              <Plus /> Cadastrar Celina Leão
            </Button>
          )}
          <Button
            onClick={() => {
              setParliamentarian(null);
              setCelinaPreset(false);
              setSaveError('');
              setForm({
                clientName: '',
    systemMode: 'campaign' as 'campaign' | 'mandate',
                personType: 'PF',
                cpfCnpj: '',
                email: '',
                phone: '',
                serviceValue: '',
                paymentMethod: 'Pix',
                candidateSequence: '',
                officeCode: '6',
                uf: 'df',
                candidatePhotoUrl: '',
              });
              setOpen(true);
            }}
          >
            <Plus /> Cadastrar cliente
          </Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Metric
          icon={UsersRound}
          label="Candidatos cadastrados"
          value={String(tenants.length)}
        />
        <Metric
          icon={ShieldCheck}
          label="Campanhas ativas"
          value={String(active.length)}
        />
        <Metric
          icon={CircleDollarSign}
          label="Faturamento contratado"
          value={money.format(monthlyRevenue)}
        />
      </div>
      {assistantTenantId && (
        <WhatsAppAssistantSettings
          key={assistantTenantId}
          tenantId={assistantTenantId}
          connectionOnly
        />
      )}
      {!open && saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
      <article className="overflow-hidden rounded-2xl border bg-card">
        <div className="overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-4">Cliente</th>
                <th className="p-4">Tipo</th>
                <th className="p-4">Sistema</th>
                <th className="p-4">Candidato</th>
                <th className="p-4">Pagamento</th>
                <th className="p-4">Valor</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {tenants.map((tenant) => (
                <tr key={tenant.id} className="border-t">
                  <td className="p-4">
                    <div className="font-bold">{tenant.clientName}</div>
                    <div className="text-xs text-muted-foreground">
                      {tenant.email || 'Sem e-mail'}
                    </div>
                  </td>
                  <td className="p-4">{tenant.personType}</td>
                  <td className="p-4"><select aria-label={`Sistema de ${tenant.clientName}`} className="rounded-md border bg-background p-2" value={tenant.systemMode || 'campaign'} onChange={async e => {
                    const systemMode = e.target.value;
                    try { await updateDoc(doc(db, 'tenants', tenant.id), { systemMode, updatedAt: serverTimestamp() }); setSaveError(''); }
                    catch { setSaveError('Não foi possível alterar o sistema do cliente. Tente novamente.'); }
                  }}><option value="campaign">Campanha</option><option value="mandate">Mandato</option></select></td>
                  <td className="p-4">
                    {tenant.tseCandidateNumber || '—'}
                    <div className="text-xs text-muted-foreground">
                      {
                        TSE_OFFICES.find(
                          (office) => office.code === tenant.tseOfficeCode,
                        )?.label
                      }{' '}
                      · {tenant.tseUf?.toUpperCase()}
                    </div>
                  </td>
                  <td className="p-4">{tenant.paymentMethod || '—'}</td>
                  <td className="p-4 font-bold">
                    {money.format(Number(tenant.serviceValue || 0))}
                  </td>
                  <td className="p-4">
                    <Badge
                      variant={
                        tenant.status === 'active' ? 'default' : 'outline'
                      }
                    >
                      {tenant.status === 'active'
                        ? 'Ativo'
                        : tenant.status === 'paused'
                          ? 'Pausado'
                          : tenant.status === 'cancelled'
                            ? 'Cancelado'
                            : 'Em cadastro'}
                    </Badge>
                  </td>
                  <td className="p-4 text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAccessTenant(tenant);
                          setAccessPassword('');
                          setAccessMessage('');
                        }}
                      >
                        <KeyRound /> Acesso
                      </Button>
                      {tenant.status === 'cancelled' ? null : tenant.status !== 'active' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setStatus(tenant, 'active')}
                        >
                          <PlayCircle /> Ativar
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setStatus(tenant, 'paused')}
                        >
                          <PauseCircle /> Pausar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!tenants.length && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Nenhum cliente cadastrado.
          </p>
        )}
      </article>
      <Dialog
        open={Boolean(accessTenant)}
        onOpenChange={(value) => !value && setAccessTenant(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Acesso de {accessTenant?.clientName}</DialogTitle>
            <DialogDescription>
              Este usuário administra somente a própria campanha. O
              administrador geral da plataforma permanece separado.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field label="E-mail de acesso">
              <Input value={accessTenant?.email || ''} disabled />
            </Field>
            <Field label="Senha">
              <Input
                type="password"
                minLength={8}
                value={accessPassword}
                onChange={(event) => setAccessPassword(event.target.value)}
                autoComplete="new-password"
              />
            </Field>
            {accessMessage && (
              <p className="rounded-xl bg-muted p-3 text-sm">{accessMessage}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccessTenant(null)}>
              Fechar
            </Button>
            <Button
              onClick={saveTenantAccess}
              disabled={accessSaving || accessPassword.length < 8}
            >
              {accessSaving && <LoaderCircle className="animate-spin" />} Criar
              ou atualizar acesso
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {celinaPreset ? 'Campanha Celina Leão' : 'Novo cliente'}
            </DialogTitle>
            <DialogDescription>
              Escolha Campanha ou Mandato. Para campanhas, vincule o candidato à base oficial do TSE.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo de sistema"><select className="h-10 rounded-md border bg-background px-3" disabled={celinaPreset} value={form.systemMode} onChange={e => setForm({ ...form, systemMode: e.target.value as 'campaign' | 'mandate' })}><option value="campaign">Campanha</option><option value="mandate">Mandato</option></select></Field>
            {form.systemMode==='mandate'&&<ParliamentarianSelect value={parliamentarian} onChange={p=>{setParliamentarian(p);setForm(f=>({...f,clientName:p?.name||''}));}}/>}
            <Field label="Pessoa / empresa">
              <Input
                value={form.clientName}
                readOnly={form.systemMode==='mandate'}
                onChange={(e) =>
                  setForm({ ...form, clientName: e.target.value })
                }
              />
            </Field>
            <Field label="Tipo">
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={form.personType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    personType: e.target.value as ClientPersonType,
                  })
                }
              >
                <option>PF</option>
                <option>PJ</option>
              </select>
            </Field>
            <Field label="CPF/CNPJ">
              <Input
                value={form.cpfCnpj}
                onChange={(e) => setForm({ ...form, cpfCnpj: e.target.value })}
              />
            </Field>
            <Field label="E-mail de acesso">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Field label="Telefone">
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
            <Field label="Valor do serviço">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.serviceValue}
                onChange={(e) =>
                  setForm({ ...form, serviceValue: e.target.value })
                }
              />
            </Field>
            <Field label="Forma de pagamento">
              <Input
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm({ ...form, paymentMethod: e.target.value })
                }
              />
            </Field>
            {form.systemMode === 'campaign' && <>
            <Field label="Estado">
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={form.uf}
                disabled={celinaPreset}
                onChange={(e) =>
                  setForm({
                    ...form,
                    uf: e.target.value,
                    officeCode:
                      e.target.value === 'df' && form.officeCode === '7'
                        ? '8'
                        : e.target.value !== 'df' && form.officeCode === '8'
                          ? '7'
                          : form.officeCode,
                  })
                }
              >
                {BRAZIL_STATES.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cargo">
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={form.officeCode}
                disabled={celinaPreset}
                onChange={(e) =>
                  setForm({ ...form, officeCode: e.target.value })
                }
              >
                {availableOffices.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Político na base do TSE">
              <select
                className="h-10 rounded-md border bg-background px-3 disabled:opacity-60"
                value={form.candidateSequence}
                onChange={(e) =>
                  setForm({ ...form, candidateSequence: e.target.value })
                }
                disabled={loadingCandidates || celinaPreset}
              >
                <option value="">
                  {loadingCandidates
                    ? 'Carregando candidatos…'
                    : 'Selecione o candidato'}
                </option>
                {celinaPreset &&
                  !candidateOptions.some(
                    (item) =>
                      item.sequence === CELINA_CAMPAIGN.candidate.sequence,
                  ) && (
                    <option value={CELINA_CAMPAIGN.candidate.sequence}>
                      CELINA LEÃO · 11 · PP
                    </option>
                  )}
                {candidateOptions.map((item) => (
                  <option key={item.sequence} value={item.sequence}>
                    {item.ballotName} · {item.number} · {item.party}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Foto pública do candidato (URL)">
              <Input
                type="url"
                placeholder="https://.../foto.png"
                value={form.candidatePhotoUrl}
                onChange={(e) =>
                  setForm({ ...form, candidatePhotoUrl: e.target.value })
                }
              />
            </Field>
            </>}
          </div>
          {saveError && (
            <p role="alert" className="text-sm text-destructive">
              {saveError}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={createTenant}
              disabled={
                saving ||
                !form.clientName.trim() ||
                !form.email.trim() ||
                (form.systemMode === 'campaign' ? !selectedCandidate : !parliamentarian)
              }
            >
              {saving && <LoaderCircle className="animate-spin" />} Salvar
              cliente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: any;
  label: string;
  value: string;
}) {
  return (
    <article className="rounded-2xl border bg-card p-5">
      <Icon className="text-primary" />
      <p className="mt-4 text-xs font-bold uppercase text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-3xl font-black">{value}</p>
    </article>
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-2 text-sm font-bold">
      {label}
      {children}
    </label>
  );
}
