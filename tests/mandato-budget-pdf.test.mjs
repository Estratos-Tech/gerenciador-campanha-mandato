import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import ts from 'typescript';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const stage = path.join(root, '.local', `budget-pdf-${process.pid}`);
await mkdir(stage, { recursive: true });
try {
  const source = await readFile(path.join(root, 'lib/mandato-budget-pdf.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const modulePath = path.join(stage, 'mandato-budget-pdf.mjs');
  await writeFile(modulePath, compiled);
  const { createBudgetDashboardPdf } = await import(pathToFileURL(modulePath));
  const budgetFixtures = JSON.parse(await readFile(path.join(root, 'tests/fixtures/mandato-budget-data.json'), 'utf8'));
  const houseFixtures = JSON.parse(await readFile(path.join(root, 'tests/fixtures/mandato-house-data.json'), 'utf8'));
  const withExtensions = key => {
    const executiveSummary = structuredClone(budgetFixtures[key]);
    executiveSummary.extensions = {
      version: 2,
      attentionIndications: { version: 1, basis: 'MAX_CONFIRMED_INDIVIDUAL_BALANCE', limit: 5, eligible: 0, items: [] },
      ministerialAxes: { version: 1, basis: 'SIOP_BUDGET_ORGAN', options: [], unclassifiedAmendments: executiveSummary.ministries.unclassifiedAmendments },
      budgetStageProgress: { version: 1, basis: 'DOTATION', stages: [] },
      temporalExecution: { version: 1, year: executiveSummary.year, basis: 'CUMULATIVE_PAID_OVER_MONTHLY_DOTATION', series: [
        { key: 'mandate', status: 'unavailable', reason: 'MONTHLY_HISTORY_NOT_MATERIALIZED', points: [] },
        { key: 'caucus', status: 'unavailable', reason: 'COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED', points: [] },
        { key: 'chamber', status: 'unavailable', reason: 'COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED', points: [] },
      ] },
    };
    return executiveSummary;
  };

  test('gera PDF válido do dashboard com posição e projeção hipotética C05', async () => {
    const bytes = await createBudgetDashboardPdf({
      response: { executiveSummary: withExtensions('2026:complete'), generatedAt: Date.UTC(2026, 10, 20), partial: false, stale: false },
      position: houseFixtures.complete,
      selectedOrgan: 'Todos',
    });
    const document = await PDFDocument.load(bytes);
    assert.ok(document.getPages().length >= 1);
    assert.equal(document.getTitle(), 'Dashboard Executivo - 2026');
    assert.equal(document.getAuthor(), 'Mandato Prime');
  });

  test('gera PDF também com cobertura parcial e posição indisponível', async () => {
    const bytes = await createBudgetDashboardPdf({
      response: { executiveSummary: withExtensions('2026:partial'), generatedAt: null, partial: true, stale: true },
      position: houseFixtures.historical,
      selectedOrgan: 'Ministério de teste',
    });
    const document = await PDFDocument.load(bytes);
    assert.ok(document.getPages().length >= 1);
    assert.equal(document.getTitle(), 'Dashboard Executivo - 2026');
  });
} finally {
  await rm(stage, { recursive: true, force: true });
}
