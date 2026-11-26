"use client";
import { useState } from 'react';
import { getBulletinDeliveryIssues, reconcileBulletinDelivery, type BulletinDeliveryIssue } from '@/lib/mandate-bulletin-client';

const buttonClass = 'min-h-11 rounded-full border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
const fieldClass = 'w-full rounded-xl border bg-background px-3 py-2 focus-visible:outline-2 focus-visible:outline-primary';

function DeliveryReview({ item, onResolved }: { item: BulletinDeliveryIssue; onResolved: (id: string) => void }) {
  const [decision, setDecision] = useState<'sent' | 'retryable'>('sent');
  const [evidence, setEvidence] = useState('');
  const [messageId, setMessageId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!evidence.trim() || busy) return;
    setBusy(true); setError('');
    try {
      await reconcileBulletinDelivery({ deliveryId: item.deliveryId, decision, evidence: evidence.trim(), providerMessageId: messageId.trim() || undefined });
      onResolved(item.deliveryId);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registrar a conferência.');
    } finally { setBusy(false); }
  }
  return <li className="rounded-xl border p-4">
    <h3 className="font-bold">{item.title}</h3>
    <p className="mt-1 text-sm text-muted-foreground">Destinatário: {item.recipientName} · Envio sem confirmação</p>
    <form onSubmit={submit} className="mt-4 space-y-3">
      <label className="block text-sm font-semibold">Resultado da conferência
        <select className={`${fieldClass} mt-1 min-h-11`} value={decision} disabled={busy} onChange={event => setDecision(event.target.value as 'sent' | 'retryable')}>
          <option value="sent">Envio confirmado no Gmail</option>
          <option value="retryable">Liberar nova tentativa</option>
        </select>
      </label>
      <label className="block text-sm font-semibold">Comprovante da conferência no Gmail
        <textarea className={`${fieldClass} mt-1 min-h-24`} required maxLength={2000} value={evidence} disabled={busy} onChange={event => setEvidence(event.target.value)}
          placeholder="Registre a evidência consultada e o resultado da verificação." />
      </label>
      <label className="block text-sm font-semibold">Identificador da mensagem no Gmail (opcional)
        <input className={`${fieldClass} mt-1 min-h-11`} maxLength={200} value={messageId} disabled={busy} onChange={event => setMessageId(event.target.value)} />
      </label>
      <p className="text-xs text-muted-foreground">A decisão fica registrada com seu usuário, data e comprovante. Uma nova tentativa ocorrerá no próximo boletim.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <button className={`${buttonClass} bg-primary text-primary-foreground`} disabled={busy || !evidence.trim()} type="submit">{busy ? 'Registrando…' : 'Registrar conferência'}</button>
    </form>
  </li>;
}

export function MandateBulletinReconciliation() {
  const [items, setItems] = useState<BulletinDeliveryIssue[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function load(more = false) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await getBulletinDeliveryIssues(more ? cursor || undefined : undefined);
      setItems(previous => [...new Map([...(more ? previous : []), ...result.items].map(item => [item.deliveryId, item])).values()]);
      setCursor(result.nextCursor || null); setLoaded(true);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível consultar os envios.');
    } finally { setBusy(false); }
  }
  return <section aria-labelledby="bulletin-review-title" className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
    <h2 id="bulletin-review-title" className="font-bold">Conferência de envios</h2>
    <p className="text-sm text-muted-foreground">Se o Gmail não confirmou um envio, o administrador do gabinete deve conferir a mensagem antes de confirmar o envio ou liberar uma nova tentativa.</p>
    <button type="button" className={buttonClass} disabled={busy} onClick={() => load()}>{busy ? 'Consultando…' : 'Conferir pendências de envio'}</button>
    <div aria-live="polite" className="text-sm">
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loaded && !items.length && !cursor && <p>Nenhuma pendência de envio encontrada.</p>}
    </div>
    <ul aria-label="Envios para conferência" className="space-y-4">{items.map(item => <DeliveryReview key={item.deliveryId} item={item} onResolved={id => {
      setItems(previous => previous.filter(value => value.deliveryId !== id)); setNotice('Conferência registrada.');
    }} />)}</ul>
    {cursor && <button type="button" className={buttonClass} disabled={busy} onClick={() => load(true)}>Consultar próxima página</button>}
  </section>;
}
