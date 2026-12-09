// Live TEST preview only. Start Vite with stitch-preview.vite.config.ts --mode test.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const modulePath = process.env.PLAYWRIGHT_MODULE;
if (!modulePath) throw Error('Defina PLAYWRIGHT_MODULE para uma instalação existente.');
const { chromium } = await import(modulePath.startsWith('/') ? pathToFileURL(modulePath).href : modulePath);
const origin = process.env.STITCH_TEST_ORIGIN ?? 'http://127.0.0.1:5178';
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}), args: ['--no-sandbox'] });
const artifacts = '.local/stitch-entry';
await mkdir(artifacts, { recursive: true });
let passed = 0;
try {
  for (const scenario of ['available', 'navigation-readonly', 'navigation-agenda-readonly', 'navigation-c08', 'navigation-c08-no-events', 'navigation-empty', 'navigation-unavailable', 'navigation-denied', 'platform']) {
    const context = await browser.newContext();
    try {
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin);
      const hero = page.getByRole('heading', { level: 1 });
      await hero.waitFor();
      assert.match(await hero.textContent(), /Seu gabinete/);
      assert.equal(new URL(page.url()).pathname, '/');
      if (scenario === 'available') await page.screenshot({ animations: 'disabled', path: `${artifacts}/landing-desktop.png` });
      await page.getByRole('link', { name: 'Entrar no painel', exact: false }).click();
      await page.getByLabel('Cenário TEST').selectOption(scenario);
      await page.locator('input[type=email]').fill('teste@example.invalid');
      await page.locator('input[type=password]').fill('teste-local');
      await page.locator('button[type=submit]').click();
      const destinations = { available: '/gabinete/equipe', 'navigation-readonly': '/political/carometro',
        'navigation-agenda-readonly': '/eventos', 'navigation-news': '/comunicacao',
        'navigation-research': '/pesquisa-legislativa', 'navigation-c08': '/eventos/comunicacao', platform: '/plataforma' };
      const destination = destinations[scenario];
      if (destination) {
        await page.waitForURL(`${origin}${destination}`);
        if (scenario === 'navigation-news') {
          await page.getByText('Publicação oficial de teste').waitFor();
          assert.equal(await page.getByText('TEST · notícias sintéticas · sem integração real').count(), 1);
        }
        if (scenario === 'navigation-research') {
          await page.getByRole('heading', { name: 'Pesquisa legislativa' }).waitFor();
          assert.equal(await page.getByText('TEST · pesquisa sintética · sem integração real').count(), 1);
        }
        if (scenario === 'navigation-agenda-readonly') {
          await page.getByRole('heading', { name: 'Agenda & Gestão de Eventos' }).waitFor();
          await page.evaluate(() => { history.pushState(null, '', '/eventos/portaria?event=10000000-0000-4000-8000-000000000001'); dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByText('Esta página não está disponível para este acesso ou ainda não foi implementada.').waitFor();
          assert.equal(new URL(page.url()).pathname, '/eventos/portaria');
          await page.evaluate(() => { history.pushState(null, '', '/eventos'); dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByRole('heading', { name: 'Agenda & Gestão de Eventos' }).waitFor();
          for (const [path, heading] of [
            ['/eventos/acervo', 'Acervo de Fotos'],
            ['/eventos/qr-evento', 'QR de Inscrição do Evento'],
          ]) {
            await page.evaluate(next => { history.pushState(null, '', next); dispatchEvent(new PopStateEvent('popstate')); }, path);
            await page.getByRole('heading', { name: heading }).waitFor();
            assert.equal(new URL(page.url()).pathname, path);
          }
          await page.evaluate(() => { history.pushState(null, '', '/eventos'); dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByRole('heading', { name: 'Agenda & Gestão de Eventos' }).waitFor();
          const eventLink = '/eventos?event=10000000-0000-4000-8000-000000000001#detalhe';
          await page.evaluate(path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, eventLink);
          await page.getByText('Encontro de exemplo 1', { exact: true }).first().waitFor();
          assert.equal(`${new URL(page.url()).pathname}${new URL(page.url()).search}${new URL(page.url()).hash}`, eventLink);
          await page.evaluate(() => { history.pushState(null, '', '/agenda?data=2026-12-09#compromissos'); dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByText('Esta página não está disponível para este acesso ou ainda não foi implementada.').waitFor();
          assert.equal(new URL(page.url()).pathname, '/agenda');
          await page.evaluate(() => { history.pushState(null, '', '/eventos'); dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByRole('heading', { name: 'Agenda & Gestão de Eventos' }).waitFor();
        }
        if (scenario === 'navigation-c08') {
          await page.getByRole('heading', { name: 'Comunicação Segmentada & Pesquisas' }).waitFor();
          await page.getByRole('combobox', { name: 'Evento autorizado' }).waitFor();
          await page.getByText('Participante de exemplo 1', { exact: true }).waitFor();
          assert.equal(await page.getByRole('combobox', { name: 'Evento autorizado' }).inputValue(),
            '10000000-0000-4000-8000-000000000001');
          await page.screenshot({ animations: 'disabled', path: `${artifacts}/c08-communication-desktop.png` });
          await page.getByRole('button', { name: 'Ativar tema escuro' }).click();
          await page.screenshot({ animations: 'disabled', path: `${artifacts}/c08-communication-dark.png` });
          await page.setViewportSize({ width: 390, height: 844 });
          await page.screenshot({ animations: 'disabled', path: `${artifacts}/c08-communication-mobile.png` });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          await page.setViewportSize({ width: 1280, height: 720 });
          assert.equal(await page.getByRole('button', { name: 'Preparar aviso' }).count(), 0);
          assert.equal(await page.getByRole('button', { name: 'Novo evento' }).count(), 0);
          assert.equal(await page.getByRole('button', { name: 'Editar evento' }).count(), 0);
          assert.equal(await page.getByRole('button', { name: 'Gerar convite de inscrição' }).count(), 0);
          await page.getByRole('button', { name: 'Pesquisas e feedback' }).click();
          await page.waitForURL(`${origin}/eventos/pesquisas`);
          await page.getByRole('heading', { name: 'Comunicação & Pesquisas Operacionais' }).waitFor();
          assert.equal(await page.getByRole('button', { name: 'Emitir link' }).count(), 0);
          await page.evaluate(() => { window.history.pushState(null, '', '/eventos/comunicacao'); window.dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByRole('heading', { name: 'Comunicação Segmentada & Pesquisas' }).waitFor();
          await page.evaluate(() => { window.history.pushState(null, '', '/comunicacao'); window.dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByText('Esta página não está disponível para este acesso ou ainda não foi implementada.').waitFor();
          await page.evaluate(() => { window.history.pushState(null, '', '/eventos/comunicacao'); window.dispatchEvent(new PopStateEvent('popstate')); });
          await page.getByRole('heading', { name: 'Comunicação Segmentada & Pesquisas' }).waitFor();
        }
        if (scenario === 'available') {
          const plans = '/propostas?tema=saude#documento';
          await page.evaluate(path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, plans);
          await page.getByText('Esta página não está disponível para este acesso ou ainda não foi implementada.').waitFor();
          assert.equal(`${new URL(page.url()).pathname}${new URL(page.url()).search}${new URL(page.url()).hash}`, plans);
          for (const [legacy, canonical, key, value, hash] of [
            ['/propostas/minutas?filtro=abertas#rascunhos', '/legislativo/minutas', 'filtro', 'abertas', '#rascunhos'],
            ['/propostas/monitores?tema=saude#historico', '/legislativo/monitores', 'tema', 'saude', '#historico'],
          ]) {
            await page.evaluate(path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, legacy);
            await page.waitForURL(url => url.pathname === canonical);
            const redirected = new URL(page.url());
            assert.equal(redirected.searchParams.get(key), value);
            assert.equal(redirected.hash, hash);
          }
        }
        if (scenario === 'navigation-news') {
          const legacy = '/propostas/minutas?filtro=abertas#rascunhos';
          await page.evaluate(path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, legacy);
          await page.getByText('Esta página não está disponível para este acesso ou ainda não foi implementada.').waitFor();
          const denied = new URL(page.url());
          assert.equal(`${denied.pathname}${denied.search}${denied.hash}`, legacy);
        }
        // Return to / while keeping the in-memory synthetic session alive.
        await page.evaluate(() => { window.history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
        await page.waitForURL(`${origin}${destination}`);
        assert.equal(await page.locator('[data-stitch-public-landing]').count(), 0);
      } else {
        const message = ['navigation-empty', 'navigation-c08-no-events'].includes(scenario) ? 'Nenhuma página disponível para suas permissões.'
          : 'Não foi possível verificar as permissões. O acesso permanece fechado.';
        await page.getByText(message, { exact: true }).waitFor();
        await page.evaluate(() => { window.history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
        await page.getByText(message, { exact: true }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/');
        assert.equal(await page.locator('.stitch-sidebar').count(), 0);
      }
      assert.deepEqual(errors, []);
      passed++;
    } finally { await context.close(); }
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  await page.goto(origin);
  await page.getByRole('heading', { level: 1 }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ animations: 'disabled', path: `${artifacts}/landing-mobile.png` });
  await context.close(); passed++;
  console.log(`${passed} cenários aprovados: landing, entrada por permissões, plataforma, falhas e mobile. Sessão e autorização sintéticas; não comprova restauração Auth remota.`);
} finally { await browser.close(); }
