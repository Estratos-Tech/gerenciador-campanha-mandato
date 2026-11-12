import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMandate, sectionAvailableInMode } from '../lib/system-mode.ts';
const sections = ['Visão geral', 'Apoiadores', 'Rede e jornada', 'Líderes / campanha', 'Grupos', 'Agenda', 'Financeiro', 'Pagamentos', 'Configurações'];
test('notas taquigráficas são exclusivas do modo mandato', () => {
  for (const tenant of [null, {}, { systemMode: 'campaign' }]) {
    assert.equal(sectionAvailableInMode('Notas taquigráficas', tenant), false);
  }
  assert.equal(sectionAvailableInMode('Notas taquigráficas', { systemMode: 'mandate' }), true);
});
test('clientes legados e campanha preservam os módulos atuais', () => {
  for (const tenant of [null, {}, { systemMode: 'campaign' }]) {
    assert.equal(isMandate(tenant), false);
    for (const section of sections) assert.equal(sectionAvailableInMode(section, tenant), true);
  }
});
test('mandato exclui visão geral e os módulos exclusivos da campanha', () => {
  const tenant = { systemMode: 'mandate' };
  for (const section of ['Visão geral', 'Apoiadores', 'Rede e jornada', 'Líderes / campanha', 'Grupos']) assert.equal(sectionAvailableInMode(section, tenant), false);
  for (const section of ['Agenda', 'Financeiro', 'Pagamentos', 'Configurações']) assert.equal(sectionAvailableInMode(section, tenant), true);
});
