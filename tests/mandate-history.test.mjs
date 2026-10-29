import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadMandateHistory } from '../lib/mandate-history.ts';
const original = globalThis.fetch;
globalThis.fetch = async (path) =>
  new Response(await readFile(new URL('../public' + path, import.meta.url)), {
    headers: { 'Content-Type': 'application/json' },
  });
test('histórico mantém identidade presidencial e não mistura legislaturas', async () => {
  const a = await loadMandateHistory(1994, 'br'),
    b = await loadMandateHistory(2022, 'br');
  assert.equal(
    a.data.rows.find((r) => r.office === 'Presidente').name,
    'FERNANDO HENRIQUE CARDOSO',
  );
  assert.equal(b.data.rows.find((r) => r.office === 'Presidente').name, 'LULA');
  assert.ok(a.data.rows.every((r) => r.year === 1994));
});
test('recorte municipal retorna somente a cidade e o ano selecionados', async () => {
  const r = await loadMandateHistory(2024, 'am', '1300409');
  assert.equal(r.data.rows.length, 13);
  assert.ok(
    r.data.rows.every(
      (r) => r.municipalityTse === '02097' && r.uf === 'am' && r.year === 2024,
    ),
  );
  assert.equal(
    (await loadMandateHistory(2024, 'ro', '1300409')).data.rows.length,
    0,
  );
});
test('anos sem base e eleições não municipais não inventam resultados', async () => {
  assert.match(
    (await loadMandateHistory(1992, 'am', '1300409')).data.warnings[0],
    /não está disponível/,
  );
  assert.match(
    (await loadMandateHistory(2022, 'am', '1300409')).data.warnings[0],
    /eleição geral/,
  );
  assert.equal(
    (await loadMandateHistory(1990, 'am')).data.rows.some(
      (r) => r.office === 'Governador',
    ),
    true,
  );
});
test('snapshot público não contém CPF, nascimento, contato nem identificador eleitoral pessoal', async () => {
  const { data } = await loadMandateHistory(2024, 'am', '1300409');
  const allowed = new Set([
    'id',
    'uf',
    'name',
    'party',
    'office',
    'year',
    'photoYear',
    'photoTerritory',
    'municipalityTse',
    'municipalityName',
    'status',
    'url',
    'photoUrl',
    'votes',
    'voteYear',
    'voteTurn',
    'voteType',
    'voteSource',
  ]);
  for (const r of data.rows)
    for (const k of Object.keys(r)) assert.ok(allowed.has(k), k);
});
