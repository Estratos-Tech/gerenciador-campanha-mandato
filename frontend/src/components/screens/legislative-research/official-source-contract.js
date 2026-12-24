export function officialSourcesRequest(tenantId) {
  return { action: 'legislativeResearch', tenantId, researchAction: 'officialSources' };
}
export function officialSearchRequest(tenantId, { sourceId, start, end, themes }, cursor, queryId) {
  return { action: 'legislativeResearch', tenantId, researchAction: 'officialSearch', sourceId, start, end,
    terms: [...new Set(themes.split(/[;\n]/).map(term => term.trim()).filter(Boolean))], ...(cursor ? { cursor } : {}), ...(queryId ? { queryId } : {}) };
}
export function officialCloseRequest(tenantId, cursor) {
  return { action: 'legislativeResearch', tenantId, researchAction: 'officialClose', cursor };
}
export function officialPageRequest(tenantId, cursor, page) {
  return { action: 'legislativeResearch', tenantId, researchAction: 'officialPage', cursor, page };
}
export function topicNewsRequest(tenantId, topic, start, end) {
  return { action: 'legislativeResearch', tenantId, researchAction: 'topicNews', topic: topic.trim(), start, end };
}
