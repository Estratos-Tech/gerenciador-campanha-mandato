import { useEffect, useRef, useState } from 'react';
import { Button, Card, StitchPageLoading } from '../components/stitch/components';
import type { PlatformRequest } from '../app/stitch-test/platform-source';

type Plan = { id: string; revision: number; status: string; name: string; description: string; monthlyAmountCents: number; permissionIds: string[] };
type Permission = { id: string; areaId: string; resource: string; label: string };
type Source = { request(input: PlatformRequest): Promise<unknown> };
const areaLabels: Record<string, string> = { office: 'Gestão do Gabinete', legislative: 'Legislativo', budget: 'Orçamento', political: 'Atuação Política' };
export function StitchPlatformPlanEditor({ source, initial, onClose, onSaved }: { source: Source; initial: Plan | null; onClose: () => void; onSaved: () => void }) {
  const [catalog, setCatalog] = useState<Permission[] | null>(null);
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [value, setValue] = useState(initial ? (initial.monthlyAmountCents / 100).toFixed(2) : '');
  const [selected, setSelected] = useState<string[]>(initial?.permissionIds ?? []);
  const [status, setStatus] = useState<'active' | 'archived'>(initial?.status === 'archived' ? 'archived' : 'active');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const planId = useRef(initial?.id ?? crypto.randomUUID());
  const pending = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => { let active = true; source.request({ version: 1, action: 'listPermissionCatalog' }).then(result => {
    if (!result || typeof result !== 'object' || !('version' in result) || result.version !== 1 || !('items' in result) || !Array.isArray(result.items) || !result.items.every((item: unknown) => item && typeof item === 'object' && ['id', 'areaId', 'resource', 'label'].every(key => typeof (item as Record<string, unknown>)[key] === 'string'))) throw new Error('Catálogo inválido');
    if (active) setCatalog(result.items as Permission[]);
  }).catch(() => { if (active) setMessage('Não foi possível carregar o catálogo de permissões.'); }); return () => { active = false; }; }, [source]);
  const normalized = value.replace(',', '.');
  const cents = /^\d+(?:\.\d{1,2})?$/.test(normalized) ? Math.round(Number(normalized) * 100) : -1;
  const valid = !!catalog && !!name.trim() && name.length <= 80 && description.length <= 1000 && Number.isSafeInteger(cents) && cents >= 0 && cents <= 100000000000 && selected.every(id => catalog.some(item => item.id === id));
  async function save() {
    if (!valid || busy) return;
    const plan = { name: name.trim(), description, monthlyAmountCents: cents, permissionIds: [...selected].sort() };
    const fingerprint = JSON.stringify({ plan, status, revision: initial?.revision ?? null });
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, id: crypto.randomUUID() };
    const operationId = pending.current.id;
    setBusy(true); setMessage('');
    try {
      const result = await source.request({ version: 1, action: 'savePlan', planId: planId.current, expectedRevision: initial?.revision ?? null, operationId, status, plan });
      if (!result || typeof result !== 'object' || !('version' in result) || result.version !== 1 || !('operationId' in result) || result.operationId !== operationId || !('status' in result) || result.status !== 'completed' || !('resourceId' in result) || result.resourceId !== planId.current || !('revision' in result) || !Number.isSafeInteger(result.revision)) throw new Error('Recibo inválido');
      pending.current = null; onSaved();
    } catch (error) { setMessage((error as { details?: { reason?: string } })?.details?.reason === 'REVISION_CONFLICT' ? 'O plano mudou. Feche e atualize antes de editar novamente.' : 'Não foi possível confirmar a gravação do plano.'); }
    finally { setBusy(false); }
  }
  return <Card title={initial ? 'Editar plano' : 'Novo plano'}><form className="grid gap-4" onSubmit={event => { event.preventDefault(); void save(); }}>
    <label className="text-label-lg">Nome<input className="stitch-input" value={name} maxLength={80} required onChange={e => setName(e.target.value)}/></label><label className="text-label-lg">Descrição<textarea className="stitch-input" value={description} maxLength={1000} onChange={e => setDescription(e.target.value)}/></label><label className="text-label-lg">Mensalidade (R$)<input className="stitch-input" value={value} inputMode="decimal" placeholder="0,00" required onChange={e => setValue(e.target.value)}/></label><label className="text-label-lg">Situação<select className="stitch-input" value={status} onChange={e => setStatus(e.target.value as typeof status)}><option value="active">Ativo</option><option value="archived">Arquivado</option></select></label>
    <fieldset><legend className="text-label-lg">Ações incluídas no plano</legend><p className="text-body-sm mb-3">O plano define o teto de permissões; atribuições continuam sujeitas aos perfis do gabinete.</p>{catalog ? Object.entries(areaLabels).map(([area, label]) => { const items = catalog.filter(item => item.areaId === area); return <div className="mb-4" key={area}><label className="flex gap-2 items-center font-semibold"><input type="checkbox" className="stitch-check" checked={items.length > 0 && items.every(item => selected.includes(item.id))} onChange={e => setSelected(current => e.target.checked ? [...new Set([...current, ...items.map(item => item.id)])] : current.filter(id => !items.some(item => item.id === id)))}/>{label}</label><div className="grid sm:grid-cols-2 gap-2 pl-6 mt-2">{items.map(item => <label className="flex gap-2 items-center text-body-sm" key={item.id}><input type="checkbox" className="stitch-check" checked={selected.includes(item.id)} onChange={e => setSelected(current => e.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}/>{item.label}</label>)}</div></div>; }) : <StitchPageLoading size="compact" label="Carregando catálogo…"/>}</fieldset>
    {message && <p role="alert">{message}</p>}<div className="flex gap-3"><Button type="submit" disabled={!valid || busy}>{busy ? 'Salvando…' : 'Salvar plano'}</Button><Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button></div>
  </form></Card>;
}
