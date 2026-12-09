import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const stage = path.join(root, '.local/mandate-soft-premium');
const bundle = path.join(stage, 'bundle');
await mkdir(stage, { recursive: true });
await writeFile(path.join(stage, 'index.html'), '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="../../tests/fixtures/mandate-soft-premium.tsx"></script></html>');
await build({
  configFile: false, root: stage, publicDir: false, plugins: [react()],
  resolve: { alias: { '@': root } },
  css: { postcss: { plugins: [tailwindcss()] } },
  build: { outDir: bundle, emptyOutDir: true },
});
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs');
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://mandate-design.test/**', async route => {
      const name = new URL(route.request().url()).pathname.slice(1) || 'index.html';
      for (const target of [path.join(bundle, name), path.join(root, 'public', name)]) {
        try { return await route.fulfill({ body: await readFile(target), contentType: name.endsWith('.js') ? 'application/javascript' : name.endsWith('.css') ? 'text/css' : name.endsWith('.ttf') ? 'font/ttf' : 'text/html' }); } catch {}
      }
      return route.fulfill({ status: 404, body: '' });
    });
    await page.goto('https://mandate-design.test/');
    await page.getByRole('button', { name: 'Ver detalhes' }).waitFor();
    await page.evaluate(theme => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      document.documentElement.dataset.systemMode = 'campaign';
      document.querySelector('main').classList.remove('mandate-shell');
    }, theme);
    const styles = () => page.evaluate(() => {
      const card = getComputedStyle(document.querySelector('[data-slot="card"]'));
      const input = getComputedStyle(document.querySelector('input'));
      return { radius: card.borderRadius, surface: card.backgroundColor, color: card.color, input: input.backgroundColor };
    });
    const settle = () => page.evaluate(async () => {
      void document.body.offsetHeight;
      await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {})));
    });
    await settle();
    const campaign = await styles();
    assert.equal(await page.getByPlaceholder('Campo nativo').evaluate(node => getComputedStyle(node).borderRadius), '10px');
    assert.equal(await page.getByPlaceholder('Escreva uma nota').evaluate(node => getComputedStyle(node).borderRadius), '10px');
    assert.equal(await page.locator('[data-slot="input-group"]').evaluate(node => getComputedStyle(node).borderRadius), '10px');
    assert.equal(await page.getByPlaceholder('Busca combinada').evaluate(node => getComputedStyle(node).borderTopWidth), '0px');
    assert.equal(await page.getByLabel('Data nativa').evaluate(node => getComputedStyle(node).colorScheme), theme);
    assert.deepEqual(await page.locator('select').evaluate(node => ({
      appearance: getComputedStyle(node).appearance,
      hasChevron: getComputedStyle(node).backgroundImage.includes('data:image/svg+xml'),
      height: node.getBoundingClientRect().height >= 40,
    })), { appearance: 'none', hasChevron: true, height: true });
    await page.locator('select').selectOption('two');
    assert.equal(await page.locator('select').inputValue(), 'two');
    assert.equal(await page.locator('.form-money-prefix').evaluate(node => getComputedStyle(node).display), 'block');
    assert.equal(await page.locator('[data-slot="money-field"] input').evaluate(node => getComputedStyle(node).paddingLeft), '40px');
    await page.evaluate(() => {
      document.documentElement.dataset.systemMode = 'mandate';
      document.querySelector('main').classList.add('mandate-shell');
    });
    await settle();
    const mandate = await styles();
    assert.equal(mandate.radius, '18px');
    assert.equal(mandate.surface, theme === 'dark' ? 'rgb(13, 23, 43)' : 'rgb(255, 255, 255)');
    assert.equal(mandate.color, theme === 'dark' ? 'rgb(243, 246, 255)' : 'rgb(11, 21, 41)');
    assert.equal(mandate.input, theme === 'dark' ? 'rgb(21, 35, 61)' : mandate.surface);
    assert.equal(await page.locator('input[type="checkbox"]').evaluate(node => getComputedStyle(node).accentColor), theme === 'dark' ? 'rgb(166, 197, 255)' : 'rgb(10, 42, 114)');
    assert.equal(await page.locator('.form-money-prefix').evaluate(node => getComputedStyle(node).display), 'block');
    assert.equal(await page.locator('[data-slot="money-field"] input').evaluate(node => getComputedStyle(node).paddingLeft), '40px');
    await page.evaluate(() => Promise.all([
      document.fonts.load('500 14px Inter'),
      document.fonts.load('700 18px "Plus Jakarta Sans"'),
      document.fonts.load('500 14px "Source Code Pro"'),
    ]));
    assert.equal(await page.locator('main').evaluate(node => getComputedStyle(node).fontFamily.startsWith('Inter')), true);
    assert.equal(await page.getByText('Componentes do Mandato').evaluate(node => getComputedStyle(node).fontFamily.startsWith('"Plus Jakarta Sans"')), true);
    assert.equal(await page.locator('code').evaluate(node => getComputedStyle(node).fontFamily.startsWith('"Source Code Pro"')), true);
    assert.equal(await page.getByRole('button', { name: 'Limpar filtros' }).getAttribute('data-variant'), 'outline');
    assert.equal(await page.getByRole('button', { name: 'Limpar filtros' }).evaluate(node => getComputedStyle(node).backgroundColor), mandate.surface);
    assert.equal(await page.locator('[aria-invalid="true"]').evaluate(node => getComputedStyle(node).borderTopColor), theme === 'dark' ? 'rgb(255, 113, 137)' : 'rgb(220, 38, 38)');
    assert.equal(await page.getByLabel('Carregando dados').evaluate(node => getComputedStyle(node).borderRadius), '10px');
    await page.getByPlaceholder('Número ou município').focus();
    assert.equal(await page.getByPlaceholder('Número ou município').evaluate(node => node.matches(':focus-visible')), true);
    assert.equal(await page.getByRole('button', { name: 'Atualizando…' }).isDisabled(), true);
    assert.equal(await page.locator('[aria-invalid="true"]').count(), 1);
    await page.getByRole('button', { name: 'Ver detalhes' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(await dialog.evaluate(node => getComputedStyle(node).borderRadius), '18px');
    assert.equal(await dialog.evaluate(node => getComputedStyle(node).backgroundColor), mandate.surface);
    assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Ver detalhes' }).evaluate(node => {
      if (document.activeElement !== node) throw new Error('O foco não retornou ao acionador');
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.getByPlaceholder('Número ou município').evaluate(node => getComputedStyle(node).transitionDuration), '0s');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(stage, `${theme}-mobile.png`), fullPage: true });
    await page.evaluate(() => {
      document.documentElement.dataset.systemMode = 'campaign';
      document.querySelector('main').classList.remove('mandate-shell');
    });
    await settle();
    assert.deepEqual(await styles(), campaign, 'Trocar para Campanha deve restaurar seus estilos');
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('Soft Premium: temas, portais, foco, estados, movimento reduzido, mobile e retorno à Campanha aprovados.');
} finally {
  await browser.close();
}
