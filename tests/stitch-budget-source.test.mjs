import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/stitch-budget-source.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { createStitchBudgetSource } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('TEST uses its fixture source without calling the live Callable', async () => {
  const fixture = { unifiedSearch: async () => ({ source: 'fixture' }), housePosition: async () => ({ source: 'fixture' }) };
  const liveCalls = [];
  const source = createStitchBudgetSource('TEST', 'tenant-test', fixture, async (...args) => liveCalls.push(args));

  assert.deepEqual(await source.unifiedSearch({ action: 'unifiedSearch', filter: { year: 2026, page: 1, programKey: 'all' } }), await fixture.unifiedSearch());
  assert.deepEqual(liveCalls, []);
});

test('live C05 reads call the authorized Callable with tenant and contract input', async () => {
  const calls = [];
  const liveRequest = async (...args) => { calls.push(args); return { ok: true }; };
  const source = createStitchBudgetSource('PRODUCTION', 'mandate-42', {} , liveRequest);

  await source.unifiedSearch({ action: 'unifiedSearch', filter: { year: 2026, page: 1, programKey: 'all' } });
  await source.housePosition({ action: 'housePosition', year: 2026 });

  assert.deepEqual(calls, [
    ['mandate-42', 'unifiedSearch', { filter: { year: 2026, page: 1, programKey: 'all' } }],
    ['mandate-42', 'housePosition', { year: 2026 }],
  ]);
});
