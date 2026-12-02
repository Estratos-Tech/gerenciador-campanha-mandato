import { test } from 'node:test';
import assert from 'node:assert/strict';
import { officialSearchRequest, officialSourcesRequest, officialPageRequest, officialCloseRequest, topicNewsRequest } from '../lib/official-source-contract.js';
test('o político escolhe livremente os temas; o contrato não impõe a lista do ensaio', () => {
  const request = officialSearchRequest('own-tenant', { sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', themes: 'mobilidade urbana; educação inclusiva\nproteção animal', url: 'https://other.invalid' });
  assert.deepEqual(request, { action: 'legislativeResearch', tenantId: 'own-tenant', researchAction: 'officialSearch', sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['mobilidade urbana', 'educação inclusiva', 'proteção animal'] });
  assert.equal('url' in request, false);
});
test('catálogo e paginação são ações de leitura separadas de coleta e não expõem checkpoint', () => {
  assert.deepEqual(officialSourcesRequest('a'), { action: 'legislativeResearch', tenantId: 'a', researchAction: 'officialSources' });
  assert.deepEqual(officialPageRequest('a', 'opaque', 2), { action: 'legislativeResearch', tenantId: 'a', researchAction: 'officialPage', cursor: 'opaque', page: 2 });
  assert.equal(officialSearchRequest('a', { themes: 'a', sourceId: 'dou', start: '', end: '' }, 'opaque').cursor, 'opaque');
});
test('notícias usam tema explícito do político sem trocar a identidade cadastrada do gabinete', () => {
  assert.deepEqual(topicNewsRequest('a', '  educação inclusiva  ', '2026-11-24', '2026-12-01'), { action: 'legislativeResearch', tenantId: 'a', researchAction: 'topicNews', topic: 'educação inclusiva', start: '2026-11-24', end: '2026-12-01' });
});

test('cancelamento identifica a consulta sem transportar documento ou credencial', () => {
  const queryId = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(officialCloseRequest('own-tenant', queryId), { action: 'legislativeResearch', tenantId: 'own-tenant', researchAction: 'officialClose', cursor: queryId });
  assert.equal(officialSearchRequest('a', { sourceId: 'dou', start: '', end: '', themes: 'SUS' }, undefined, queryId).queryId, queryId);
});
