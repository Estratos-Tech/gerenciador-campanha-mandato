import {createHash, timingSafeEqual} from 'node:crypto';
import {object, parseBankJson} from './bb-pix-core';

// These headers are overwritten by our mTLS load balancer. The receiver must
// also have INTERNAL_AND_GCLB ingress: headers alone are not authentication.
export function validWebhookEdge(get: (name: string) => string, secret: string, pins: string[]) {
  return webhookEdgeChecks(get, secret, pins).accepted;
}

// Log only these booleans, never incoming headers, certificates or the secret.
export function webhookEdgeChecks(get: (name: string) => string, secret: string, pins: string[]) {
  const supplied = Buffer.from(get('x-bb-edge-key'));
  const expected = Buffer.from(secret);
  const encodedFingerprint = get('x-bb-client-fingerprint');
  const fingerprint = /^[A-Za-z0-9+/]{43}=$/.test(encodedFingerprint)
    ? Buffer.from(encodedFingerprint,'base64').toString('hex') : '';
  const edgeKeyMatched = expected.length >= 32 && supplied.length === expected.length &&
    timingSafeEqual(supplied, expected);
  const certificateVerified = get('x-bb-client-verified') === 'true';
  const fingerprintValid = /^[a-f0-9]{64}$/.test(fingerprint);
  const fingerprintTrusted = fingerprintValid && pins.includes(fingerprint);
  return {accepted:edgeKeyMatched && certificateVerified && fingerprintTrusted,
    edgeKeyMatched, certificateVerified, fingerprintValid, fingerprintTrusted};
}

export function parseWebhookEvents(raw: Buffer) {
  if (!raw.length || raw.length > 900_000) throw new Error('Invalid size');
  const body = parseBankJson(raw.toString('utf8'));
  if (!Array.isArray(body) || !body.length || body.length > 320) throw new Error('Invalid batch');
  return body.map(value => {
    const v = object(value);
    const requestNumber = Number(v.numeroRequisicaoPagamento);
    const paymentId = String(v.codigoIdentificadorPagamento || '');
    const amountCents = Math.round(Number(v.valorPagamento) * 100);
    const state = Number(v.codigoTextoEstado);
    const date = String(v.dataPagamento || '');
    if (!Number.isSafeInteger(requestNumber) || requestNumber < 1 || requestNumber > 9999999 ||
        !/^\d{17}$/.test(paymentId) || !Number.isSafeInteger(amountCents) || amountCents < 1 ||
        amountCents > 99999999999 || ![1,2].includes(state) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10) !== date) throw new Error('Invalid event');
    return {requestNumber, paymentId, amountCents, state, date,
      bankState: String(v.textoEstado || '').slice(0,100),
      recipient: String(v.nomeDoFavorecido || '').slice(0,200),
      recipientDocument: String(v.numeroCPFouCNPJ || '').slice(0,14),
      clientReference: String(v.codigoIdentificadorInformadoCliente || '').slice(0,200),
      paymentType: String(v.codigoDescricaoTipoPagamento || '').slice(0,10)};
  });
}
export type BbWebhookEvent = ReturnType<typeof parseWebhookEvents>[number];
export function webhookEventId(routeId: string, event: BbWebhookEvent) {
  return createHash('sha256').update(JSON.stringify([routeId,event.requestNumber,event.paymentId,event.state,event.date,event.amountCents])).digest('hex');
}

export function batchContainsWebhook(batch: Record<string,unknown>, tenantId: string, event: BbWebhookEvent) {
  const rows = object(batch.bankResponse).listaTransferencias;
  return batch.tenantId === tenantId && batch.environment === 'production' &&
    Number(batch.requestNumber) === event.requestNumber && Array.isArray(rows) &&
    rows.some(row => String(object(row).identificadorPagamento) === event.paymentId);
}
