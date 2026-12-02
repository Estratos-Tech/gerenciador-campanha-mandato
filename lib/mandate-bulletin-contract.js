export function getInterestsRequest() {
  return { action: 'getInterests' };
}

export function listBulletinIssuesRequest(cursor) {
  return { action: 'listBulletinDeliveryIssues', ...(cursor ? { cursor } : {}) };
}

export function reconcileBulletinRequest({ deliveryId, decision, evidence, providerMessageId = '' }) {
  return {
    action: 'reconcileBulletinDelivery', deliveryId, decision, evidence,
    ...(providerMessageId ? { providerMessageId } : {}),
  };
}

export function saveInterestsRequest({ expressions, stateUfs }) {
  const terms = [...expressions];
  return {
    action: 'saveInterests',
    enabled: terms.some((term) => typeof term === 'string' && term.trim().length > 0),
    expressions: terms,
    stateUfs: [...stateUfs],
  };
}
