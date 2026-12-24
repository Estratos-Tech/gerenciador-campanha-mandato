import {expect, test} from '@playwright/test';
import {persona} from './support/persona';

for (const width of [390, 1280]) test(`menu único do Figma entre módulos em ${width}px`, async ({page}) => {
  await page.setViewportSize({width, height: 1000});
  const fixture = await persona(page, ['legislativo.pesquisa.read', 'legislativo.proposicoes.read'], ['legislative.research', 'legislative.production', 'budget.dashboard'], false, (name, data) => {
    if (name !== 'mandatoLegislativeResearch') return;
    if (data.action === 'history') return {result: {history: []}};
    if (data.researchAction === 'officialSources') return {result: {details: [{id: 'camara', label: 'Câmara dos Deputados'}]}};
  });
  await fixture.login('/pesquisa-legislativa');
  const publicKey = process.env.PRIME_E2E_FIREBASE_API_KEY;
  if (publicKey) {
    await page.evaluate(key => {
      const user = JSON.parse(localStorage.getItem('firebase:authUser:fake-key:[DEFAULT]')!);
      user.apiKey = key;
      localStorage.setItem(`firebase:authUser:${key}:[DEFAULT]`, JSON.stringify(user));
    }, publicKey);
    await page.reload();
  }
  let shellClass = '';
  for (const route of ['/pesquisa-legislativa', '/producao-legislativa', '/dashboard']) {
    await page.goto(route);
    const shell = page.locator('[data-navigation-design="figma-22-853"]');
    await expect(shell).toBeVisible();
    const currentClass = await shell.getAttribute('class');
    if (!shellClass) shellClass = currentClass!;
    expect(currentClass).toBe(shellClass);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width >= 1024) {
      const tabs = await page.getByRole('navigation', {name: 'Macroáreas'}).boundingBox();
      const year = await page.getByLabel('Exercício do gabinete', {exact: true}).boundingBox();
      expect(tabs!.x + tabs!.width).toBeLessThan(year!.x);
    }
    if (width < 1024) await page.getByRole('button', {name: 'Abrir navegação'}).click();
    const menu = width < 1024 ? page.getByRole('dialog', {name: 'Menu de navegação'}) : page.locator('aside');
    const activeLabel = route === '/pesquisa-legislativa' ? 'Pesquisa Legislativa' : route === '/producao-legislativa' ? 'Produção Legislativa' : 'Dashboard Executivo';
    await expect(menu.getByRole('link', {name: activeLabel, exact: true})).toHaveAttribute('aria-current', 'page');
    await expect(menu.getByRole('link', {name: 'Minutas de Proposição', exact: true})).toHaveCount(0);
    await page.screenshot({path: `/tmp/figma-menu-${route.slice(1)}-${width}.png`, fullPage: true});
    if (route === '/producao-legislativa') {
      await menu.getByRole('link', {name: 'Pesquisa Legislativa', exact: true}).click();
      await expect(page).toHaveURL(/\/pesquisa-legislativa$/);
      await expect(page.getByRole('dialog', {name: 'Menu de navegação'})).toHaveCount(0);
    } else if (width < 1024) await page.getByRole('button', {name: 'Fechar menu', exact: true}).click();
  }
  await page.goto('/producao-legislativa');
  if (width < 1024) await page.getByRole('button', {name: 'Abrir navegação'}).click();
  await page.getByLabel(width < 1024 ? 'Exercício do gabinete no menu' : 'Exercício do gabinete', {exact: true}).selectOption('2025');
  if (width < 1024) await page.getByRole('button', {name: 'Fechar menu', exact: true}).click();
  await page.evaluate(() => {document.documentElement.classList.add('dark'); scrollTo(0, 0);});
  await page.screenshot({path: `/tmp/figma-menu-dark-${width}.png`, fullPage: true});
  if (width < 1024) await page.getByRole('button', {name: 'Abrir navegação'}).click();
  await page.getByRole('button', {name: 'Abrir Assistentes Oficiais', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Assistentes Oficiais', exact: true})).toBeVisible();
  await expect(page.getByRole('dialog', {name: 'Menu de navegação'})).toHaveCount(0);
  await page.getByRole('button', {name: 'Fechar painel', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Assistentes Oficiais', exact: true})).toHaveCount(0);
});
