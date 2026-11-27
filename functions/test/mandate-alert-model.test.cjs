const { test } = require('node:test');
const assert = require('node:assert/strict');
const { monitorIdentity, monitorPeriod, monitorEventId, alertTitle, canManageMandateAlerts } = require('../lib/mandate-alert-model');

const deputy = { name: '  Deputado   Exemplo  ', id: '123', source: 'camara' };

test('identidade e evento são estáveis dentro do tenant e mudam quando muda o parlamentar', () => {
  const first = monitorIdentity(deputy);
  assert.equal(first.name, 'Deputado Exemplo');
  assert.equal(first.key, monitorIdentity({ ...deputy, name: 'Deputado Exemplo' }).key);
  assert.notEqual(first.key, monitorIdentity({ ...deputy, id: '456' }).key);
  const row = { id: 'oficial-1', date: '2026-11-27', author: 'Outro deputado' };
  assert.equal(monitorEventId(first.key, 'camara', row), monitorEventId(first.key, 'camara', { ...row, summary: 'Texto corrigido' }));
  const text = 'Discurso oficial extenso. '.repeat(8);
  assert.equal(monitorEventId(first.key, 'camara', { ...row, text }), monitorEventId(first.key, 'camara', { ...row, id: 'outro-servico', text: `  ${text}  ` }));
  assert.notEqual(monitorEventId(first.key, 'camara', row), monitorEventId(first.key, 'senado', row));
  assert.notEqual(monitorEventId(first.key, 'camara', row), monitorEventId(monitorIdentity({ ...deputy, id: '456' }).key, 'camara', row));
  assert.equal(monitorEventId(first.key, 'camara', { id: '', date: '2026-11-27' }), null);
});

test('notícias usam link do RSS e mantêm a classificação de metadados', () => {
  const key = monitorIdentity(deputy).key;
  const row = { title: 'Título publicado', url: 'https://news.google.com/rss/articles/ABC', publishedAt: '2026-11-27T12:00:00.000Z' };
  assert.equal(monitorEventId(key, 'news', row), monitorEventId(key, 'news', { ...row, title: 'Título corrigido' }));
  assert.equal(monitorEventId(key, 'news', row), monitorEventId(key, 'news', { ...row, url: `${row.url}?oc=5` }));
  assert.equal(alertTitle('news', row), 'Título publicado');
  assert.match(alertTitle('camara', { relation: 'Menção ao cliente', kind: 'Comissão', author: 'Pessoa' }), /^Menção/);
});

test('linha de base cobre 31 dias e leituras seguintes sobrepõem sete dias', () => {
  assert.deepEqual(monitorPeriod('2026-11-27', true), { start: '2026-10-28', end: '2026-11-27' });
  assert.deepEqual(monitorPeriod('2026-11-27', false), { start: '2026-11-20', end: '2026-11-27' });
  assert.throws(() => monitorPeriod('2026-02-30', true));
  assert.throws(() => monitorIdentity({ name: 'Nome', id: '', source: 'camara' }));
});

test('preferências e alertas não podem atravessar tenants nem sair do escopo administrativo', () => {
  const profile = { active: true, role: 'admin', tenantId: 'tenant-a' };
  assert.equal(canManageMandateAlerts(profile, 'tenant-a'), true);
  assert.equal(canManageMandateAlerts(profile, 'tenant-b'), false);
  assert.equal(canManageMandateAlerts({ ...profile, active: false }, 'tenant-a'), false);
  assert.equal(canManageMandateAlerts({ ...profile, role: 'leader' }, 'tenant-a'), false);
  assert.equal(canManageMandateAlerts({ ...profile, accessScope: 'territory_agenda' }, 'tenant-a'), false);
  assert.equal(canManageMandateAlerts(profile, '../tenant-a'), false);
  assert.equal(canManageMandateAlerts({ ...profile, platformRole: 'platform_admin' }, 'tenant-b'), true);
});
