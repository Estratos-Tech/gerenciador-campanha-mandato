import { useEffect, useRef, useState } from 'react';
import { Button, Card, StitchPageLoading } from '../components/stitch/components';
import type { PlatformRequest } from '../app/stitch-test/platform-source';

type Source = { request(input: PlatformRequest): Promise<unknown> };
type Office = { tenantId: string; identity: { name: string }; activatedAt: string | null; status: string };
type Invoice = { id: string; tenantId: string; competence: string; dueOn: string; revision: number; dueCents: number; paidCents: number; balanceCents: number; state: string };
type Entry = { id: string; kind: 'payment' | 'reversal'; amountCents: number; paidOn: string; observation: string; reversesPaymentId?: string };
const brl = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const today = () => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()); const value = (type: string) => parts.find(item => item.type === type)?.value ?? ''; return `${value('year')}-${value('month')}-${value('day')}`; };
function receipt(value: unknown, id: string, resourceId?: string) {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return r.version === 1 && r.operationId === id && r.status === 'completed' && typeof r.resourceId === 'string' && (!resourceId || r.resourceId === resourceId) && Number.isSafeInteger(r.revision);
}
export function StitchInvoiceGenerate({ source, offices, onClose, onChanged }: { source: Source; offices: Office[]; onClose: () => void; onChanged: () => void }) {
  const [tenantId, setTenantId] = useState('');
  const [competence, setCompetence] = useState(today().slice(0, 7));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef<{ key: string; id: string } | null>(null);
  async function generate() {
    if (!tenantId || !competence || busy) return;
    const key = JSON.stringify({ tenantId, competence });
    if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    const operationId = operation.current.id;
    setBusy(true); setMessage('');
    try { const response = await source.request({ version: 1, action: 'generateInvoice', tenantId, competence, operationId }); if (!receipt(response, operationId)) throw new Error('Recibo inválido'); operation.current = null; setMessage('Cobrança confirmada em TEST.'); onChanged(); }
    catch { setMessage('Não foi possível gerar a cobrança. Confira a ativação e a competência.'); }
    finally { setBusy(false); }
  }
  return <Card title="Gerar cobrança"><p className="text-body-sm">A geração é explícita por gabinete e competência. Não são criadas cobranças antecipadas.</p><form className="grid gap-4 mt-4" onSubmit={e => { e.preventDefault(); void generate(); }}><label className="text-label-lg">Gabinete<select className="stitch-input" required value={tenantId} onChange={e => setTenantId(e.target.value)}><option value="">Selecione</option>{offices.filter(item => item.activatedAt).map(item => <option key={item.tenantId} value={item.tenantId}>{item.identity.name}</option>)}</select></label><label className="text-label-lg">Competência<input className="stitch-input" type="month" max={today().slice(0, 7)} required value={competence} onChange={e => setCompetence(e.target.value)}/></label>{message && <p role="status">{message}</p>}<div className="flex gap-2"><Button type="submit" disabled={busy || !tenantId || !competence}>Gerar cobrança</Button><Button variant="secondary" onClick={onClose} disabled={busy}>Voltar</Button></div></form></Card>;
}
export function StitchInvoiceDetail({ source, invoiceId, onClose, onChanged }: { source: Source; invoiceId: string; onClose: () => void; onChanged: () => void }) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(today());
  const [observation, setObservation] = useState('');
  const [reversing, setReversing] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef<{ key: string; id: string } | null>(null);
  function validate(value: unknown) {
    if (!value || typeof value !== 'object') throw new Error('Resposta inválida');
    const result = value as { version?: number; invoice?: Invoice; entries?: Entry[] }, item = result.invoice;
    if (result.version !== 1 || !item || item.id !== invoiceId || !Number.isSafeInteger(item.revision) || !Number.isSafeInteger(item.dueCents) || !Number.isSafeInteger(item.paidCents) || !Number.isSafeInteger(item.balanceCents) || item.dueCents - item.paidCents !== item.balanceCents || !Array.isArray(result.entries) || !result.entries.every(entry => entry && typeof entry.id === 'string' && ['payment', 'reversal'].includes(entry.kind) && Number.isSafeInteger(entry.amountCents) && typeof entry.paidOn === 'string')) throw new Error('Resposta inválida');
    return { item, entries: result.entries };
  }
  useEffect(() => { let active = true; source.request({ version: 1, action: 'getInvoice', invoiceId }).then(value => { const result = validate(value); if (active) { setInvoice(result.item); setEntries(result.entries); } }).catch(() => { if (active) setMessage('Não foi possível carregar a cobrança.'); }); return () => { active = false; }; }, [source, invoiceId]);
  async function mutate(action: 'recordPayment' | 'reversePayment') {
    if (!invoice || busy) return;
    const decimal = amount.replace(',', '.');
    const cents = /^\d+(?:\.\d{1,2})?$/.test(decimal) ? Math.round(Number(decimal) * 100) : 0;
    const fields = action === 'recordPayment' ? { invoiceId, expectedRevision: invoice.revision, amountCents: cents, paidOn, observation } : { invoiceId, expectedRevision: invoice.revision, paymentId: reversing, reason: reason.trim() };
    const key = JSON.stringify({ action, ...fields });
    if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    const operationId = operation.current.id;
    setBusy(true); setMessage('');
    let confirmed = false;
    try {
      const response = await source.request({ version: 1, action, operationId, ...fields } as PlatformRequest);
      if (!receipt(response, operationId, invoiceId)) throw new Error('Recibo inválido');
      confirmed = true; onChanged();
      const updated = validate(await source.request({ version: 1, action: 'getInvoice', invoiceId }));
      setInvoice(updated.item); setEntries(updated.entries); operation.current = null; setAmount(''); setObservation(''); setReversing(''); setReason(''); setMessage(action === 'recordPayment' ? 'Pagamento registrado em TEST.' : 'Estorno registrado em TEST.'); onChanged();
    } catch (error) { const code = (error as { details?: { reason?: string } })?.details?.reason; setMessage(confirmed ? 'Operação confirmada, mas não foi possível atualizar os detalhes. Volte à listagem e consulte novamente.' : code === 'REVISION_CONFLICT' ? 'A cobrança mudou. Feche e abra os detalhes novamente.' : code === 'PAYMENT_EXCEEDS_BALANCE' ? 'O valor excede o saldo da cobrança.' : 'Não foi possível confirmar a operação.'); }
    finally { setBusy(false); }
  }
  const decimal = amount.replace(',', '.');
  const cents = /^\d+(?:\.\d{1,2})?$/.test(decimal) ? Math.round(Number(decimal) * 100) : 0;
  return <Card title="Detalhes da cobrança">{invoice ? <><p>Competência {invoice.competence} · Vencimento {invoice.dueOn}</p><p className="mt-2">Devido: <strong>{brl(invoice.dueCents)}</strong> · Registrado: <strong>{brl(invoice.paidCents)}</strong> · Saldo: <strong>{brl(invoice.balanceCents)}</strong></p><p className="text-body-sm mt-2">Os pagamentos são registros manuais; eles não confirmam liquidação bancária.</p><h3 className="font-headline text-title-md mt-5">Histórico</h3>{entries.length ? <ul className="mt-2">{entries.map(entry => <li key={entry.id} className="border-b border-light-outline-variant dark:border-dark-outline-variant py-2"><span>{entry.kind === 'payment' ? 'Pagamento' : 'Estorno'} · {entry.paidOn} · {brl(entry.amountCents)}</span>{entry.kind === 'payment' && !entries.some(item => item.reversesPaymentId === entry.id) && <Button variant="quiet" className="ml-3" onClick={() => { setReversing(entry.id); setReason(''); }}>Estornar</Button>}</li>)}</ul> : <p>Nenhum lançamento.</p>}
    {reversing && <form className="grid gap-3 mt-4" onSubmit={e => { e.preventDefault(); void mutate('reversePayment'); }}><label className="text-label-lg">Motivo do estorno<input className="stitch-input" value={reason} maxLength={500} required onChange={e => setReason(e.target.value)}/></label><p className="text-body-sm">O estorno é integral e mantém o lançamento original.</p><div className="flex gap-2"><Button type="submit" disabled={busy || !reason.trim()}>Confirmar estorno</Button><Button variant="secondary" onClick={() => setReversing('')}>Voltar</Button></div></form>}
    {invoice.balanceCents > 0 && <form className="grid gap-3 mt-5" onSubmit={e => { e.preventDefault(); void mutate('recordPayment'); }}><h3 className="font-headline text-title-md">Registrar pagamento</h3><label className="text-label-lg">Valor (R$)<input className="stitch-input" inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)}/></label><label className="text-label-lg">Data<input className="stitch-input" type="date" max={today()} required value={paidOn} onChange={e => setPaidOn(e.target.value)}/></label><label className="text-label-lg">Observação<input className="stitch-input" maxLength={500} value={observation} onChange={e => setObservation(e.target.value)}/></label><Button type="submit" disabled={busy || cents <= 0 || cents > invoice.balanceCents || !paidOn}>Registrar pagamento</Button></form>}</> : <StitchPageLoading size="compact" label={message || 'Carregando fatura…'}/>}{message && invoice && <p role="status" className="mt-4">{message}</p>}<Button variant="secondary" className="mt-4" onClick={onClose} disabled={busy}>Voltar</Button></Card>;
}
