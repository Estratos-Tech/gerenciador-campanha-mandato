import { test } from 'node:test';
import assert from 'node:assert/strict';
import { propositionFromOfficialRow, propositionSearchRequest, propositionDetailRequest, sourceDateLabel } from '../lib/legislative-tracking-contract.js';

test('abre tramitação somente com identidade da casa presente no link oficial', () => {
  assert.deepEqual(propositionFromOfficialRow({ sourceId: 'camara', kind: 'movement', url: 'https://www.camara.leg.br/propostas-legislativas/123' }), { house: 'camara', id: '123' });
  assert.deepEqual(propositionFromOfficialRow({ sourceId: 'senado', kind: 'proposal', url: 'https://legis.senado.leg.br/dadosabertos/processo/44' }), { house: 'senado', id: '44' });
  for (const row of [
    { sourceId: 'camara', kind: 'proposal', url: 'https://attacker.test/propostas-legislativas/123' },
    { sourceId: 'senado', kind: 'document-excerpt', url: 'https://legis.senado.leg.br/dadosabertos/processo/44' },
    { sourceId: 'executivo-sp', kind: 'publication', url: 'https://www.camara.leg.br/propostas-legislativas/123' },
    { sourceId: 'camara', kind: 'proposal', url: 'https://user@www.camara.leg.br/propostas-legislativas/123' },
  ]) assert.equal(propositionFromOfficialRow(row), null);
});
test('contratos preservam tenant e filtros sem transportar resultados, segredos ou URLs arbitrárias', () => {
  const filters = { house: 'camara', type: 'PL', number: '12', year: '2026', query: 'SUS', secret: 'synthetic' };
  const search = propositionSearchRequest('tenant-a', filters, 2);
  assert.equal(search.action, 'legislativeResearch'); assert.equal(search.researchAction, 'propositionSearch');
  assert.equal(search.tenantId, 'tenant-a'); assert.equal(search.page, 2); assert.equal(search.secret, undefined);
  assert.deepEqual(propositionDetailRequest('tenant-a', { house: 'senado', id: '44' }), { action: 'legislativeResearch', researchAction: 'propositionDetail', tenantId: 'tenant-a', house: 'senado', id: '44' });
});
test('datas preservam a hora civil informada e não criam horário para uma data sem hora', () => {
  assert.equal(sourceDateLabel('2026-11-20'), '20/11/2026');
  assert.match(sourceDateLabel('2026-11-20T14:30:00-03:00'), /20\/11\/2026.*14:30.*-03:00/);
  assert.equal(sourceDateLabel(undefined), 'Data não informada');
});
