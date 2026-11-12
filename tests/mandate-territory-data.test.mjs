import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestGeneralElectionYear, loadTerritoryPoliticians } from '../lib/mandate-territory-data.ts';

test('visão geral usa o ciclo nacional, inclusive em ano municipal e na virada em Brasília', () => {
  for (const [date, year] of [['2026-10-30T12:00:00Z', 2026], ['2028-10-30T12:00:00Z', 2026], ['2030-01-01T02:00:00Z', 2026], ['2030-01-01T03:00:00Z', 2030], ['2031-05-01T12:00:00Z', 2030]])
    assert.equal(latestGeneralElectionYear(new Date(date)), year);
});

test('navegação reutiliza consulta pública, compartilha chamada em andamento e separa recortes', async () => {
  let calls = 0;
  const query = async (data) => { calls++; return { data: { rows: [data.uf], warnings: [] } }; };
  const data = { action: 'politicians', uf: 'am', period: '2026' };
  await Promise.all([loadTerritoryPoliticians(query, data), loadTerritoryPoliticians(query, data)]);
  await loadTerritoryPoliticians(query, data);
  assert.equal(calls, 1);
  await loadTerritoryPoliticians(query, { ...data, uf: 'ro' });
  await loadTerritoryPoliticians(query, { ...data, municipality: '1302603' });
  assert.equal(calls, 3);
});

test('falhas e respostas parciais não ficam presas no cache; não reutiliza dados privados', async () => {
  let calls = 0;
  const query = async () => { calls++; if (calls === 1) throw Error('fonte indisponível'); return { data: { rows: [], warnings: ['Fonte parcial'] } }; };
  const data = { action: 'politicians', uf: 'am', period: '2026' };
  await assert.rejects(loadTerritoryPoliticians(query, data));
  await loadTerritoryPoliticians(query, data);
  await loadTerritoryPoliticians(query, data);
  assert.equal(calls, 3);
  const other = async () => ({ data: { rows: ['outro adaptador'] } });
  assert.deepEqual((await loadTerritoryPoliticians(other, data)).data.rows, ['outro adaptador']);
  await loadTerritoryPoliticians(query, { action: 'communication' });
  await loadTerritoryPoliticians(query, { action: 'communication' });
  assert.equal(calls, 5);
});
