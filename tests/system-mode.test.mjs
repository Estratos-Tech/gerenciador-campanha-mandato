import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMandate, sectionAvailableInMode } from '../lib/system-mode.ts';
const sections = ['Visão geral', 'Apoiadores', 'Rede e jornada', 'Líderes / campanha', 'Grupos', 'Agenda', 'Financeiro', 'Pagamentos', 'Configurações'];
test('clientes legados e campanha preservam os módulos atuais', () => {
  for (const tenant of [null, {}, { systemMode: 'campaign' }]) {
    assert.equal(isMandate(tenant), false);
    for (const section of sections) assert.equal(sectionAvailableInMode(section, tenant), true);
  }
});
test('mandato exclui os quatro módulos sem remover agenda e financeiro', () => {
  const tenant = { systemMode: 'mandate' };
  for (const section of ['Apoiadores', 'Rede e jornada', 'Líderes / campanha', 'Grupos']) assert.equal(sectionAvailableInMode(section, tenant), false);
  for (const section of ['Visão geral', 'Agenda', 'Financeiro', 'Pagamentos', 'Configurações']) assert.equal(sectionAvailableInMode(section, tenant), true);
});
