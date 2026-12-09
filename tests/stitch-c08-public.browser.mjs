// Local TEST fixture only. Start Vite with stitch-preview.vite.config.ts --mode test.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PLAYWRIGHT_MODULE;
if (!modulePath) throw Error('Defina PLAYWRIGHT_MODULE para uma instalação existente.');
const { chromium } = await import(modulePath.startsWith('/') ? pathToFileURL(modulePath).href : modulePath);
const origin = process.env.STITCH_TEST_ORIGIN ?? 'http://127.0.0.1:5178';
const artifacts = '.local/stitch-c08-public';
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ headless: true,
  ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}),
  args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('link', { name: 'Entrar no painel', exact: false }).click();
  await page.locator('input[type=email]').fill('teste@example.invalid');
  await page.locator('input[type=password]').fill('teste-local');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(`${origin}/gabinete/equipe`);
  await page.evaluate(() => { history.pushState(null, '', '/eventos/pesquisas'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByRole('heading', { name: 'Comunicação & Pesquisas Operacionais' }).waitFor();
  await page.getByLabel('Título').fill('Pesquisa pública de exemplo');
  await page.getByLabel('Estado').selectOption('open');
  await page.getByRole('button', { name: 'Salvar pesquisa' }).click();
  await page.getByRole('button', { name: 'Emitir link' }).waitFor();
  await page.getByRole('button', { name: 'Emitir link' }).click();
  const publicLink = page.getByRole('link', { name: 'Abrir pesquisa pública' });
  await publicLink.waitFor();
  assert.match(await publicLink.getAttribute('href'), /^\/eventos\/pesquisa\?token=/);
  await publicLink.click();
  assert.equal(new URL(page.url()).pathname, '/eventos/pesquisa');
  await page.getByRole('heading', { name: 'Pesquisa pública de exemplo' }).waitFor();
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.screenshot({ animations: 'disabled', path: `${artifacts}/form-light.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ animations: 'disabled', path: `${artifacts}/form-mobile.png` });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('textbox', { name: 'Nome', exact: true }).fill('Pessoa de exemplo');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('pessoa@example.invalid');
  await page.getByRole('textbox', { name: 'Telefone', exact: true }).fill('11999999999');
  await page.getByLabel('Como avalia a organização e as informações práticas deste evento?').fill('Boa organização');
  await page.getByLabel('Feedback').fill('Informações claras');
  await page.locator('input[type=checkbox][required]').check();
  await page.getByRole('button', { name: 'Enviar resposta na simulação' }).click();
  await page.getByText('Resposta recebida na simulação. Isso não autoriza comunicações.').waitFor();
  await page.getByRole('button', { name: 'Retirar minha resposta' }).click();
  await page.getByText('Resposta retirada nesta simulação.').waitFor();
  await page.evaluate(() => { history.pushState(null, '', '/eventos/pesquisa?token=invalido'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByText('A configuração, o consentimento ou o estado atual não permitem esta ação.').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Enviar resposta na simulação' }).count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('C08 público TEST: emissão em rota limpa, resposta, retirada e largura celular aprovadas; dados sintéticos.');
} finally { await browser.close(); }
