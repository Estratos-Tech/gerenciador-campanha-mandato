import { test, expect } from '@playwright/test';
import { persona } from './support/persona';

test('menu agrupa temas e abre a seção da rota ativa', async ({ page }) => {
  const p = await persona(page, ['politica.liderancas.read', 'politica.eventos.read'], ['political.leaders', 'political.events']);
  await p.login('/diretorio-liderancas');
  const navigation = page.getByRole('complementary').first();
  const leaders = navigation.getByText('Lideranças e atendimento', { exact: true });
  await expect(leaders).toBeVisible();
  await expect(leaders.locator('..').locator('..')).toHaveAttribute('open', '');
  const events = navigation.getByText('Eventos', { exact: true });
  await expect(navigation.getByRole('link', { name: 'Agenda de Eventos' })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Cadastro de Liderança' })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Perfil da Liderança' })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Cadastro de Evento' })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Detalhe do Evento' })).toHaveCount(0);
  await events.click();
  await expect(navigation.getByRole('link', { name: 'Agenda de Eventos' })).toBeHidden();
  await events.click();
  await expect(navigation.getByRole('link', { name: 'Agenda de Eventos' })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Gestão de Acessos' })).toHaveCount(0);
});

test('gaveta móvel expande o tema sem exibir destinos não autorizados', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const p = await persona(page, ['politica.liderancas.read', 'politica.eventos.read'], ['political.leaders', 'political.events']);
  await p.login('/diretorio-liderancas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const drawer = page.getByRole('dialog', { name: 'Menu de navegação' });
  await expect(drawer.getByRole('link', { name: 'Recepção e Carômetro' })).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Agenda de Eventos' })).toBeVisible();
  await drawer.getByText('Eventos', { exact: true }).click();
  await expect(drawer.getByRole('link', { name: 'Agenda de Eventos' })).toBeHidden();
  await drawer.getByText('Eventos', { exact: true }).click();
  await expect(drawer.getByRole('link', { name: 'Agenda de Eventos' })).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Gestão de Acessos' })).toHaveCount(0);
});

test('tema com um único destino permanece visível sem controle de expansão', async ({ page }) => {
  const p = await persona(page, ['orcamento.dashboard.read'], ['budget.dashboard']);
  await p.login('/dashboard');
  const navigation = page.getByRole('complementary').first();
  await expect(navigation.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Dashboard Executivo' })).toBeVisible();
  await expect(navigation.getByLabel('Submenu Visão geral')).toHaveCount(0);
});

test('recepção autoriza a macroárea política sem liberar lideranças ou financeiro', async ({ page }) => {
  const p = await persona(page, ['politica.recepcao.read'], ['political.reception', 'budget.dashboard']);
  await p.login('/dashboard');

  const macro = page.getByRole('navigation', { name: 'Macroáreas' });
  await expect(macro.getByRole('link', { name: 'Atuação Política', exact: true })).toBeVisible();
  await expect(macro.getByRole('link', { name: 'Orçamento', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Financeiro do Gabinete' })).toHaveCount(0);

  await macro.getByRole('link', { name: 'Atuação Política', exact: true }).click();
  await expect(page).toHaveURL(/\/recepcao$/);
  await expect(page.getByRole('link', { name: 'Recepção e Carômetro' })).toBeVisible();
  expect(p.calls.some(call => call.data.action === 'getNavigationContext')).toBe(true);
});

test('cadastro, detalhe e portaria usam o slot compartilhado', async ({ page }) => {
  const p = await persona(page, ['politica.eventos.read', 'politica.eventos.write'], ['political.events', 'political.eventCheckIn']);
  for (const route of ['/cadastro-evento', '/detalhe-evento', '/portaria-checkin']) {
    await p.login(route);
    const shell = page.locator('.mp-shell');
    await expect(shell).toBeVisible();
    await expect(shell.locator('> .flex > aside')).toBeVisible();
    await expect(shell.locator('> .flex > div > main')).toBeVisible();
    await expect(shell.locator('> .flex > div > footer')).toHaveCount(0);
    await expect(page.getByRole('complementary').first().getByRole('link', { name: 'Cadastro de Evento' })).toHaveCount(0);
    await expect(page.getByRole('complementary').first().getByRole('link', { name: 'Detalhe do Evento' })).toHaveCount(0);
    if (route !== '/portaria-checkin') {
      await expect(page.getByRole('complementary').first().getByRole('link', { name: 'Agenda de Eventos' })).toHaveAttribute('aria-current', 'page');
    }
  }
});
