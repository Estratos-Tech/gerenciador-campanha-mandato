/** Resolve the token family without treating service failures as an invitation miss. */
export async function resolveInvitationFunction(inspect) {
  const deployment = await inspect('mandatoDeploymentActivation');
  if (deployment?.state === 'available') return 'mandatoDeploymentActivation';
  if (deployment?.state !== 'unavailable') throw new Error('Resposta de convite inválida.');
  const legacy = await inspect('mandatoActivation');
  if (legacy?.state === 'available') return 'mandatoActivation';
  if (legacy?.state !== 'unavailable') throw new Error('Resposta de convite inválida.');
  throw Object.assign(new Error('Convite indisponível.'), { details: { reason: 'INVITATION_UNAVAILABLE' } });
}

/** Missing recipient is different from an invalid/old server response. */
export function invitationRecipient(data) {
  if (data?.state !== 'available') throw new Error('Resposta de convite inválida.');
  if (data.recipient === null) return null;
  if (typeof data.recipient !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.recipient))
    throw Object.assign(new Error('Resposta de destinatário incompatível. Atualize a página e consulte novamente.'), { details: { reason: 'INVITATION_RESPONSE_INVALID' } });
  return data.recipient;
}

/** Keep invitation credentials and the encoded address in the fragment, out of HTTP paths. */
export function deploymentInvitationUrl(origin, recipient, token) {
  const url = new URL('/ativar-mandato', origin);
  url.hash = new URLSearchParams({convite:token,email:recipient.trim().toLowerCase()}).toString();
  return url.toString();
}
