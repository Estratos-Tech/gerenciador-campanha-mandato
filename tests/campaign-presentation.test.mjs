import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const alertFixture = '\0b2-alerts-by-user';
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: [{ find: '@/lib/firebase', replacement: `${process.cwd()}/tests/fixtures/firebase-ui-test.ts` }, { find: '@', replacement: process.cwd() }] }, cacheDir: '.local/campaign-presentation-test-cache', plugins: [react(), {
  name: 'alert-button-user-fixture', enforce: 'pre',
  resolveId(source, importer) { if (source === './use-amendment-notifications' && importer?.endsWith('/app/amendment-notification-button.tsx')) return alertFixture; },
  load(id) { if (id === alertFixture || id.split('?')[0].endsWith('/app/use-amendment-notifications.ts')) return `export function useAmendmentNotifications(tenantId,userId) { const total = ({'tenant-a|reader':0,'tenant-a|other':3,'tenant-b|reader':8})[tenantId+'|'+userId] ?? 99; return { data:{unreadCounts:{programs:0,amendments:total,total},notifications:[],programNotifications:[],settings:{enabled:true}},error:null,loading:false }; }`; },
}], server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
after(() => server.close());
const { Dashboard, RadialCampaignTree } = await server.ssrLoadModule('/app/campaign-overview.tsx');
const { campaignProfile: profile, campaignPeople: people, campaignSources: sources, campaignGroups: groups } = await server.ssrLoadModule('/tests/fixtures/biblioteca-2-campaign.ts');
const { AmendmentNotificationButton } = await server.ssrLoadModule('/app/amendment-notification-button.tsx');
const { AgendaView } = await server.ssrLoadModule('/app/agenda-view.tsx');
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

test('a agenda apresenta a identidade fornecida sem fixar outro cliente', () => {
  const html = render(AgendaView, { events: [], canCreate: false, tenantId: 'other-tenant', candidateName: 'Outra campanha' });
  assert.match(html, /Agenda de Outra campanha/);
  assert.match(html, /Compromissos com Outra campanha/);
  assert.doesNotMatch(html, /Ulissis/);
  const fallback = render(AgendaView, { events: [], canCreate: false, tenantId: 'other-tenant' });
  assert.match(fallback, /Agenda do candidato/);
});

test('o botão de alertas apresenta a contagem do usuário e tenant fornecidos pelo shell', () => {
  const button = (tenantId, userId) => render(AmendmentNotificationButton, { tenantId, userId, onOpen() {} });
  assert.match(button('tenant-a', 'reader'), /Alertas de emendas: 0 não lidos/);
  assert.match(button('tenant-a', 'other'), /Alertas de emendas: 3 não lidos/);
  assert.match(button('tenant-b', 'reader'), /Alertas de emendas: 8 não lidos/);
});

test('a extração visual preserva contagens e não inclui pessoas inativas', () => {
  const html = render(Dashboard, { people: [...people, { ...people[0], id: 'inactive', status: 'inactive' }], sources, groups, profile, canCreate: false, onNew() {} });
  assert.match(html, /Apoiadores<\/p><strong[^>]*>4<\/strong>/);
  assert.match(html, /Intenções de voto<\/p><strong[^>]*>4<\/strong>/);
  assert.match(html, /Cliques em grupos<\/p><strong[^>]*>0<\/strong>/);
  assert.doesNotMatch(html, /Novo cadastro/);
});

test('um resumo recebido continua prevalecendo sobre o cálculo local', () => {
  const html = render(Dashboard, { people, sources, groups, profile, canCreate: true, onNew() {}, campaignSummary: { metrics: { supporters: 321, voters: 0, activeOrigins: 12, groupClicks: 7 }, ranking: [], network: [] } });
  assert.match(html, /Apoiadores<\/p><strong[^>]*>321<\/strong>/);
  assert.match(html, /Intenções de voto<\/p><strong[^>]*>0<\/strong>/);
  assert.match(html, /Novo cadastro/);
});

test('a alternativa da rede inclui pessoas além dos níveis visíveis no SVG', () => {
  const deepPerson = { ...people[0], id: 'deep-person', name: 'Pessoa de terceiro nível', parentId: 'person-2', ancestorIds: ['person-0', 'person-2'], depth: 3 };
  const html = render(RadialCampaignTree, { people: [...people, deepPerson], sources, candidateName: 'Cliente fictício' });
  assert.match(html, /Consultar a rede em lista/);
  assert.match(html, /Pessoa de terceiro nível/);
  assert.match(html, /Origem: Pessoa fictícia 3/);
  assert.match(html, /Cliente fictício/);
  assert.doesNotMatch(html, /ULISSIS|Ulissis Lima/);
});
