export function propositionSearchRequest(tenantId, { house, type, number, year, query }, page = 1) {
  return { action: 'legislativeResearch', researchAction: 'propositionSearch', tenantId, house, type, number, year, query, page };
}
export function propositionDetailRequest(tenantId, { house, id }) {
  return { action: 'legislativeResearch', researchAction: 'propositionDetail', tenantId, house, id };
}
export function propositionFromOfficialRow(row) {
  if (!row || !['proposal', 'movement'].includes(row.kind)) return null;
  try {
    const url = new URL(row.url);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const camara = row.sourceId === 'camara' && url.hostname === 'www.camara.leg.br' && url.pathname.match(/^\/propostas-legislativas\/([1-9]\d{0,17})\/?$/);
    const senado = row.sourceId === 'senado' && url.hostname === 'legis.senado.leg.br' && url.pathname.match(/^\/dadosabertos\/processo\/([1-9]\d{0,17})\/?$/);
    if (camara) return { house: 'camara', id: camara[1] };
    if (senado) return { house: 'senado', id: senado[1] };
    // Saved research from the catalog uses the same official process ID in a query parameter.
    if (row.sourceId === 'senado' && url.hostname === 'legis.senado.leg.br' && /^\/dadosabertos\/processo\/?$/.test(url.pathname) && url.searchParams.getAll('idProcesso').length === 1) {
      const id = url.searchParams.get('idProcesso');
      if (/^[1-9]\d{0,17}$/.test(id || '')) return { house: 'senado', id };
    }
  } catch { /* No unverified identity is sent to the tracking reader. */ }
  return null;
}
export function sourceDateLabel(value) {
  if (typeof value !== 'string') return 'Data não informada';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}${match[4] ? ` ${match[4]}${match[5] ? ` ${match[5]}` : ''}` : ''}` : 'Data não informada';
}
