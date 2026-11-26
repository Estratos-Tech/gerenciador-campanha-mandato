const { test } = require('node:test');
const assert = require('node:assert/strict');
const decisions = require('./fixtures/mandate-bulletin-decisions.json');
const {
  dedupeOccurrences, deliveryDecision, bulletinWindowKey, renderBulletin,
} = require('../lib/mandate-bulletin-core');

test('uma ocorrência que casa com mais de um termo permanece única', () => {
  const rows = dedupeOccurrences([
    { id: 'evt-1', title: 'Ato', matchedTermIds: ['a'] },
    { id: 'evt-1', title: 'Ato', matchedTermIds: ['b'] },
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].matchedTermIds, ['a', 'b']);
});

test('fixture distingue vazio completo, parcial sem novidade e parcial com novidade', () => {
  for (const item of decisions.coverageCases) {
    assert.equal(deliveryDecision(item.coverage, item.hasOccurrences ? [{ id: 'evt-1' }] : []), item.decision);
  }
});

test('fixture protege as janelas de 07h e 16h em America/Sao_Paulo', () => {
  for (const item of decisions.windows) assert.equal(bulletinWindowKey(new Date(item.utc)), item.key);
});

test('o resumo identifica cobertura parcial e só lista ocorrências confirmadas', () => {
  const rendered = renderBulletin([{ id: 'evt-1', title: 'MP confirmada', summary: 'Texto', officialUrl: 'https://example.gov/1' }],
    { status: 'partial', unavailableSources: ['DOU'] }, '2026-11-25@16');
  assert.match(rendered.text, /Cobertura parcial/);
  assert.match(rendered.text, /MP confirmada/);
  assert.match(rendered.html, /Cobertura parcial/);
});
