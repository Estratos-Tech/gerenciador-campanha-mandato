import { build } from 'esbuild';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

// Manual browser check: the real component/client run with an entirely simulated Callable.
const root = process.cwd();
const output = path.join(await mkdtemp(path.join(tmpdir(), 'mandato-bulletin-ui-')), 'fixture.js');
await build({
  stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{MandateBulletinReconciliation}from'./app/mandate-bulletin-reconciliation';createRoot(document.getElementById('root')).render(<MandateBulletinReconciliation/>);`, loader: 'tsx', resolveDir: root },
  outfile: output, bundle: true, jsx: 'automatic', platform: 'browser', alias: { '@': root },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'isolated-callable', setup(builder) {
    builder.onResolve({ filter: /^(firebase\/functions|\.\/firebase)$/ }, args => ({ path: args.path, namespace: 'simulated' }));
    builder.onLoad({ filter: /.*/, namespace: 'simulated' }, args => ({ contents: args.path === './firebase'
      ? 'export const functions={};'
      : 'export const httpsCallable=(_,name)=>async data=>({data:await window.__invoke(name,data)});' }));
  } }],
});
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const script = await readFile(output, 'utf8');
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === 'https://mandato-test.invalid/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="root"></div><script src="/fixture.js"></script></body></html>' });
    if (url === 'https://mandato-test.invalid/fixture.js') return route.fulfill({ contentType: 'text/javascript', body: script });
    return route.abort();
  });
  await page.addInitScript(() => {
    window.__calls = []; let lists = 0; let submissions = 0;
    window.__invoke = async (name, data) => {
      window.__calls.push({ name, data });
      if (data.action === 'listBulletinDeliveryIssues') {
        lists++;
        return lists === 1 ? { items: [], nextCursor: 'a'.repeat(64) } : lists === 2 ? { items: [{ deliveryId: 'b'.repeat(64), title: '<img src=x onerror=alert(1)>', recipientName: 'Assessora fictícia', status: 'uncertain' }] } : { items: [] };
      }
      submissions++;
      if (submissions === 1) throw new Error('Falha simulada: tente novamente.');
      return { status: data.decision };
    };
  });
  await page.goto('https://mandato-test.invalid/');
  await page.getByRole('button', { name: 'Conferir pendências de envio' }).click();
  await page.getByRole('button', { name: 'Consultar próxima página' }).click();
  await page.getByRole('heading', { name: '<img src=x onerror=alert(1)>' }).waitFor();
  assert.equal(await page.locator('img').count(), 0);
  const submit = page.getByRole('button', { name: 'Registrar conferência' });
  assert.equal(await submit.isDisabled(), true);
  await page.getByLabel('Resultado da conferência').selectOption('retryable');
  await page.getByLabel('Comprovante da conferência no Gmail').fill('Evidência fictícia\nConsulta simulada: envio ausente.');
  await page.getByLabel('Identificador da mensagem no Gmail (opcional)').fill('simulated-gmail-id');
  await submit.click();
  await page.getByRole('alert').filter({ hasText: 'Falha simulada' }).waitFor();
  await submit.click();
  await page.getByRole('status').filter({ hasText: 'Conferência registrada.' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Registrar conferência' }).count(), 0);
  const calls = await page.evaluate(() => window.__calls);
  assert.ok(calls.every(call => call.name === 'manageLegislativeMonitor' && !('tenantId' in call.data)));
  assert.equal(calls[1].data.cursor, 'a'.repeat(64));
  assert.deepEqual(calls.at(-1).data, { action: 'reconcileBulletinDelivery', deliveryId: 'b'.repeat(64), decision: 'retryable', evidence: 'Evidência fictícia\nConsulta simulada: envio ausente.', providerMessageId: 'simulated-gmail-id' });
  await page.getByRole('button', { name: 'Conferir pendências de envio' }).click();
  await page.getByText('Nenhuma pendência de envio encontrada.').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: paginação vazia, comprovante obrigatório, erro/retentativa, confirmação, payload sem tenant e escape de HTML; Callable simulada, nenhuma rede externa.');
} finally { await browser.close(); }
