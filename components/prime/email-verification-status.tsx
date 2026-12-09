import './email-verification-status.css';
import { useSyncExternalStore } from 'react';
import { observeVerificationAttempts, readVerificationAttempts } from '@/lib/email-verification-diagnostics';

const statusText = { requesting: 'Solicitando', accepted: 'Aceito pelo Firebase', failed: 'Falhou' };
export function EmailVerificationStatus() {
  const attempts = useSyncExternalStore(observeVerificationAttempts, readVerificationAttempts);
  return <section className="mp-onboarding-email-status" aria-labelledby="email-status-title">
    <h3 id="email-status-title">Pedidos de verificação de e-mail</h3>
    <p>Histórico desta aba. A aceitação do pedido não confirma entrega ou leitura.</p>
    {!attempts.length ? <p>Nenhuma tentativa registrada nesta aba.</p> : <ul aria-live="polite">{[...attempts].reverse().map(attempt => <li key={attempt.id}>
      <strong>{statusText[attempt.status]}</strong>{' · '}
      <time dateTime={attempt.startedAt}>{new Date(attempt.startedAt).toLocaleString('pt-BR')}</time>
      {attempt.durationMs !== undefined && <span> · {attempt.durationMs} ms</span>}
      {attempt.code && <span> · {attempt.code}</span>}
      <small>Pedido {attempt.id}</small>
      {attempt.status === 'requesting' && <small>Sem resultado registrado até o momento.</small>}
    </li>)}</ul>}
  </section>;
}
