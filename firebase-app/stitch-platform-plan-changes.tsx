import { useRef, useState } from 'react';
import { Button, Card } from '../components/stitch/components';
import type { PlatformRequest } from '../app/stitch-test/platform-source';

type Source = { request(input: PlatformRequest): Promise<unknown> };
type Plan = { id: string; revision: number; status: string; name: string; monthlyAmountCents: number };
type Office = { tenantId: string; revision: number; status: string; identity: { name: string }; planId: string; activatedAt: string | null };
type Impact = { effectiveCompetence: string; removedPermissionIds: string[]; affectedProfiles: Array<{ id: string; removedPermissionIds: string[] }>; affectedUsers: Array<{ uid: string; removedPermissionIds: string[] }> };
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const monthNow = () => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date()); return `${parts.find(x => x.type === 'year')?.value}-${parts.find(x => x.type === 'month')?.value}`; };
function detailRevision(value: unknown, tenantId: string) { if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('tenantId' in value) || value.tenantId !== tenantId || !('revision' in value) || !Number.isSafeInteger(value.revision)) throw new Error('Resposta incompatível'); return value.revision as number; }
function validReceipt(value: unknown, operationId: string, resourceId: string) { if (!value || typeof value !== 'object') return false; const r = value as Record<string, unknown>; return r.version === 1 && r.operationId === operationId && r.status === 'completed' && r.resourceId === resourceId && Number.isSafeInteger(r.revision); }
function validateImpact(value: unknown, competence: string): value is Impact {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  const ids = (x: unknown) => Array.isArray(x) && x.every(id => typeof id === 'string');
  const items = (x: unknown, key: string) => Array.isArray(x) && x.every(item => item && typeof item === 'object' && typeof item[key] === 'string' && ids(item.removedPermissionIds));
  return r.version === 1 && r.effectiveCompetence === competence && ids(r.removedPermissionIds) && items(r.affectedProfiles, 'id') && items(r.affectedUsers, 'uid');
}
export function StitchPlanChange({ source, plans, offices, onClose, onChanged }: { source: Source; plans: Plan[]; offices: Office[]; onClose: () => void; onChanged: () => void }) {
  const [tenantId, setTenantId] = useState('');
  const [planId, setPlanId] = useState('');
  const [effectiveCompetence, setEffective] = useState('');
  const [impact, setImpact] = useState<Impact | null>(null);
  const [revision, setRevision] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef<{ key: string; id: string } | null>(null);
  const office = offices.find(item => item.tenantId === tenantId), plan = plans.find(item => item.id === planId && item.status === 'active');
  const valid = !!office && office.status !== 'cancelled' && !!plan && plan.id !== office.planId && /^\d{4}-(0[1-9]|1[0-2])$/.test(effectiveCompetence) && effectiveCompetence > monthNow();
  const invalidate = () => { setImpact(null); setRevision(null); setMessage(''); };
  async function review() {
    if (!valid || !plan || busy) return;
    setBusy(true); setMessage('');
    try {
      const [detail, result] = await Promise.all([source.request({ version: 1, action: 'getDeployment', tenantId }), source.request({ version: 1, action: 'previewPlanChange', tenantId, planId: plan.id, planRevision: plan.revision, effectiveCompetence })]);
      const rev = detailRevision(detail, tenantId);
      if (!validateImpact(result, effectiveCompetence)) throw new Error('Prévia incompatível');
      setRevision(rev); setImpact(result);
    } catch { setMessage('Não foi possível calcular a prévia. Verifique o plano e a competência.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!valid || !plan || !impact || revision === null || busy) return;
    const fields = { tenantId, expectedRevision: revision, planId: plan.id, planRevision: plan.revision, effectiveCompetence };
    const key = JSON.stringify(fields); if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    const operationId = operation.current.id; setBusy(true); setMessage('');
    try { const result = await source.request({ version: 1, action: 'changePlan', operationId, ...fields }); if (!validReceipt(result, operationId, tenantId)) throw new Error('Recibo inválido'); setImpact(null); setRevision(null); operation.current = null; setMessage('Troca agendada em TEST.'); onChanged(); }
    catch (error) { const reason = (error as { details?: { reason?: string } })?.details?.reason; setMessage(reason === 'REVISION_CONFLICT' ? 'O gabinete mudou. Atualize e revise a troca novamente.' : 'Não foi possível confirmar a troca.'); }
    finally { setBusy(false); }
  }
  return <Card title="Troca de plano"><div className="grid gap-4"><label className="text-label-lg">Gabinete<select className="stitch-input" value={tenantId} onChange={e => { setTenantId(e.target.value); invalidate(); }}><option value="">Selecione</option>{offices.filter(item => item.status !== 'cancelled').map(item => <option key={item.tenantId} value={item.tenantId}>{item.identity.name}</option>)}</select></label><label className="text-label-lg">Novo plano<select className="stitch-input" value={planId} onChange={e => { setPlanId(e.target.value); invalidate(); }}><option value="">Selecione</option>{plans.filter(item => item.status === 'active' && item.id !== office?.planId).map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.monthlyAmountCents)}</option>)}</select></label><label className="text-label-lg">Competência futura<input className="stitch-input" type="month" value={effectiveCompetence} onChange={e => { setEffective(e.target.value); invalidate(); }}/></label><p className="text-body-sm">A mudança não altera cobranças já emitidas nem atribuições existentes.</p>{impact && <section className="rounded atomic-border p-4"><strong>Impacto previsto · {impact.effectiveCompetence}</strong><p>Ações removidas do teto: {impact.removedPermissionIds.length}</p>{impact.removedPermissionIds.length > 0 && <ul>{impact.removedPermissionIds.map(id => <li key={id}>{id}</li>)}</ul>}<p>Perfis afetados: {impact.affectedProfiles.length} · Membros afetados: {impact.affectedUsers.length}</p></section>}{message && <p role="status">{message}</p>}<div className="flex gap-2"><Button disabled={!valid || busy} onClick={() => impact ? void confirm() : void review()}>{impact ? 'Confirmar troca' : 'Revisar impacto'}</Button><Button variant="secondary" disabled={busy} onClick={onClose}>Voltar</Button></div></div></Card>;
}
export function StitchPlanReprice({ source, plans, offices, onClose, onChanged }: { source: Source; plans: Plan[]; offices: Office[]; onClose: () => void; onChanged: () => void }) {
  const [planId, setPlanId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [revisions, setRevisions] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef<{ key: string; id: string } | null>(null);
  const plan = plans.find(item => item.id === planId && item.status === 'active');
  const eligibleOffices = offices.filter(item => item.activatedAt && item.status !== 'cancelled' && item.planId === planId);
  const eligible = !!plan && selected.length > 0 && selected.length <= 50 && !!reason.trim() && selected.every(id => eligibleOffices.some(item => item.tenantId === id));
  async function review() {
    if (!eligible || busy) return;
    setBusy(true); setMessage('');
    try { const results = await Promise.all(selected.map(tenantId => source.request({ version: 1, action: 'getDeployment', tenantId }).then(value => [tenantId, detailRevision(value, tenantId)] as const))); setRevisions(Object.fromEntries(results)); }
    catch { setMessage('Não foi possível consultar os gabinetes selecionados.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!eligible || !plan || !revisions || busy) return;
    const fields = { planId: plan.id, planRevision: plan.revision, tenantIds: [...selected].sort(), expectedRevisions: revisions, reason: reason.trim() };
    const key = JSON.stringify(fields); if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    const operationId = operation.current.id; setBusy(true); setMessage('');
    try {
      const result = await source.request({ version: 1, action: 'repriceCabinets', operationId, ...fields });
      if (!validReceipt(result, operationId, plan.id)) throw new Error('Recibo inválido');
      const items = (result as { items?: unknown }).items;
      const validItems = Array.isArray(items) && items.length === selected.length && new Set(items.map(item => item?.tenantId)).size === selected.length && items.every(item => item && typeof item.tenantId === 'string' && selected.includes(item.tenantId) && Number.isSafeInteger(item.revision) && typeof item.effectiveCompetence === 'string');
      setMessage(validItems ? `Reajuste agendado em TEST: ${items.map(item => `${item.tenantId} a partir de ${item.effectiveCompetence}`).join('; ')}.` : 'Operação confirmada, mas os detalhes retornados são incompatíveis. Atualize a consulta.');
      setRevisions(null); setSelected([]); operation.current = null; onChanged();
    }
    catch (error) { const reasonCode = (error as { details?: { reason?: string } })?.details?.reason; setMessage(reasonCode === 'REVISION_CONFLICT' ? 'Os gabinetes mudaram. Atualize e revise novamente.' : 'Não foi possível confirmar o reajuste.'); }
    finally { setBusy(false); }
  }
  return <Card title="Reajuste de preço"><div className="grid gap-4"><label className="text-label-lg">Plano e preço<select className="stitch-input" value={planId} onChange={e => { setPlanId(e.target.value); setSelected([]); setRevisions(null); }}><option value="">Selecione</option>{plans.filter(item => item.status === 'active').map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.monthlyAmountCents)}</option>)}</select></label><label className="text-label-lg">Motivo<input className="stitch-input" maxLength={500} value={reason} onChange={e => { setReason(e.target.value); setRevisions(null); }}/></label><fieldset><legend className="text-label-lg">Gabinetes selecionados</legend>{eligibleOffices.length ? eligibleOffices.map(item => <label key={item.tenantId} className="flex items-center gap-2 mt-2"><input type="checkbox" className="stitch-check" checked={selected.includes(item.tenantId)} onChange={e => { setSelected(current => e.target.checked ? [...current, item.tenantId] : current.filter(id => id !== item.tenantId)); setRevisions(null); }}/>{item.identity.name}</label>) : <p>Nenhum gabinete elegível para o plano.</p>}</fieldset>{revisions && <section className="rounded atomic-border p-4"><strong>Revisar reajuste de {selected.length} gabinete(s)</strong><p>A próxima cobrança elegível mantém o preço atual; o novo preço começa no vencimento seguinte. Cobranças emitidas não são alteradas.</p></section>}{message && <p role="status">{message}</p>}<div className="flex gap-2"><Button disabled={!eligible || busy} onClick={() => revisions ? void confirm() : void review()}>{revisions ? 'Confirmar reajuste' : 'Revisar reajuste'}</Button><Button variant="secondary" disabled={busy} onClick={onClose}>Voltar</Button></div></div></Card>;
}
